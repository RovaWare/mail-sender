"use client";

import { useEffect, useState } from "react";
import { readJsonSafe } from "@/lib/emails";
import type { CampaignDetail, CampaignSummary, ToastFn } from "@/lib/types";
import { Button, IconCheck, IconDownload, IconHistory, IconInfo, IconPlay, IconRefresh, IconX, Modal, Spinner, cx } from "./ui";

export function StatusChip({ status }: { status: CampaignSummary["status"] }) {
  const map: Record<CampaignSummary["status"], { label: string; cls: string; pulse?: boolean }> = {
    queued: { label: "Starting", cls: "bg-brand-soft text-brand-deep", pulse: true },
    sending: { label: "Sending", cls: "bg-brand-soft text-brand-deep", pulse: true },
    paused: { label: "Paused", cls: "bg-warn-soft text-warn" },
    completed: { label: "Completed", cls: "bg-success-soft text-success" },
    cancelled: { label: "Stopped", cls: "bg-soft text-faint" },
  };
  const m = map[status];
  return (
    <span className={cx("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold", m.cls)}>
      {m.pulse && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-brand" />}
      {m.label}
    </span>
  );
}

function fmtDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" }) +
    ", " + d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

export default function HistorySection({
  items,
  refreshing,
  onRefresh,
  onOpenReport,
}: {
  items: CampaignSummary[];
  refreshing: boolean;
  onRefresh: () => void;
  onOpenReport: (id: string) => void;
}) {
  return (
    <section className="rounded-2xl border border-line bg-white p-6 shadow-card animate-rise sm:p-8">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 font-display text-lg font-extrabold text-ink">
          <IconHistory className="h-4.5 w-4.5 text-brand-deep" /> History
        </h2>
        <button
          onClick={onRefresh}
          aria-label="Refresh history"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-faint transition hover:bg-soft hover:text-ink"
        >
          <IconRefresh className={cx("h-4 w-4", refreshing && "animate-spin")} />
        </button>
      </div>

      {items.length === 0 ? (
        <p className="mt-5 rounded-xl bg-soft/70 px-4 py-6 text-center text-sm text-faint">
          No campaigns yet. Your sent campaigns will appear here.
        </p>
      ) : (
        <div className="mt-4 overflow-x-auto thin-scroll">
          <table className="w-full min-w-[540px] text-left text-sm">
            <thead>
              <tr className="border-b border-line text-[11px] uppercase tracking-wide text-faint">
                <th className="py-2.5 pr-3 font-bold">Date</th>
                <th className="py-2.5 pr-3 font-bold">Email Subject</th>
                <th className="py-2.5 pr-3 text-right font-bold">Recipients</th>
                <th className="py-2.5 pr-3 text-right font-bold">Sent</th>
                <th className="py-2.5 pr-3 text-right font-bold">Failed</th>
                <th className="py-2.5 pr-3 font-bold">Status</th>
                <th className="py-2.5 font-bold" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {items.map((c) => (
                <tr key={c.id} className="transition hover:bg-soft/50">
                  <td className="whitespace-nowrap py-3 pr-3 text-xs text-faint">{fmtDate(c.createdAt)}</td>
                  <td className="max-w-[180px] truncate py-3 pr-3 font-semibold text-ink">{c.subject}</td>
                  <td className="py-3 pr-3 text-right tabular-nums text-muted">{c.total}</td>
                  <td className="py-3 pr-3 text-right font-bold tabular-nums text-success">{c.sent}</td>
                  <td className={cx("py-3 pr-3 text-right font-bold tabular-nums", c.failed > 0 ? "text-danger" : "text-slate-300")}>{c.failed}</td>
                  <td className="py-3 pr-3"><StatusChip status={c.status} /></td>
                  <td className="py-3 text-right">
                    <button onClick={() => onOpenReport(c.id)} className="text-xs font-bold text-brand-deep transition hover:underline">
                      Report
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function ReportContent({
  id,
  onClose,
  onResume,
  toast,
}: {
  id: string;
  onClose: () => void;
  onResume: (id: string) => void;
  toast: ToastFn;
}) {
  const [detail, setDetail] = useState<CampaignDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [resuming, setResuming] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/campaigns/${id}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("not found"))))
      .then((d: CampaignDetail) => { if (!cancelled) setDetail(d); })
      .catch(() => { if (!cancelled) toast("error", "Could not load this report."); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function resume() {
    setResuming(true);
    try {
      const res = await fetch(`/api/campaigns/${id}/control`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "resume" }),
      });
      const json = await readJsonSafe(res);
      if (!res.ok) throw new Error(json.error ?? `Could not resume (HTTP ${res.status}).`);
      onResume(id);
      onClose();
    } catch (e) {
      toast("error", e instanceof Error ? e.message : "Could not resume.");
    } finally {
      setResuming(false);
    }
  }

  return loading || !detail ? (
    <div className="flex items-center justify-center gap-2 py-10 text-sm text-faint">
      <Spinner /> Loading report…
    </div>
  ) : (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-display text-base font-extrabold text-ink">{detail.subject}</p>
          <p className="mt-0.5 text-xs text-faint">{fmtDate(detail.createdAt)} · from {detail.fromEmail}</p>
        </div>
        <StatusChip status={detail.status} />
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          { label: "Recipients", value: detail.total, cls: "text-ink" },
          { label: "Sent", value: detail.sent, cls: "text-success" },
          { label: "Failed", value: detail.failed, cls: "text-danger" },
          { label: "Remaining", value: detail.remaining, cls: "text-faint" },
        ].map((s) => (
          <div key={s.label} className="rounded-xl bg-soft/70 p-3 text-center">
            <p className={cx("font-display text-xl font-extrabold tabular-nums", s.cls)}>{s.value}</p>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-faint">{s.label}</p>
          </div>
        ))}
      </div>

      {detail.statusNote && (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-warn/20 bg-warn-soft p-3 text-xs text-warn">
          <IconInfo className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {detail.statusNote}
        </div>
      )}

      <ul className="mt-4 max-h-72 divide-y divide-line overflow-y-auto thin-scroll rounded-xl border border-line">
        {detail.recipients.map((r, i) => (
          <li key={`${r.email}-${i}`} className="flex items-start gap-3 px-4 py-2.5">
            <span
              className={cx(
                "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full",
                r.status === "sent" && "bg-success-soft text-success",
                r.status === "failed" && "bg-danger-soft text-danger",
                r.status === "pending" && "bg-soft text-slate-400",
              )}
            >
              {r.status === "sent" ? <IconCheck className="h-3 w-3" /> : r.status === "failed" ? <IconX className="h-3 w-3" /> : <span className="h-1.5 w-1.5 rounded-full bg-slate-300" />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm text-ink">
                {r.name ? (
                  <>
                    <span className="font-semibold">{r.name}</span>{" "}
                    <span className="text-xs text-faint">&lt;{r.email}&gt;</span>
                  </>
                ) : (
                  r.email
                )}
              </p>
              {r.error && <p className="text-xs leading-snug text-danger/80">{r.error}</p>}
            </div>
            <span className="shrink-0 text-[11px] font-semibold text-faint">
              {r.status === "sent" ? "Sent" : r.status === "failed" ? "Failed" : detail.status === "cancelled" ? "Not sent" : "Pending"}
            </span>
          </li>
        ))}
      </ul>

      <div className="mt-5 flex flex-wrap justify-end gap-2">
        {detail.status === "paused" && (
          <Button onClick={() => void resume()} disabled={resuming}>
            {resuming ? <Spinner /> : <IconPlay className="h-4 w-4" />} Resume Sending
          </Button>
        )}
        <a
          href={`/api/campaigns/${detail.id}/report`}
          download
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-line bg-white px-4 py-2.5 font-display text-sm font-bold text-ink transition hover:border-brand/40 hover:bg-brand-soft/50"
        >
          <IconDownload className="h-4 w-4" /> Download CSV
        </a>
      </div>
    </div>
  );
}

export function ReportModal({
  id,
  onClose,
  onResume,
  toast,
}: {
  id: string | null;
  onClose: () => void;
  onResume: (id: string) => void;
  toast: ToastFn;
}) {
  return (
    <Modal open={!!id} onClose={onClose} title="Campaign Report" wide>
      {id && <ReportContent key={id} id={id} onClose={onClose} onResume={onResume} toast={toast} />}
    </Modal>
  );
}