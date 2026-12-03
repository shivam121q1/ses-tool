import type {
  AccessMode,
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

const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

const STORAGE_KEYS = {
  platformToken: 'ses_platform_token',
  mode: 'ses_active_mode',
  byok: 'ses_byok_creds',
};

export interface FrontendByokCreds {
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string;
  defaultFrom?: string;
}

export function getStoredPlatformToken(): string {
  return sessionStorage.getItem(STORAGE_KEYS.platformToken) || '';
}

export function setStoredPlatformToken(token: string) {
  if (token) {
    sessionStorage.setItem(STORAGE_KEYS.platformToken, token);
  } else {
    sessionStorage.removeItem(STORAGE_KEYS.platformToken);
  }
}

export function getStoredMode(): AccessMode | null {
  const val = sessionStorage.getItem(STORAGE_KEYS.mode);
  if (val === 'platform' || val === 'byok' || val === 'simulation') return val;
  return null;
}

export function setStoredMode(mode: AccessMode | null) {
  if (mode) {
    sessionStorage.setItem(STORAGE_KEYS.mode, mode);
  } else {
    sessionStorage.removeItem(STORAGE_KEYS.mode);
  }
}

export function getStoredByokCreds(): FrontendByokCreds | null {
  try {
    const raw =
      localStorage.getItem(STORAGE_KEYS.byok) || sessionStorage.getItem(STORAGE_KEYS.byok);
    if (!raw) return null;
    return JSON.parse(raw) as FrontendByokCreds;
  } catch {
    return null;
  }
}

export function setStoredByokCreds(creds: FrontendByokCreds | null, rememberInBrowser = false) {
  localStorage.removeItem(STORAGE_KEYS.byok);
  sessionStorage.removeItem(STORAGE_KEYS.byok);
  if (!creds) return;
  const serialized = JSON.stringify(creds);
  if (rememberInBrowser) {
    localStorage.setItem(STORAGE_KEYS.byok, serialized);
  } else {
    sessionStorage.setItem(STORAGE_KEYS.byok, serialized);
  }
}

function buildAuthAndByokHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  const token = getStoredPlatformToken();
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  const mode = getStoredMode();
  if (mode) {
    headers['x-ses-mode'] = mode;
  }
  if (mode === 'byok') {
    const byok = getStoredByokCreds();
    if (byok?.accessKeyId && byok?.secretAccessKey) {
      headers['x-aws-region'] = byok.region || 'us-east-1';
      headers['x-aws-access-key-id'] = byok.accessKeyId;
      headers['x-aws-secret-access-key'] = byok.secretAccessKey;
      if (byok.sessionToken) headers['x-aws-session-token'] = byok.sessionToken;
      if (byok.defaultFrom) headers['x-ses-default-from'] = byok.defaultFrom;
    }
  }
  return headers;
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const mergedHeaders = {
    ...buildAuthAndByokHeaders(),
    ...((options?.headers as Record<string, string>) || {}),
  };

  const res = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    ...options,
    headers: mergedHeaders,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  getAuthStatus: () => request<AuthStatus>('/api/auth/status'),

  login: async (password: string) => {
    const res = await request<{
      ok: boolean;
      authenticated: boolean;
      activeMode?: AccessMode;
      token?: string;
    }>('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    });
    if (res.token) setStoredPlatformToken(res.token);
    setStoredMode('platform');
    return res;
  },

  logout: async () => {
    setStoredPlatformToken('');
    setStoredMode(null);
    return request<{ ok: boolean; authenticated: boolean }>('/api/auth/logout', {
      method: 'POST',
    });
  },

  getConfig: () => request<SesConfig>('/api/config'),

  updateConfig: async (body: {
    mode?: AccessMode;
    region?: string;
    accessKeyId?: string;
    secretAccessKey?: string;
    sessionToken?: string;
    defaultFrom?: string;
    simulationMode?: boolean;
    saveToEnv?: boolean;
    rememberInBrowser?: boolean;
  }) => {
    if (body.mode) {
      setStoredMode(body.mode);
    }
    if (body.mode === 'byok' && body.accessKeyId && body.secretAccessKey) {
      setStoredByokCreds(
        {
          region: body.region || 'us-east-1',
          accessKeyId: body.accessKeyId,
          secretAccessKey: body.secretAccessKey,
          sessionToken: body.sessionToken || '',
          defaultFrom: body.defaultFrom || '',
        },
        Boolean(body.rememberInBrowser)
      );
    }
    return request<SesConfig>('/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  },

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
