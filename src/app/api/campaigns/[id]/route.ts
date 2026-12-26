import { NextRequest } from "next/server";
import { getCollections } from "@/db";
import { isCampaignRunning } from "@/lib/queue";
import type { CampaignDetail, RecipientRow } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const { campaigns, campaignRecipients } = await getCollections();
  const c = await campaigns.findOne({ id });
  if (!c) return Response.json({ error: "Campaign not found." }, { status: 404 });

  // Recovery: if the server restarted mid-send, surface a resumable pause.
  if ((c.status === "sending" || c.status === "queued") && !isCampaignRunning(id)) {
    c.status = "paused";
    c.statusNote = "Sending was interrupted. Press Resume to continue where it stopped.";
    await campaigns.updateOne({ id }, { $set: { status: c.status, statusNote: c.statusNote } });
  }

  const recRows = await campaignRecipients
    .find({ campaignId: id })
    .sort({ createdAt: 1, _id: 1 })
    .limit(2000)
    .toArray();

  const recipients: RecipientRow[] = recRows.map((r) => ({
    email: r.email,
    name: r.name ?? null,
    status: r.status,
    error: r.error,
    sentAt: r.sentAt ? r.sentAt.toISOString() : null,
  }));

  const detail: CampaignDetail = {
    id: c.id,
    subject: c.subject,
    status: c.status,
    statusNote: c.statusNote,
    total: c.total,
    sent: c.sentCount,
    failed: c.failedCount,
    createdAt: c.createdAt.toISOString(),
    completedAt: c.completedAt ? c.completedAt.toISOString() : null,
    fromEmail: c.fromEmail,
    includeUnsubscribe: c.includeUnsubscribe,
    htmlBody: c.htmlBody,
    remaining: Math.max(0, c.total - c.sentCount - c.failedCount),
    running: isCampaignRunning(id),
    recipients,
  };
  return Response.json(detail);
}