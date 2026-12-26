"use client";

import { useEffect, type ButtonHTMLAttributes, type ReactNode } from "react";

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

/* ---------- Buttons ---------- */

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "outline" | "ghost" | "danger" | "soft";
  size?: "sm" | "md" | "lg" | "xl";
};

export function Button({ variant = "primary", size = "md", className, ...rest }: ButtonProps) {
  const base =
    "inline-flex items-center justify-center gap-2 rounded-xl font-display font-bold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-50";
  const variants = {
    primary: "bg-brand text-white shadow-sm hover:bg-brand-deep",
    outline: "border border-line bg-white text-ink hover:border-brand/40 hover:bg-brand-soft/50",
    ghost: "text-muted hover:bg-soft hover:text-ink",
    danger: "border border-danger/25 bg-white text-danger hover:bg-danger-soft",
    soft: "bg-brand-soft text-brand-deep hover:bg-brand-soft/70",
  };
  const sizes = {
    sm: "px-3 py-1.5 text-xs",
    md: "px-4 py-2.5 text-sm",
    lg: "px-5 py-3 text-sm",
    xl: "px-6 py-4 text-base",
  };
  return <button className={cx(base, variants[variant], sizes[size], className)} {...rest} />;
}

/* ---------- Spinner ---------- */

export function Spinner({ className }: { className?: string }) {
  return (
    <svg className={cx("h-4 w-4 animate-spin", className)} viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" className="opacity-25" />
      <path d="M4 12a8 8 0 0 1 8-8" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

/* ---------- Tooltip ---------- */

export function Tip({
  label,
  children,
  className,
  align = "center",
}: {
  label: string;
  children: ReactNode;
  className?: string;
  align?: "center" | "right";
}) {
  return (
    <span className={cx("tip inline-flex", align === "right" && "tip-right", className)} data-tip={label}>
      {children}
    </span>
  );
}

/* ---------- Modal ---------- */

export function Modal({
  open,
  onClose,
  title,
  children,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-0 backdrop-blur-[2px] animate-fade sm:items-center sm:p-6"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={cx(
          "max-h-[92vh] w-full overflow-y-auto thin-scroll rounded-t-2xl bg-white shadow-pop animate-rise sm:rounded-2xl",
          wide ? "sm:max-w-2xl" : "sm:max-w-lg",
        )}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-white/95 px-6 py-4 backdrop-blur">
          <h3 className="font-display text-base font-extrabold text-ink">{title}</h3>
          <button
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-faint transition hover:bg-soft hover:text-ink"
          >
            <IconX className="h-4 w-4" />
          </button>
        </div>
        <div className="px-6 py-5">{children}</div>
      </div>
    </div>
  );
}

/* ---------- Toasts ---------- */

export type Toast = { id: number; type: "success" | "error" | "info"; message: string };

export function Toasts({ toasts, dismiss }: { toasts: Toast[]; dismiss: (id: number) => void }) {
  return (
    <div className="pointer-events-none fixed bottom-4 left-4 right-4 z-[70] flex flex-col items-center gap-2 sm:left-auto sm:items-end">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={cx(
            "pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border bg-white px-4 py-3 shadow-pop animate-toast",
            t.type === "success" && "border-success/25",
            t.type === "error" && "border-danger/25",
            t.type === "info" && "border-line",
          )}
        >
          <span
            className={cx(
              "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full",
              t.type === "success" && "bg-success-soft text-success",
              t.type === "error" && "bg-danger-soft text-danger",
              t.type === "info" && "bg-brand-soft text-brand-deep",
            )}
          >
            {t.type === "error" ? <IconX className="h-3 w-3" /> : t.type === "success" ? <IconCheck className="h-3 w-3" /> : <IconInfo className="h-3 w-3" />}
          </span>
          <p className="flex-1 text-sm leading-snug text-ink">{t.message}</p>
          <button onClick={() => dismiss(t.id)} className="text-faint transition hover:text-ink" aria-label="Dismiss">
            <IconX className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}

/* ---------- Step card ---------- */

export function StepCard({
  n,
  title,
  desc,
  done,
  children,
}: {
  n: number;
  title: string;
  desc?: string;
  done?: boolean;
  children: ReactNode;
}) {
  return (
    <section id={`step-${n}`} className="scroll-mt-24 rounded-2xl border border-line bg-white p-6 shadow-card animate-rise sm:p-8">
      <div className="flex items-start gap-4">
        <span
          className={cx(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-display text-sm font-extrabold",
            done ? "bg-success-soft text-success" : "bg-brand-soft text-brand-deep",
          )}
        >
          {done ? <IconCheck className="h-4 w-4" /> : n}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-lg font-extrabold text-ink">{title}</h2>
          {desc && <p className="mt-0.5 text-sm text-faint">{desc}</p>}
          <div className="mt-5">{children}</div>
        </div>
      </div>
    </section>
  );
}

/* ---------- Icons (lucide-style, stroke) ---------- */

function svgProps(className?: string) {
  return {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    className: className ?? "h-4 w-4",
    "aria-hidden": true,
  };
}

export const IconCheck = ({ className }: { className?: string }) => (
  <svg {...svgProps(className)} strokeWidth={3}><path d="M20 6 9 17l-5-5" /></svg>
);
export const IconX = ({ className }: { className?: string }) => (
  <svg {...svgProps(className)}><path d="M18 6 6 18M6 6l12 12" /></svg>
);
export const IconInfo = ({ className }: { className?: string }) => (
  <svg {...svgProps(className)}><circle cx="12" cy="12" r="10" /><path d="M12 16v-4M12 8h.01" /></svg>
);
export const IconAlert = ({ className }: { className?: string }) => (
  <svg {...svgProps(className)}><path d="m21.73 18-8-14a2 2 0 0 0-3.46 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4M12 17h.01" /></svg>
);
export const IconMail = ({ className }: { className?: string }) => (
  <svg {...svgProps(className)}><rect x="2" y="4" width="20" height="16" rx="2" /><path d="m22 7-10 6L2 7" /></svg>
);
export const IconSend = ({ className }: { className?: string }) => (
  <svg {...svgProps(className)}><path d="M22 2 11 13" /><path d="M22 2 15 22l-4-9-9-4Z" /></svg>
);
export const IconUpload = ({ className }: { className?: string }) => (
  <svg {...svgProps(className)}><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="m17 8-5-5-5 5" /><path d="M12 3v12" /></svg>
);
export const IconDownload = ({ className }: { className?: string }) => (
  <svg {...svgProps(className)}><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="m7 10 5 5 5-5" /><path d="M12 15V3" /></svg>
);
export const IconGear = ({ className }: { className?: string }) => (
  <svg {...svgProps(className)}><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" /><circle cx="12" cy="12" r="3" /></svg>
);
export const IconPause = ({ className }: { className?: string }) => (
  <svg {...svgProps(className)}><rect x="14" y="4" width="4" height="16" rx="1" /><rect x="6" y="4" width="4" height="16" rx="1" /></svg>
);
export const IconPlay = ({ className }: { className?: string }) => (
  <svg {...svgProps(className)}><polygon points="6 3 20 12 6 21 6 3" /></svg>
);
export const IconStop = ({ className }: { className?: string }) => (
  <svg {...svgProps(className)}><rect x="5" y="5" width="14" height="14" rx="2" /></svg>
);
export const IconLink = ({ className }: { className?: string }) => (
  <svg {...svgProps(className)}><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" /><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" /></svg>
);
export const IconList = ({ className }: { className?: string }) => (
  <svg {...svgProps(className)}><path d="M8 6h13M8 12h13M8 18h13" /><path d="M3 6h.01M3 12h.01M3 18h.01" /></svg>
);
export const IconPaperclip = ({ className }: { className?: string }) => (
  <svg {...svgProps(className)}><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" /></svg>
);
export const IconEye = ({ className }: { className?: string }) => (
  <svg {...svgProps(className)}><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" /><circle cx="12" cy="12" r="3" /></svg>
);
export const IconTrash = ({ className }: { className?: string }) => (
  <svg {...svgProps(className)}><path d="M3 6h18" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
);
export const IconRefresh = ({ className }: { className?: string }) => (
  <svg {...svgProps(className)}><path d="M21 12a9 9 0 1 1-2.64-6.36" /><path d="M21 3v6h-6" /></svg>
);
export const IconClock = ({ className }: { className?: string }) => (
  <svg {...svgProps(className)}><circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" /></svg>
);
export const IconUsers = ({ className }: { className?: string }) => (
  <svg {...svgProps(className)}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>
);
export const IconHistory = ({ className }: { className?: string }) => (
  <svg {...svgProps(className)}><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" /><path d="M3 3v5h5" /><path d="M12 7v5l4 2" /></svg>
);
export const IconFile = ({ className }: { className?: string }) => (
  <svg {...svgProps(className)}><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" /><path d="M14 2v4a2 2 0 0 0 2 2h4" /></svg>
);
export const IconMaximize = ({ className }: { className?: string }) => (
  <svg {...svgProps(className)}>
    <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
  </svg>
);
export const IconMinimize = ({ className }: { className?: string }) => (
  <svg {...svgProps(className)}>
    <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3" />
  </svg>
);
export const IconGoogle = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className ?? "h-4 w-4"} aria-hidden>
    <path fill="#4285F4" d="M23.52 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.81Z" />
    <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.94-2.91l-3.88-3.01c-1.07.72-2.45 1.15-4.06 1.15-3.13 0-5.78-2.11-6.72-4.95H1.27v3.11A12 12 0 0 0 12 24Z" />
    <path fill="#FBBC05" d="M5.28 14.28a7.21 7.21 0 0 1 0-4.56V6.61H1.27a12 12 0 0 0 0 10.78l4.01-3.11Z" />
    <path fill="#EA4335" d="M12 4.77c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.27 6.61l4.01 3.11C6.22 6.88 8.87 4.77 12 4.77Z" />
  </svg>
);