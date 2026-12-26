"use client";

import { useState } from "react";
import { formatDuration } from "@/lib/emails";
import type { CampaignDetail } from "@/lib/types";
import { Button, IconCheck, IconClock, IconDownload, IconInfo, IconPause, IconPlay, IconSend, IconStop, IconX, Modal, Spinner, cx } from "./ui";

function Stat({ label, value, tone }: { label: string; value: number; tone: "ink" | "success" | "danger" | "faint" }) {
  const tones = { ink: "text-ink", success: "text-success", danger: "text-danger", faint: "text-faint" };
  return (
    <div className="rounded-xl border border-line bg-white p-4 text-center">
      <p className={cx("font-display text-3xl font-extrabold tabular-nums", tones[tone])}>{value}</p>
      <p className="mt-1 text-xs font-semibold uppercase tracking-wide text-faint">{label}</p>
    </div>
  );
}

export function ProgressPanel({
  detail,
  delayMs,
  onControl,
}: {
  detail: CampaignDetail | null;
  delayMs: number;
  onControl: (action: "pause" | "resume" | "cancel") => Promise<void>;
}) {
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  async function act(action: "pause" | "resume" | "cancel") {
    setBusy(action);
    try { await onControl(action); } finally { setBusy(null); setConfirmCancel(false); }
  }

  if (!detail) {
    return (
      <section className="rounded-2xl border border-line bg-white p-10 text-center shadow-card animate-rise">
        <Spinner className="mx-auto h-6 w-6 text-brand" />
        <p className="mt-3 text-sm font-semibold text-muted">Preparing your campaign…</p>
      </section>
    );
  }

  const done = detail.sent + detail.failed;
  const pct = detail.total === 0 ? 0 : Math.round((done / detail.total) * 100);
  const paused = detail.status === "paused";

  return (
    <section className="rounded-2xl border border-line bg-white p-6 shadow-card animate-rise sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-xl font-extrabold text-ink">
          {paused ? "Sending paused" : "Sending your emails…"}
        </h2>
        <span
          className={cx(
            "inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-bold",
            paused ? "bg-warn-soft text-warn" : "bg-brand-soft text-brand-deep",
          )}
        >
          <span className={cx("h-2 w-2 rounded-full", paused ? "bg-warn" : "animate-pulse bg-brand")} />
          {paused ? "Paused" : "Sending"}
        </span>
      </div>
      <p className="mt-1 truncate text-sm text-faint">“{detail.subject}” · from {detail.fromEmail}</p>

      <div className="mt-6">
        <div className="flex items-center justify-between text-xs font-semibold text-faint">
          <span>{done} of {detail.total} processed</span>
          <span>{pct}%</span>
        </div>
        <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-soft">
          <div
            className={cx("h-full rounded-full transition-all duration-500", paused ? "bg-warn" : "bg-brand")}
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Total Emails" value={detail.total} tone="ink" />
        <Stat label="Submitted" value={detail.sent} tone="success" />
        <Stat label="Failed" value={detail.failed} tone="danger" />
        <Stat label="Remaining" value={detail.remaining} tone="faint" />
      </div>

      {!paused && detail.remaining > 0 && (
        <p className="mt-4 flex items-center justify-center gap-1.5 text-xs font-semibold text-faint">
          <IconClock className="h-3.5 w-3.5" /> About {formatDuration(detail.remaining * delayMs)} left · sent one by one to respect Gmail limits
        </p>
      )}

      {detail.statusNote && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-warn/20 bg-warn-soft p-3.5 text-sm text-warn">
          <IconInfo className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{detail.statusNote}</span>
        </div>
      )}

      <div className="mt-6 flex flex-wrap justify-center gap-2">
        {paused ? (
          <Button onClick={() => void act("resume")} disabled={busy !== null}>
            {busy === "resume" ? <Spinner /> : <IconPlay className="h-4 w-4" />} Resume
          </Button>
        ) : (
          <Button variant="outline" onClick={() => void act("pause")} disabled={busy !== null}>
            {busy === "pause" ? <Spinner /> : <IconPause className="h-4 w-4" />} Pause
          </Button>
        )}
        <Button variant="danger" onClick={() => setConfirmCancel(true)} disabled={busy !== null}>
          <IconStop className="h-4 w-4" /> Cancel
        </Button>
      </div>
      <p className="mt-4 text-center text-xs text-faint">
        Sending happens on the server — it continues safely even if this page hiccups.
      </p>

      <Modal open={confirmCancel} onClose={() => setConfirmCancel(false)} title="Stop this campaign?">
        <p className="text-sm leading-relaxed text-muted">
          Emails already submitted stay sent. The remaining{" "}
          <span className="font-bold text-ink">{detail.remaining}</span> email{detail.remaining === 1 ? "" : "s"} will
          not be sent. You can download a report afterwards.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirmCancel(false)}>Keep Sending</Button>
          <Button variant="danger" onClick={() => void act("cancel")} disabled={busy !== null}>
            {busy === "cancel" ? <Spinner /> : <IconStop className="h-4 w-4" />} Yes, Stop
          </Button>
        </div>
      </Modal>
    </section>
  );
}

export function ResultPanel({
  detail,
  onReset,
  onViewReport,
}: {
  detail: CampaignDetail;
  onReset: () => void;
  onViewReport: () => void;
}) {
  const completed = detail.status === "completed";
  return (
    <section className="rounded-2xl border border-line bg-white p-6 text-center shadow-card animate-rise sm:p-10">
      <span
        className={cx(
          "mx-auto flex h-16 w-16 items-center justify-center rounded-full",
          completed ? "bg-success-soft text-success" : "bg-warn-soft text-warn",
        )}
      >
        {completed ? <IconCheck className="h-8 w-8" /> : <IconX className="h-8 w-8" />}
      </span>
      <h2 className="mt-5 font-display text-2xl font-extrabold text-ink sm:text-3xl">
        {completed ? "Your Email Campaign is Completed!" : "Campaign stopped"}
      </h2>
      <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">
        {completed
          ? "Every email was processed. Here's your simple summary."
          : `You stopped this campaign. ${detail.remaining} email${detail.remaining === 1 ? " was" : "s were"} not sent.`}
      </p>

      <div className="mx-auto mt-7 grid max-w-lg grid-cols-1 gap-3 sm:grid-cols-3">
        <Stat label="Total Recipients" value={detail.total} tone="ink" />
        <Stat label="Successfully Submitted" value={detail.sent} tone="success" />
        <Stat label="Failed" value={detail.failed} tone="danger" />
      </div>

      {detail.failed > 0 && (
        <p className="mt-4 text-xs text-faint">Some emails failed — open the report to see exactly which ones and why.</p>
      )}

      <div className="mt-7 flex flex-col justify-center gap-2 sm:flex-row">
        <a
          href={`/api/campaigns/${detail.id}/report`}
          download
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-line bg-white px-5 py-3 font-display text-sm font-bold text-ink transition hover:border-brand/40 hover:bg-brand-soft/50"
        >
          <IconDownload className="h-4 w-4" /> Download Report
        </a>
        <Button size="lg" onClick={onReset}>
          <IconSend className="h-4 w-4" /> Send Another Email
        </Button>
      </div>
      <button onClick={onViewReport} className="mt-4 text-xs font-semibold text-brand-deep transition hover:underline">
        View detailed report
      </button>
    </section>
  );
}