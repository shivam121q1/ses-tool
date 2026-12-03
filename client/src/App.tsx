import { useCallback, useEffect, useState } from 'react';
import {
  Mail,
  LayoutTemplate,
  ShieldCheck,
  History,
  Settings,
  FlaskConical,
  CheckCircle2,
  AlertCircle,
  Info,
  X,
  Lock,
  LogOut,
} from 'lucide-react';
import type {
  AuthStatus,
  CloudTemplateMeta,
  LocalTemplate,
  SendHistoryEntry,
  SesAccountStatus,
  SesConfig,
  SesIdentity,
} from './types/ses';
import { api } from './lib/api';
import { ComposerView, type ComposerDraft } from './components/ComposerView';
import { TemplatesView } from './components/TemplatesView';
import { IdentitiesView } from './components/IdentitiesView';
import { HistoryView } from './components/HistoryView';
import { SettingsModal } from './components/SettingsModal';
import { LoginGate } from './components/LoginGate';

type NavTab = 'composer' | 'templates' | 'identities' | 'history';

interface Toast {
  id: number;
  type: 'success' | 'error' | 'info';
  message: string;
}

const DEFAULT_DRAFT: ComposerDraft = {
  templateName: 'Welcome Onboarding',
  from: 'no-reply@example.com',
  to: 'alex@example.com',
  cc: '',
  bcc: '',
  replyTo: '',
  subject: 'Welcome to {{companyName}}, {{firstName}}!',
  html: '',
  text: '',
  variables: {
    companyName: 'Acme Cloud',
    firstName: 'Alex',
    workspaceName: 'Production Analytics',
    actionUrl: 'https://example.com/onboarding',
    supportEmail: 'support@example.com',
    year: '2026',
  },
  configurationSetName: '',
  tags: [],
  useCloudTemplate: false,
  cloudTemplateName: '',
};

export function App() {
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('composer');
  const [config, setConfig] = useState<SesConfig>({
    region: 'us-east-1',
    accessKeyIdMasked: '',
    hasSecret: false,
    hasSessionToken: false,
    defaultFrom: '',
    simulationMode: true,
    hasCredentials: false,
  });
  const [account, setAccount] = useState<SesAccountStatus | null>(null);
  const [identities, setIdentities] = useState<SesIdentity[]>([]);
  const [configSets, setConfigSets] = useState<string[]>([]);
  const [localTemplates, setLocalTemplates] = useState<LocalTemplate[]>([]);
  const [cloudTemplates, setCloudTemplates] = useState<CloudTemplateMeta[]>([]);
  const [history, setHistory] = useState<SendHistoryEntry[]>([]);
  const [draft, setDraft] = useState<ComposerDraft>(DEFAULT_DRAFT);
  const [showSettings, setShowSettings] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const notify = useCallback((type: 'success' | 'error' | 'info', message: string) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5000);
  }, []);

  const refreshTemplates = useCallback(async () => {
    const [localRes, cloudRes] = await Promise.all([
      api.getLocalTemplates(),
      api.getCloudTemplates().catch(() => ({ templates: [] })),
    ]);
    setLocalTemplates(localRes.templates);
    setCloudTemplates(cloudRes.templates);
    return localRes.templates;
  }, []);

  const refreshAccountAndIdentities = useCallback(async () => {
    const [accRes, idRes, csRes] = await Promise.all([
      api.getAccount().catch(() => null),
      api.getIdentities().catch(() => ({ identities: [] })),
      api.getConfigurationSets().catch(() => ({ configurationSets: [] })),
    ]);
    setAccount(accRes);
    setIdentities(idRes.identities);
    setConfigSets(csRes.configurationSets);
  }, []);

  const refreshHistory = useCallback(async () => {
    const res = await api.getHistory();
    setHistory(res.history);
  }, []);

  const loadDashboardData = useCallback(async () => {
    const cfg = await api.getConfig();
    setConfig(cfg);
    const [localList] = await Promise.all([
      refreshTemplates(),
      refreshAccountAndIdentities(),
      refreshHistory(),
    ]);

    setDraft((prev) => {
      if (prev.html) return prev;
      const first = localList[0];
      if (!first) return prev;
      return {
        ...prev,
        templateId: first.id,
        templateName: first.name,
        from: cfg.defaultFrom || prev.from,
        subject: first.subject,
        html: first.html,
        text: first.text,
        variables: { ...(first.sampleData || {}) },
      };
    });
  }, [refreshAccountAndIdentities, refreshHistory, refreshTemplates]);

  const bootstrap = useCallback(async () => {
    try {
      const auth = await api.getAuthStatus();
      setAuthStatus(auth);
      if (auth.passwordRequired && !auth.modeChosen && !auth.authenticated) {
        return;
      }
      await loadDashboardData();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to initialize SES Studio');
    }
  }, [loadDashboardData, notify]);

  const handleLogout = async () => {
    await api.logout();
    setAuthStatus((prev) =>
      prev ? { ...prev, authenticated: false, modeChosen: false } : prev
    );
  };

  useEffect(() => {
    bootstrap();
  }, [bootstrap]);

  const handleLoadLocal = (tpl: LocalTemplate) => {
    setDraft((prev) => ({
      ...prev,
      templateId: tpl.id,
      templateName: tpl.name,
      subject: tpl.subject,
      html: tpl.html,
      text: tpl.text,
      variables: { ...(tpl.sampleData || {}), ...prev.variables, ...(tpl.sampleData || {}) },
      useCloudTemplate: false,
    }));
    setActiveTab('composer');
    notify('info', `Loaded "${tpl.name}" into Composer.`);
  };

  const handleLoadCloud = async (name: string) => {
    try {
      const { template } = await api.getCloudTemplate(name);
      setDraft((prev) => ({
        ...prev,
        templateName: name,
        subject: template.subject,
        html: template.html,
        text: template.text,
        useCloudTemplate: true,
        cloudTemplateName: name,
      }));
      setActiveTab('composer');
      notify('info', `Loaded SES Cloud template "${name}".`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load SES template');
    }
  };

  const handleUseAsFrom = (id: SesIdentity) => {
    const addr =
      id.identityType === 'DOMAIN' ? `no-reply@${id.identityName}` : id.identityName;
    setDraft((prev) => ({ ...prev, from: addr }));
    setActiveTab('composer');
    notify('info', `Sender set to ${addr}`);
  };

  const handleReuseHistory = (entry: SendHistoryEntry) => {
    setDraft((prev) => ({
      ...prev,
      from: entry.from || prev.from,
      to: (entry.to || []).join(', '),
      subject: entry.subject || prev.subject,
      html: entry.renderedHtml || prev.html,
      variables:
        entry.variables && typeof entry.variables === 'object'
          ? Object.fromEntries(
              Object.entries(entry.variables).map(([k, v]) => [k, String(v ?? '')])
            )
          : prev.variables,
    }));
    setActiveTab('composer');
    notify('info', 'Loaded email snapshot into Composer.');
  };

  const navItems: Array<{ id: NavTab; label: string; icon: React.ReactNode; badge?: number }> = [
    { id: 'composer', label: 'Composer', icon: <Mail className="w-4 h-4" /> },
    {
      id: 'templates',
      label: 'Templates',
      icon: <LayoutTemplate className="w-4 h-4" />,
      badge: localTemplates.length + cloudTemplates.length,
    },
    {
      id: 'identities',
      label: 'Identities & Quota',
      icon: <ShieldCheck className="w-4 h-4" />,
      badge: identities.length,
    },
    {
      id: 'history',
      label: 'Send History',
      icon: <History className="w-4 h-4" />,
      badge: history.length,
    },
  ];

  if (authStatus === null) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-500">
        Loading Amazon SES Studio...
      </div>
    );
  }

  if (authStatus.passwordRequired && !authStatus.modeChosen && !authStatus.authenticated) {
    return (
      <LoginGate
        onSuccess={async () => {
          const nextAuth = await api.getAuthStatus();
          setAuthStatus(nextAuth);
          await loadDashboardData();
        }}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Top Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-slate-200">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-slate-900 flex items-center justify-center shadow-xs">
                <Mail className="w-4 h-4 text-amber-400" />
              </div>
              <div>
                <div className="text-sm font-bold tracking-tight text-slate-900 leading-none">
                  Amazon SES Studio
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Dynamic HTML &amp; Template Sender
                </div>
              </div>
            </div>

            <nav className="hidden md:flex items-center gap-1">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    activeTab === item.id
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  {item.icon}
                  {item.label}
                  {typeof item.badge === 'number' && item.badge > 0 && (
                    <span
                      className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                        activeTab === item.id
                          ? 'bg-slate-700 text-slate-200'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowSettings(true)}
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                config.simulationMode
                  ? 'bg-indigo-50 text-indigo-800 border-indigo-200 hover:bg-indigo-100'
                  : config.mode === 'byok'
                    ? 'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100'
                    : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
              }`}
            >
              {config.simulationMode ? (
                <>
                  <FlaskConical className="w-3.5 h-3.5" />
                  Simulation ({config.region})
                </>
              ) : config.mode === 'byok' ? (
                <>
                  <ShieldCheck className="w-3.5 h-3.5 text-amber-600" />
                  My AWS Key ({config.region})
                </>
              ) : (
                <>
                  <Lock className="w-3.5 h-3.5 text-emerald-600" />
                  Platform SES ({config.region})
                </>
              )}
              <Settings className="w-3.5 h-3.5 opacity-70" />
            </button>

            {authStatus.passwordRequired && authStatus.authenticated && (
              <button
                type="button"
                onClick={handleLogout}
                title="Sign out of Platform AWS"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 border border-slate-200"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            )}
          </div>
        </div>

        {/* Mobile Nav */}
        <div className="md:hidden flex items-center gap-1 px-4 pb-2 overflow-x-auto">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 ${
                activeTab === item.id
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 bg-slate-100'
              }`}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-[1600px] w-full mx-auto px-4 sm:px-6 py-5">
        {activeTab === 'composer' && (
          <ComposerView
            draft={draft}
            onChangeDraft={setDraft}
            config={config}
            identities={identities}
            configSets={configSets}
            localTemplates={localTemplates}
            cloudTemplates={cloudTemplates}
            onRefreshTemplates={async () => {
              await refreshTemplates();
            }}
            onRefreshHistory={refreshHistory}
            onNotify={notify}
          />
        )}

        {activeTab === 'templates' && (
          <TemplatesView
            localTemplates={localTemplates}
            cloudTemplates={cloudTemplates}
            onLoadLocal={handleLoadLocal}
            onLoadCloud={handleLoadCloud}
            onRefresh={async () => {
              await refreshTemplates();
            }}
            onNotify={notify}
          />
        )}

        {activeTab === 'identities' && (
          <IdentitiesView
            account={account}
            identities={identities}
            onRefresh={refreshAccountAndIdentities}
            onUseAsFrom={handleUseAsFrom}
            onNotify={notify}
          />
        )}

        {activeTab === 'history' && (
          <HistoryView
            history={history}
            onRefresh={refreshHistory}
            onReuseInComposer={handleReuseHistory}
            onNotify={notify}
          />
        )}
      </main>

      {/* AWS Settings Modal */}
      {showSettings && (
        <SettingsModal
          config={config}
          onClose={() => setShowSettings(false)}
          onSaved={async (updated) => {
            setConfig(updated);
            const nextAuth = await api.getAuthStatus();
            setAuthStatus(nextAuth);
            await Promise.all([refreshAccountAndIdentities(), refreshTemplates()]);
          }}
        />
      )}

      {/* Toast Stack */}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start gap-2.5 p-3.5 rounded-xl shadow-lg border text-xs font-medium ${
              t.type === 'success'
                ? 'bg-emerald-950 text-emerald-50 border-emerald-800'
                : t.type === 'error'
                  ? 'bg-rose-950 text-rose-50 border-rose-800'
                  : 'bg-slate-900 text-slate-50 border-slate-700'
            }`}
          >
            {t.type === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />}
            {t.type === 'error' && <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />}
            {t.type === 'info' && <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />}
            <span className="flex-1 break-words">{t.message}</span>
            <button
              type="button"
              onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
              className="opacity-70 hover:opacity-100"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export default App;
