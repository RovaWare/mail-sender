"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { NAME_TAG_RE, cleanRecipientName, formatBytes } from "@/lib/emails";
import type { RecipientInput, StoredAttachment, ToastFn } from "@/lib/types";
import { Button, IconEye, IconFile, IconLink, IconList, IconPaperclip, IconUsers, IconX, StepCard, Tip, cx } from "./ui";

const MAX_TOTAL = 15 * 1024 * 1024;
const MAX_FILE = 10 * 1024 * 1024;

function RichEditor({
  onChange,
  editorKey,
  initialHtml,
}: {
  onChange: (html: string) => void;
  editorKey: number;
  initialHtml: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const initialRef = useRef(initialHtml);
  const savedRange = useRef<Range | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [active, setActive] = useState({ bold: false, italic: false, ul: false });

  useEffect(() => {
    initialRef.current = initialHtml;
  });

  useEffect(() => {
    if (ref.current) {
      ref.current.innerHTML = initialRef.current;
      onChange(initialRef.current);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editorKey]);

  function sync() {
    if (ref.current) onChange(ref.current.innerHTML);
    try {
      setActive({
        bold: document.queryCommandState("bold"),
        italic: document.queryCommandState("italic"),
        ul: document.queryCommandState("insertUnorderedList"),
      });
    } catch {
      /* ignore */
    }
  }

  function exec(cmd: string, value?: string) {
    ref.current?.focus();
    document.execCommand(cmd, false, value);
    sync();
  }

  function insertNameTag() {
    const el = ref.current;
    if (!el) return;
    const isEmpty = !el.innerText.replace(/\u00a0/g, " ").trim();
    el.focus();
    if (isEmpty) {
      document.execCommand("insertHTML", false, "Hi {{name}},<br><br>");
    } else {
      document.execCommand("insertText", false, "{{name}}");
    }
    sync();
  }

  function openLink() {
    const sel = window.getSelection();
    savedRange.current = sel && sel.rangeCount > 0 ? sel.getRangeAt(0).cloneRange() : null;
    setLinkUrl("");
    setLinkOpen(true);
  }

  function applyLink() {
    let url = linkUrl.trim();
    if (!url) { setLinkOpen(false); return; }
    if (!/^(https?:\/\/|mailto:)/i.test(url)) url = `https://${url}`;
    url = url.replace(/"/g, "%22");
    ref.current?.focus();
    const sel = window.getSelection();
    if (savedRange.current && sel) {
      sel.removeAllRanges();
      sel.addRange(savedRange.current);
    }
    if (!savedRange.current || savedRange.current.collapsed) {
      document.execCommand("insertHTML", false, `<a href="${url}">${url.replace(/</g, "&lt;")}</a>`);
    } else {
      document.execCommand("createLink", false, url);
    }
    setLinkOpen(false);
    sync();
  }

  const toolBtn = (isOn: boolean) =>
    cx(
      "flex h-8 min-w-8 items-center justify-center rounded-lg px-1.5 text-sm transition",
      isOn ? "bg-brand-soft text-brand-deep" : "text-muted hover:bg-soft hover:text-ink",
    );

  return (
    <div className="relative rounded-xl border border-line focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-2 py-1.5">
        <div className="flex items-center gap-1">
          <Tip label="Bold">
            <button type="button" aria-label="Bold" onMouseDown={(e) => e.preventDefault()} onClick={() => exec("bold")} className={toolBtn(active.bold)}>
              <span className="font-display text-[13px] font-extrabold">B</span>
            </button>
          </Tip>
          <Tip label="Italic">
            <button type="button" aria-label="Italic" onMouseDown={(e) => e.preventDefault()} onClick={() => exec("italic")} className={toolBtn(active.italic)}>
              <span className="font-display text-[13px] font-bold italic">I</span>
            </button>
          </Tip>
          <Tip label="Add a link">
            <button type="button" aria-label="Add link" onMouseDown={(e) => e.preventDefault()} onClick={openLink} className={toolBtn(linkOpen)}>
              <IconLink className="h-4 w-4" />
            </button>
          </Tip>
          <Tip label="Bullet points">
            <button type="button" aria-label="Bullet points" onMouseDown={(e) => e.preventDefault()} onClick={() => exec("insertUnorderedList")} className={toolBtn(active.ul)}>
              <IconList className="h-4 w-4" />
            </button>
          </Tip>
        </div>
        <Tip label="Inserts the literal {{name}} tag — keep {{name}} as-is (do not put real names inside {{ }})">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={insertNameTag}
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand-soft px-2.5 py-1 text-xs font-bold text-brand-deep transition hover:brightness-95"
          >
            <IconUsers className="h-3.5 w-3.5" /> + Insert {"{{name}}"}
          </button>
        </Tip>
      </div>

      {linkOpen && (
        <div className="absolute left-2 right-2 top-11 z-20 rounded-xl border border-line bg-white p-3 shadow-pop animate-fade sm:right-auto sm:w-80">
          <label className="text-xs font-bold text-muted">Link address</label>
          <input
            autoFocus
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); applyLink(); } if (e.key === "Escape") setLinkOpen(false); }}
            placeholder="https://example.com"
            className="mt-1.5 w-full rounded-lg border border-line px-3 py-2 text-sm focus:border-brand focus:outline-none"
          />
          <div className="mt-2 flex justify-end gap-1.5">
            <Button variant="ghost" size="sm" onClick={() => setLinkOpen(false)}>Cancel</Button>
            <Button size="sm" onClick={applyLink}>Apply</Button>
          </div>
        </div>
      )}

      <div
        ref={ref}
        contentEditable
        role="textbox"
        aria-multiline="true"
        aria-label="Your message"
        data-placeholder="Write your message here… Keep it friendly and clear."
        onInput={sync}
        onKeyUp={sync}
        onMouseUp={sync}
        onBlur={() => ref.current && onChange(ref.current.innerHTML)}
        className="rte min-h-44 px-4 py-3 text-[15px] leading-relaxed text-ink lg:min-h-52"
        suppressContentEditableWarning
      />
    </div>
  );
}

export default function StepCompose({
  subject,
  onSubject,
  html,
  onHtml,
  editorKey,
  greetingEnabled,
  onGreetingEnabled,
  greetingPrefix,
  onGreetingPrefix,
  fallbackName,
  onFallbackName,
  sampleRecipient,
  hasNamedRecipients,
  attachments,
  onAttachments,
  onPreview,
  messageOk,
  toast,
}: {
  subject: string;
  onSubject: (v: string) => void;
  html: string;
  onHtml: (html: string) => void;
  editorKey: number;
  greetingEnabled: boolean;
  onGreetingEnabled: (v: boolean) => void;
  greetingPrefix: string;
  onGreetingPrefix: (v: string) => void;
  fallbackName: string;
  onFallbackName: (v: string) => void;
  sampleRecipient?: RecipientInput | null;
  hasNamedRecipients: boolean;
  attachments: StoredAttachment[];
  onAttachments: (a: StoredAttachment[]) => void;
  onPreview: () => void;
  messageOk: boolean;
  toast: ToastFn;
}) {
  const fileRef = useRef<HTMLInputElement>(null);

  function readFile(file: File): Promise<StoredAttachment> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result ?? "");
        resolve({
          name: file.name,
          type: file.type || "application/octet-stream",
          size: file.size,
          dataB64: dataUrl.split(",")[1] ?? "",
        });
      };
      reader.onerror = () => reject(new Error("read failed"));
      reader.readAsDataURL(file);
    });
  }

  async function addFiles(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length === 0) return;
    let current = [...attachments];
    let total = current.reduce((s, a) => s + a.size, 0);
    for (const file of files) {
      if (current.length >= 10) { toast("error", "You can attach up to 10 files."); break; }
      if (file.size > MAX_FILE) { toast("error", `"${file.name}" is bigger than 10 MB and was skipped.`); continue; }
      if (total + file.size > MAX_TOTAL) { toast("error", "Attachments can't go over 15 MB in total."); break; }
      try {
        const att = await readFile(file);
        current = [...current, att];
        total += file.size;
      } catch {
        toast("error", `Could not read "${file.name}".`);
      }
    }
    onAttachments(current);
  }

  const totalSize = attachments.reduce((s, a) => s + a.size, 0);
  const usesNameTag = NAME_TAG_RE.test(subject) || NAME_TAG_RE.test(html);
  const sampleName = cleanRecipientName(sampleRecipient?.name) || "Rishi";

  return (
    <StepCard
      n={3}
      title="Write Your Email"
      desc="Turn on Top Greeting to start every email with each person's own name (like Hi Rishi,)."
      done={subject.trim().length > 0 && messageOk}
    >
      <label className="text-sm font-bold text-ink" htmlFor="subject">Email Subject</label>
      <input
        id="subject"
        value={subject}
        onChange={(e) => onSubject(e.target.value)}
        maxLength={500}
        placeholder="e.g. Big news — our new store is open!"
        className="mt-1.5 w-full rounded-xl border border-line bg-white px-4 py-3 text-sm text-ink placeholder:text-slate-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
      />

      {/* Automatic personalized greeting at top */}
      <div className="mt-5 rounded-xl border border-line bg-soft/45 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="flex cursor-pointer items-center gap-2.5 text-sm font-bold text-ink">
            <input
              type="checkbox"
              checked={greetingEnabled}
              onChange={(e) => onGreetingEnabled(e.target.checked)}
              className="h-4 w-4 cursor-pointer rounded accent-brand"
            />
            Start email with personal greeting
          </label>
          {greetingEnabled && (
            <span className="rounded-full bg-white px-3 py-1 text-xs font-bold text-ink shadow-xs border border-line">
              {greetingPrefix || "Hi"} {sampleName},
            </span>
          )}
        </div>

        {greetingEnabled && (
          <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
            <label className="flex items-center gap-1.5 font-semibold text-muted">
              Greeting:
              <select
                value={greetingPrefix}
                onChange={(e) => onGreetingPrefix(e.target.value)}
                className="rounded-lg border border-line bg-white px-2.5 py-1 text-xs font-bold text-ink focus:border-brand focus:outline-none"
              >
                <option value="Hi">Hi</option>
                <option value="Hey">Hey</option>
                <option value="Hello">Hello</option>
                <option value="Dear">Dear</option>
              </select>
            </label>
            <label className="flex items-center gap-1.5 font-semibold text-muted">
              If name is blank:
              <input
                value={fallbackName}
                onChange={(e) => onFallbackName(e.target.value)}
                placeholder="there"
                maxLength={60}
                className="w-24 rounded-lg border border-line bg-white px-2.5 py-1 text-xs font-semibold text-ink focus:border-brand focus:outline-none"
              />
            </label>
            {!hasNamedRecipients && (
              <span className="text-warn font-semibold">
                Add names next to your emails in Step 2 so each person sees their own name.
              </span>
            )}
          </div>
        )}
      </div>

      <div className="mt-5 flex items-center justify-between">
        <label className="text-sm font-bold text-ink">Your Message</label>
        <Tip label="See what your recipient will receive">
          <Button variant="outline" size="sm" onClick={onPreview}>
            <IconEye className="h-3.5 w-3.5" /> Preview
          </Button>
        </Tip>
      </div>
      <div className="mt-1.5">
        <RichEditor onChange={onHtml} editorKey={editorKey} initialHtml={html} />
      </div>

      {!greetingEnabled && usesNameTag && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand/20 bg-brand-soft/40 px-3.5 py-2.5 text-xs">
          <span className="font-semibold text-brand-deep">
            If a recipient has no name saved, replace <code className="font-mono">{"{{name}}"}</code> with:
          </span>
          <input
            value={fallbackName}
            onChange={(e) => onFallbackName(e.target.value)}
            placeholder="there"
            maxLength={60}
            aria-label="Fallback name"
            className="w-full rounded-lg border border-line bg-white px-2.5 py-1 text-xs font-semibold text-ink focus:border-brand focus:outline-none sm:w-36"
          />
        </div>
      )}

      <div className="mt-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Tip label="Files are sent along with your email to everyone">
            <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
              <IconPaperclip className="h-3.5 w-3.5" /> Attach files (optional)
            </Button>
          </Tip>
          <span className="text-xs text-faint">Up to 10 files · 15 MB total{totalSize > 0 ? ` · ${formatBytes(totalSize)} used` : ""}</span>
        </div>
        <input ref={fileRef} type="file" multiple className="hidden" onChange={(e) => void addFiles(e)} />
        {attachments.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-2">
            {attachments.map((a, i) => (
              <li key={`${a.name}-${i}`} className="flex items-center gap-2 rounded-lg border border-line bg-soft/60 py-1.5 pl-3 pr-1.5 text-xs">
                <IconFile className="h-3.5 w-3.5 shrink-0 text-brand-deep" />
                <span className="max-w-[160px] truncate font-semibold text-ink">{a.name}</span>
                <span className="text-faint">{formatBytes(a.size)}</span>
                <button
                  onClick={() => onAttachments(attachments.filter((_, j) => j !== i))}
                  aria-label={`Remove ${a.name}`}
                  className="flex h-5 w-5 items-center justify-center rounded text-slate-400 transition hover:bg-danger-soft hover:text-danger"
                >
                  <IconX className="h-3 w-3" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </StepCard>
  );
}
