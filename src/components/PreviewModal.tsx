"use client";

import { applyMergeTags, buildGreetingHtml, formatBytes } from "@/lib/emails";
import type { RecipientInput, StoredAttachment } from "@/lib/types";
import { IconFile, IconPaperclip, Modal } from "./ui";

export default function PreviewModal({
  open,
  onClose,
  subject,
  html,
  fromEmail,
  sampleRecipient,
  greetingPrefix,
  fallbackName,
  includeUnsub,
  attachments,
}: {
  open: boolean;
  onClose: () => void;
  subject: string;
  html: string;
  fromEmail: string | null;
  sampleRecipient?: RecipientInput | null;
  greetingPrefix?: string | null;
  fallbackName: string;
  includeUnsub: boolean;
  attachments: StoredAttachment[];
}) {
  const target = sampleRecipient ?? { email: "rishi@example.com", name: "Rishi" };
  const previewSubject = applyMergeTags(subject, target, { fallbackName });
  const greetingHtml = greetingPrefix ? buildGreetingHtml(greetingPrefix, target, fallbackName) : "";
  const bodyHtml = applyMergeTags(html, target, { fallbackName, html: true });
  const empty = !bodyHtml.replace(/<[^>]*>/g, "").replace(/&nbsp;/gi, " ").trim();

  return (
    <Modal open={open} onClose={onClose} title="Email Preview" wide>
      <div className="overflow-hidden rounded-xl border border-line">
        <div className="space-y-1.5 border-b border-line bg-soft/60 px-4 py-3 text-sm">
          <p className="text-muted">
            <span className="inline-block w-14 text-xs font-bold uppercase text-faint">From</span>
            <span className="font-semibold text-ink">{fromEmail ?? "your sender (set up in Step 1)"}</span>
          </p>
          <p className="text-muted">
            <span className="inline-block w-14 text-xs font-bold uppercase text-faint">To</span>
            {sampleRecipient
              ? `${sampleRecipient.name ? `${sampleRecipient.name} <${sampleRecipient.email}>` : sampleRecipient.email} (first recipient)`
              : "Each recipient individually — sample: Rishi <rishi@example.com>"}
          </p>
          <p className="text-muted">
            <span className="inline-block w-14 text-xs font-bold uppercase text-faint">Subject</span>
            <span className="font-semibold text-ink">{previewSubject.trim() || "(no subject yet)"}</span>
          </p>
        </div>
        <div className="bg-white px-5 py-5">
          {empty ? (
            <p className="text-sm italic text-faint">Your message is empty — write something in Step 3.</p>
          ) : (
            <div className="email-body" dangerouslySetInnerHTML={{ __html: greetingHtml + bodyHtml }} />
          )}
          {includeUnsub && (
            <div
              className="email-body"
              style={{ marginTop: 28, paddingTop: 14, borderTop: "1px solid #e5e7eb", fontSize: 12, color: "#6b7280" }}
            >
              You received this email because you agreed to receive messages from the sender.{" "}
              <span style={{ textDecoration: "underline" }}>Unsubscribe</span> to stop receiving these emails.
            </div>
          )}
          {attachments.length > 0 && (
            <div className="mt-5 border-t border-line pt-3">
              <p className="mb-2 flex items-center gap-1.5 text-xs font-bold text-faint">
                <IconPaperclip className="h-3.5 w-3.5" /> {attachments.length} attachment{attachments.length === 1 ? "" : "s"}
              </p>
              <ul className="flex flex-wrap gap-2">
                {attachments.map((a, i) => (
                  <li key={`${a.name}-${i}`} className="flex items-center gap-1.5 rounded-lg border border-line bg-soft/60 px-2.5 py-1.5 text-xs">
                    <IconFile className="h-3.5 w-3.5 text-brand-deep" />
                    <span className="max-w-[140px] truncate font-semibold text-ink">{a.name}</span>
                    <span className="text-faint">{formatBytes(a.size)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
      <p className="mt-3 text-center text-xs text-faint">
        Each recipient gets their own copy with their own name at the top.
      </p>
    </Modal>
  );
}
