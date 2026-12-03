import { useState } from 'react';
import {
  X,
  ShieldCheck,
  KeyRound,
  FlaskConical,
  CheckCircle2,
  AlertCircle,
  Lock,
} from 'lucide-react';
import type { AccessMode, SesConfig } from '../types/ses';
import { api, getStoredByokCreds } from '../lib/api';

const AWS_SES_REGIONS = [
  { value: 'us-east-1', label: 'US East (N. Virginia) — us-east-1' },
  { value: 'us-east-2', label: 'US East (Ohio) — us-east-2' },
  { value: 'us-west-1', label: 'US West (N. California) — us-west-1' },
  { value: 'us-west-2', label: 'US West (Oregon) — us-west-2' },
  { value: 'ap-south-1', label: 'Asia Pacific (Mumbai) — ap-south-1' },
  { value: 'ap-southeast-1', label: 'Asia Pacific (Singapore) — ap-southeast-1' },
  { value: 'ap-southeast-2', label: 'Asia Pacific (Sydney) — ap-southeast-2' },
  { value: 'ap-northeast-1', label: 'Asia Pacific (Tokyo) — ap-northeast-1' },
  { value: 'eu-west-1', label: 'Europe (Ireland) — eu-west-1' },
  { value: 'eu-west-2', label: 'Europe (London) — eu-west-2' },
  { value: 'eu-central-1', label: 'Europe (Frankfurt) — eu-central-1' },
  { value: 'ca-central-1', label: 'Canada (Central) — ca-central-1' },
  { value: 'sa-east-1', label: 'South America (São Paulo) — sa-east-1' },
];

interface SettingsModalProps {
  config: SesConfig;
  onClose: () => void;
  onSaved: (newConfig: SesConfig) => void;
}

export function SettingsModal({ config, onClose, onSaved }: SettingsModalProps) {
  const savedByok = getStoredByokCreds();
  const [mode, setMode] = useState<AccessMode>(
    config.mode || (config.simulationMode ? 'simulation' : 'platform')
  );
  const [region, setRegion] = useState(savedByok?.region || config.region || 'us-east-1');
  const [accessKeyId, setAccessKeyId] = useState(savedByok?.accessKeyId || '');
  const [secretAccessKey, setSecretAccessKey] = useState(savedByok?.secretAccessKey || '');
  const [sessionToken, setSessionToken] = useState(savedByok?.sessionToken || '');
  const [defaultFrom, setDefaultFrom] = useState(savedByok?.defaultFrom || config.defaultFrom || '');
  const [platformPassword, setPlatformPassword] = useState('');
  const [rememberInBrowser, setRememberInBrowser] = useState(false);
  const [saveToEnv, setSaveToEnv] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const canEditPlatformKeys =
    mode === 'platform' && !config.passwordRequired && !config.credentialsLocked;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);
    try {
      if (mode === 'platform' && config.passwordRequired && !config.platformAuthenticated) {
        if (!platformPassword) {
          throw new Error('Enter the Platform Access Password to use the Platform AWS account.');
        }
        await api.login(platformPassword);
      }

      const updated = await api.updateConfig({
        mode,
        region,
        ...(mode === 'byok' || canEditPlatformKeys
          ? {
              ...(accessKeyId.trim() ? { accessKeyId: accessKeyId.trim() } : {}),
              ...(secretAccessKey.trim() ? { secretAccessKey: secretAccessKey.trim() } : {}),
              ...(sessionToken.trim() ? { sessionToken: sessionToken.trim() } : {}),
              defaultFrom,
              rememberInBrowser,
            }
          : {}),
        ...(canEditPlatformKeys ? { saveToEnv } : {}),
      });

      const acc = await api.getAccount();
      setStatusMsg({
        type: 'ok',
        text:
          acc.mode === 'simulation'
            ? 'Switched to Simulation Mode. All sends run locally without hitting AWS.'
            : `Connected (${mode === 'byok' ? 'Your Own AWS Key' : 'Platform AWS'} — ${acc.region})! Quota: ${acc.sendQuota.max24HourSend.toLocaleString()} emails/24h.`,
      });
      onSaved(updated);
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to update connection mode.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-2.5">
            <KeyRound className="w-5 h-5 text-amber-600" />
            <h2 className="text-base font-semibold text-slate-900">Amazon SES Connection Mode</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-6 space-y-4">
          {/* 3-Mode Switcher */}
          <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => {
                setMode('simulation');
                setStatusMsg(null);
              }}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-semibold transition-all ${
                mode === 'simulation'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FlaskConical className="w-3.5 h-3.5 text-indigo-600" />
              Simulation
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('byok');
                setStatusMsg(null);
              }}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-semibold transition-all ${
                mode === 'byok'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5 text-amber-600" />
              My Own Key
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('platform');
                setStatusMsg(null);
              }}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-semibold transition-all ${
                mode === 'platform'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              Platform AWS
            </button>
          </div>

          {mode === 'platform' && (
            <div className="space-y-3">
              {config.passwordRequired && !config.platformAuthenticated ? (
                <div className="space-y-3">
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                    Enter the <strong>Platform Access Password</strong> to unlock and send via the
                    server&apos;s pre-configured AWS SES credentials.
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Platform Access Password
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="password"
                        value={platformPassword}
                        onChange={(e) => setPlatformPassword(e.target.value)}
                        placeholder="Enter platform password..."
                        className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                  {config.credentialsLocked || config.passwordRequired
                    ? `Platform AWS credentials are unlocked and managed by the server (${config.region}). Your session uses the owner's SES account without exposing secret keys.`
                    : 'Using local server Platform AWS configuration.'}
                </div>
              )}
            </div>
          )}

          {(mode === 'byok' || canEditPlatformKeys) && (
            <>
              {mode === 'byok' && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                  <strong>Bring Your Own Key (BYOK):</strong> Your AWS key is kept strictly in your
                  browser (frontend) and never saved on the backend server.
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">AWS Region</label>
                <select
                  value={region}
                  onChange={(e) => setRegion(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                >
                  {AWS_SES_REGIONS.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  AWS Access Key ID{' '}
                  {config.mode === mode && config.accessKeyIdMasked && (
                    <span className="font-normal text-slate-400">
                      (current: {config.accessKeyIdMasked})
                    </span>
                  )}
                </label>
                <input
                  type="text"
                  value={accessKeyId}
                  onChange={(e) => setAccessKeyId(e.target.value)}
                  placeholder="AKIA..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  AWS Secret Access Key
                </label>
                <input
                  type="password"
                  value={secretAccessKey}
                  onChange={(e) => setSecretAccessKey(e.target.value)}
                  placeholder="Enter secret key"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  AWS Session Token <span className="font-normal text-slate-400">(optional, STS)</span>
                </label>
                <input
                  type="password"
                  value={sessionToken}
                  onChange={(e) => setSessionToken(e.target.value)}
                  placeholder="Optional temporary session token"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Default Sender (From) Address
                </label>
                <input
                  type="text"
                  value={defaultFrom}
                  onChange={(e) => setDefaultFrom(e.target.value)}
                  placeholder='e.g. "Acme Team <no-reply@yourdomain.com>"'
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              {mode === 'byok' && (
                <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberInBrowser}
                    onChange={(e) => setRememberInBrowser(e.target.checked)}
                    className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                  />
                  Remember my AWS key in this browser (localStorage)
                </label>
              )}

              {canEditPlatformKeys && (
                <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={saveToEnv}
                    onChange={(e) => setSaveToEnv(e.target.checked)}
                    className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                  />
                  Save credentials to local <code className="bg-slate-100 px-1 rounded">.env</code> file
                </label>
              )}
            </>
          )}

          {statusMsg && (
            <div
              className={`flex items-start gap-2 p-3 rounded-lg text-xs ${
                statusMsg.type === 'ok'
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-rose-50 text-rose-800 border border-rose-200'
              }`}
            >
              {statusMsg.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{statusMsg.text}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50"
            >
              {saving ? 'Verifying...' : 'Apply & Test Connection'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
