import type { RecipientInput } from "./types";

/** Shared email helpers — used by the browser and re-checked on the server. */

export const EMAIL_RE =
  /^[A-Za-z0-9._%+-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

export function isValidEmail(value: string): boolean {
  return value.length <= 254 && EMAIL_RE.test(value);
}

export function cleanRecipientName(value: unknown): string {
  return String(value ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .replace(/^["']+|["']+$/g, "")
    .trim()
    .slice(0, 120);
}

function cleanEmailToken(raw: string): string {
  return raw
    .replace(/^[<("'\[]+/, "")
    .replace(/[>)"'\].,!:?]+$/, "")
    .replace(/^mailto:/i, "")
    .trim()
    .toLowerCase();
}

function looksLikeHeaderName(value: string): boolean {
  return /^(name|full[\s_-]*name|first[\s_-]*name|last[\s_-]*name|recipient|email|e-mail|mail|contact)$/i.test(
    value.trim(),
  );
}

function looksLikeNameCandidate(value: string): boolean {
  const s = cleanRecipientName(value);
  if (!s || s.includes("@") || looksLikeHeaderName(s)) return false;
  if (/^\d+$/.test(s)) return false;
  return /[A-Za-z\u00C0-\u024F]/.test(s);
}

/**
 * Pull email addresses out of any text (pasted lists or spreadsheet cells).
 * Separators: commas, spaces, new lines, semicolons. Anything that looks like
 * an email but is not valid is reported separately so the user can fix it.
 */
export function extractEmails(text: string): { valid: string[]; invalid: string[] } {
  const valid = new Set<string>();
  const invalid = new Set<string>();
  const tokens = text.split(/[\s,;]+/);
  for (const raw of tokens) {
    const token = cleanEmailToken(raw);
    if (!token || !token.includes("@")) continue;
    if (isValidEmail(token)) valid.add(token);
    else invalid.add(token);
  }
  return { valid: [...valid], invalid: [...invalid] };
}

function mergeContact(map: Map<string, RecipientInput>, email: string, name?: string) {
  const cleanName = cleanRecipientName(name);
  const prev = map.get(email);
  if (!prev) {
    map.set(email, { email, name: cleanName || null });
  } else if (!prev.name && cleanName) {
    prev.name = cleanName;
  }
}

/**
 * Extract emails + optional names from pasted lines such as:
 * - "Rahul Sharma <rahul@example.com>"
 * - "Rahul Sharma, rahul@example.com"
 * - "Rahul Sharma\trahul@example.com"
 * - "rahul@example.com, priya@example.com"
 */
export function extractContacts(text: string): { valid: RecipientInput[]; invalid: string[] } {
  const contacts = new Map<string, RecipientInput>();
  const invalid = new Set<string>();

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    // Case 1: "Name <email>" pairs
    const angleMatch = line.match(/^(.*?)<([^>]+)>$/);
    if (angleMatch) {
      const email = cleanEmailToken(angleMatch[2]);
      if (email.includes("@")) {
        if (isValidEmail(email)) {
          mergeContact(contacts, email, angleMatch[1]);
          continue;
        }
        invalid.add(email);
        continue;
      }
    }

    // Case 2: Single line with separator (tab, comma, semicolon, pipe, or " - ") and exactly one email
    const emailsInLine = extractEmails(line);
    if (emailsInLine.valid.length === 1 && emailsInLine.invalid.length === 0) {
      const email = emailsInLine.valid[0];
      const parts = line.split(/\t|,|;|\||\s+-\s+/).map((p) => p.trim()).filter(Boolean);
      if (parts.length >= 2) {
        const namePart = parts.find((p) => !p.includes("@") && looksLikeNameCandidate(p));
        mergeContact(contacts, email, namePart);
        continue;
      }
      // Also handle "Rahul Sharma rahul@example.com" (single space before email)
      const spaceIdx = line.toLowerCase().lastIndexOf(email);
      if (spaceIdx > 0) {
        const before = cleanRecipientName(line.slice(0, spaceIdx));
        if (looksLikeNameCandidate(before)) {
          mergeContact(contacts, email, before);
          continue;
        }
      }
    }

    for (const email of emailsInLine.valid) mergeContact(contacts, email);
    for (const bad of emailsInLine.invalid) invalid.add(bad);
  }

  return { valid: [...contacts.values()], invalid: [...invalid] };
}

/**
 * Extract emails + names from spreadsheet rows (CSV/XLSX).
 * Supports header columns ("Name", "First Name", "Last Name", "Email") as well as headerless rows.
 */
export function extractContactsFromRows(rows: unknown[][]): { valid: RecipientInput[]; invalid: string[] } {
  const contacts = new Map<string, RecipientInput>();
  const invalid = new Set<string>();
  if (rows.length === 0) return { valid: [], invalid: [] };

  let emailCol = -1;
  let nameCol = -1;
  let firstCol = -1;
  let lastCol = -1;
  let startRow = 0;

  const firstRow = rows[0].map((c) => cleanRecipientName(c));
  const hasHeader = firstRow.some((cell) => /^(email|e-mail|email address|mail)$/i.test(cell));
  if (hasHeader) {
    firstRow.forEach((cell, idx) => {
      if (emailCol === -1 && /^(email|e-mail|email address|mail)$/i.test(cell)) emailCol = idx;
      else if (nameCol === -1 && /^(name|full[\s_-]*name|recipient|recipient name)$/i.test(cell)) nameCol = idx;
      else if (firstCol === -1 && /^(first[\s_-]*name|fname)$/i.test(cell)) firstCol = idx;
      else if (lastCol === -1 && /^(last[\s_-]*name|lname|surname)$/i.test(cell)) lastCol = idx;
    });
    startRow = 1;
  }

  for (let r = startRow; r < rows.length; r++) {
    const cells = rows[r].map((c) => String(c ?? "").trim());
    if (cells.every((c) => !c)) continue;

    if (emailCol >= 0) {
      const cellVal = cells[emailCol] ?? "";
      const { valid, invalid: bad } = extractEmails(cellVal);
      for (const b of bad) invalid.add(b);
      if (valid.length === 1) {
        let name = "";
        if (nameCol >= 0 && cells[nameCol]) name = cells[nameCol];
        else if (firstCol >= 0 || lastCol >= 0) {
          name = [firstCol >= 0 ? cells[firstCol] : "", lastCol >= 0 ? cells[lastCol] : ""]
            .filter(Boolean)
            .join(" ");
        }
        mergeContact(contacts, valid[0], looksLikeNameCandidate(name) ? name : "");
        continue;
      }
      if (valid.length > 1) {
        for (const v of valid) mergeContact(contacts, v);
        continue;
      }
    }

    // Fallback: inspect all cells in the row
    const joined = cells.filter(Boolean).join("\t");
    const rowContacts = extractContacts(joined);
    if (rowContacts.valid.length === 1 && !rowContacts.valid[0].name) {
      const candidate = cells.find((c) => looksLikeNameCandidate(c));
      if (candidate) rowContacts.valid[0].name = cleanRecipientName(candidate);
    }
    for (const c of rowContacts.valid) mergeContact(contacts, c.email, c.name ?? undefined);
    for (const b of rowContacts.invalid) invalid.add(b);
  }

  return { valid: [...contacts.values()], invalid: [...invalid] };
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export const NAME_TAG_RE = /\{\{\s*name\s*\}\}/i;

/** Replace {{name}} (and {{email}}) placeholders cleanly in subject, HTML, or plain text. */
export function applyMergeTags(
  template: string,
  recipient: { email: string; name?: string | null },
  options?: { fallbackName?: string; html?: boolean },
): string {
  const fallback = cleanRecipientName(options?.fallbackName) || "there";
  const resolvedName = cleanRecipientName(recipient.name) || fallback;
  const safeName = options?.html ? escapeHtml(resolvedName) : resolvedName;
  const safeEmail = options?.html ? escapeHtml(recipient.email) : recipient.email;
  return template
    .replace(/\{\{\s*name\s*\}\}/gi, safeName)
    .replace(/\{\{\s*email\s*\}\}/gi, safeEmail);
}

export function cleanGreetingPrefix(value: unknown): string {
  return String(value ?? "")
    .replace(/[\r\n\t<>]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim()
    .slice(0, 30);
}

export function buildGreetingHtml(
  prefix: string,
  recipient: { name?: string | null },
  fallbackName?: string,
): string {
  const cleanPrefix = cleanGreetingPrefix(prefix) || "Hi";
  const name = cleanRecipientName(recipient.name) || cleanRecipientName(fallbackName) || "there";
  return `<p style="margin:0 0 14px 0;font-weight:600;color:#111827;">${escapeHtml(cleanPrefix)} ${escapeHtml(name)},</p>`;
}

export function buildGreetingText(
  prefix: string,
  recipient: { name?: string | null },
  fallbackName?: string,
): string {
  const cleanPrefix = cleanGreetingPrefix(prefix) || "Hi";
  const name = cleanRecipientName(recipient.name) || cleanRecipientName(fallbackName) || "there";
  return `${cleanPrefix} ${name},\n\n`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDuration(ms: number): string {
  const sec = Math.round(ms / 1000);
  if (sec < 60) return `${sec} sec`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return `${h} h ${min % 60} min`;
}

export async function readJsonSafe<T extends Record<string, unknown>>(
  res: Response,
): Promise<Partial<T> & { error?: string }> {
  const text = await res.text().catch(() => "");
  if (!text) return {};
  try {
    return JSON.parse(text) as Partial<T> & { error?: string };
  } catch {
    return {};
  }
}
