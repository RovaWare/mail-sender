"use client";

import { useState } from "react";
import { readJsonSafe } from "@/lib/emails";
import type { GmailStatus, SendProvider, ToastFn } from "@/lib/types";
import { Button, IconAlert, IconCheck, IconGear, IconGoogle, IconInfo, IconRefresh, Modal, Spinner, StepCard, Tip } from "./ui";

const PROVIDER_LABELS: Record<SendProvider, string> = {
  gmail_smtp: "Gmail App Password",
  brevo: "Brevo API Key",
  resend: "Resend API Key",
  gmail_oauth: "Gmail OAuth",
};

export default function StepConnect({
  gmail,
  statusError,
  onRefresh,
  onOpenSetup,
  toast,
}: {
  gmail: GmailStatus | null;
  statusError?: string | null;
  onRefresh: () => Promise<void>;
  onOpenSetup: () => void;
  toast: ToastFn;
}) {
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);

  function connectOAuth() {
    if (!gmail?.configured) {
      onOpenSetup();
      toast("info", "Choose Gmail App Password, Brevo API Key, or Google OAuth in Settings.");
      return;
    }
    window.location.assign("/api/auth/google");
  }

  async function disconnect() {
    setDisconnecting(true);
    try {
      const res = await fetch("/api/gmail/disconnect", { method: "POST" });
      const json = await readJsonSafe(res);
      if (!res.ok) throw new Error(json.error ?? `Could not disconnect (HTTP ${res.status}).`);
      await onRefresh();
      setConfirmDisconnect(false);
      toast("success", "Sender disconnected.");
    } catch (e) {
      toast("error", e instanceof Error ? e.message : "Could not disconnect. Please try again.");
    } finally {
      setDisconnecting(false);
    }
  }

  const provider = gmail?.provider ?? "gmail_smtp";

  return (
    <StepCard
      n={1}
      title="Connect Email Sender"
      desc="Free and saved permanently in MongoDB — works across any system."
      done={!!gmail?.connected}
    >
      {gmail === null ? (
        statusError ? (
          <div className="flex flex-col gap-3 rounded-xl border border-danger/25 bg-danger-soft p-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex items-start gap-2 text-sm font-medium text-danger">
              <IconAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{statusError}</span>
            </p>
            <Button variant="outline" size="sm" onClick={() => void onRefresh()} className="shrink-0">
              <IconRefresh className="h-3.5 w-3.5" /> Retry
            </Button>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-sm text-faint">
            <Spinner /> Checking your connection…
          </div>
        )
      ) : gmail.connected ? (
        <div className="flex flex-col gap-3 rounded-xl border border-success/20 bg-success-soft p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-success text-white">
              <IconCheck className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-ink">
                {gmail.senderName ? `${gmail.senderName} <${gmail.email}>` : gmail.email}
              </p>
              <p className="text-xs font-semibold text-success">
                Connected via {PROVIDER_LABELS[provider]} — ready to send
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button variant="outline" size="sm" onClick={onOpenSetup}>
              <IconGear className="h-3.5 w-3.5" /> Change
            </Button>
            {!gmail.fromEnv && (
              <Button variant="danger" size="sm" onClick={() => setConfirmDisconnect(true)}>
                Disconnect
              </Button>
            )}
          </div>
        </div>
      ) : provider === "gmail_oauth" ? (
        <div>
          <Tip label="Opens Google's secure sign-in page">
            <Button size="xl" onClick={connectOAuth} className="w-full sm:w-auto">
              <IconGoogle className="h-5 w-5" />
              Connect Gmail
            </Button>
          </Tip>
          <p className="mt-3 text-sm text-faint">
            Or switch to a permanent <button type="button" onClick={onOpenSetup} className="font-semibold text-brand-deep underline">Gmail App Password / Free API Key</button> in Settings.
          </p>
          {!gmail.configured && (
            <div className="mt-4 flex flex-col gap-2 rounded-xl border border-warn/20 bg-warn-soft p-3.5 sm:flex-row sm:items-center sm:justify-between">
              <p className="flex items-start gap-2 text-sm text-warn">
                <IconInfo className="mt-0.5 h-4 w-4 shrink-0" />
                One-time setup needed: add your Google credentials or pick a free sender in Settings.
              </p>
              <Button variant="outline" size="sm" onClick={onOpenSetup} className="shrink-0">
                Open Settings
              </Button>
            </div>
          )}
        </div>
      ) : (
        <div>
          <Button size="xl" onClick={onOpenSetup} className="w-full sm:w-auto">
            <IconGear className="h-5 w-5" />
            Set Up {PROVIDER_LABELS[provider]}
          </Button>
          <p className="mt-3 text-sm text-faint">
            100% free one-time setup — once saved in Settings, it stays active across any browser or computer.
          </p>
        </div>
      )}

      <Modal open={confirmDisconnect} onClose={() => setConfirmDisconnect(false)} title="Disconnect sender?">
        <p className="text-sm leading-relaxed text-muted">
          You won&apos;t be able to send emails until you set up a sender again. Any campaign still sending will pause.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirmDisconnect(false)}>Keep Connected</Button>
          <Button variant="danger" onClick={disconnect} disabled={disconnecting}>
            {disconnecting ? <Spinner /> : null} Disconnect
          </Button>
        </div>
      </Modal>
    </StepCard>
  );
}
