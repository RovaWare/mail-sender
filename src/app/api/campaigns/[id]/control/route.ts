import { NextRequest } from "next/server";
import { getCollections } from "@/db";
import { getActiveSender } from "@/lib/mailer";
import { signalStop, startCampaign } from "@/lib/queue";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = (await req.json().catch(() => ({}))) as { action?: string };
  const { campaigns } = await getCollections();
  const c = await campaigns.findOne({ id });
  if (!c) return Response.json({ error: "Campaign not found." }, { status: 404 });

  if (body.action === "pause") {
    if (c.status !== "sending" && c.status !== "queued") {
      return Response.json({ error: "This campaign is not sending right now." }, { status: 400 });
    }
    signalStop(id);
    await campaigns.updateOne(
      { id },
      { $set: { status: "paused", statusNote: "Paused by you. The email being sent right now will finish first." } },
    );
    return Response.json({ ok: true, status: "paused" });
  }

  if (body.action === "resume") {
    if (c.status !== "paused") {
      return Response.json({ error: "This campaign is not paused." }, { status: 400 });
    }
    const sender = await getActiveSender();
    if (!sender) {
      return Response.json({ error: "Set up your email sender again before resuming (Step 1)." }, { status: 400 });
    }
    await campaigns.updateOne(
      { id },
      {
        $set: {
          status: "sending",
          statusNote: null,
          startedAt: c.startedAt ?? new Date(),
          provider: sender.provider,
          fromEmail: sender.email,
          fromName: sender.name,
        },
      },
    );
    startCampaign(id);
    return Response.json({ ok: true, status: "sending" });
  }

  if (body.action === "cancel") {
    if (c.status === "completed" || c.status === "cancelled") {
      return Response.json({ error: "This campaign has already finished." }, { status: 400 });
    }
    signalStop(id);
    await campaigns.updateOne(
      { id },
      { $set: { status: "cancelled", completedAt: new Date(), statusNote: "Stopped by you. Remaining emails were not sent." } },
    );
    return Response.json({ ok: true, status: "cancelled" });
  }

  return Response.json({ error: "Unknown action." }, { status: 400 });
}