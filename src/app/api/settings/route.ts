import { NextRequest } from "next/server";
import { serverErrorResponse } from "@/db";
import { isValidEmail } from "@/lib/emails";
import { getSenderStatus, verifySmtpCredentials } from "@/lib/mailer";
import {
  getGoogleCreds,
  getSendSettings,
  getSenderCreds,
  isValidProvider,
  rememberAppOrigin,
  requestOrigin,
  saveGoogleCreds,
  saveSenderCreds,
  setActiveProvider,
  setSenderName,
  setSetting,
  type ApiSenderProvider,
} from "@/lib/settings";
import type { SendProvider, SettingsData } from "@/lib/types";

export const dynamic = "force-dynamic";

async function buildSettings(req: NextRequest): Promise<SettingsData> {
  const [status, oauthCreds, smtpCreds, brevoCreds, resendCreds, sendSettings] = await Promise.all([
    getSenderStatus(),
    getGoogleCreds(),
    getSenderCreds("gmail_smtp"),
    getSenderCreds("brevo"),
    getSenderCreds("resend"),
    getSendSettings(),
  ]);
  return {
    ...status,
    clientId: oauthCreds?.clientId ?? null,
    redirectUri: `${requestOrigin(req)}/api/auth/google/callback`,
    delayMs: sendSettings.delayMs,
    dailyCap: sendSettings.dailyCap,
    smtpEmail: smtpCreds?.email ?? null,
    smtpConfigured: !!smtpCreds,
    brevoEmail: brevoCreds?.email ?? null,
    brevoConfigured: !!brevoCreds,
    resendEmail: resendCreds?.email ?? null,
    resendConfigured: !!resendCreds,
    oauthConfigured: !!oauthCreds,
    oauthFromEnv: oauthCreds?.fromEnv ?? false,
  };
}

async function saveApiSenderInput(
  provider: ApiSenderProvider,
  emailRaw?: string,
  secretRaw?: string,
): Promise<string | null> {
  const current = await getSenderCreds(provider);
  if (current?.fromEnv) return null;
  const email = emailRaw?.trim().toLowerCase() ?? "";
  const secret = secretRaw?.trim() ?? "";
  if (!email && !secret) return null;
  if (email && !isValidEmail(email)) {
    return "Please enter a valid sender email address.";
  }
  if (secret && !email && !current?.email) {
    return "Please enter the sender email address as well.";
  }
  if (email && !secret && !current) {
    return "Please paste the password or API key as well.";
  }
  const finalEmail = email || current!.email;
  const finalSecret = secret || current!.secret;
  if (provider === "gmail_smtp") {
    const verifyErr = await verifySmtpCredentials(finalEmail, finalSecret);
    if (verifyErr) return verifyErr;
  }
  await saveSenderCreds(provider, finalEmail, secret || undefined);
  return null;
}

export async function GET(req: NextRequest) {
  try {
    return Response.json(await buildSettings(req));
  } catch (err) {
    return serverErrorResponse(err, "api/settings GET");
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      provider?: SendProvider;
      senderName?: string;
      smtpEmail?: string;
      smtpPassword?: string;
      brevoEmail?: string;
      brevoApiKey?: string;
      resendEmail?: string;
      resendApiKey?: string;
      googleClientId?: string;
      googleClientSecret?: string;
      delayMs?: number;
      dailyCap?: number;
    };
    await rememberAppOrigin(requestOrigin(req));

    if (body.provider !== undefined) {
      if (!isValidProvider(body.provider)) {
        return Response.json({ error: "Unsupported email provider." }, { status: 400 });
      }
      await setActiveProvider(body.provider);
    }

    if (body.senderName !== undefined) {
      await setSenderName(String(body.senderName));
    }

    const smtpErr = await saveApiSenderInput("gmail_smtp", body.smtpEmail, body.smtpPassword);
    if (smtpErr) return Response.json({ error: smtpErr }, { status: 400 });

    const brevoErr = await saveApiSenderInput("brevo", body.brevoEmail, body.brevoApiKey);
    if (brevoErr) return Response.json({ error: brevoErr }, { status: 400 });

    const resendErr = await saveApiSenderInput("resend", body.resendEmail, body.resendApiKey);
    if (resendErr) return Response.json({ error: resendErr }, { status: 400 });

    const creds = await getGoogleCreds();
    if (!creds?.fromEnv) {
      const id = body.googleClientId?.trim();
      const secret = body.googleClientSecret?.trim();
      if (id && secret) await saveGoogleCreds(id, secret);
      else if (id && !secret && creds) await setSetting("google_client_id", id);
    }

    if (body.delayMs !== undefined) {
      const d = Number(body.delayMs);
      if (!Number.isFinite(d) || d < 1000 || d > 10000) {
        return Response.json({ error: "Sending speed must be between 1 and 10 seconds per email." }, { status: 400 });
      }
      await setSetting("send_delay_ms", String(Math.round(d)));
    }
    if (body.dailyCap !== undefined) {
      const c = Number(body.dailyCap);
      if (!Number.isFinite(c) || c < 50 || c > 2000) {
        return Response.json({ error: "Daily limit must be between 50 and 2000 emails." }, { status: 400 });
      }
      await setSetting("daily_cap", String(Math.round(c)));
    }

    return Response.json(await buildSettings(req));
  } catch (err) {
    return serverErrorResponse(err, "api/settings POST");
  }
}
