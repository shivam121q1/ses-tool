import { useState } from 'react';
import { X, ShieldCheck, KeyRound, FlaskConical, CheckCircle2, AlertCircle } from 'lucide-react';
import type { SesConfig } from '../types/ses';
import { api } from '../lib/api';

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
  const [region, setRegion] = useState(config.region || 'us-east-1');
  const [accessKeyId, setAccessKeyId] = useState('');
  const [secretAccessKey, setSecretAccessKey] = useState('');
  const [sessionToken, setSessionToken] = useState('');
  const [defaultFrom, setDefaultFrom] = useState(config.defaultFrom || '');
  const [simulationMode, setSimulationMode] = useState(config.simulationMode);
  const [saveToEnv, setSaveToEnv] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);
    try {
      const updated = await api.updateConfig({
        region,
        ...(accessKeyId.trim() ? { accessKeyId: accessKeyId.trim() } : {}),
        ...(secretAccessKey.trim() ? { secretAccessKey: secretAccessKey.trim() } : {}),
        ...(sessionToken.trim() ? { sessionToken: sessionToken.trim() } : {}),
        defaultFrom,
        simulationMode,
        saveToEnv,
      });
      const acc = await api.getAccount();
      setStatusMsg({
        type: 'ok',
        text:
          acc.mode === 'simulation'
            ? 'Saved in Simulation Mode. All sends run locally without hitting AWS.'
            : `Connected to Amazon SES (${acc.region})! Quota: ${acc.sendQuota.max24HourSend.toLocaleString()} emails/24h.`,
      });
      onSaved(updated);
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to verify AWS SES connection.',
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
            <h2 className="text-base font-semibold text-slate-900">Amazon SES Connection</h2>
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
          {/* Mode Toggle */}
          <div className="grid grid-cols-2 gap-2.5 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => setSimulationMode(true)}
              className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold transition-all ${
                simulationMode
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FlaskConical className="w-4 h-4 text-indigo-600" />
              Simulation Mode
            </button>
            <button
              type="button"
              onClick={() => setSimulationMode(false)}
              className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold transition-all ${
                !simulationMode
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              Live Amazon SES
            </button>
          </div>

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

          {!simulationMode && (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  AWS Access Key ID{' '}
                  {config.accessKeyIdMasked && (
                    <span className="font-normal text-slate-400">
                      (current: {config.accessKeyIdMasked})
                    </span>
                  )}
                </label>
                <input
                  type="text"
                  value={accessKeyId}
                  onChange={(e) => setAccessKeyId(e.target.value)}
                  placeholder={config.hasCredentials ? 'Leave blank to keep existing key' : 'AKIA...'}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  AWS Secret Access Key{' '}
                  {config.hasSecret && (
                    <span className="font-normal text-slate-400">(configured)</span>
                  )}
                </label>
                <input
                  type="password"
                  value={secretAccessKey}
                  onChange={(e) => setSecretAccessKey(e.target.value)}
                  placeholder={config.hasSecret ? 'Leave blank to keep existing secret' : 'Enter secret key'}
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

              <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={saveToEnv}
                  onChange={(e) => setSaveToEnv(e.target.checked)}
                  className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                />
                Save credentials to local <code className="bg-slate-100 px-1 rounded">.env</code> file
              </label>
            </>
          )}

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
              {saving ? 'Verifying...' : 'Save & Test Connection'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
