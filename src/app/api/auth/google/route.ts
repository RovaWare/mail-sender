import { NextRequest } from "next/server";
import crypto from "node:crypto";
import { getCollections } from "@/db";
import { buildAuthUrl } from "@/lib/google";
import { getGoogleCreds, rememberAppOrigin, requestOrigin } from "@/lib/settings";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const creds = await getGoogleCreds();
  if (!creds) {
    return Response.json(
      { error: "Google connection is not set up yet. Open Settings to add your Google credentials." },
      { status: 400 },
    );
  }
  const origin = requestOrigin(req);
  await rememberAppOrigin(origin);
  const { oauthStates } = await getCollections();
  // Opportunistic cleanup of stale states.
  await oauthStates.deleteMany({ createdAt: { $lt: new Date(Date.now() - 60 * 60 * 1000) } });
  const state = crypto.randomUUID();
  await oauthStates.insertOne({ state, origin, createdAt: new Date() });
  const url = buildAuthUrl(creds.clientId, `${origin}/api/auth/google/callback`, state);
  return Response.redirect(url, 302);
}