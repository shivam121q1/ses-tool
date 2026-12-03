import { useState } from 'react';
import { History, Trash2, Eye, RotateCcw, RefreshCw, X } from 'lucide-react';
import type { SendHistoryEntry } from '../types/ses';
import { api } from '../lib/api';

interface HistoryViewProps {
  history: SendHistoryEntry[];
  onRefresh: () => Promise<void>;
  onReuseInComposer: (entry: SendHistoryEntry) => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

export function HistoryView({
  history,
  onRefresh,
  onReuseInComposer,
  onNotify,
}: HistoryViewProps) {
  const [selected, setSelected] = useState<SendHistoryEntry | null>(null);
  const [busy, setBusy] = useState(false);

  const handleClear = async () => {
    if (!window.confirm('Clear all local send history logs?')) return;
    await api.clearHistory();
    await onRefresh();
    setSelected(null);
    onNotify('info', 'Send history cleared.');
  };

  const handleRefresh = async () => {
    setBusy(true);
    try {
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const statusBadge = (status: string) => {
    if (status === 'SENT') {
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    }
    if (status === 'SIMULATED') {
      return 'bg-indigo-50 text-indigo-700 border-indigo-200';
    }
    if (status === 'PARTIAL') {
      return 'bg-amber-50 text-amber-800 border-amber-200';
    }
    return 'bg-rose-50 text-rose-700 border-rose-200';
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
        <div className="flex items-center gap-2">
          <History className="w-5 h-5 text-slate-700" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Send History & Delivery Logs ({history.length})
            </h3>
            <p className="text-xs text-slate-500">
              Audit every single, test, and bulk send with MessageIds and rendered HTML snapshots.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={busy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          {history.length > 0 && (
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 rounded-lg"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear Logs
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className={`${selected ? 'lg:col-span-7' : 'lg:col-span-12'} bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs`}>
          {history.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No emails sent yet. Compose and send an email to see live logs here.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Recipients</th>
                    <th className="px-4 py-3">Subject</th>
                    <th className="px-4 py-3">Time</th>
                    <th className="px-4 py-3 text-right">Inspect</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {history.map((item) => (
                    <tr
                      key={item.id}
                      onClick={() => setSelected(item)}
                      className={`cursor-pointer hover:bg-slate-50 ${
                        selected?.id === item.id ? 'bg-amber-50/50' : ''
                      }`}
                    >
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex px-2 py-0.5 text-[11px] font-semibold rounded-full border ${statusBadge(
                            item.status
                          )}`}
                        >
                          {item.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 uppercase font-mono text-[11px] text-slate-500">
                        {item.type}
                      </td>
                      <td className="px-4 py-3 text-slate-700 max-w-[180px] truncate">
                        {item.bulkCount
                          ? `${item.bulkCount} recipients`
                          : (item.to || []).join(', ')}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900 max-w-[220px] truncate">
                        {item.subject}
                      </td>
                      <td className="px-4 py-3 text-slate-400 whitespace-nowrap">
                        {new Date(item.timestamp).toLocaleTimeString()}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelected(item);
                          }}
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200 rounded-lg"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {selected && (
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
            <div className="flex items-center justify-between px-4 py-3 bg-slate-50 border-b border-slate-200">
              <div className="text-xs font-semibold text-slate-800">Log Details</div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onReuseInComposer(selected)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reuse
                </button>
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="p-1 text-slate-400 hover:text-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-4 space-y-3 text-xs">
              <div className="grid grid-cols-3 gap-2">
                <span className="text-slate-400">From</span>
                <span className="col-span-2 font-mono text-slate-800 break-all">
                  {selected.from}
                </span>
                <span className="text-slate-400">To</span>
                <span className="col-span-2 font-mono text-slate-800 break-all">
                  {(selected.to || []).join(', ')}
                </span>
                {selected.messageId && (
                  <>
                    <span className="text-slate-400">MessageId</span>
                    <span className="col-span-2 font-mono text-slate-800 break-all">
                      {selected.messageId}
                    </span>
                  </>
                )}
              </div>

              {selected.error && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-lg">
                  {selected.error}
                </div>
              )}

              {selected.renderedHtml && (
                <div>
                  <div className="font-semibold text-slate-700 mb-1">Rendered Snapshot</div>
                  <iframe
                    title="Sent email snapshot"
                    sandbox="allow-same-origin"
                    srcDoc={selected.renderedHtml}
                    className="w-full h-64 border border-slate-200 rounded-lg bg-white"
                  />
                </div>
              )}

              {selected.results && selected.results.length > 0 && (
                <div>
                  <div className="font-semibold text-slate-700 mb-1">
                    Bulk Per-Recipient Results ({selected.results.length})
                  </div>
                  <div className="max-h-48 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                    {selected.results.map((r, i) => (
                      <div key={i} className="px-2.5 py-1.5 flex items-center justify-between gap-2">
                        <span className="truncate font-mono">{r.email}</span>
                        <span
                          className={`font-semibold ${
                            r.status === 'FAILED' ? 'text-rose-600' : 'text-emerald-600'
                          }`}
                        >
                          {r.status}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
