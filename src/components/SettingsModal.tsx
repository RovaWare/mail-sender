"use client";

import { useState } from "react";
import { readJsonSafe } from "@/lib/emails";
import type { SendProvider, SettingsData, ToastFn } from "@/lib/types";
import { Button, IconCheck, IconGoogle, IconInfo, IconMail, Modal, Spinner, cx } from "./ui";

const PROVIDERS: { id: SendProvider; title: string; badge: string }[] = [
  { id: "gmail_smtp", title: "Gmail App Password", badge: "Free · Permanent" },
  { id: "brevo", title: "Brevo API Key", badge: "Free 300/day · Cloud" },
  { id: "resend", title: "Resend API Key", badge: "Free 100/day" },
  { id: "gmail_oauth", title: "Google OAuth", badge: "Sign in" },
];

function SettingsForm({
  onClose,
  settings,
  onSaved,
  toast,
}: {
  onClose: () => void;
  settings: SettingsData | null;
  onSaved: (s: SettingsData) => void;
  toast: ToastFn;
}) {
  const [provider, setProvider] = useState<SendProvider>(settings?.provider ?? "gmail_smtp");
  const [senderName, setSenderName] = useState(settings?.senderName ?? "");
  const [pace, setPace] = useState(String(settings?.delayMs ?? 2000));
  const [cap, setCap] = useState(String(settings?.dailyCap ?? 450));

  const [smtpEmail, setSmtpEmail] = useState(settings?.smtpEmail ?? "");
  const [smtpPassword, setSmtpPassword] = useState("");
  const [brevoEmail, setBrevoEmail] = useState(settings?.brevoEmail ?? "");
  const [brevoApiKey, setBrevoApiKey] = useState("");
  const [resendEmail, setResendEmail] = useState(settings?.resendEmail ?? "");
  const [resendApiKey, setResendApiKey] = useState("");
  const [clientId, setClientId] = useState(settings?.oauthFromEnv ? "" : (settings?.clientId ?? ""));
  const [clientSecret, setClientSecret] = useState("");
  const [saving, setSaving] = useState(false);

  const selectedFromEnv =
    settings?.fromEnv && settings.provider === provider;

  async function save() {
    if (provider === "gmail_smtp" && !selectedFromEnv) {
      const email = smtpEmail.trim();
      const pass = smtpPassword.trim();
      if ((email && !pass && !settings?.smtpConfigured) || (!email && pass) || (!email && !settings?.smtpConfigured)) {
        toast("error", "Enter your Gmail address and 16-character App Password.");
        return;
      }
    }
    if (provider === "brevo" && !selectedFromEnv) {
      const email = brevoEmail.trim();
      const key = brevoApiKey.trim();
      if ((email && !key && !settings?.brevoConfigured) || (!email && key) || (!email && !settings?.brevoConfigured)) {
        toast("error", "Enter your verified Brevo sender email and API key.");
        return;
      }
    }
    if (provider === "resend" && !selectedFromEnv) {
      const email = resendEmail.trim();
      const key = resendApiKey.trim();
      if ((email && !key && !settings?.resendConfigured) || (!email && key) || (!email && !settings?.resendConfigured)) {
        toast("error", "Enter your verified Resend sender email and API key.");
        return;
      }
    }
    if (provider === "gmail_oauth" && !settings?.oauthFromEnv) {
      const id = clientId.trim();
      const secret = clientSecret.trim();
      if ((id && !secret && !settings?.oauthConfigured) || (!id && secret)) {
        toast("error", "Paste both the Google Client ID and Client Secret.");
        return;
      }
    }
    const capNum = Number(cap);
    if (!Number.isFinite(capNum) || capNum < 50 || capNum > 2000) {
      toast("error", "Daily limit must be between 50 and 2000.");
      return;
    }

    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        provider,
        senderName: senderName.trim(),
        delayMs: Number(pace),
        dailyCap: capNum,
      };
      if (provider === "gmail_smtp") {
        if (smtpEmail.trim()) payload.smtpEmail = smtpEmail.trim();
        if (smtpPassword.trim()) payload.smtpPassword = smtpPassword.trim();
      } else if (provider === "brevo") {
        if (brevoEmail.trim()) payload.brevoEmail = brevoEmail.trim();
        if (brevoApiKey.trim()) payload.brevoApiKey = brevoApiKey.trim();
      } else if (provider === "resend") {
        if (resendEmail.trim()) payload.resendEmail = resendEmail.trim();
        if (resendApiKey.trim()) payload.resendApiKey = resendApiKey.trim();
      } else if (provider === "gmail_oauth") {
        if (clientId.trim()) payload.googleClientId = clientId.trim();
        if (clientSecret.trim()) payload.googleClientSecret = clientSecret.trim();
      }

      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await readJsonSafe<SettingsData>(res);
      if (!res.ok) {
        throw new Error(json.error ?? `Could not save settings (HTTP ${res.status}). Check MONGODB_URI on Vercel.`);
      }
      onSaved(json as SettingsData);
      toast("success", "Settings saved to MongoDB.");
      onClose();
    } catch (e) {
      toast("error", e instanceof Error ? e.message : "Could not save settings.");
    } finally {
      setSaving(false);
    }
  }

  async function copyRedirect() {
    if (!settings) return;
    try {
      await navigator.clipboard.writeText(settings.redirectUri);
      toast("success", "Redirect URL copied.");
    } catch {
      toast("info", settings.redirectUri);
    }
  }

  const paceOptions = ["3000", "2000", "1000"];

  return (
    <div className="space-y-6">
      <section>
        <h4 className="flex items-center gap-2 font-display text-sm font-extrabold text-ink">
          <IconMail className="h-4 w-4 text-brand-deep" /> Email sending method
        </h4>
        <p className="mt-1 text-xs text-faint">
          Choose any free method below. Credentials are saved encrypted in MongoDB so they work from any device.
        </p>

        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {PROVIDERS.map((p) => {
            const active = provider === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setProvider(p.id)}
                className={cx(
                  "flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition",
                  active
                    ? "border-brand bg-brand-soft/60 text-brand-deep"
                    : "border-line bg-white text-ink hover:border-brand/30 hover:bg-soft/50",
                )}
              >
                <span className="font-display text-xs font-extrabold">{p.title}</span>
                <span
                  className={cx(
                    "rounded-full px-2 py-0.5 text-[10px] font-bold",
                    active ? "bg-brand text-white" : "bg-soft text-faint",
                  )}
                >
                  {p.badge}
                </span>
              </button>
            );
          })}
        </div>

        <label className="mt-4 block text-xs font-bold text-muted" htmlFor="sender-name">
          Sender display name (optional)
        </label>
        <input
          id="sender-name"
          value={senderName}
          onChange={(e) => setSenderName(e.target.value)}
          placeholder="e.g. Rovaware Team"
          className="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
        />

        {provider === "gmail_smtp" && (
          <div className="mt-4 rounded-xl border border-line bg-soft/35 p-4">
            <p className="text-xs font-bold text-ink">Free &amp; Permanent — Gmail App Password (no 7-day expiry)</p>
            <ol className="mt-2 list-decimal space-y-1 pl-4 text-xs leading-relaxed text-faint">
              <li>Make sure <span className="font-semibold text-muted">2-Step Verification</span> is ON in your Google Account.</li>
              <li>
                Open{" "}
                <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-deep underline">
                  myaccount.google.com/apppasswords
                </a>{" "}
                and create a password (e.g. name it &ldquo;Rovaware&rdquo;).
              </li>
              <li>Paste your Gmail address and the 16-character App Password below.</li>
            </ol>
            {selectedFromEnv ? (
              <p className="mt-3 rounded-lg bg-white p-2.5 text-xs text-muted">Configured via environment variables.</p>
            ) : (
              <>
                <label className="mt-3 block text-xs font-bold text-muted" htmlFor="smtp-email">Gmail address</label>
                <input
                  id="smtp-email"
                  type="email"
                  value={smtpEmail}
                  onChange={(e) => setSmtpEmail(e.target.value)}
                  placeholder="you@gmail.com"
                  className="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                />
                <label className="mt-3 block text-xs font-bold text-muted" htmlFor="smtp-pass">16-character App Password</label>
                <input
                  id="smtp-pass"
                  type="password"
                  value={smtpPassword}
                  onChange={(e) => setSmtpPassword(e.target.value)}
                  placeholder={settings?.smtpConfigured ? "Saved — paste a new one to replace" : "xxxx xxxx xxxx xxxx"}
                  autoComplete="off"
                  className="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                />
              </>
            )}
          </div>
        )}

        {provider === "brevo" && (
          <div className="mt-4 rounded-xl border border-line bg-soft/35 p-4">
            <p className="text-xs font-bold text-ink">Free 300 emails/day — Brevo API Key (best for cloud hosting)</p>
            <ol className="mt-2 list-decimal space-y-1 pl-4 text-xs leading-relaxed text-faint">
              <li>
                Create a free account at{" "}
                <a href="https://app.brevo.com/" target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-deep underline">
                  app.brevo.com
                </a>{" "}
                and verify your sender email under <span className="font-semibold text-muted">Senders, Domains &amp; IPs</span>.
              </li>
              <li>Go to <span className="font-semibold text-muted">SMTP &amp; API → API Keys</span> and generate an API key.</li>
              <li>Paste your verified email and API key below.</li>
            </ol>
            {selectedFromEnv ? (
              <p className="mt-3 rounded-lg bg-white p-2.5 text-xs text-muted">Configured via environment variables.</p>
            ) : (
              <>
                <label className="mt-3 block text-xs font-bold text-muted" htmlFor="brevo-email">Verified sender email</label>
                <input
                  id="brevo-email"
                  type="email"
                  value={brevoEmail}
                  onChange={(e) => setBrevoEmail(e.target.value)}
                  placeholder="you@gmail.com or hello@yourdomain.com"
                  className="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                />
                <label className="mt-3 block text-xs font-bold text-muted" htmlFor="brevo-key">Brevo API Key</label>
                <input
                  id="brevo-key"
                  type="password"
                  value={brevoApiKey}
                  onChange={(e) => setBrevoApiKey(e.target.value)}
                  placeholder={settings?.brevoConfigured ? "Saved — paste a new one to replace" : "xkeysib-…"}
                  autoComplete="off"
                  className="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                />
              </>
            )}
          </div>
        )}

        {provider === "resend" && (
          <div className="mt-4 rounded-xl border border-line bg-soft/35 p-4">
            <p className="text-xs font-bold text-ink">Free 100 emails/day — Resend API Key (verified domain)</p>
            <ol className="mt-2 list-decimal space-y-1 pl-4 text-xs leading-relaxed text-faint">
              <li>
                Sign up free at{" "}
                <a href="https://resend.com/" target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-deep underline">
                  resend.com
                </a>{" "}
                and verify your domain under <span className="font-semibold text-muted">Domains</span>.
              </li>
              <li>Create an API key under <span className="font-semibold text-muted">API Keys</span> and paste both fields below.</li>
            </ol>
            {selectedFromEnv ? (
              <p className="mt-3 rounded-lg bg-white p-2.5 text-xs text-muted">Configured via environment variables.</p>
            ) : (
              <>
                <label className="mt-3 block text-xs font-bold text-muted" htmlFor="resend-email">From email (on verified domain)</label>
                <input
                  id="resend-email"
                  type="email"
                  value={resendEmail}
                  onChange={(e) => setResendEmail(e.target.value)}
                  placeholder="hello@yourdomain.com"
                  className="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                />
                <label className="mt-3 block text-xs font-bold text-muted" htmlFor="resend-key">Resend API Key</label>
                <input
                  id="resend-key"
                  type="password"
                  value={resendApiKey}
                  onChange={(e) => setResendApiKey(e.target.value)}
                  placeholder={settings?.resendConfigured ? "Saved — paste a new one to replace" : "re_…"}
                  autoComplete="off"
                  className="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                />
              </>
            )}
          </div>
        )}

        {provider === "gmail_oauth" && (
          <div className="mt-4 rounded-xl border border-line bg-soft/35 p-4">
            <h5 className="flex items-center gap-1.5 text-xs font-bold text-ink">
              <IconGoogle className="h-3.5 w-3.5" /> Google Cloud OAuth
            </h5>
            {settings?.connected && settings.provider === "gmail_oauth" && (
              <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-success">
                <IconCheck className="h-3.5 w-3.5" /> Connected as {settings.email}
              </p>
            )}
            {settings?.oauthFromEnv ? (
              <p className="mt-2 rounded-lg bg-white p-2.5 text-xs text-muted">
                Google OAuth credentials are configured via environment variables.
              </p>
            ) : (
              <>
                <ol className="mt-2 list-decimal space-y-1 pl-4 text-xs leading-relaxed text-faint">
                  <li>
                    Open{" "}
                    <a href="https://console.cloud.google.com/" target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-deep underline">
                      Google Cloud Console
                    </a>{" "}
                    and enable the <span className="font-semibold text-muted">Gmail API</span>.
                  </li>
                  <li>Create an <span className="font-semibold text-muted">OAuth client ID → Web application</span> with the redirect URL below.</li>
                </ol>
                <label className="mt-3 block text-xs font-bold text-muted">Authorized redirect URL</label>
                <div className="mt-1 flex gap-2">
                  <input
                    readOnly
                    value={settings?.redirectUri ?? ""}
                    onFocus={(e) => e.target.select()}
                    className="w-full flex-1 truncate rounded-xl border border-line bg-white px-3 py-2 text-xs text-muted focus:outline-none"
                  />
                  <Button variant="outline" size="sm" onClick={() => void copyRedirect()} className="shrink-0">Copy</Button>
                </div>
                <label className="mt-3 block text-xs font-bold text-muted" htmlFor="gcid">Google Client ID</label>
                <input
                  id="gcid"
                  value={clientId}
                  onChange={(e) => setClientId(e.target.value)}
                  placeholder="1234567890-abc….apps.googleusercontent.com"
                  className="mt-1 w-full rounded-xl border border-line bg-white px-3 py-2 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                />
                <label className="mt-3 block text-xs font-bold text-muted" htmlFor="gsec">Google Client Secret</label>
                <input
                  id="gsec"
                  type="password"
                  value={clientSecret}
                  onChange={(e) => setClientSecret(e.target.value)}
                  placeholder={settings?.oauthConfigured ? "Saved — paste a new one to replace" : "GOCSPX-…"}
                  autoComplete="off"
                  className="mt-1 w-full rounded-xl border border-line bg-white px-3 py-2 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                />
              </>
            )}
          </div>
        )}

        <p className="mt-2.5 flex items-start gap-1.5 text-xs text-faint">
          <IconInfo className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          All passwords, API keys, and tokens are encrypted on the server and stored safely in MongoDB Atlas.
        </p>
      </section>

      <section className="border-t border-line pt-5">
        <h4 className="font-display text-sm font-extrabold text-ink">Sending speed</h4>
        <p className="mt-1 text-xs text-faint">Slower is safer for your sender reputation. You can pause anytime.</p>
        <select
          value={paceOptions.includes(pace) ? pace : "custom"}
          onChange={(e) => { if (e.target.value !== "custom") setPace(e.target.value); }}
          className="mt-2 w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
        >
          <option value="3000">Careful — 1 email every 3 seconds</option>
          <option value="2000">Normal — 1 email every 2 seconds (recommended)</option>
          <option value="1000">Fast — 1 email every second</option>
          {!paceOptions.includes(pace) && <option value="custom">Custom ({Number(pace) / 1000}s per email)</option>}
        </select>

        <label className="mt-4 block text-xs font-bold text-muted" htmlFor="dailycap">Daily safety limit (emails per 24 hours)</label>
        <input
          id="dailycap"
          type="number"
          min={50}
          max={2000}
          value={cap}
          onChange={(e) => setCap(e.target.value)}
          className="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
        />
        <p className="mt-2 text-xs leading-relaxed text-faint">
          Free Gmail allows ~500/day, Brevo free plan 300/day, Resend free plan 100/day. Sending pauses automatically at this cap.
        </p>
      </section>

      <div className="flex justify-end gap-2 border-t border-line pt-5">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button onClick={() => void save()} disabled={saving}>
          {saving ? <Spinner /> : <IconCheck className="h-4 w-4" />} Save Settings
        </Button>
      </div>
    </div>
  );
}

export default function SettingsModal({
  open,
  onClose,
  settings,
  onSaved,
  toast,
}: {
  open: boolean;
  onClose: () => void;
  settings: SettingsData | null;
  onSaved: (s: SettingsData) => void;
  toast: ToastFn;
}) {
  return (
    <Modal open={open} onClose={onClose} title="Settings" wide>
      {open && (
        <SettingsForm
          key={`${settings?.provider ?? "init"}-${settings?.email ?? "none"}`}
          onClose={onClose}
          settings={settings}
          onSaved={onSaved}
          toast={toast}
        />
      )}
    </Modal>
  );
}
