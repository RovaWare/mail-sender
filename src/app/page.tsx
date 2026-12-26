"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Header from "@/components/Header";
import HistorySection, { ReportModal } from "@/components/History";
import PreviewModal from "@/components/PreviewModal";
import SettingsModal from "@/components/SettingsModal";
import { ProgressPanel, ResultPanel } from "@/components/Sending";
import StepCompose from "@/components/StepCompose";
import StepConnect from "@/components/StepConnect";
import StepRecipients from "@/components/StepRecipients";
import StepSend from "@/components/StepSend";
import { Button, IconCheck, IconSend, Modal, Spinner, Toasts, cx, type Toast } from "@/components/ui";
import { applyMergeTags, cleanRecipientName, formatDuration, readJsonSafe } from "@/lib/emails";
import type {
  CampaignDetail,
  CampaignSummary,
  GmailStatus,
  RecipientInput,
  SettingsData,
  StoredAttachment,
  ToastFn,
} from "@/lib/types";

const MAX_LIST = 2000;

type Phase = "compose" | "sending" | "result";

export default function Page() {
  const [gmail, setGmail] = useState<GmailStatus | null>(null);
  const [settings, setSettings] = useState<SettingsData | null>(null);
  const [history, setHistory] = useState<CampaignSummary[]>([]);
  const [historyRefreshing, setHistoryRefreshing] = useState(false);

  const [recipients, setRecipients] = useState<RecipientInput[]>([]);
  const [invalidEmails, setInvalidEmails] = useState<string[]>([]);
  const [dupCount, setDupCount] = useState(0);
  const [subject, setSubject] = useState("");
  const [html, setHtml] = useState("");
  const [greetingEnabled, setGreetingEnabled] = useState(true);
  const [greetingTouched, setGreetingTouched] = useState(false);
  const [greetingPrefix, setGreetingPrefix] = useState("Hi");
  const [fallbackName, setFallbackName] = useState("there");
  const [attachments, setAttachments] = useState<StoredAttachment[]>([]);
  const [consent, setConsent] = useState(false);
  const [includeUnsub, setIncludeUnsub] = useState(true);
  const [editorKey, setEditorKey] = useState(0);
  const [clientToken, setClientToken] = useState(() => crypto.randomUUID());

  const [phase, setPhase] = useState<Phase>("compose");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [detail, setDetail] = useState<CampaignDetail | null>(null);
  const [starting, setStarting] = useState(false);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [reportId, setReportId] = useState<string | null>(null);

  const [toasts, setToasts] = useState<Toast[]>([]);
  const [ready, setReady] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [fullScreen, setFullScreen] = useState(false);
  const toastId = useRef(0);

  useEffect(() => {
    const onFsChange = () => setFullScreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const toggleFullScreen = useCallback(async () => {
    if (fullScreen) {
      setFullScreen(false);
      if (document.fullscreenElement) {
        await document.exitFullscreen().catch(() => undefined);
      }
      return;
    }
    setFullScreen(true);
    try {
      if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      /* fallback cleanly to full-width workspace */
    }
  }, [fullScreen]);

  const toast = useCallback<ToastFn>((type, message) => {
    const id = ++toastId.current;
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    window.setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 5000);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const refreshGmail = useCallback(async () => {
    try {
      const [statusRes, settingsRes] = await Promise.all([
        fetch("/api/gmail/status"),
        fetch("/api/settings"),
      ]);
      if (statusRes.ok) {
        setGmail((await statusRes.json()) as GmailStatus);
        setStatusError(null);
      } else {
        const errJson = (await statusRes.json().catch(() => ({}))) as { error?: string };
        setStatusError(errJson.error ?? "Database connection failed. Check MONGODB_URI and Atlas Network Access.");
      }
      if (settingsRes.ok) setSettings((await settingsRes.json()) as SettingsData);
    } catch {
      setStatusError("Could not reach the server. Check your connection and try again.");
    }
  }, []);

  const refreshHistory = useCallback(async () => {
    setHistoryRefreshing(true);
    try {
      const res = await fetch("/api/campaigns");
      if (res.ok) {
        const json = (await res.json()) as { campaigns: CampaignSummary[] };
        setHistory(json.campaigns);
        return json.campaigns;
      }
    } catch {
      /* ignore */
    } finally {
      setHistoryRefreshing(false);
    }
    return [];
  }, []);

  /* Initial load: handle OAuth redirect feedback and resume watching a live campaign. */
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const g = params.get("gmail");
    if (g) {
      if (g === "connected") toast("success", "Gmail connected! You're ready to send.");
      else if (g === "cancelled") toast("info", "Gmail connection was cancelled.");
      else toast("error", params.get("reason") ?? "Could not connect Gmail. Please try again.");
      window.history.replaceState(null, "", window.location.pathname);
    }
    void (async () => {
      const [, settingsRes, campaigns] = await Promise.all([
        refreshGmail(),
        fetch("/api/settings").then((r) => (r.ok ? r.json() : null)).catch(() => null),
        refreshHistory(),
      ]);
      if (settingsRes) setSettings(settingsRes as SettingsData);
      const live = campaigns.find((c) => c.status === "sending" || c.status === "queued");
      if (live) {
        setActiveId(live.id);
        setPhase("sending");
        setReady(true);
        return;
      }
      // Restore an unsent draft (e.g. after the Google sign-in round-trip).
      try {
        const rawDraft = sessionStorage.getItem("rova_draft");
        if (rawDraft) {
          const d = JSON.parse(rawDraft) as {
            recipients?: (string | RecipientInput)[]; invalidEmails?: string[]; dupCount?: number;
            subject?: string; html?: string; greetingEnabled?: boolean; greetingPrefix?: string;
            fallbackName?: string; consent?: boolean; includeUnsub?: boolean;
            attachments?: StoredAttachment[];
          };
          const normalizedRecipients: RecipientInput[] = (d.recipients ?? [])
            .map((r) => (typeof r === "string" ? { email: r, name: null } : { email: r.email, name: r.name ?? null }))
            .filter((r) => !!r.email);
          if (normalizedRecipients.length > 0 || d.subject || d.html) {
            setRecipients(normalizedRecipients);
            setInvalidEmails(d.invalidEmails ?? []);
            setDupCount(d.dupCount ?? 0);
            setSubject(d.subject ?? "");
            setHtml(d.html ?? "");
            if (typeof d.greetingEnabled === "boolean") {
              setGreetingEnabled(d.greetingEnabled);
              setGreetingTouched(true);
            }
            if (d.greetingPrefix) setGreetingPrefix(d.greetingPrefix);
            setFallbackName(d.fallbackName ?? "there");
            setConsent(!!d.consent);
            setIncludeUnsub(d.includeUnsub !== false);
            setAttachments(Array.isArray(d.attachments) ? d.attachments : []);
            setEditorKey((k) => k + 1);
            toast("info", "Welcome back — your draft was restored.");
          }
        }
      } catch {
        /* corrupted draft — ignore */
      }
      setReady(true);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* Keep a lightweight draft so the OAuth round-trip never loses work. */
  useEffect(() => {
    if (!ready || phase !== "compose") return;
    try {
      const smallAttachments = attachments.reduce((s, a) => s + a.dataB64.length, 0) < 3_500_000 ? attachments : [];
      sessionStorage.setItem(
        "rova_draft",
        JSON.stringify({ recipients, invalidEmails, dupCount, subject, html, greetingEnabled, greetingPrefix, fallbackName, consent, includeUnsub, attachments: smallAttachments }),
      );
    } catch {
      /* storage full or unavailable — drafts are best-effort */
    }
  }, [ready, phase, recipients, invalidEmails, dupCount, subject, html, greetingEnabled, greetingPrefix, fallbackName, consent, includeUnsub, attachments]);

  /* Live progress polling while sending. */
  useEffect(() => {
    if (phase !== "sending" || !activeId) return;
    let stopped = false;
    const tick = async () => {
      try {
        const res = await fetch(`/api/campaigns/${activeId}`);
        if (!res.ok || stopped) return;
        const d = (await res.json()) as CampaignDetail;
        if (stopped) return;
        setDetail(d);
        if (d.status === "completed" || d.status === "cancelled") {
          setPhase("result");
          void refreshHistory();
          void refreshGmail();
        }
      } catch {
        /* transient network — next tick retries */
      }
    };
    void tick();
    const iv = window.setInterval(tick, 1500);
    return () => {
      stopped = true;
      window.clearInterval(iv);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, activeId]);

  const addRecipients = useCallback(
    (valid: RecipientInput[], invalid: string[]) => {
      const mergedMap = new Map<string, RecipientInput>();
      for (const r of recipients) mergedMap.set(r.email, { ...r });

      let addedCount = 0;
      let updatedNames = 0;
      let dups = 0;
      for (const item of valid) {
        const cleanName = cleanRecipientName(item.name);
        const existing = mergedMap.get(item.email);
        if (!existing) {
          mergedMap.set(item.email, { email: item.email, name: cleanName || null });
          addedCount += 1;
        } else {
          dups += 1;
          if (!existing.name && cleanName) {
            existing.name = cleanName;
            updatedNames += 1;
          }
        }
      }

      let merged = [...mergedMap.values()];
      if (merged.length > MAX_LIST) {
        merged = merged.slice(0, MAX_LIST);
        toast("info", `A campaign can go to at most ${MAX_LIST} people — extra addresses were trimmed.`);
      }
      setRecipients(merged);
      if (!greetingTouched && merged.some((r) => !!cleanRecipientName(r.name))) {
        setGreetingEnabled(true);
      }
      setInvalidEmails((prev) => [...new Set([...prev, ...invalid])]);
      if (dups > 0) setDupCount((c) => c + dups);
      const parts: string[] = [];
      if (addedCount > 0) parts.push(`Added ${addedCount} email${addedCount === 1 ? "" : "s"}`);
      if (updatedNames > 0) parts.push(`filled ${updatedNames} name${updatedNames === 1 ? "" : "s"}`);
      if (dups > 0) parts.push(`${dups} duplicate${dups === 1 ? "" : "s"} skipped`);
      if (invalid.length > 0) parts.push(`${invalid.length} invalid skipped`);
      if (addedCount > 0 || updatedNames > 0) toast("success", parts.join(" · "));
      else if (dups > 0) toast("info", "Those emails are already in your list.");
      else toast("error", "No valid email addresses found — please check them.");
    },
    [recipients, toast, greetingTouched],
  );

  const messageOk =
    html.replace(/<[^>]*>/g, "").replace(/&nbsp;/gi, " ").trim().length > 0 || attachments.length > 0;
  const subjectOk = subject.trim().length > 0;
  const delayMs = settings?.delayMs ?? 2000;

  async function startSend() {
    setStarting(true);
    try {
      const res = await fetch("/api/campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientToken,
          subject,
          html,
          greetingPrefix: greetingEnabled ? greetingPrefix : null,
          fallbackName,
          recipients,
          attachments,
          consent,
          includeUnsubscribe: includeUnsub,
        }),
      });
      const json = await readJsonSafe<{ id?: string }>(res);
      if (!res.ok || !json.id) {
        throw new Error(json.error ?? `Could not start sending (HTTP ${res.status}). Please try again.`);
      }
      try { sessionStorage.removeItem("rova_draft"); } catch { /* ignore */ }
      setConfirmOpen(false);
      setActiveId(json.id);
      setDetail(null);
      setPhase("sending");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      toast("error", e instanceof Error ? e.message : "Could not start sending.");
    } finally {
      setStarting(false);
    }
  }

  const control = useCallback(
    async (action: "pause" | "resume" | "cancel") => {
      if (!activeId) return;
      try {
        const res = await fetch(`/api/campaigns/${activeId}/control`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action }),
        });
        const json = await readJsonSafe(res);
        if (!res.ok) throw new Error(json.error ?? `Action failed (HTTP ${res.status}).`);
        const d = await fetch(`/api/campaigns/${activeId}`).then((r) => (r.ok ? r.json() : null));
        if (d) {
          setDetail(d as CampaignDetail);
          const dd = d as CampaignDetail;
          if (dd.status === "completed" || dd.status === "cancelled") {
            setPhase("result");
            void refreshHistory();
          }
        }
        if (action === "pause") toast("info", "Sending paused. The email in flight will finish first.");
        if (action === "resume") toast("success", "Sending resumed.");
      } catch (e) {
        toast("error", e instanceof Error ? e.message : "Action failed.");
      }
    },
    [activeId, refreshHistory, toast],
  );

  function resetAll() {
    try { sessionStorage.removeItem("rova_draft"); } catch { /* ignore */ }
    setRecipients([]);
    setInvalidEmails([]);
    setDupCount(0);
    setSubject("");
    setHtml("");
    setGreetingEnabled(true);
    setGreetingTouched(false);
    setGreetingPrefix("Hi");
    setFallbackName("there");
    setAttachments([]);
    setConsent(false);
    setIncludeUnsub(true);
    setEditorKey((k) => k + 1);
    setClientToken(crypto.randomUUID());
    setActiveId(null);
    setDetail(null);
    setPhase("compose");
    void refreshHistory();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function resumeFromReport(id: string) {
    setActiveId(id);
    setDetail(null);
    setPhase("sending");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const stepsDone = [!!gmail?.connected, recipients.length > 0, subjectOk && messageOk, phase === "result" && detail?.status === "completed"];
  const stepLabels = ["Connect Sender", "Add Recipients", "Write Email", "Send"];

  return (
    <div className="min-h-screen bg-white">
      <Header
        gmail={gmail}
        onOpenSettings={() => setSettingsOpen(true)}
        fullScreen={fullScreen}
        onToggleFullScreen={() => void toggleFullScreen()}
      />

      <main
        className={cx(
          "mx-auto w-full pb-16 transition-[max-width,padding] duration-200",
          fullScreen ? "max-w-none px-4 sm:px-6 lg:px-10" : "max-w-4xl px-4 sm:px-6",
        )}
      >
        {/* Hero */}
        <div className={cx("text-center", fullScreen ? "pb-6 pt-6 sm:pt-8" : "pb-8 pt-10 sm:pt-14")}>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-3.5 py-1.5 text-xs font-bold text-brand-deep">
            <IconSend className="h-3 w-3" /> Simple bulk email · free &amp; saved in MongoDB
          </span>
          <h1 className="mt-4 font-display text-3xl font-extrabold leading-tight tracking-tight text-ink sm:text-[42px] sm:leading-[1.15]">
            Send Multiple Emails <span className="text-brand">at Once</span>
          </h1>
          <p className="mx-auto mt-3 max-w-xl text-[15px] leading-relaxed text-muted">
            Upload your email list, write your message and send it to everyone in just a few clicks.
          </p>

          {/* Four-step overview */}
          <div className="mt-7 flex flex-wrap items-center justify-center gap-2">
            {stepLabels.map((label, i) => (
              <button
                key={label}
                onClick={() => phase === "compose" && document.getElementById(`step-${i + 1}`)?.scrollIntoView({ behavior: "smooth" })}
                className={cx(
                  "flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition",
                  stepsDone[i]
                    ? "border-success/25 bg-success-soft text-success"
                    : "border-line bg-white text-faint hover:border-brand/30 hover:text-muted",
                )}
              >
                <span
                  className={cx(
                    "flex h-4.5 w-4.5 items-center justify-center rounded-full text-[10px] font-extrabold",
                    stepsDone[i] ? "bg-success text-white" : "bg-brand-soft text-brand-deep",
                  )}
                >
                  {stepsDone[i] ? <IconCheck className="h-2.5 w-2.5" /> : i + 1}
                </span>
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Main flow */}
        {phase === "compose" && (
          <div className={cx(fullScreen ? "space-y-5 lg:grid lg:grid-cols-12 lg:items-start lg:gap-6 lg:space-y-0" : "space-y-5")}>
            <div className={cx(fullScreen ? "space-y-5 lg:col-span-5" : "space-y-5")}>
              <StepConnect
                gmail={gmail}
                statusError={statusError}
                onRefresh={refreshGmail}
                onOpenSetup={() => setSettingsOpen(true)}
                toast={toast}
              />
              <StepRecipients
                recipients={recipients}
                invalidEmails={invalidEmails}
                dupCount={dupCount}
                onAdd={addRecipients}
                onUpdateName={(email, name) => {
                  setRecipients((prev) => prev.map((r) => (r.email === email ? { ...r, name: name || null } : r)));
                  if (!greetingTouched && cleanRecipientName(name)) setGreetingEnabled(true);
                }}
                onRemove={(email) => setRecipients((prev) => prev.filter((r) => r.email !== email))}
                onClear={() => { setRecipients([]); setInvalidEmails([]); setDupCount(0); }}
                toast={toast}
              />
            </div>
            <div className={cx(fullScreen ? "space-y-5 lg:col-span-7" : "space-y-5")}>
              <StepCompose
                subject={subject}
                onSubject={setSubject}
                html={html}
                onHtml={setHtml}
                editorKey={editorKey}
                greetingEnabled={greetingEnabled}
                onGreetingEnabled={(v) => { setGreetingEnabled(v); setGreetingTouched(true); }}
                greetingPrefix={greetingPrefix}
                onGreetingPrefix={setGreetingPrefix}
                fallbackName={fallbackName}
                onFallbackName={setFallbackName}
                sampleRecipient={recipients.find((r) => !!cleanRecipientName(r.name)) ?? recipients[0] ?? null}
                hasNamedRecipients={recipients.some((r) => !!cleanRecipientName(r.name))}
                attachments={attachments}
                onAttachments={setAttachments}
                onPreview={() => setPreviewOpen(true)}
                messageOk={messageOk}
                toast={toast}
              />
              <StepSend
                gmail={gmail}
                recipientCount={recipients.length}
                subjectOk={subjectOk}
                messageOk={messageOk}
                consent={consent}
                onConsent={setConsent}
                includeUnsub={includeUnsub}
                onIncludeUnsub={setIncludeUnsub}
                delayMs={delayMs}
                onSend={() => setConfirmOpen(true)}
              />
            </div>
          </div>
        )}

        {phase === "sending" && (
          <div className="mx-auto max-w-4xl">
            <ProgressPanel detail={detail} delayMs={delayMs} onControl={control} />
          </div>
        )}

        {phase === "result" && detail && (
          <div className="mx-auto max-w-4xl">
            <ResultPanel detail={detail} onReset={resetAll} onViewReport={() => setReportId(detail.id)} />
          </div>
        )}

        {/* History */}
        <div className="mt-8">
          <HistorySection
            items={history}
            refreshing={historyRefreshing}
            onRefresh={() => void refreshHistory()}
            onOpenReport={(id) => setReportId(id)}
          />
        </div>

        {/* Footer */}
        <footer className="mt-10 border-t border-line pt-6 text-center text-xs leading-relaxed text-faint">
          <p>
            © {new Date().getFullYear()}{" "}
            <a href="https://rovaware.com/" target="_blank" rel="noopener noreferrer" className="font-semibold text-muted hover:text-brand-deep">
              Rovaware Technologies
            </a>{" "}
            · Emails are sent individually from your configured sender.
          </p>
          <p className="mt-1">Only email people who agreed to hear from you. Unsubscribes are respected automatically.</p>
        </footer>
      </main>

      {/* Confirmation before sending */}
      <Modal open={confirmOpen} onClose={() => !starting && setConfirmOpen(false)} title="Ready to send?">
        <div className="text-center">
          <p className="font-display text-4xl font-extrabold text-brand">{recipients.length}</p>
          <p className="mt-1 text-sm font-semibold text-muted">recipient{recipients.length === 1 ? "" : "s"} will each get an individual email</p>
        </div>
        <div className="mt-4 space-y-2 rounded-xl bg-soft/70 p-4 text-sm leading-relaxed text-muted">
          <p>
            <span className="font-bold text-ink">Private:</span> every person receives their own copy — nobody sees other recipients.
          </p>
          <p>
            <span className="font-bold text-ink">Safe pace:</span> sent one by one (about {Math.round(60000 / delayMs)}/minute). Estimated time: {formatDuration(recipients.length * delayMs)}.
          </p>
          <p>
            <span className="font-bold text-ink">Subject:</span> “
            {recipients[0] ? applyMergeTags(subject.trim(), recipients[0], { fallbackName }) : subject.trim()}”
          </p>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirmOpen(false)} disabled={starting}>Go Back</Button>
          <Button onClick={() => void startSend()} disabled={starting}>
            {starting ? <Spinner /> : <IconSend className="h-4 w-4" />} Yes, Send Now
          </Button>
        </div>
      </Modal>

      <PreviewModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        subject={subject}
        html={html}
        fromEmail={gmail?.email ?? null}
        sampleRecipient={recipients.find((r) => !!cleanRecipientName(r.name)) ?? recipients[0] ?? null}
        greetingPrefix={greetingEnabled ? greetingPrefix : null}
        fallbackName={fallbackName}
        includeUnsub={includeUnsub}
        attachments={attachments}
      />

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onSaved={(s) => {
          setStatusError(null);
          setSettings(s);
          setGmail({
            provider: s.provider,
            configured: s.configured,
            fromEnv: s.fromEnv,
            connected: s.connected,
            email: s.email,
            senderName: s.senderName,
          });
        }}
        toast={toast}
      />

      <ReportModal id={reportId} onClose={() => setReportId(null)} onResume={resumeFromReport} toast={toast} />

      <Toasts toasts={toasts} dismiss={dismissToast} />
    </div>
  );
}