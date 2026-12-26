import { getCollections } from "@/db";
import UnsubscribeCard from "./UnsubscribeCard";

export const dynamic = "force-dynamic";

function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  return `${local.slice(0, 2)}${"*".repeat(Math.max(1, local.length - 2))}@${domain}`;
}

export default async function UnsubscribePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const { campaignRecipients } = await getCollections();
  const row = await campaignRecipients.findOne({ unsubscribeToken: token }, { projection: { email: 1 } });
  const email = row?.email ? maskEmail(row.email) : null;
  return <UnsubscribeCard token={token} email={email} />;
}