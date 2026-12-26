import { disconnectCurrentSender } from "@/lib/mailer";

export const dynamic = "force-dynamic";

export async function POST() {
  await disconnectCurrentSender();
  return Response.json({ ok: true });
}
