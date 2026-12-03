import { useState } from 'react';
import {
  LayoutTemplate,
  Cloud,
  Search,
  Trash2,
  Download,
  ArrowUpRight,
  Copy,
  RefreshCw,
} from 'lucide-react';
import type { CloudTemplateMeta, LocalTemplate } from '../types/ses';
import { api } from '../lib/api';

interface TemplatesViewProps {
  localTemplates: LocalTemplate[];
  cloudTemplates: CloudTemplateMeta[];
  onLoadLocal: (tpl: LocalTemplate) => void;
  onLoadCloud: (name: string) => Promise<void>;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

export function TemplatesView({
  localTemplates,
  cloudTemplates,
  onLoadLocal,
  onLoadCloud,
  onRefresh,
  onNotify,
}: TemplatesViewProps) {
  const [tab, setTab] = useState<'local' | 'cloud'>('local');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);

  const filteredLocal = localTemplates.filter(
    (t) =>
      t.name.toLowerCase().includes(search.toLowerCase()) ||
      t.category.toLowerCase().includes(search.toLowerCase()) ||
      t.subject.toLowerCase().includes(search.toLowerCase())
  );

  const filteredCloud = cloudTemplates.filter((t) =>
    t.templateName.toLowerCase().includes(search.toLowerCase())
  );

  const handleDeleteLocal = async (tpl: LocalTemplate) => {
    if (!window.confirm(`Delete local template "${tpl.name}"?`)) return;
    try {
      await api.deleteLocalTemplate(tpl.id);
      await onRefresh();
      onNotify('info', `Deleted "${tpl.name}".`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to delete');
    }
  };

  const handleDuplicateLocal = async (tpl: LocalTemplate) => {
    try {
      await api.saveLocalTemplate({
        name: `${tpl.name} (Copy)`,
        category: tpl.category,
        subject: tpl.subject,
        html: tpl.html,
        text: tpl.text,
        sampleData: tpl.sampleData,
      });
      await onRefresh();
      onNotify('success', `Duplicated "${tpl.name}".`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to duplicate');
    }
  };

  const handleExportHtml = (tpl: LocalTemplate) => {
    const blob = new Blob([tpl.html], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${tpl.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDeleteCloud = async (name: string) => {
    if (!window.confirm(`Delete Amazon SES Cloud template "${name}"?`)) return;
    try {
      await api.deleteCloudTemplate(name);
      await onRefresh();
      onNotify('info', `Deleted SES Cloud template "${name}".`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to delete SES template');
    }
  };

  const handleRefresh = async () => {
    setBusy(true);
    try {
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
        <div className="inline-flex p-1 bg-slate-100 rounded-xl">
          <button
            type="button"
            onClick={() => setTab('local')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
              tab === 'local' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            <LayoutTemplate className="w-3.5 h-3.5" />
            Local Library ({localTemplates.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('cloud')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
              tab === 'cloud' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            <Cloud className="w-3.5 h-3.5 text-amber-600" />
            Amazon SES Cloud Templates ({cloudTemplates.length})
          </button>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search templates..."
              className="pl-9 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>
          <button
            type="button"
            onClick={handleRefresh}
            disabled={busy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {tab === 'local' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredLocal.map((tpl) => (
            <div
              key={tpl.id}
              className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs flex flex-col"
            >
              <div className="p-4 border-b border-slate-100">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="px-2 py-0.5 text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 rounded-full">
                    {tpl.category}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {new Date(tpl.updatedAt).toLocaleDateString()}
                  </span>
                </div>
                <h3 className="text-sm font-bold text-slate-900 truncate">{tpl.name}</h3>
                <p className="text-xs text-slate-500 truncate mt-0.5">{tpl.subject}</p>
              </div>

              <div className="h-44 bg-slate-100 p-2 overflow-hidden relative">
                <iframe
                  title={tpl.name}
                  sandbox="allow-same-origin"
                  srcDoc={tpl.html}
                  className="w-[200%] h-[200%] origin-top-left scale-50 bg-white rounded border border-slate-200 pointer-events-none"
                />
              </div>

              <div className="p-3 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onLoadLocal(tpl)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 rounded-lg"
                >
                  Open in Composer
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleDuplicateLocal(tpl)}
                    title="Duplicate"
                    className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200 rounded-lg"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportHtml(tpl)}
                    title="Export .html"
                    className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200 rounded-lg"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteLocal(tpl)}
                    title="Delete"
                    className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
          {filteredCloud.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No Amazon SES Cloud templates found. Open the Composer and click{' '}
              <strong>Save to SES Cloud</strong> to publish one.
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="px-4 py-3">SES Template Name</th>
                  <th className="px-4 py-3">Created</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredCloud.map((ct) => (
                  <tr key={ct.templateName} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono font-medium text-slate-900">
                      {ct.templateName}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {ct.createdTimestamp
                        ? new Date(ct.createdTimestamp).toLocaleString()
                        : '—'}
                    </td>
                    <td className="px-4 py-3 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => onLoadCloud(ct.templateName)}
                        className="inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800"
                      >
                        Load into Composer
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteCloud(ct.templateName)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50 rounded-lg"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
