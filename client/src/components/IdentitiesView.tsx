import { useState } from 'react';
import {
  ShieldCheck,
  Plus,
  Trash2,
  RefreshCw,
  MailCheck,
  Globe,
  Gauge,
  Send,
  Copy,
} from 'lucide-react';
import type { SesAccountStatus, SesIdentity } from '../types/ses';
import { api } from '../lib/api';

interface IdentitiesViewProps {
  account: SesAccountStatus | null;
  identities: SesIdentity[];
  onRefresh: () => Promise<void>;
  onUseAsFrom: (identity: SesIdentity) => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

export function IdentitiesView({
  account,
  identities,
  onRefresh,
  onUseAsFrom,
  onNotify,
}: IdentitiesViewProps) {
  const [newIdentity, setNewIdentity] = useState('');
  const [creating, setCreating] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newIdentity.trim()) return;
    setCreating(true);
    try {
      await api.createIdentity(newIdentity.trim());
      setNewIdentity('');
      await onRefresh();
      onNotify(
        'success',
        `Verification initiated for "${newIdentity.trim()}". Check inbox or add DKIM DNS records.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to create identity');
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (identityName: string) => {
    if (!window.confirm(`Remove SES identity "${identityName}"?`)) return;
    try {
      await api.deleteIdentity(identityName);
      await onRefresh();
      onNotify('info', `Deleted identity "${identityName}".`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to delete identity');
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const quotaPct = account?.sendQuota?.max24HourSend
    ? Math.min(
        100,
        Math.round((account.sendQuota.sentLast24Hours / account.sendQuota.max24HourSend) * 100)
      )
    : 0;

  return (
    <div className="space-y-5">
      {/* Account Quota Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <div className="text-xs font-semibold text-slate-500 flex items-center gap-1.5 mb-1">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            SES Account Mode
          </div>
          <div className="text-lg font-bold text-slate-900">
            {account?.productionAccessEnabled ? 'Production Access' : 'SES Sandbox'}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">
            Region: <span className="font-mono">{account?.region || '—'}</span> •{' '}
            {account?.mode === 'simulation' ? 'Simulated' : 'Live AWS'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <div className="text-xs font-semibold text-slate-500 flex items-center gap-1.5 mb-1">
            <Send className="w-4 h-4 text-sky-600" />
            24-Hour Send Quota
          </div>
          <div className="text-lg font-bold text-slate-900">
            {(account?.sendQuota.sentLast24Hours ?? 0).toLocaleString()} /{' '}
            {(account?.sendQuota.max24HourSend ?? 0).toLocaleString()}
          </div>
          <div className="w-full h-1.5 bg-slate-100 rounded-full mt-2 overflow-hidden">
            <div className="h-full bg-amber-500 rounded-full" style={{ width: `${quotaPct}%` }} />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <div className="text-xs font-semibold text-slate-500 flex items-center gap-1.5 mb-1">
            <Gauge className="w-4 h-4 text-amber-600" />
            Max Send Rate
          </div>
          <div className="text-lg font-bold text-slate-900">
            {account?.sendQuota.maxSendRate ?? 0} emails / sec
          </div>
          <div className="text-xs text-slate-500 mt-0.5">
            Enforcement: {account?.enforcementStatus || '—'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <div className="text-xs font-semibold text-slate-500 flex items-center gap-1.5 mb-1">
            <MailCheck className="w-4 h-4 text-indigo-600" />
            Verified Identities
          </div>
          <div className="text-lg font-bold text-slate-900">{identities.length}</div>
          <div className="text-xs text-slate-500 mt-0.5">
            {identities.filter((i) => i.sendingEnabled).length} ready for sending
          </div>
        </div>
      </div>

      {/* Add New Identity */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Verify New Email Address or Domain
            </h3>
            <p className="text-xs text-slate-500">
              Register a sender identity with Amazon SES (<code className="font-mono">CreateEmailIdentity</code>).
            </p>
          </div>
          <form onSubmit={handleCreate} className="flex items-center gap-2 w-full md:w-auto">
            <input
              type="text"
              value={newIdentity}
              onChange={(e) => setNewIdentity(e.target.value)}
              placeholder="sender@yourdomain.com or yourdomain.com"
              className="flex-1 md:w-72 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
            <button
              type="submit"
              disabled={creating}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              {creating ? 'Adding...' : 'Verify Identity'}
            </button>
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="p-2 text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg"
              title="Refresh identities"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
          </form>
        </div>
      </div>

      {/* Identities Table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
              <th className="px-4 py-3">Identity</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">Verification</th>
              <th className="px-4 py-3">DKIM</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {identities.map((id) => (
              <tr key={id.identityName} className="hover:bg-slate-50 align-top">
                <td className="px-4 py-3">
                  <div className="font-medium text-slate-900 flex items-center gap-2">
                    {id.identityType === 'DOMAIN' ? (
                      <Globe className="w-4 h-4 text-indigo-500" />
                    ) : (
                      <MailCheck className="w-4 h-4 text-emerald-600" />
                    )}
                    {id.identityName}
                  </div>
                  {id.dkimTokens && id.dkimTokens.length > 0 && (
                    <div className="mt-2 space-y-1">
                      <div className="text-[11px] font-semibold text-slate-500">
                        DKIM CNAME Records:
                      </div>
                      {id.dkimTokens.map((tok) => (
                        <div
                          key={tok}
                          className="flex items-center gap-1.5 text-[11px] font-mono text-slate-600 bg-slate-100 px-2 py-0.5 rounded"
                        >
                          <span className="truncate">
                            {tok}._domainkey.{id.identityName} → {tok}.dkim.amazonses.com
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(
                                `${tok}._domainkey.${id.identityName} CNAME ${tok}.dkim.amazonses.com`
                              );
                              onNotify('info', 'Copied DKIM CNAME record');
                            }}
                            className="text-slate-400 hover:text-slate-800 shrink-0"
                          >
                            <Copy className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </td>
                <td className="px-4 py-3 text-xs text-slate-500 font-mono">{id.identityType}</td>
                <td className="px-4 py-3">
                  <span
                    className={`inline-flex px-2 py-0.5 text-[11px] font-semibold rounded-full ${
                      id.verificationStatus === 'SUCCESS'
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-amber-50 text-amber-800 border border-amber-200'
                    }`}
                  >
                    {id.verificationStatus}
                  </span>
                </td>
                <td className="px-4 py-3 text-xs font-mono text-slate-600">{id.dkimStatus}</td>
                <td className="px-4 py-3 text-right space-x-2">
                  <button
                    type="button"
                    onClick={() => onUseAsFrom(id)}
                    className="px-2.5 py-1 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg"
                  >
                    Use as From
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(id.identityName)}
                    className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg"
                    title="Delete identity"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
