import { getSenderStatus } from "@/lib/mailer";

export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json(await getSenderStatus());
}
