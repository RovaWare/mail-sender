import { NextRequest } from "next/server";
import { getCollections } from "@/db";

export const dynamic = "force-dynamic";

function csvCell(value: string): string {
  if (/[",\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const { campaigns, campaignRecipients } = await getCollections();
  const c = await campaigns.findOne({ id });
  if (!c) return Response.json({ error: "Campaign not found." }, { status: 404 });

  const recRows = await campaignRecipients
    .find({ campaignId: id })
    .sort({ createdAt: 1, _id: 1 })
    .toArray();

  const lines: string[] = [];
  lines.push(["Name", "Email", "Status", "Details", "Sent At (UTC)"].map(csvCell).join(","));
  for (const r of recRows) {
    const status =
      r.status === "sent" ? "Sent" : r.status === "failed" ? "Failed" : c.status === "cancelled" ? "Not sent" : "Pending";
    lines.push(
      [r.name ?? "", r.email, status, r.error ?? "", r.sentAt ? r.sentAt.toISOString() : ""].map(csvCell).join(","),
    );
  }
  const csv = "\uFEFF" + lines.join("\r\n") + "\r\n";
  const dateStamp = c.createdAt.toISOString().slice(0, 10);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="rovaware-report-${dateStamp}.csv"`,
    },
  });
}