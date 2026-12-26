import crypto from "node:crypto";
import { NextRequest, after } from "next/server";
import { MongoServerError } from "mongodb";
import sanitizeHtml from "sanitize-html";
import { getCollections, serverErrorResponse } from "@/db";
import type { CampaignDoc } from "@/db/schema";
import { cleanGreetingPrefix, cleanRecipientName, isValidEmail } from "@/lib/emails";
import { getActiveSender } from "@/lib/mailer";
import { htmlToText } from "@/lib/mime";
import { runCampaignSlice } from "@/lib/queue";
import { rememberAppOrigin, requestOrigin } from "@/lib/settings";
import type { CampaignSummary, RecipientInput, StartCampaignBody, StoredAttachment } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const MAX_RECIPIENTS = 2000;
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_TOTAL_BYTES = 15 * 1024 * 1024;

function toSummary(c: CampaignDoc): CampaignSummary {
  return {
    id: c.id,
    subject: c.subject,
    status: c.status,
    statusNote: c.statusNote,
    total: c.total,
    sent: c.sentCount,
    failed: c.failedCount,
    createdAt: c.createdAt.toISOString(),
    completedAt: c.completedAt ? c.completedAt.toISOString() : null,
  };
}

export async function GET() {
  try {
    const { campaigns } = await getCollections();
    const rows = await campaigns.find({}).sort({ createdAt: -1 }).limit(25).toArray();
    return Response.json({ campaigns: rows.map(toSummary) });
  } catch (err) {
    return serverErrorResponse(err, "api/campaigns GET");
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => null)) as StartCampaignBody | null;
    if (!body || typeof body.clientToken !== "string" || body.clientToken.length < 8) {
      return Response.json({ error: "Invalid request. Please refresh the page and try again." }, { status: 400 });
    }

    const { campaigns, campaignAttachments, campaignRecipients } = await getCollections();

    // Idempotency: a repeated request with the same token returns the existing campaign.
    const existing = await campaigns.findOne({ clientToken: body.clientToken });
    if (existing) {
      return Response.json({ id: existing.id, existing: true });
    }

    if (body.consent !== true) {
      return Response.json(
        { error: "Please confirm that your recipients agreed to receive this email." },
        { status: 400 },
      );
    }
    const sender = await getActiveSender();
    if (!sender) {
      return Response.json({ error: "Set up your email sender first (Step 1)." }, { status: 400 });
    }

    const subject = String(body.subject ?? "").trim().slice(0, 500);
    if (!subject) return Response.json({ error: "Please add an email subject (Step 3)." }, { status: 400 });

    const cleanHtml = sanitizeHtml(String(body.html ?? ""), {
      allowedTags: ["p", "br", "b", "strong", "i", "em", "u", "a", "ul", "ol", "li", "div", "span", "blockquote", "h1", "h2", "h3"],
      allowedAttributes: { a: ["href", "target", "rel"] },
      allowedSchemes: ["http", "https", "mailto"],
      transformTags: {
        a: sanitizeHtml.simpleTransform("a", { target: "_blank", rel: "noopener noreferrer" }),
      },
    });
    const attachments: StoredAttachment[] = Array.isArray(body.attachments) ? body.attachments.slice(0, 10) : [];
    let totalBytes = 0;
    for (const a of attachments) {
      if (!a || typeof a.dataB64 !== "string" || typeof a.name !== "string") {
        return Response.json({ error: "One of the attachments is invalid. Please re-add it." }, { status: 400 });
      }
      const size = Buffer.byteLength(a.dataB64, "base64");
      if (size > MAX_FILE_BYTES) {
        return Response.json({ error: `"${a.name}" is larger than 10 MB. Please use a smaller file.` }, { status: 400 });
      }
      totalBytes += size;
      a.size = size;
      a.name = a.name.slice(0, 200);
      a.type = /^[\w.+-]+\/[\w.+-]+$/.test(a.type ?? "") ? a.type : "application/octet-stream";
    }
    if (totalBytes > MAX_TOTAL_BYTES) {
      return Response.json({ error: "Attachments are too big together. Keep them under 15 MB in total." }, { status: 400 });
    }
    if (!htmlToText(cleanHtml).trim() && attachments.length === 0) {
      return Response.json({ error: "Please write your message (Step 3)." }, { status: 400 });
    }

    const recipientMap = new Map<string, RecipientInput>();
    for (const item of Array.isArray(body.recipients) ? body.recipients : []) {
      const rawEmail = typeof item === "string" ? item : item?.email;
      const email = String(rawEmail ?? "").toLowerCase().trim();
      if (!isValidEmail(email)) continue;
      const name = typeof item === "string" ? "" : cleanRecipientName(item?.name);
      const prev = recipientMap.get(email);
      if (!prev) recipientMap.set(email, { email, name: name || null });
      else if (!prev.name && name) prev.name = name;
    }
    const recipients = [...recipientMap.values()];
    if (recipients.length === 0) {
      return Response.json({ error: "Add at least one valid email address (Step 2)." }, { status: 400 });
    }
    if (recipients.length > MAX_RECIPIENTS) {
      return Response.json(
        { error: `One campaign can go to at most ${MAX_RECIPIENTS} people. Please split your list.` },
        { status: 400 },
      );
    }
    const fallbackName = cleanRecipientName(body.fallbackName).slice(0, 60) || "there";
    const greetingPrefix = body.greetingPrefix ? cleanGreetingPrefix(body.greetingPrefix) || "Hi" : null;

    await rememberAppOrigin(requestOrigin(req));

    const id = crypto.randomUUID();
    const now = new Date();
    try {
      await campaigns.insertOne({
        id,
        clientToken: body.clientToken,
        subject,
        htmlBody: cleanHtml,
        fromEmail: sender.email,
        fromName: sender.name,
        provider: sender.provider,
        greetingPrefix,
        fallbackName,
        status: "queued",
        statusNote: null,
        total: recipients.length,
        sentCount: 0,
        failedCount: 0,
        includeUnsubscribe: body.includeUnsubscribe !== false,
        createdAt: now,
        startedAt: null,
        completedAt: null,
      });
    } catch (err) {
      if (err instanceof MongoServerError && err.code === 11000) {
        const again = await campaigns.findOne({ clientToken: body.clientToken });
        if (again) return Response.json({ id: again.id, existing: true });
      }
      throw err;
    }

    if (attachments.length > 0) {
      await campaignAttachments.insertMany(
        attachments.map((a, index) => ({
          campaignId: id,
          index,
          name: a.name,
          type: a.type,
          size: a.size,
          dataB64: a.dataB64,
        })),
      );
    }

    for (let i = 0; i < recipients.length; i += 500) {
      await campaignRecipients.insertMany(
        recipients.slice(i, i + 500).map((r) => ({
          id: crypto.randomUUID(),
          campaignId: id,
          email: r.email,
          name: r.name ?? null,
          status: "pending" as const,
          attempts: 0,
          error: null,
          gmailMessageId: null,
          unsubscribeToken: crypto.randomUUID(),
          sentAt: null,
          createdAt: now,
        })),
      );
    }

    await campaigns.updateOne(
      { id },
      { $set: { status: "sending", startedAt: new Date(), workerToken: null, workerHeartbeatAt: null } },
    );
    after(() => runCampaignSlice(id));

    return Response.json({ id });
  } catch (err) {
    return serverErrorResponse(err, "api/campaigns POST");
  }
}