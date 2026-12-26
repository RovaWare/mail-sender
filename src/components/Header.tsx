"use client";

import type { GmailStatus } from "@/lib/types";
import { IconGear, IconMaximize, IconMinimize, Tip, cx } from "./ui";

export default function Header({
  gmail,
  onOpenSettings,
  fullScreen,
  onToggleFullScreen,
}: {
  gmail: GmailStatus | null;
  onOpenSettings: () => void;
  fullScreen: boolean;
  onToggleFullScreen: () => void;
}) {
  const scrollToConnect = () => {
    document.getElementById("step-1")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-white/90 backdrop-blur">
      <div
        className={cx(
          "mx-auto flex h-16 w-full items-center justify-between gap-2 transition-[max-width,padding] duration-200",
          fullScreen ? "max-w-none px-4 sm:px-6 lg:px-10" : "max-w-4xl px-4 sm:px-6",
        )}
      >
        <div className="flex min-w-0 items-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/rovaware-mark.png"
            alt="Rovaware logo"
            className="h-9 w-9 shrink-0 rounded-[10px] bg-[#0b0f19] object-cover shadow-xs"
          />
          <span className="mx-2.5 h-5 w-px shrink-0 bg-ink/15" aria-hidden />
          <div className="leading-tight">
            <p className="font-display text-[16px] font-extrabold uppercase tracking-[0.04em] leading-none sm:text-[18px]">
              <span className="text-[#111111]">ROVA</span>
              <span className="text-[#2563eb]">WARE</span>
            </p>
            <p className="mt-0.5 text-[10px] font-semibold tracking-wider text-faint">Mail Sender</p>
          </div>
          <span className="mx-3 hidden h-6 w-px bg-line sm:block" />
          <span className="hidden text-sm font-semibold text-muted sm:block">Bulk Email Sender</span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {gmail === null ? (
            <span className="h-8 w-24 animate-pulse rounded-full bg-soft sm:w-28" />
          ) : (
            <Tip
              align="right"
              label={gmail.connected ? "Your sender is connected — click to manage" : "Click to set up your email sender"}
            >
              <button
                onClick={scrollToConnect}
                className={cx(
                  "flex items-center gap-2 rounded-full border px-2.5 py-1.5 text-xs font-semibold transition sm:px-3",
                  gmail.connected
                    ? "border-success/25 bg-success-soft text-success hover:border-success/40"
                    : "border-line bg-soft text-faint hover:border-brand/30 hover:text-muted",
                )}
              >
                <span className={cx("h-2 w-2 shrink-0 rounded-full", gmail.connected ? "bg-success" : "bg-slate-300")} />
                <span className="max-w-[96px] truncate sm:max-w-[190px]">
                  {gmail.connected ? gmail.email : "Not connected"}
                </span>
              </button>
            </Tip>
          )}

          <Tip align="right" label={fullScreen ? "Exit full screen" : "Full screen view"}>
            <button
              type="button"
              onClick={onToggleFullScreen}
              aria-label={fullScreen ? "Exit full screen" : "Enter full screen"}
              aria-pressed={fullScreen}
              className={cx(
                "flex h-9 items-center justify-center gap-1.5 rounded-xl border px-2.5 text-xs font-bold transition",
                fullScreen
                  ? "border-brand/40 bg-brand-soft text-brand-deep"
                  : "border-line text-muted hover:border-brand/30 hover:bg-brand-soft/50 hover:text-brand-deep",
              )}
            >
              {fullScreen ? <IconMinimize className="h-4 w-4" /> : <IconMaximize className="h-4 w-4" />}
              <span className="hidden md:inline">{fullScreen ? "Exit Full" : "Full Screen"}</span>
            </button>
          </Tip>

          <Tip align="right" label="Settings">
            <button
              onClick={onOpenSettings}
              aria-label="Open settings"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-line text-muted transition hover:border-brand/30 hover:bg-brand-soft/50 hover:text-brand-deep"
            >
              <IconGear className="h-4 w-4" />
            </button>
          </Tip>
        </div>
      </div>
    </header>
  );
}
