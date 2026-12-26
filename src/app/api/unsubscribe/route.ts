import { NextRequest } from "next/server";
import { getCollections, serverErrorResponse } from "@/db";
import { requestOrigin } from "@/lib/settings";

export const dynamic = "force-dynamic";

function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  const visible = local.slice(0, 2);
  return `${visible}${"*".repeat(Math.max(1, local.length - 2))}@${domain}`;
}

async function processUnsubscribe(token: string | null) {
  if (!token) return Response.json({ error: "This unsubscribe link is invalid." }, { status: 400 });
  try {
    const { campaignRecipients, suppressedEmails } = await getCollections();
    const r = await campaignRecipients.findOne({ unsubscribeToken: token });
    if (!r) return Response.json({ error: "This unsubscribe link is invalid or has expired." }, { status: 404 });
    await suppressedEmails.updateOne(
      { email: r.email },
      { $setOnInsert: { email: r.email, unsubscribedAt: new Date() } },
      { upsert: true },
    );
    return Response.json({ ok: true, email: maskEmail(r.email) });
  } catch (err) {
    return serverErrorResponse(err, "api/unsubscribe");
  }
}

/** One-click unsubscribe (List-Unsubscribe-Post) and confirmation from the page. */
export async function POST(req: NextRequest) {
  const url = new URL(req.url);
  let token = url.searchParams.get("token");
  if (!token) {
    const text = await req.text().catch(() => "");
    try {
      token = (JSON.parse(text) as { token?: string }).token ?? null;
    } catch {
      token = new URLSearchParams(text).get("token");
    }
  }
  return processUnsubscribe(token);
}

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const token = url.searchParams.get("token");
  if (!token) return Response.json({ error: "Missing token." }, { status: 400 });
  return Response.redirect(`${requestOrigin(req)}/unsubscribe/${token}`, 302);
}