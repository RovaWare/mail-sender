import type { CampaignStatus, RecipientStatus, SendProvider } from "@/lib/types";

export interface AppSettingDoc {
  key: string;
  value: string;
  updatedAt: Date;
}

export interface GmailAccountDoc {
  id: string;
  email: string;
  accessTokenEnc: string;
  refreshTokenEnc: string;
  expiresAt: Date;
  scope: string | null;
  connectedAt: Date;
  updatedAt: Date;
}

export interface CampaignDoc {
  id: string;
  /** Idempotency key from the browser so a double-click never sends twice. */
  clientToken: string;
  subject: string;
  htmlBody: string;
  fromEmail: string;
  fromName?: string | null;
  provider?: SendProvider;
  greetingPrefix?: string | null;
  fallbackName?: string;
  status: CampaignStatus;
  statusNote: string | null;
  workerToken?: string | null;
  workerHeartbeatAt?: Date | null;
  total: number;
  sentCount: number;
  failedCount: number;
  includeUnsubscribe: boolean;
  createdAt: Date;
  startedAt: Date | null;
  completedAt: Date | null;
}

export interface CampaignAttachmentDoc {
  campaignId: string;
  index: number;
  name: string;
  type: string;
  size: number;
  dataB64: string;
}

export interface CampaignRecipientDoc {
  id: string;
  campaignId: string;
  email: string;
  name?: string | null;
  status: RecipientStatus;
  attempts: number;
  error: string | null;
  gmailMessageId: string | null;
  unsubscribeToken: string;
  sentAt: Date | null;
  createdAt: Date;
}

export interface SuppressedEmailDoc {
  email: string;
  unsubscribedAt: Date;
}

export interface OAuthStateDoc {
  state: string;
  origin: string;
  createdAt: Date;
}
