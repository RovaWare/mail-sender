import { describeDbError } from "@/db";
import { getSenderStatus } from "@/lib/mailer";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return Response.json(await getSenderStatus());
  } catch (err) {
    console.error("[gmail/status] failed:", err instanceof Error ? err.message : err);
    return Response.json({ error: describeDbError(err) }, { status: 500 });
  }
}
