import crypto from "node:crypto";
import { getCollections } from "@/db";
import type { SendProvider } from "./types";
import { decryptSecret, encryptSecret } from "./crypto";

export const DEFAULT_DELAY_MS = 2000;
export const DEFAULT_DAILY_CAP = 450;

export type ApiSenderProvider = "gmail_smtp" | "brevo" | "resend";

const VALID_PROVIDERS: ReadonlySet<string> = new Set<SendProvider>([
  "gmail_smtp",
  "brevo",
  "resend",
  "gmail_oauth",
]);

const PROVIDER_KEYS: Record<
  ApiSenderProvider,
  { emailKey: string; secretKey: string; envEmail: string; envSecret: string }
> = {
  gmail_smtp: {
    emailKey: "smtp_email",
    secretKey: "smtp_pass_enc",
    envEmail: "SMTP_EMAIL",
    envSecret: "SMTP_APP_PASSWORD",
  },
  brevo: {
    emailKey: "brevo_email",
    secretKey: "brevo_key_enc",
    envEmail: "SENDER_EMAIL",
    envSecret: "BREVO_API_KEY",
  },
  resend: {
    emailKey: "resend_email",
    secretKey: "resend_key_enc",
    envEmail: "SENDER_EMAIL",
    envSecret: "RESEND_API_KEY",
  },
};

export function isValidProvider(value: unknown): value is SendProvider {
  return typeof value === "string" && VALID_PROVIDERS.has(value);
}

export async function getSetting(key: string): Promise<string | null> {
  const { appSettings } = await getCollections();
  const doc = await appSettings.findOne({ key });
  return doc?.value ?? null;
}

export async function setSetting(key: string, value: string): Promise<void> {
  const { appSettings } = await getCollections();
  await appSettings.updateOne(
    { key },
    { $set: { value, updatedAt: new Date() }, $setOnInsert: { key } },
    { upsert: true },
  );
}

export async function deleteSettings(keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  const { appSettings } = await getCollections();
  await appSettings.deleteMany({ key: { $in: keys } });
}

/** Server-only encryption key: env override, otherwise generated once and kept in the DB. */
export async function getEncryptionKey(): Promise<string> {
  const envKey = process.env.APP_ENCRYPTION_KEY;
  if (envKey && /^[0-9a-fA-F]{64}$/.test(envKey)) return envKey.toLowerCase();
  const candidate = crypto.randomBytes(32).toString("hex");
  const { appSettings } = await getCollections();
  const doc = await appSettings.findOneAndUpdate(
    { key: "enc_key" },
    { $setOnInsert: { key: "enc_key", value: candidate, updatedAt: new Date() } },
    { upsert: true, returnDocument: "after" },
  );
  if (!doc?.value) throw new Error("Could not initialise encryption key");
  return doc.value;
}

export type GoogleCreds = { clientId: string; clientSecret: string; fromEnv: boolean };

/** Google OAuth credentials: environment variables win; otherwise server-stored settings. */
export async function getGoogleCreds(): Promise<GoogleCreds | null> {
  const envId = process.env.GOOGLE_CLIENT_ID;
  const envSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (envId && envSecret) return { clientId: envId, clientSecret: envSecret, fromEnv: true };
  const dbId = await getSetting("google_client_id");
  const dbSecretEnc = await getSetting("google_client_secret_enc");
  if (dbId && dbSecretEnc) {
    try {
      const key = await getEncryptionKey();
      return { clientId: dbId, clientSecret: decryptSecret(dbSecretEnc, key), fromEnv: false };
    } catch {
      return null;
    }
  }
  return null;
}

export async function saveGoogleCreds(clientId: string, clientSecret: string): Promise<void> {
  const key = await getEncryptionKey();
  await setSetting("google_client_id", clientId.trim());
  await setSetting("google_client_secret_enc", encryptSecret(clientSecret.trim(), key));
}

export type SenderCreds = { email: string; secret: string; fromEnv: boolean };

export async function getSenderCreds(provider: ApiSenderProvider): Promise<SenderCreds | null> {
  const spec = PROVIDER_KEYS[provider];
  const envEmail = process.env[spec.envEmail]?.trim();
  const envSecret = process.env[spec.envSecret]?.trim();
  if (envEmail && envSecret) {
    return {
      email: envEmail.toLowerCase(),
      secret: provider === "gmail_smtp" ? envSecret.replace(/\s+/g, "") : envSecret,
      fromEnv: true,
    };
  }
  const dbEmail = await getSetting(spec.emailKey);
  const dbSecretEnc = await getSetting(spec.secretKey);
  if (dbEmail && dbSecretEnc) {
    try {
      const key = await getEncryptionKey();
      const secret = decryptSecret(dbSecretEnc, key);
      return {
        email: dbEmail.toLowerCase(),
        secret: provider === "gmail_smtp" ? secret.replace(/\s+/g, "") : secret,
        fromEnv: false,
      };
    } catch {
      return null;
    }
  }
  return null;
}

export async function saveSenderCreds(
  provider: ApiSenderProvider,
  email: string,
  secret?: string,
): Promise<void> {
  const spec = PROVIDER_KEYS[provider];
  const normalizedEmail = email.trim().toLowerCase();
  await setSetting(spec.emailKey, normalizedEmail);
  const cleanSecret =
    provider === "gmail_smtp" ? secret?.replace(/\s+/g, "") : secret?.trim();
  if (cleanSecret) {
    const key = await getEncryptionKey();
    await setSetting(spec.secretKey, encryptSecret(cleanSecret, key));
  }
}

export async function clearSenderCreds(provider: ApiSenderProvider): Promise<void> {
  const spec = PROVIDER_KEYS[provider];
  await deleteSettings([spec.emailKey, spec.secretKey]);
}

export async function getSenderName(): Promise<string | null> {
  const envName = process.env.SENDER_NAME?.trim();
  if (envName) return envName;
  const dbName = await getSetting("sender_name");
  return dbName?.trim() || null;
}

export async function setSenderName(name: string): Promise<void> {
  const clean = name.replace(/[\r\n"]/g, "").trim().slice(0, 120);
  if (clean) await setSetting("sender_name", clean);
  else await deleteSettings(["sender_name"]);
}

export async function getActiveProvider(): Promise<SendProvider> {
  const envProvider = process.env.SEND_PROVIDER?.trim();
  if (isValidProvider(envProvider)) return envProvider;

  const dbProvider = await getSetting("send_provider");
  if (isValidProvider(dbProvider)) return dbProvider;

  if (process.env.SMTP_EMAIL && process.env.SMTP_APP_PASSWORD) return "gmail_smtp";
  if (process.env.BREVO_API_KEY && process.env.SENDER_EMAIL) return "brevo";
  if (process.env.RESEND_API_KEY && process.env.SENDER_EMAIL) return "resend";
  if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) return "gmail_oauth";

  const { gmailAccounts } = await getCollections();
  const hasOAuth = await gmailAccounts.findOne({}, { projection: { id: 1 } });
  if (hasOAuth) return "gmail_oauth";

  return "gmail_smtp";
}

export async function setActiveProvider(provider: SendProvider): Promise<void> {
  await setSetting("send_provider", provider);
}

export async function getSendSettings(): Promise<{ delayMs: number; dailyCap: number }> {
  const delayRaw = Number(await getSetting("send_delay_ms"));
  const capRaw = Number(await getSetting("daily_cap"));
  const delayMs = Number.isFinite(delayRaw) && delayRaw >= 1000 && delayRaw <= 10000 ? delayRaw : DEFAULT_DELAY_MS;
  const dailyCap = Number.isFinite(capRaw) && capRaw >= 50 && capRaw <= 2000 ? capRaw : DEFAULT_DAILY_CAP;
  return { delayMs, dailyCap };
}

/** Public origin of this app (used for OAuth redirects and unsubscribe links). */
export function requestOrigin(req: Request): string {
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  const proto = req.headers.get("x-forwarded-proto") ?? "http";
  if (host) return `${proto}://${host}`;
  return new URL(req.url).origin;
}

export async function getAppOrigin(): Promise<string> {
  return process.env.APP_URL || (await getSetting("app_origin")) || "http://localhost:3000";
}

export async function rememberAppOrigin(origin: string): Promise<void> {
  await setSetting("app_origin", origin);
}
