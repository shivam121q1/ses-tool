import { useState } from 'react';
import {
  Lock,
  Mail,
  Eye,
  EyeOff,
  ArrowRight,
  AlertCircle,
  KeyRound,
  FlaskConical,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../lib/api';

const AWS_SES_REGIONS = [
  'us-east-1',
  'us-east-2',
  'us-west-1',
  'us-west-2',
  'ap-south-1',
  'ap-southeast-1',
  'ap-southeast-2',
  'ap-northeast-1',
  'eu-west-1',
  'eu-west-2',
  'eu-central-1',
  'ca-central-1',
  'sa-east-1',
];

interface LoginGateProps {
  onSuccess: () => Promise<void>;
}

export function LoginGate({ onSuccess }: LoginGateProps) {
  const [tab, setTab] = useState<'platform' | 'byok' | 'simulation'>('platform');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // BYOK state
  const [region, setRegion] = useState('us-east-1');
  const [accessKeyId, setAccessKeyId] = useState('');
  const [secretAccessKey, setSecretAccessKey] = useState('');
  const [sessionToken, setSessionToken] = useState('');
  const [defaultFrom, setDefaultFrom] = useState('');
  const [rememberInBrowser, setRememberInBrowser] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handlePlatformLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) return;
    setLoading(true);
    setError(null);
    try {
      await api.login(password);
      await onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid platform password');
    } finally {
      setLoading(false);
    }
  };

  const handleByokConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessKeyId.trim() || !secretAccessKey.trim()) {
      setError('Both AWS Access Key ID and Secret Access Key are required for BYOK mode.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await api.updateConfig({
        mode: 'byok',
        region,
        accessKeyId: accessKeyId.trim(),
        secretAccessKey: secretAccessKey.trim(),
        sessionToken: sessionToken.trim(),
        defaultFrom: defaultFrom.trim(),
        rememberInBrowser,
      });
      await api.getAccount();
      await onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to verify your AWS SES credentials');
    } finally {
      setLoading(false);
    }
  };

  const handleSimulation = async () => {
    setLoading(true);
    setError(null);
    try {
      await api.updateConfig({ mode: 'simulation' });
      await onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start Simulation Mode');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl shadow-lg overflow-hidden">
        <div className="bg-slate-900 px-6 py-5 text-white">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-400/30 flex items-center justify-center">
              <Mail className="w-5 h-5 text-amber-400" />
            </div>
            <div>
              <h1 className="text-base font-bold">Amazon SES Studio</h1>
              <p className="text-xs text-slate-300">
                Choose how you want to connect and send emails
              </p>
            </div>
          </div>
        </div>

        {/* Mode Tabs */}
        <div className="p-4 pb-0">
          <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => {
                setTab('platform');
                setError(null);
              }}
              className={`flex flex-col items-center gap-1 py-2 px-2 rounded-lg text-[11px] font-semibold transition-all ${
                tab === 'platform'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              Platform AWS
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('byok');
                setError(null);
              }}
              className={`flex flex-col items-center gap-1 py-2 px-2 rounded-lg text-[11px] font-semibold transition-all ${
                tab === 'byok'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <KeyRound className="w-4 h-4 text-amber-600" />
              Use My Own Key
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('simulation');
                setError(null);
              }}
              className={`flex flex-col items-center gap-1 py-2 px-2 rounded-lg text-[11px] font-semibold transition-all ${
                tab === 'simulation'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FlaskConical className="w-4 h-4 text-indigo-600" />
              Simulation
            </button>
          </div>
        </div>

        <div className="p-6">
          {tab === 'platform' && (
            <form onSubmit={handlePlatformLogin} className="space-y-4">
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                Uses the platform&apos;s pre-configured Amazon SES account. Enter the{' '}
                <strong>Platform Access Password</strong> provided by the owner.
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Platform Access Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoFocus
                    placeholder="Enter platform password..."
                    className="w-full pl-9 pr-10 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {error && (
                <div className="flex items-center gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={loading || !password}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold bg-slate-900 text-white rounded-xl hover:bg-slate-800 disabled:opacity-50"
              >
                {loading ? 'Verifying...' : 'Unlock Platform AWS'}
                <ArrowRight className="w-4 h-4 text-amber-400" />
              </button>
            </form>
          )}

          {tab === 'byok' && (
            <form onSubmit={handleByokConnect} className="space-y-3.5">
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                <strong>Bring Your Own Key (BYOK):</strong> No platform password required. Your
                keys stay in your browser (frontend) and are never stored on the backend server.
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">AWS Region</label>
                <select
                  value={region}
                  onChange={(e) => setRegion(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {AWS_SES_REGIONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Your AWS Access Key ID
                </label>
                <input
                  type="text"
                  value={accessKeyId}
                  onChange={(e) => setAccessKeyId(e.target.value)}
                  placeholder="AKIA..."
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Your AWS Secret Access Key
                </label>
                <input
                  type="password"
                  value={secretAccessKey}
                  onChange={(e) => setSecretAccessKey(e.target.value)}
                  placeholder="Enter your AWS secret key"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Session Token <span className="font-normal text-slate-400">(optional)</span>
                  </label>
                  <input
                    type="password"
                    value={sessionToken}
                    onChange={(e) => setSessionToken(e.target.value)}
                    placeholder="Optional STS token"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Default From <span className="font-normal text-slate-400">(optional)</span>
                  </label>
                  <input
                    type="text"
                    value={defaultFrom}
                    onChange={(e) => setDefaultFrom(e.target.value)}
                    placeholder="no-reply@yourdomain.com"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rememberInBrowser}
                  onChange={(e) => setRememberInBrowser(e.target.checked)}
                  className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                />
                Remember my AWS key in this browser (localStorage)
              </label>

              {error && (
                <div className="flex items-center gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold bg-slate-900 text-white rounded-xl hover:bg-slate-800 disabled:opacity-50"
              >
                {loading ? 'Connecting & Verifying...' : 'Connect With My AWS Key'}
                <ArrowRight className="w-4 h-4 text-amber-400" />
              </button>
            </form>
          )}

          {tab === 'simulation' && (
            <div className="space-y-4">
              <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-900">
                <strong>Simulation Mode:</strong> Design HTML templates, test dynamic{' '}
                <code className="bg-indigo-100 px-1 rounded">{'{{variables}}'}</code>, preview
                Desktop/Mobile layouts, and simulate single or bulk sends without any AWS keys or
                password.
              </div>

              {error && (
                <div className="flex items-center gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="button"
                disabled={loading}
                onClick={handleSimulation}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold bg-slate-900 text-white rounded-xl hover:bg-slate-800 disabled:opacity-50"
              >
                {loading ? 'Starting...' : 'Enter Simulation Mode'}
                <ArrowRight className="w-4 h-4 text-amber-400" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
