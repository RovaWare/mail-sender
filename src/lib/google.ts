import crypto from "node:crypto";
import { getCollections } from "@/db";
import { decryptSecret, encryptSecret } from "./crypto";
import { getEncryptionKey, getGoogleCreds } from "./settings";

export const GOOGLE_SCOPES = "openid email https://www.googleapis.com/auth/gmail.send";

const AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const USERINFO_ENDPOINT = "https://openidconnect.googleapis.com/v1/userinfo";
const GMAIL_SEND_ENDPOINT = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";

export type GmailErrorKind = "auth" | "rate" | "daily" | "permanent" | "network";

export class GmailError extends Error {
  kind: GmailErrorKind;
  constructor(kind: GmailErrorKind, message: string) {
    super(message);
    this.kind = kind;
  }
}

export function buildAuthUrl(clientId: string, redirectUri: string, state: string): string {
  const u = new URL(AUTH_ENDPOINT);
  u.searchParams.set("client_id", clientId);
  u.searchParams.set("redirect_uri", redirectUri);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("scope", GOOGLE_SCOPES);
  u.searchParams.set("access_type", "offline");
  u.searchParams.set("include_granted_scopes", "true");
  u.searchParams.set("prompt", "consent");
  u.searchParams.set("state", state);
  return u.toString();
}

export type TokenResponse = {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  scope?: string;
};

export async function exchangeCode(code: string, redirectUri: string): Promise<TokenResponse> {
  const creds = await getGoogleCreds();
  if (!creds) throw new GmailError("auth", "Google connection is not set up yet.");
  const res = await fetch(TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: creds.clientId,
      client_secret: creds.clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || !json.access_token) {
    throw new GmailError("auth", "Google sign-in failed. Please try connecting again.");
  }
  return json as unknown as TokenResponse;
}

export async function fetchUserEmail(accessToken: string): Promise<string> {
  const res = await fetch(USERINFO_ENDPOINT, { headers: { Authorization: `Bearer ${accessToken}` } });
  const json = (await res.json().catch(() => ({}))) as { email?: string };
  if (!res.ok || !json.email) throw new GmailError("auth", "Could not read your Gmail address from Google.");
  return json.email.toLowerCase();
}

export async function saveAccount(t: TokenResponse & { email: string }): Promise<void> {
  const key = await getEncryptionKey();
  const { gmailAccounts } = await getCollections();
  const existing = await gmailAccounts.findOne({ email: t.email });
  let refreshEnc: string | null = null;
  if (t.refresh_token) refreshEnc = encryptSecret(t.refresh_token, key);
  else if (existing) refreshEnc = existing.refreshTokenEnc;
  if (!refreshEnc) {
    throw new GmailError(
      "auth",
      "Google did not give us lasting access. Remove this app under Google Account → Security → Third-party access, then connect again.",
    );
  }
  const now = new Date();
  const expiresAt = new Date(Date.now() + (t.expires_in ?? 3600) * 1000);
  await gmailAccounts.updateOne(
    { email: t.email },
    {
      $set: {
        email: t.email,
        accessTokenEnc: encryptSecret(t.access_token, key),
        refreshTokenEnc: refreshEnc,
        expiresAt,
        scope: t.scope ?? GOOGLE_SCOPES,
        updatedAt: now,
      },
      $setOnInsert: {
        id: crypto.randomUUID(),
        connectedAt: now,
      },
    },
    { upsert: true },
  );
}

export type ActiveAccount = { id: string; email: string; accessToken: string; expiresAt: Date };

export async function getActiveAccount(): Promise<ActiveAccount | null> {
  const { gmailAccounts } = await getCollections();
  const row = await gmailAccounts.findOne({}, { sort: { updatedAt: -1 } });
  if (!row) return null;
  const key = await getEncryptionKey();
  return {
    id: row.id,
    email: row.email,
    accessToken: decryptSecret(row.accessTokenEnc, key),
    expiresAt: row.expiresAt,
  };
}

/** Returns a valid access token, refreshing it when needed. */
export async function getValidAccessToken(forceRefresh = false): Promise<{ token: string; email: string }> {
  const { gmailAccounts } = await getCollections();
  const row = await gmailAccounts.findOne({}, { sort: { updatedAt: -1 } });
  if (!row) throw new GmailError("auth", "Gmail is not connected. Connect your Gmail account first.");
  const key = await getEncryptionKey();
  if (!forceRefresh && row.expiresAt.getTime() > Date.now() + 60_000) {
    return { token: decryptSecret(row.accessTokenEnc, key), email: row.email };
  }
  const creds = await getGoogleCreds();
  if (!creds) throw new GmailError("auth", "Google connection is not set up yet.");
  const refreshToken = decryptSecret(row.refreshTokenEnc, key);
  const res = await fetch(TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: creds.clientId,
      client_secret: creds.clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || !json.access_token) {
    const err = String(json.error ?? "");
    if (err === "invalid_grant" || err === "invalid_client") {
      await gmailAccounts.deleteOne({ id: row.id });
      throw new GmailError("auth", "Your Gmail connection expired. Please connect Gmail again.");
    }
    throw new GmailError("network", "Could not refresh your Gmail access. Will retry.");
  }
  const accessToken = String(json.access_token);
  const expiresIn = Number(json.expires_in ?? 3600);
  await gmailAccounts.updateOne(
    { id: row.id },
    {
      $set: {
        accessTokenEnc: encryptSecret(accessToken, key),
        expiresAt: new Date(Date.now() + expiresIn * 1000),
        updatedAt: new Date(),
      },
    },
  );
  return { token: accessToken, email: row.email };
}

export async function disconnectAccount(): Promise<void> {
  const { gmailAccounts } = await getCollections();
  const rows = await gmailAccounts.find({}).sort({ updatedAt: -1 }).toArray();
  const key = await getEncryptionKey();
  for (const row of rows) {
    try {
      const token = decryptSecret(row.refreshTokenEnc, key);
      await fetch("https://oauth2.googleapis.com/revoke", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token }),
      });
    } catch {
      // best-effort revocation
    }
    await gmailAccounts.deleteOne({ id: row.id });
  }
}

/** Send one individual email through the Gmail API. */
export async function sendRawMessage(accessToken: string, rawBase64Url: string): Promise<string> {
  let res: Response;
  try {
    res = await fetch(GMAIL_SEND_ENDPOINT, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ raw: rawBase64Url }),
    });
  } catch {
    throw new GmailError("network", "Could not reach Gmail. Check the internet connection.");
  }
  if (res.ok) {
    const json = (await res.json()) as { id?: string };
    return json.id ?? "sent";
  }
  const json = (await res.json().catch(() => ({}))) as {
    error?: { status?: string; message?: string; errors?: { reason?: string }[] };
  };
  const reason = json.error?.errors?.[0]?.reason ?? json.error?.status ?? "";
  const message = json.error?.message ?? "";
  const status = res.status;

  if (status === 401) throw new GmailError("auth", "Gmail access needs to be refreshed.");
  if (status === 403 || status === 429) {
    if (reason === "dailyLimitExceeded" || /daily/i.test(message)) {
      throw new GmailError("daily", "Gmail's daily sending limit was reached.");
    }
    if (reason === "domainPolicy") {
      throw new GmailError("permanent", "Your Google Workspace admin has blocked Gmail access for this app.");
    }
    throw new GmailError("rate", "Gmail is asking us to slow down.");
  }
  if (status >= 500) throw new GmailError("network", "Gmail had a temporary problem.");
  if (/invalid/i.test(reason) || status === 400) {
    throw new GmailError("permanent", "Gmail rejected this email (address or content problem).");
  }
  throw new GmailError("permanent", message || "Gmail could not send this email.");
}