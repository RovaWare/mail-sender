import { describeDbError, getDb } from "@/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = await getDb();
    await db.command({ ping: 1 });
    return Response.json({ ok: true });
  } catch (err) {
    console.error("[health] db check failed:", err instanceof Error ? err.message : err);
    return Response.json({ ok: false, error: describeDbError(err) }, { status: 500 });
  }
}
