import { NextRequest, after } from "next/server";
import { getCollections, serverErrorResponse } from "@/db";
import { HEARTBEAT_STALE_MS, isCampaignWorkerAlive, runCampaignSlice } from "@/lib/queue";
import type { CampaignDetail, RecipientRow } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const { campaigns, campaignRecipients } = await getCollections();
    const c = await campaigns.findOne({ id });
    if (!c) return Response.json({ error: "Campaign not found." }, { status: 404 });

    let running = isCampaignWorkerAlive(c);

    if ((c.status === "sending" || c.status === "queued") && !running) {
      if (c.workerHeartbeatAt && Date.now() - c.workerHeartbeatAt.getTime() >= HEARTBEAT_STALE_MS) {
        // Previous worker crashed mid-flight — pause cleanly so the user can resume.
        c.status = "paused";
        c.statusNote = "Sending was interrupted. Press Resume to continue where it stopped.";
        await campaigns.updateOne(
          { id },
          { $set: { status: c.status, statusNote: c.statusNote, workerToken: null, workerHeartbeatAt: null } },
        );
      } else if (c.status === "sending") {
        // Clean hand-off between serverless slices (or initial grace window).
        const startedAgoMs = c.startedAt ? Date.now() - c.startedAt.getTime() : 999_999;
        if (startedAgoMs >= 5_000) {
          after(() => runCampaignSlice(id));
        }
        running = true;
      }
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
      running,
      recipients,
    };
    return Response.json(detail);
  } catch (err) {
    return serverErrorResponse(err, "api/campaigns/[id] GET");
  }
}
