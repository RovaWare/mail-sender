import { MongoClient, type Collection, type Db } from "mongodb";
import type {
  AppSettingDoc,
  CampaignAttachmentDoc,
  CampaignDoc,
  CampaignRecipientDoc,
  GmailAccountDoc,
  OAuthStateDoc,
  SuppressedEmailDoc,
} from "./schema";

type GlobalMongoState = {
  clientPromise: Promise<MongoClient> | null;
  indexesPromise: Promise<void> | null;
};

const globalForDb = globalThis as typeof globalThis & {
  __rovawareMongo?: GlobalMongoState;
};

const mongoState: GlobalMongoState =
  globalForDb.__rovawareMongo ?? { clientPromise: null, indexesPromise: null };

if (process.env.NODE_ENV !== "production") {
  globalForDb.__rovawareMongo = mongoState;
}

function resolveDatabase(client: MongoClient, uri: string): Db {
  const explicit = process.env.MONGODB_DB?.trim();
  if (explicit) return client.db(explicit);
  const db = client.db();
  if (db.databaseName === "test" && !/\/test(\?|$)/i.test(uri)) {
    return client.db("rovaware_mail");
  }
  return db;
}

async function getClient(): Promise<{ client: MongoClient; uri: string }> {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    throw new Error("MONGODB_URI is required");
  }
  if (!mongoState.clientPromise) {
    const client = new MongoClient(uri, { serverSelectionTimeoutMS: 8000 });
    mongoState.clientPromise = client.connect().catch((err) => {
      mongoState.clientPromise = null;
      mongoState.indexesPromise = null;
      throw err;
    });
  }
  const client = await mongoState.clientPromise;
  return { client, uri };
}

async function ensureIndexes(db: Db): Promise<void> {
  if (!mongoState.indexesPromise) {
    mongoState.indexesPromise = Promise.all([
      db.collection("app_settings").createIndex({ key: 1 }, { unique: true }),
      db.collection("gmail_accounts").createIndex({ email: 1 }, { unique: true }),
      db.collection("gmail_accounts").createIndex({ id: 1 }, { unique: true }),
      db.collection("gmail_accounts").createIndex({ updatedAt: -1 }),
      db.collection("campaigns").createIndex({ id: 1 }, { unique: true }),
      db.collection("campaigns").createIndex({ clientToken: 1 }, { unique: true }),
      db.collection("campaigns").createIndex({ createdAt: -1 }),
      db.collection("campaign_attachments").createIndex({ campaignId: 1, index: 1 }),
      db.collection("campaign_recipients").createIndex({ id: 1 }, { unique: true }),
      db.collection("campaign_recipients").createIndex({ unsubscribeToken: 1 }, { unique: true }),
      db.collection("campaign_recipients").createIndex({ campaignId: 1, status: 1, createdAt: 1 }),
      db.collection("campaign_recipients").createIndex({ sentAt: 1 }),
      db.collection("suppressed_emails").createIndex({ email: 1 }, { unique: true }),
      db.collection("oauth_states").createIndex({ state: 1 }, { unique: true }),
      db.collection("oauth_states").createIndex({ createdAt: 1 }),
    ])
      .then(() => undefined)
      .catch((err) => {
        mongoState.indexesPromise = null;
        throw err;
      });
  }
  await mongoState.indexesPromise;
}

export async function getDb(): Promise<Db> {
  const { client, uri } = await getClient();
  const db = resolveDatabase(client, uri);
  await ensureIndexes(db);
  return db;
}

export function describeDbError(err: unknown): string {
  const name = err instanceof Error ? err.name : "";
  const msg = err instanceof Error ? err.message : String(err ?? "");
  if (msg.includes("MONGODB_URI is required")) {
    return "MONGODB_URI is missing in environment variables. Add it in Vercel Settings → Environment Variables and redeploy.";
  }
  if (/auth|authentication failed|bad auth/i.test(msg)) {
    return "MongoDB authentication failed. Check the username/password in MONGODB_URI.";
  }
  if (/ServerSelection|ENOTFOUND|ECONNREFUSED|timed out|SSL|TLS|topology/i.test(`${name} ${msg}`)) {
    return "Could not reach MongoDB Atlas. Allow 0.0.0.0/0 in Atlas Network Access and recheck MONGODB_URI.";
  }
  return "Could not connect to MongoDB database.";
}

export function serverErrorResponse(err: unknown, context: string): Response {
  console.error(`[${context}] error:`, err instanceof Error ? err.message : err);
  return Response.json({ error: describeDbError(err) }, { status: 500 });
}

export type Collections = {
  db: Db;
  appSettings: Collection<AppSettingDoc>;
  gmailAccounts: Collection<GmailAccountDoc>;
  campaigns: Collection<CampaignDoc>;
  campaignAttachments: Collection<CampaignAttachmentDoc>;
  campaignRecipients: Collection<CampaignRecipientDoc>;
  suppressedEmails: Collection<SuppressedEmailDoc>;
  oauthStates: Collection<OAuthStateDoc>;
};

export async function getCollections(): Promise<Collections> {
  const db = await getDb();
  return {
    db,
    appSettings: db.collection<AppSettingDoc>("app_settings"),
    gmailAccounts: db.collection<GmailAccountDoc>("gmail_accounts"),
    campaigns: db.collection<CampaignDoc>("campaigns"),
    campaignAttachments: db.collection<CampaignAttachmentDoc>("campaign_attachments"),
    campaignRecipients: db.collection<CampaignRecipientDoc>("campaign_recipients"),
    suppressedEmails: db.collection<SuppressedEmailDoc>("suppressed_emails"),
    oauthStates: db.collection<OAuthStateDoc>("oauth_states"),
  };
}
