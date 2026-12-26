import { NextRequest } from "next/server";
import { getCollections } from "@/db";
import { exchangeCode, fetchUserEmail, saveAccount } from "@/lib/google";

export const dynamic = "force-dynamic";

function redirectBack(origin: string, params: string): Response {
  return Response.redirect(`${origin}/?${params}`, 302);
}

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const error = url.searchParams.get("error");

  let origin = process.env.APP_URL || url.origin;

  // Validate the CSRF state token before doing anything else.
  if (state) {
    const { oauthStates } = await getCollections();
    const row = await oauthStates.findOneAndDelete({ state });
    if (row) {
      origin = row.origin;
      const fresh = Date.now() - row.createdAt.getTime() < 10 * 60 * 1000;
      if (!fresh) return redirectBack(origin, "gmail=error&reason=Sign-in%20took%20too%20long.%20Please%20try%20again.");
      if (error) return redirectBack(origin, "gmail=cancelled");
      if (!code) return redirectBack(origin, "gmail=error");
      try {
        const tokens = await exchangeCode(code, `${origin}/api/auth/google/callback`);
        const email = await fetchUserEmail(tokens.access_token);
        await saveAccount({ ...tokens, email });
        return redirectBack(origin, "gmail=connected");
      } catch (err) {
        const message = err instanceof Error ? err.message : "Could not connect Gmail.";
        return redirectBack(origin, `gmail=error&reason=${encodeURIComponent(message)}`);
      }
    }
  }

  if (error) return redirectBack(origin, "gmail=cancelled");
  return redirectBack(origin, "gmail=error&reason=Sign-in%20could%20not%20be%20verified.%20Please%20try%20again.");
}