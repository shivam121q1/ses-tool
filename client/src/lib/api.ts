import type {
  AuthStatus,
  SesConfig,
  SesAccountStatus,
  SesIdentity,
  LocalTemplate,
  CloudTemplateMeta,
  CloudTemplateDetail,
  SendHistoryEntry,
  BulkRecipient,
  EmailTag,
} from '../types/ses';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, { credentials: 'include', ...options });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  getAuthStatus: () => request<AuthStatus>('/api/auth/status'),

  login: (password: string) =>
    request<{ ok: boolean; authenticated: boolean }>('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    }),

  logout: () =>
    request<{ ok: boolean; authenticated: boolean }>('/api/auth/logout', {
      method: 'POST',
    }),

  getConfig: () => request<SesConfig>('/api/config'),

  updateConfig: (body: {
    mode?: 'platform' | 'byok' | 'simulation';
    region?: string;
    accessKeyId?: string;
    secretAccessKey?: string;
    sessionToken?: string;
    defaultFrom?: string;
    simulationMode?: boolean;
    saveToEnv?: boolean;
  }) =>
    request<SesConfig>('/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),

  getAccount: () => request<SesAccountStatus>('/api/account'),

  getIdentities: () => request<{ identities: SesIdentity[] }>('/api/identities'),

  createIdentity: (identity: string) =>
    request<SesIdentity>('/api/identities', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identity }),
    }),

  deleteIdentity: (identity: string) =>
    request<{ deleted: boolean }>(`/api/identities/${encodeURIComponent(identity)}`, {
      method: 'DELETE',
    }),

  getConfigurationSets: () =>
    request<{ configurationSets: string[] }>('/api/configuration-sets'),

  getLocalTemplates: () =>
    request<{ templates: LocalTemplate[] }>('/api/templates/local'),

  saveLocalTemplate: (tpl: Partial<LocalTemplate>) =>
    request<{ template: LocalTemplate }>('/api/templates/local', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(tpl),
    }),

  deleteLocalTemplate: (id: string) =>
    request<{ deleted: boolean }>(`/api/templates/local/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  getCloudTemplates: () =>
    request<{ templates: CloudTemplateMeta[] }>('/api/templates/cloud'),

  getCloudTemplate: (name: string) =>
    request<{ template: CloudTemplateDetail }>(`/api/templates/cloud/${encodeURIComponent(name)}`),

  saveCloudTemplate: (tpl: {
    templateName: string;
    subject: string;
    html: string;
    text?: string;
  }) =>
    request<{ templateName: string; action?: string }>('/api/templates/cloud', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(tpl),
    }),

  deleteCloudTemplate: (name: string) =>
    request<{ deleted: boolean }>(`/api/templates/cloud/${encodeURIComponent(name)}`, {
      method: 'DELETE',
    }),

  htmlToText: (html: string) =>
    request<{ text: string }>('/api/templates/html-to-text', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ html }),
    }),

  sendSingleEmail: (
    payload: {
      from: string;
      to: string[];
      cc: string[];
      bcc: string[];
      replyTo: string[];
      subject: string;
      html: string;
      text: string;
      variables: Record<string, string>;
      useCloudTemplate?: boolean;
      cloudTemplateName?: string;
      configurationSetName?: string;
      tags?: EmailTag[];
      isTest?: boolean;
    },
    attachments: File[]
  ) => {
    if (attachments.length > 0) {
      const form = new FormData();
      form.append('payload', JSON.stringify(payload));
      attachments.forEach((file) => form.append('attachments', file));
      return request<{ ok: boolean; simulated: boolean; messageId: string; log: SendHistoryEntry }>(
        '/api/send',
        { method: 'POST', body: form }
      );
    }
    return request<{ ok: boolean; simulated: boolean; messageId: string; log: SendHistoryEntry }>(
      '/api/send',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    );
  },

  sendBulkEmails: (payload: {
    from: string;
    replyTo: string[];
    subject: string;
    html: string;
    text: string;
    defaultVariables: Record<string, string>;
    recipients: BulkRecipient[];
    useCloudTemplate?: boolean;
    cloudTemplateName?: string;
    configurationSetName?: string;
    tags?: EmailTag[];
  }) =>
    request<{
      ok: boolean;
      simulated: boolean;
      total: number;
      sent: number;
      failed: number;
      results: Array<{ email: string; status: string; messageId?: string; error?: string }>;
      log: SendHistoryEntry;
    }>('/api/send/bulk', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  getHistory: () => request<{ history: SendHistoryEntry[] }>('/api/history'),

  clearHistory: () => request<{ cleared: boolean }>('/api/history', { method: 'DELETE' }),
};
