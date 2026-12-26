import crypto from "node:crypto";
import { getCollections } from "@/db";
import type { CampaignDoc } from "@/db/schema";
import type { StoredAttachment } from "./types";
import { applyMergeTags, buildGreetingHtml, buildGreetingText } from "./emails";
import { GmailError } from "./google";
import { sendCampaignEmail } from "./mailer";
import { htmlToText, unsubscribeFooterHtml, unsubscribeFooterText } from "./mime";
import { getActiveProvider, getAppOrigin, getSendSettings } from "./settings";

type Handle = { stop: boolean };

export const HEARTBEAT_STALE_MS = 45_000;
const VERCEL_SLICE_MS = 230_000;

const g = globalThis as typeof globalThis & { __rovaMailQueue?: Map<string, Handle> };

function handles(): Map<string, Handle> {
  if (!g.__rovaMailQueue) g.__rovaMailQueue = new Map();
  return g.__rovaMailQueue;
}

export function isCampaignRunning(id: string): boolean {
  return handles().has(id);
}

export function isCampaignWorkerAlive(c: Pick<CampaignDoc, "id" | "workerHeartbeatAt">): boolean {
  if (handles().has(c.id)) return true;
  if (!c.workerHeartbeatAt) return false;
  return Date.now() - c.workerHeartbeatAt.getTime() < HEARTBEAT_STALE_MS;
}

export function signalStop(id: string): void {
  const h = handles().get(id);
  if (h) h.stop = true;
}

/** Run a campaign sending slice (safe inside Next.js `after()` on Vercel and locally). */
export async function runCampaignSlice(id: string): Promise<void> {
  if (handles().has(id)) return;
  const h: Handle = { stop: false };
  handles().set(id, h);
  try {
    await runCampaign(id, h);
  } catch (err) {
    console.error("[rova-mail] queue error", err);
    await pauseWithNote(id, "Sending hit an unexpected problem. Press Resume to try again.");
  } finally {
    handles().delete(id);
  }
}

/** Fire-and-forget helper for non-serverless environments. */
export function startCampaign(id: string): void {
  void runCampaignSlice(id);
}

async function pauseWithNote(id: string, note: string): Promise<void> {
  const { campaigns } = await getCollections();
  await campaigns.updateOne(
    { id },
    { $set: { status: "paused", statusNote: note, workerToken: null, workerHeartbeatAt: null } },
  );
}

async function countSentLast24h(): Promise<number> {
  const { campaignRecipients } = await getCollections();
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  return campaignRecipients.countDocuments({ status: "sent", sentAt: { $gte: since } });
}

async function markSent(recipientId: string, campaignId: string, messageId: string, attempts: number) {
  const { campaignRecipients, campaigns } = await getCollections();
  const res = await campaignRecipients.updateOne(
    { id: recipientId, status: "pending" },
    { $set: { status: "sent", gmailMessageId: messageId, sentAt: new Date(), attempts, error: null } },
  );
  if (res.modifiedCount > 0) {
    await campaigns.updateOne({ id: campaignId }, { $inc: { sentCount: 1 } });
  }
}

async function markFailed(recipientId: string, campaignId: string, error: string, attempts: number) {
  const { campaignRecipients, campaigns } = await getCollections();
  const res = await campaignRecipients.updateOne(
    { id: recipientId, status: "pending" },
    { $set: { status: "failed", error, attempts } },
  );
  if (res.modifiedCount > 0) {
    await campaigns.updateOne({ id: campaignId }, { $inc: { failedCount: 1 } });
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function interruptibleSleep(ms: number, h: Handle): Promise<void> {
  const end = Date.now() + ms;
  while (Date.now() < end && !h.stop) {
    await sleep(Math.min(250, Math.max(1, end - Date.now())));
  }
}

const RETRY_BACKOFF_MS = [5000, 15000];

async function runCampaign(id: string, h: Handle): Promise<void> {
  const { campaigns, campaignAttachments, campaignRecipients, suppressedEmails } = await getCollections();

  const myToken = crypto.randomUUID();
  const now = new Date();
  const staleBefore = new Date(now.getTime() - HEARTBEAT_STALE_MS);

  const claimed = await campaigns.findOneAndUpdate(
    {
      id,
      status: "sending",
      $or: [
        { workerHeartbeatAt: null },
        { workerHeartbeatAt: { $exists: false } },
        { workerHeartbeatAt: { $lt: staleBefore } },
      ],
    },
    { $set: { workerToken: myToken, workerHeartbeatAt: now } },
    { returnDocument: "after" },
  );
  if (!claimed) return;

  const sliceStartedAt = Date.now();
  const isVercel = process.env.VERCEL === "1";

  try {
    const attachmentDocs = await campaignAttachments.find({ campaignId: id }).sort({ index: 1 }).toArray();
    const attachments: StoredAttachment[] = attachmentDocs.map((a) => ({
      name: a.name,
      type: a.type,
      size: a.size,
      dataB64: a.dataB64,
    }));

    while (!h.stop) {
      if (isVercel && Date.now() - sliceStartedAt >= VERCEL_SLICE_MS) {
        return;
      }

      await campaigns.updateOne(
        { id, workerToken: myToken },
        { $set: { workerHeartbeatAt: new Date() } },
      );

      const c = await campaigns.findOne({ id });
      if (!c || c.status !== "sending" || c.workerToken !== myToken) return;

      const r = await campaignRecipients.findOne(
        { campaignId: id, status: "pending" },
        { sort: { createdAt: 1, _id: 1 } },
      );
      if (!r) {
        await campaigns.updateOne(
          { id },
          {
            $set: {
              status: "completed",
              completedAt: new Date(),
              statusNote: null,
              workerToken: null,
              workerHeartbeatAt: null,
            },
          },
        );
        return;
      }

      const { delayMs, dailyCap } = await getSendSettings();
      const sentToday = await countSentLast24h();
      if (sentToday >= dailyCap) {
        await pauseWithNote(
          id,
          `Daily safety limit of ${dailyCap} emails reached. Press Resume later to continue, or adjust the limit in Settings.`,
        );
        return;
      }

      const suppressed = await suppressedEmails.findOne({ email: r.email });
      if (suppressed) {
        await markFailed(r.id, id, "This person unsubscribed — skipped to respect their choice.", r.attempts);
        continue;
      }

      const provider = c.provider ?? (await getActiveProvider());
      const origin = await getAppOrigin();
      const unsubscribePageUrl = `${origin}/unsubscribe/${r.unsubscribeToken}`;
      const unsubscribeApiUrl = `${origin}/api/unsubscribe?token=${r.unsubscribeToken}`;
      const personalizedSubject =
        applyMergeTags(c.subject, r, { fallbackName: c.fallbackName }).replace(/[\r\n]+/g, " ").trim() || c.subject;
      const bodyWithTags = applyMergeTags(c.htmlBody, r, { fallbackName: c.fallbackName, html: true });
      const greetingHtml = c.greetingPrefix ? buildGreetingHtml(c.greetingPrefix, r, c.fallbackName) : "";
      const greetingText = c.greetingPrefix ? buildGreetingText(c.greetingPrefix, r, c.fallbackName) : "";
      const personalizedBody = greetingHtml + bodyWithTags;
      const html = c.includeUnsubscribe ? personalizedBody + unsubscribeFooterHtml(unsubscribePageUrl) : personalizedBody;
      const text =
        greetingText +
        htmlToText(bodyWithTags) +
        (c.includeUnsubscribe ? unsubscribeFooterText(unsubscribePageUrl) : "");

      let attempt = 0;
      let forceRefresh = false;
      let authRetried = false;

      while (!h.stop) {
        attempt += 1;
        await campaigns.updateOne(
          { id, workerToken: myToken },
          { $set: { workerHeartbeatAt: new Date() } },
        );
        try {
          const messageId = await sendCampaignEmail({
            provider,
            fromEmail: c.fromEmail,
            fromName: c.fromName,
            to: r.email,
            subject: personalizedSubject,
            html,
            text,
            attachments,
            unsubscribeApiUrl: c.includeUnsubscribe ? unsubscribeApiUrl : undefined,
            forceOAuthRefresh: forceRefresh,
          });
          forceRefresh = false;
          await markSent(r.id, id, messageId, attempt);
          break;
        } catch (err) {
          const ge = err instanceof GmailError ? err : new GmailError("network", "Unexpected problem while sending.");
          if (ge.kind === "daily") {
            await pauseWithNote(id, "Daily sending limit was reached. Press Resume tomorrow to continue.");
            return;
          }
          if (ge.kind === "auth") {
            if (provider === "gmail_oauth" && !authRetried) {
              authRetried = true;
              forceRefresh = true;
              continue;
            }
            await pauseWithNote(id, `${ge.message} Update Settings if needed, then press Resume.`);
            return;
          }
          if ((ge.kind === "rate" || ge.kind === "network") && attempt <= RETRY_BACKOFF_MS.length) {
            await interruptibleSleep(RETRY_BACKOFF_MS[attempt - 1], h);
            continue;
          }
          const friendly =
            ge.kind === "rate"
              ? "Email provider asked us to slow down, so this email was not sent. It is safe to retry later."
              : ge.message;
          await markFailed(r.id, id, friendly, attempt);
          break;
        }
      }

      if (h.stop) return;
      if (isVercel && Date.now() - sliceStartedAt >= VERCEL_SLICE_MS) {
        return;
      }
      // Quota-aware pacing: one email at a time, respecting provider limits.
      await interruptibleSleep(delayMs, h);
    }
  } finally {
    await campaigns.updateOne(
      { id, workerToken: myToken },
      { $set: { workerToken: null, workerHeartbeatAt: null } },
    );
  }
}
