import crypto from "node:crypto";
import type { StoredAttachment } from "./types";

function wrapB64(b64: string): string {
  return b64.replace(/(.{76})/g, "$1\r\n");
}

function encodeHeader(value: string): string {
  if (/^[\x20-\x7E]*$/.test(value)) return value;
  return `=?UTF-8?B?${Buffer.from(value, "utf8").toString("base64")}?=`;
}

function safeAsciiFilename(name: string): string {
  return name.replace(/["\\\r\n]/g, "").replace(/[^\x20-\x7E]/g, "_") || "attachment";
}

export function htmlToText(html: string): string {
  return html
    .replace(/<\s*(br|\/p|\/div|\/li|\/h[1-6])\s*\/?\s*>/gi, "\n")
    .replace(/<\s*li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function unsubscribeFooterHtml(url: string): string {
  return (
    `<div style="margin-top:28px;padding-top:14px;border-top:1px solid #e5e7eb;` +
    `font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.6;color:#6b7280;">` +
    `You received this email because you agreed to receive messages from the sender. ` +
    `<a href="${url}" style="color:#6b7280;text-decoration:underline;">Unsubscribe</a>` +
    ` to stop receiving these emails.</div>`
  );
}

export function unsubscribeFooterText(url: string): string {
  return `\n\n----------------------------------------\nYou received this email because you agreed to receive messages from the sender.\nUnsubscribe: ${url}\n`;
}

export type MimeOptions = {
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  attachments: StoredAttachment[];
  /** One-click unsubscribe API endpoint (List-Unsubscribe header). */
  unsubscribeApiUrl?: string;
};

/** Build a full RFC 2822 MIME message and return it base64url-encoded for Gmail. */
export function buildRawMessage(o: MimeOptions): string {
  const mixedBoundary = `mix_${crypto.randomUUID()}`;
  const altBoundary = `alt_${crypto.randomUUID()}`;
  const hasAttachments = o.attachments.length > 0;

  const headers: string[] = [
    `From: ${o.from}`,
    `To: ${o.to}`,
    `Subject: ${encodeHeader(o.subject)}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${crypto.randomUUID()}@rovaware-mail>`,
    "MIME-Version: 1.0",
  ];
  if (o.unsubscribeApiUrl) {
    headers.push(`List-Unsubscribe: <${o.unsubscribeApiUrl}>`);
    headers.push("List-Unsubscribe-Post: List-Unsubscribe=One-Click");
  }
  headers.push(
    hasAttachments
      ? `Content-Type: multipart/mixed; boundary="${mixedBoundary}"`
      : `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
  );

  const parts: string[] = [];
  if (hasAttachments) parts.push(`--${mixedBoundary}`);
  parts.push(`Content-Type: multipart/alternative; boundary="${altBoundary}"`);
  parts.push("");
  parts.push(`--${altBoundary}`);
  parts.push('Content-Type: text/plain; charset="UTF-8"');
  parts.push("Content-Transfer-Encoding: base64");
  parts.push("");
  parts.push(wrapB64(Buffer.from(o.text, "utf8").toString("base64")));
  parts.push(`--${altBoundary}`);
  parts.push('Content-Type: text/html; charset="UTF-8"');
  parts.push("Content-Transfer-Encoding: base64");
  parts.push("");
  parts.push(wrapB64(Buffer.from(o.html, "utf8").toString("base64")));
  parts.push(`--${altBoundary}--`);

  if (hasAttachments) {
    for (const att of o.attachments) {
      const ascii = safeAsciiFilename(att.name);
      parts.push(`--${mixedBoundary}`);
      parts.push(`Content-Type: ${att.type || "application/octet-stream"}; name="${ascii}"`);
      parts.push(`Content-Disposition: attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(att.name)}`);
      parts.push("Content-Transfer-Encoding: base64");
      parts.push("");
      parts.push(wrapB64(att.dataB64));
    }
    parts.push(`--${mixedBoundary}--`);
  }

  const message = headers.join("\r\n") + "\r\n\r\n" + parts.join("\r\n") + "\r\n";
  return Buffer.from(message, "utf8").toString("base64url");
}