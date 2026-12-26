import crypto from "node:crypto";
import nodemailer, { type Transporter } from "nodemailer";
import { GmailError, disconnectAccount, getActiveAccount, getValidAccessToken, sendRawMessage } from "./google";
import { buildRawMessage } from "./mime";
import {
  clearSenderCreds,
  getActiveProvider,
  getGoogleCreds,
  getSenderCreds,
  getSenderName,
  type ApiSenderProvider,
} from "./settings";
import type { GmailStatus, SendProvider, StoredAttachment } from "./types";

export type ActiveSender = {
  provider: SendProvider;
  email: string;
  name: string | null;
  fromEnv: boolean;
};

type CachedTransport = { key: string; transporter: Transporter };

const g = globalThis as typeof globalThis & { __rovaSmtpTransport?: CachedTransport };

function getSmtpTransporter(email: string, password: string): Transporter {
  const key = crypto.createHash("sha256").update(`${email}\0${password}`).digest("hex");
  if (g.__rovaSmtpTransport?.key === key) return g.__rovaSmtpTransport.transporter;
  if (g.__rovaSmtpTransport) {
    try {
      g.__rovaSmtpTransport.transporter.close();
    } catch {
      /* ignore */
    }
  }
  const transporter = nodemailer.createTransport({
    service: "gmail",
    pool: true,
    maxConnections: 1,
    maxMessages: 50,
    auth: { user: email, pass: password },
  });
  g.__rovaSmtpTransport = { key, transporter };
  return transporter;
}

function clearSmtpCache(): void {
  if (g.__rovaSmtpTransport) {
    try {
      g.__rovaSmtpTransport.transporter.close();
    } catch {
      /* ignore */
    }
    delete g.__rovaSmtpTransport;
  }
}

export function formatFromHeader(email: string, name?: string | null): string {
  const cleanName = name?.replace(/[\r\n"<>]/g, "").trim();
  return cleanName ? `"${cleanName}" <${email}>` : email;
}

export async function verifySmtpCredentials(email: string, password: string): Promise<string | null> {
  const cleanPass = password.replace(/\s+/g, "");
  if (!/^[a-zA-Z]{16}$/.test(cleanPass)) {
    return "That doesn't look like a 16-letter Google App Password. Create one at myaccount.google.com/apppasswords (do not use your regular Gmail password).";
  }
  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: { user: email.trim().toLowerCase(), pass: cleanPass },
  });
  try {
    await transporter.verify();
    return null;
  } catch (err) {
    const e = err as { code?: string; responseCode?: number; response?: string; message?: string };
    const msg = `${e.message ?? ""} ${e.response ?? ""}`;
    if (e.code === "EAUTH" || e.responseCode === 535 || /badcredentials|username and password/i.test(msg)) {
      return `Google rejected the App Password for ${email.trim().toLowerCase()}. Make sure the App Password was generated on this exact Gmail account.`;
    }
    return `Could not verify Gmail SMTP (${e.message || "connection error"}).`;
  } finally {
    transporter.close();
  }
}

export async function getActiveSender(): Promise<ActiveSender | null> {
  const provider = await getActiveProvider();
  const name = await getSenderName();
  if (provider === "gmail_oauth") {
    const account = await getActiveAccount();
    if (!account) return null;
    return { provider, email: account.email, name, fromEnv: false };
  }
  const creds = await getSenderCreds(provider);
  if (!creds) return null;
  return { provider, email: creds.email, name, fromEnv: creds.fromEnv };
}

export async function getSenderStatus(): Promise<GmailStatus> {
  const provider = await getActiveProvider();
  const senderName = await getSenderName();
  if (provider === "gmail_oauth") {
    const creds = await getGoogleCreds();
    const account = await getActiveAccount();
    return {
      provider,
      configured: !!creds,
      fromEnv: creds?.fromEnv ?? false,
      connected: !!account,
      email: account?.email ?? null,
      senderName,
    };
  }
  const creds = await getSenderCreds(provider);
  return {
    provider,
    configured: !!creds,
    fromEnv: creds?.fromEnv ?? false,
    connected: !!creds,
    email: creds?.email ?? null,
    senderName,
  };
}

export async function disconnectCurrentSender(): Promise<void> {
  const provider = await getActiveProvider();
  if (provider === "gmail_oauth") {
    await disconnectAccount();
    return;
  }
  clearSmtpCache();
  await clearSenderCreds(provider as ApiSenderProvider);
}

export type SendEmailParams = {
  provider: SendProvider;
  fromEmail: string;
  fromName?: string | null;
  to: string;
  subject: string;
  html: string;
  text: string;
  attachments: StoredAttachment[];
  unsubscribeApiUrl?: string;
  forceOAuthRefresh?: boolean;
};

async function sendViaOAuth(p: SendEmailParams): Promise<string> {
  const { token } = await getValidAccessToken(p.forceOAuthRefresh);
  const raw = buildRawMessage({
    from: formatFromHeader(p.fromEmail, p.fromName),
    to: p.to,
    subject: p.subject,
    html: p.html,
    text: p.text,
    attachments: p.attachments,
    unsubscribeApiUrl: p.unsubscribeApiUrl,
  });
  return sendRawMessage(token, raw);
}

async function sendViaSmtp(p: SendEmailParams): Promise<string> {
  const creds = await getSenderCreds("gmail_smtp");
  if (!creds) {
    throw new GmailError("auth", "Gmail App Password is not set up. Open Settings to configure it.");
  }
  const transporter = getSmtpTransporter(creds.email, creds.secret);
  const headers: Record<string, string> = {};
  if (p.unsubscribeApiUrl) {
    headers["List-Unsubscribe"] = `<${p.unsubscribeApiUrl}>`;
    headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click";
  }
  try {
    const info = await transporter.sendMail({
      from: formatFromHeader(creds.email, p.fromName),
      to: p.to,
      subject: p.subject,
      html: p.html,
      text: p.text,
      headers,
      attachments: p.attachments.map((a) => ({
        filename: a.name,
        content: Buffer.from(a.dataB64, "base64"),
        contentType: a.type,
      })),
    });
    return info.messageId || "sent";
  } catch (err) {
    const e = err as { code?: string; responseCode?: number; response?: string; message?: string };
    const code = e.responseCode ?? 0;
    const msg = `${e.message ?? ""} ${e.response ?? ""}`;
    if (e.code === "EAUTH" || code === 535 || /invalid login|username and password not accepted/i.test(msg)) {
      clearSmtpCache();
      throw new GmailError("auth", "Gmail App Password was rejected. Check your Gmail and 16-digit App Password in Settings.");
    }
    if (/daily|limit exceeded|5\.4\.5/i.test(msg)) {
      throw new GmailError("daily", "Gmail's daily sending limit was reached.");
    }
    if (code === 421 || code === 450 || code === 451 || code === 454 || /try again later|rate|too many/i.test(msg)) {
      throw new GmailError("rate", "Gmail asked us to slow down.");
    }
    if (code >= 550 && code < 560) {
      throw new GmailError("permanent", "Gmail rejected this email address or content.");
    }
    throw new GmailError("network", e.message || "Could not reach Gmail SMTP server.");
  }
}

async function sendViaBrevo(p: SendEmailParams): Promise<string> {
  const creds = await getSenderCreds("brevo");
  if (!creds) {
    throw new GmailError("auth", "Brevo API key is not set up. Open Settings to configure it.");
  }
  const headers: Record<string, string> = {};
  if (p.unsubscribeApiUrl) {
    headers["List-Unsubscribe"] = `<${p.unsubscribeApiUrl}>`;
    headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click";
  }
  const payload: Record<string, unknown> = {
    sender: { email: p.fromEmail || creds.email, ...(p.fromName ? { name: p.fromName } : {}) },
    to: [{ email: p.to }],
    subject: p.subject,
    htmlContent: p.html,
    textContent: p.text,
  };
  if (Object.keys(headers).length > 0) payload.headers = headers;
  if (p.attachments.length > 0) {
    payload.attachment = p.attachments.map((a) => ({ name: a.name, content: a.dataB64 }));
  }

  let res: Response;
  try {
    res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": creds.secret, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new GmailError("network", "Could not reach Brevo API. Check internet connectivity.");
  }
  const json = (await res.json().catch(() => ({}))) as { messageId?: string; message?: string; code?: string };
  if (res.ok) return json.messageId ?? "sent";
  if (res.status === 401 || res.status === 403) {
    throw new GmailError("auth", json.message || "Brevo API key is invalid or unauthorized. Check Settings.");
  }
  if (res.status === 429) {
    if (/daily|quota|limit/i.test(json.message ?? "")) {
      throw new GmailError("daily", "Brevo daily sending quota reached.");
    }
    throw new GmailError("rate", "Brevo rate limit hit — slowing down.");
  }
  if (res.status >= 500) throw new GmailError("network", "Brevo had a temporary server error.");
  throw new GmailError("permanent", json.message || "Brevo rejected this email.");
}

async function sendViaResend(p: SendEmailParams): Promise<string> {
  const creds = await getSenderCreds("resend");
  if (!creds) {
    throw new GmailError("auth", "Resend API key is not set up. Open Settings to configure it.");
  }
  const headers: Record<string, string> = {};
  if (p.unsubscribeApiUrl) {
    headers["List-Unsubscribe"] = `<${p.unsubscribeApiUrl}>`;
    headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click";
  }
  const payload: Record<string, unknown> = {
    from: formatFromHeader(p.fromEmail || creds.email, p.fromName),
    to: [p.to],
    subject: p.subject,
    html: p.html,
    text: p.text,
  };
  if (Object.keys(headers).length > 0) payload.headers = headers;
  if (p.attachments.length > 0) {
    payload.attachments = p.attachments.map((a) => ({ filename: a.name, content: a.dataB64 }));
  }

  let res: Response;
  try {
    res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${creds.secret}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new GmailError("network", "Could not reach Resend API. Check internet connectivity.");
  }
  const json = (await res.json().catch(() => ({}))) as { id?: string; message?: string; name?: string };
  if (res.ok) return json.id ?? "sent";
  if (res.status === 401 || res.status === 403) {
    throw new GmailError("auth", json.message || "Resend API key is invalid or domain is not verified. Check Settings.");
  }
  if (res.status === 429) {
    if (/daily|quota/i.test(json.message ?? "")) {
      throw new GmailError("daily", "Resend daily sending quota reached.");
    }
    throw new GmailError("rate", "Resend rate limit hit — slowing down.");
  }
  if (res.status >= 500) throw new GmailError("network", "Resend had a temporary server error.");
  throw new GmailError("permanent", json.message || "Resend rejected this email.");
}

export async function sendCampaignEmail(p: SendEmailParams): Promise<string> {
  switch (p.provider) {
    case "gmail_oauth":
      return sendViaOAuth(p);
    case "gmail_smtp":
      return sendViaSmtp(p);
    case "brevo":
      return sendViaBrevo(p);
    case "resend":
      return sendViaResend(p);
  }
}
