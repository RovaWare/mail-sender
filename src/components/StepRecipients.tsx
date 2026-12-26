"use client";

import { useRef, useState, type DragEvent } from "react";
import { cleanRecipientName, extractContacts, extractContactsFromRows } from "@/lib/emails";
import type { RecipientInput, ToastFn } from "@/lib/types";
import { Button, IconAlert, IconUpload, IconUsers, IconX, Spinner, StepCard, Tip, cx } from "./ui";

const MAX_LIST = 2000;

export default function StepRecipients({
  recipients,
  invalidEmails,
  dupCount,
  onAdd,
  onUpdateName,
  onRemove,
  onClear,
  toast,
}: {
  recipients: RecipientInput[];
  invalidEmails: string[];
  dupCount: number;
  onAdd: (valid: RecipientInput[], invalid: string[]) => void;
  onUpdateName: (email: string, name: string) => void;
  onRemove: (email: string) => void;
  onClear: () => void;
  toast: ToastFn;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [showInvalid, setShowInvalid] = useState(false);

  async function parseFile(file: File) {
    const name = file.name.toLowerCase();
    if (!/\.(csv|xlsx|xls)$/.test(name)) {
      toast("error", "Please upload a CSV or Excel (.xlsx) file.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast("error", "That file is too big. Keep it under 10 MB.");
      return;
    }
    setParsing(true);
    try {
      const XLSX = await import("xlsx");
      const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
      const merged = new Map<string, RecipientInput>();
      const badSet = new Set<string>();
      for (const sheetName of wb.SheetNames) {
        const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[sheetName], {
          header: 1,
          raw: false,
          defval: "",
        });
        const res = extractContactsFromRows(rows);
        for (const c of res.valid) {
          const prev = merged.get(c.email);
          if (!prev) merged.set(c.email, c);
          else if (!prev.name && c.name) prev.name = c.name;
        }
        for (const b of res.invalid) badSet.add(b);
      }
      const valid = [...merged.values()];
      const invalid = [...badSet];
      if (valid.length === 0 && invalid.length === 0) {
        toast("error", "No email addresses were found in this file.");
        return;
      }
      onAdd(valid, invalid);
    } catch {
      toast("error", "Could not read this file. Please try a different CSV or Excel file.");
    } finally {
      setParsing(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void parseFile(file);
  }

  function addPasted() {
    const { valid, invalid } = extractContacts(pasteText);
    if (valid.length === 0 && invalid.length === 0) {
      toast("error", "No email addresses found. Separate them with commas, spaces or new lines.");
      return;
    }
    onAdd(valid, invalid);
    setPasteText("");
  }

  const namedCount = recipients.filter((r) => !!cleanRecipientName(r.name)).length;

  return (
    <StepCard
      n={2}
      title="Add Email Recipients"
      desc="Upload a CSV/Excel (with optional Name & Email columns) or paste names & emails."
      done={recipients.length > 0}
    >
      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
        className={cx(
          "flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition",
          dragOver ? "border-brand bg-brand-soft/60" : "border-line bg-soft/50 hover:border-brand/40",
        )}
      >
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-soft text-brand-deep">
          {parsing ? <Spinner className="h-5 w-5" /> : <IconUpload className="h-5 w-5" />}
        </span>
        <p className="mt-3 font-display text-base font-extrabold text-ink">
          {parsing ? "Reading your file…" : "Upload Your Email List"}
        </p>
        <p className="mt-1 text-sm text-faint">Drag and drop your Excel or CSV file here (Name + Email supported).</p>
        <Button variant="outline" size="md" className="mt-4" onClick={() => inputRef.current?.click()} disabled={parsing}>
          Choose File
        </Button>
        <p className="mt-3 text-xs text-faint">Supported formats: CSV, XLSX</p>
        <input
          ref={inputRef}
          type="file"
          accept=".csv,.xlsx,.xls"
          className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void parseFile(f); }}
        />
      </div>

      <div className="my-5 flex items-center gap-3">
        <span className="h-px flex-1 bg-line" />
        <span className="text-xs font-semibold uppercase tracking-wide text-faint">Or paste names &amp; emails here</span>
        <span className="h-px flex-1 bg-line" />
      </div>

      <textarea
        value={pasteText}
        onChange={(e) => setPasteText(e.target.value)}
        rows={3}
        placeholder={"Rahul Sharma, rahul@example.com\nPriya Verma <priya@example.com>\njohn@example.com"}
        className="w-full resize-y rounded-xl border border-line bg-white px-4 py-3 text-sm text-ink placeholder:text-slate-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
      />
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-faint">Tip: Paste &ldquo;Name, email&rdquo; one per line, or edit names below.</span>
        <Button variant="soft" size="md" onClick={addPasted} disabled={!pasteText.trim()}>
          Add Emails
        </Button>
      </div>

      {(recipients.length > 0 || invalidEmails.length > 0) && (
        <div className="mt-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-3 py-1.5 text-xs font-bold text-success">
              <IconUsers className="h-3.5 w-3.5" />
              {recipients.length} valid email{recipients.length === 1 ? "" : "s"}
            </span>
            {namedCount > 0 && (
              <span className="inline-flex items-center rounded-full bg-brand-soft px-3 py-1.5 text-xs font-bold text-brand-deep">
                {namedCount} with name{namedCount === 1 ? "" : "s"}
              </span>
            )}
            {invalidEmails.length > 0 && (
              <Tip label="These don't look like valid emails. Click to see them.">
                <button
                  onClick={() => setShowInvalid((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-warn-soft px-3 py-1.5 text-xs font-bold text-warn transition hover:brightness-95"
                >
                  <IconAlert className="h-3.5 w-3.5" />
                  {invalidEmails.length} invalid skipped
                </button>
              </Tip>
            )}
            {dupCount > 0 && (
              <span className="text-xs font-medium text-faint">{dupCount} duplicate{dupCount === 1 ? "" : "s"} removed</span>
            )}
          </div>

          {showInvalid && invalidEmails.length > 0 && (
            <div className="mt-3 max-h-32 overflow-y-auto thin-scroll rounded-xl border border-warn/20 bg-warn-soft p-3">
              <p className="mb-1.5 text-xs font-bold text-warn">Fix these and add them again:</p>
              <p className="break-all text-xs leading-relaxed text-warn/90">{invalidEmails.join(", ")}</p>
            </div>
          )}

          {recipients.length > 0 && (
            <div className="mt-3 overflow-hidden rounded-xl border border-line">
              <div className="flex items-center justify-between gap-2 border-b border-line bg-soft/60 px-4 py-2.5">
                <p className="text-xs font-bold uppercase tracking-wide text-faint">
                  Recipient list ({recipients.length}{recipients.length >= MAX_LIST ? " — max" : ""})
                </p>
                <div className="flex items-center gap-4">
                  <span className="hidden text-[11px] font-bold uppercase tracking-wide text-faint sm:inline">
                    Name (for greeting)
                  </span>
                  <button onClick={onClear} className="text-xs font-semibold text-danger transition hover:underline">
                    Remove all
                  </button>
                </div>
              </div>
              <ul className="max-h-64 divide-y divide-line overflow-y-auto thin-scroll">
                {recipients.map((r) => (
                  <li key={r.email} className="flex flex-wrap items-center gap-2 px-3 py-2.5 sm:flex-nowrap sm:px-4 sm:py-2">
                    <span className="min-w-0 flex-1 truncate text-sm text-ink">{r.email}</span>
                    <Tip label="Remove this recipient">
                      <button
                        onClick={() => onRemove(r.email)}
                        aria-label={`Remove ${r.email}`}
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-400 transition hover:bg-danger-soft hover:text-danger sm:order-3"
                      >
                        <IconX className="h-3.5 w-3.5" />
                      </button>
                    </Tip>
                    <input
                      value={r.name ?? ""}
                      onChange={(e) => onUpdateName(r.email, e.target.value)}
                      placeholder="Name (e.g. Rishi)"
                      maxLength={120}
                      aria-label={`Name for ${r.email}`}
                      className="order-3 w-full rounded-lg border border-line bg-soft/50 px-2.5 py-1.5 text-xs text-ink placeholder:text-slate-400 focus:border-brand focus:bg-white focus:outline-none sm:order-2 sm:w-44 sm:shrink-0 sm:py-1"
                    />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </StepCard>
  );
}
