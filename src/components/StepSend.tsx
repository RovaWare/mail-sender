"use client";

import type { GmailStatus } from "@/lib/types";
import { Button, IconCheck, IconInfo, IconSend, StepCard, Tip, cx } from "./ui";

export default function StepSend({
  gmail,
  recipientCount,
  subjectOk,
  messageOk,
  consent,
  onConsent,
  includeUnsub,
  onIncludeUnsub,
  delayMs,
  onSend,
}: {
  gmail: GmailStatus | null;
  recipientCount: number;
  subjectOk: boolean;
  messageOk: boolean;
  consent: boolean;
  onConsent: (v: boolean) => void;
  includeUnsub: boolean;
  onIncludeUnsub: (v: boolean) => void;
  delayMs: number;
  onSend: () => void;
}) {
  const missing: string[] = [];
  if (!gmail?.connected) missing.push("Set up email sender (Step 1)");
  if (recipientCount === 0) missing.push("Add recipients (Step 2)");
  if (!subjectOk) missing.push("Add a subject (Step 3)");
  if (!messageOk) missing.push("Write your message (Step 3)");
  if (!consent) missing.push("Tick the confirmation box below");
  const ready = missing.length === 0;
  const perMinute = Math.round(60000 / delayMs);

  return (
    <StepCard n={4} title="Send Emails" desc="One individual email per person — never CC or BCC.">
      <div className="rounded-xl bg-soft/70 p-4 text-sm">
        <div className="flex flex-wrap gap-x-6 gap-y-1">
          <p className="text-muted">
            From:{" "}
            <span className="font-bold text-ink">
              {gmail?.connected
                ? gmail.senderName
                  ? `${gmail.senderName} <${gmail.email}>`
                  : gmail.email
                : "—"}
            </span>
          </p>
          <p className="text-muted">
            To: <span className="font-bold text-ink">{recipientCount} recipient{recipientCount === 1 ? "" : "s"}</span>
          </p>
        </div>
        <p className="mt-1 text-xs text-faint">Every person gets their own private copy. Nobody sees the other recipients.</p>
      </div>

      <label className="mt-4 flex cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          checked={consent}
          onChange={(e) => onConsent(e.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded accent-brand"
        />
        <span className="text-sm leading-snug text-ink">
          I confirm everyone on this list <span className="font-bold">agreed to receive this email</span>.
        </span>
      </label>

      <div className="mt-4">
        <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-faint">
          Email type
          <Tip label="Gmail uses the Unsubscribe header/footer to sort emails into Promotions. Choose Direct Update for notices/offer letters.">
            <IconInfo className="h-3.5 w-3.5 text-slate-400" />
          </Tip>
        </p>
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => onIncludeUnsub(false)}
            className={cx(
              "rounded-xl border p-3 text-left transition",
              !includeUnsub
                ? "border-brand bg-brand-soft/60"
                : "border-line bg-white hover:border-brand/30 hover:bg-soft/50",
            )}
          >
            <p className={cx("font-display text-xs font-extrabold", !includeUnsub ? "text-brand-deep" : "text-ink")}>
              Direct Update / Notice
            </p>
            <p className="mt-0.5 text-[11px] leading-snug text-faint">
              No Unsubscribe footer — cleaner look for Updates / Primary inbox.
            </p>
          </button>
          <button
            type="button"
            onClick={() => onIncludeUnsub(true)}
            className={cx(
              "rounded-xl border p-3 text-left transition",
              includeUnsub
                ? "border-brand bg-brand-soft/60"
                : "border-line bg-white hover:border-brand/30 hover:bg-soft/50",
            )}
          >
            <p className={cx("font-display text-xs font-extrabold", includeUnsub ? "text-brand-deep" : "text-ink")}>
              Newsletter / Promotion
            </p>
            <p className="mt-0.5 text-[11px] leading-snug text-faint">
              Adds 1-click Unsubscribe link (recommended for marketing lists).
            </p>
          </button>
        </div>
      </div>

      <div className="mt-6">
        <Tip label={ready ? "You'll confirm once more before anything is sent" : "Finish the steps above first"} className="w-full">
          <Button size="xl" className="w-full" disabled={!ready} onClick={onSend}>
            <IconSend className="h-5 w-5" />
            Send Email to All
          </Button>
        </Tip>
        {ready ? (
          <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-xs font-semibold text-success">
            <IconCheck className="h-3.5 w-3.5" /> Everything is ready · sent safely at about {perMinute} emails per minute
          </p>
        ) : (
          <ul className="mt-3 space-y-1">
            {missing.map((m) => (
              <li key={m} className="flex items-center gap-2 text-xs text-faint">
                <span className="h-1.5 w-1.5 rounded-full bg-slate-300" /> {m}
              </li>
            ))}
          </ul>
        )}
      </div>
    </StepCard>
  );
}