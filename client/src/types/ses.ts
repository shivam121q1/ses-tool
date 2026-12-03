export type AccessMode = 'platform' | 'byok' | 'simulation';

export interface AuthStatus {
  passwordRequired: boolean;
  authenticated: boolean;
  credentialsLocked: boolean;
  platformAvailable?: boolean;
  modeChosen?: boolean;
  activeMode?: AccessMode;
}

export interface SesConfig {
  mode?: AccessMode;
  region: string;
  accessKeyIdMasked: string;
  hasSecret: boolean;
  hasSessionToken: boolean;
  defaultFrom: string;
  simulationMode: boolean;
  hasCredentials: boolean;
  credentialsLocked?: boolean;
  platformAvailable?: boolean;
  passwordRequired?: boolean;
  platformAuthenticated?: boolean;
}

export interface SesAccountStatus {
  mode: 'simulation' | 'live' | 'platform' | 'byok';
  region: string;
  sendingEnabled: boolean;
  productionAccessEnabled: boolean;
  enforcementStatus: string;
  sendQuota: {
    max24HourSend: number;
    maxSendRate: number;
    sentLast24Hours: number;
  };
  message?: string;
}

export interface SesIdentity {
  identityName: string;
  identityType: string;
  verificationStatus: string;
  sendingEnabled: boolean;
  dkimStatus: string;
  dkimTokens?: string[];
}

export interface LocalTemplate {
  id: string;
  name: string;
  category: string;
  subject: string;
  html: string;
  text: string;
  sampleData: Record<string, string>;
  updatedAt: string;
}

export interface CloudTemplateMeta {
  templateName: string;
  createdTimestamp?: string;
}

export interface CloudTemplateDetail {
  templateName: string;
  subject: string;
  html: string;
  text: string;
}

export interface EmailTag {
  name: string;
  value: string;
}

export interface BulkRecipient {
  email: string;
  data: Record<string, string>;
}

export interface SendHistoryEntry {
  id: string;
  timestamp: string;
  mode: string;
  type: 'single' | 'test' | 'bulk';
  status: string;
  messageId?: string;
  from: string;
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  renderedHtml?: string;
  variables?: Record<string, unknown>;
  attachmentsCount?: number;
  bulkCount?: number;
  sentCount?: number;
  failedCount?: number;
  error?: string;
  results?: Array<{
    email: string;
    status: string;
    messageId?: string;
    error?: string;
    subject?: string;
  }>;
}
