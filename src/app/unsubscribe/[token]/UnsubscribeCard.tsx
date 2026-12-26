"use client";

import { useState } from "react";
import { readJsonSafe } from "@/lib/emails";

export default function UnsubscribeCard({ token, email }: { token: string; email: string | null }) {
  const [state, setState] = useState<"idle" | "working" | "done" | "error">(email ? "idle" : "error");
  const [message, setMessage] = useState("");

  async function confirm() {
    setState("working");
    try {
      const res = await fetch("/api/unsubscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const json = await readJsonSafe<{ ok?: boolean }>(res);
      if (res.ok && json.ok) setState("done");
      else {
        setMessage(json.error ?? `Something went wrong (HTTP ${res.status}). Please try again.`);
        setState("error");
      }
    } catch {
      setMessage("Could not reach the server. Please try again.");
      setState("error");
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-white px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-line bg-white p-8 text-center shadow-card animate-rise">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/rovaware-mark.png" alt="Rovaware" className="mx-auto h-12 w-12 rounded-xl bg-[#0b0f19] object-cover" />
        <p className="mt-3 font-display text-sm font-bold tracking-wide text-muted">Rovaware Mail Sender</p>

        {state === "done" ? (
          <>
            <div className="mx-auto mt-6 flex h-14 w-14 items-center justify-center rounded-full bg-success-soft">
              <svg viewBox="0 0 24 24" className="h-7 w-7 text-success" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
            </div>
            <h1 className="mt-4 font-display text-2xl font-extrabold text-ink">You&apos;ve been unsubscribed</h1>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              You won&apos;t receive these emails again. This takes effect immediately.
            </p>
          </>
        ) : state === "error" && !email ? (
          <>
            <h1 className="mt-6 font-display text-2xl font-extrabold text-ink">Link not valid</h1>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              {message || "This unsubscribe link is invalid or has expired."}
            </p>
          </>
        ) : (
          <>
            <h1 className="mt-6 font-display text-2xl font-extrabold text-ink">Unsubscribe</h1>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              Click below to stop receiving these emails at <span className="font-semibold text-ink">{email}</span>.
            </p>
            {message && <p className="mt-3 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{message}</p>}
            <button
              onClick={confirm}
              disabled={state === "working"}
              className="mt-6 w-full rounded-xl bg-brand px-5 py-3 font-display text-sm font-bold text-white transition hover:bg-brand-deep disabled:opacity-60"
            >
              {state === "working" ? "Unsubscribing…" : "Unsubscribe me"}
            </button>
          </>
        )}
      </div>
    </main>
  );
}