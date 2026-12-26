import { serverErrorResponse } from "@/db";
import { disconnectCurrentSender } from "@/lib/mailer";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    await disconnectCurrentSender();
    return Response.json({ ok: true });
  } catch (err) {
    return serverErrorResponse(err, "api/gmail/disconnect POST");
  }
}
