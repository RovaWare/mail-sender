export type ToastFn = (type: "success" | "error" | "info", message: string) => void;

export type SendProvider = "gmail_smtp" | "brevo" | "resend" | "gmail_oauth";

export type GmailStatus = {
  provider: SendProvider;
  configured: boolean;
  fromEnv: boolean;
  connected: boolean;
  email: string | null;
  senderName: string | null;
};

export type SettingsData = GmailStatus & {
  clientId: string | null;
  redirectUri: string;
  delayMs: number;
  dailyCap: number;
  smtpEmail: string | null;
  smtpConfigured: boolean;
  brevoEmail: string | null;
  brevoConfigured: boolean;
  resendEmail: string | null;
  resendConfigured: boolean;
  oauthConfigured: boolean;
  oauthFromEnv: boolean;
};

export type CampaignStatus = "queued" | "sending" | "paused" | "completed" | "cancelled";
export type RecipientStatus = "pending" | "sent" | "failed";

export type RecipientInput = {
  email: string;
  name?: string | null;
};

export type CampaignSummary = {
  id: string;
  subject: string;
  status: CampaignStatus;
  statusNote: string | null;
  total: number;
  sent: number;
  failed: number;
  createdAt: string;
  completedAt: string | null;
};

export type RecipientRow = {
  email: string;
  name: string | null;
  status: RecipientStatus;
  error: string | null;
  sentAt: string | null;
};

export type CampaignDetail = CampaignSummary & {
  fromEmail: string;
  includeUnsubscribe: boolean;
  htmlBody: string;
  remaining: number;
  running: boolean;
  recipients: RecipientRow[];
};

export type StoredAttachment = {
  name: string;
  type: string;
  size: number;
  dataB64: string;
};

export type StartCampaignBody = {
  clientToken: string;
  subject: string;
  html: string;
  greetingPrefix?: string | null;
  fallbackName?: string;
  recipients: (string | RecipientInput)[];
  attachments: StoredAttachment[];
  consent: boolean;
  includeUnsubscribe: boolean;
};
