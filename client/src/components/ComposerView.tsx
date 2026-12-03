import { useMemo, useRef, useState } from 'react';
import {
  Send,
  Sparkles,
  Code2,
  Eye,
  FileText,
  Paperclip,
  X,
  Smartphone,
  Monitor,
  Save,
  CloudUpload,
  Users,
  User,
  Plus,
  Trash2,
  ChevronDown,
  ChevronUp,
  TestTube2,
  Braces,
  AlertTriangle,
  Moon,
  Sun,
} from 'lucide-react';
import type {
  BulkRecipient,
  CloudTemplateMeta,
  EmailTag,
  LocalTemplate,
  SesConfig,
  SesIdentity,
} from '../types/ses';
import {
  extractTemplateVariables,
  parseBulkInput,
  renderClientPreview,
  splitBodyShell,
} from '../lib/templateUtils';
import { api } from '../lib/api';
import { RichTextEditor } from './RichTextEditor';
import { HtmlCodeEditor } from './HtmlCodeEditor';

export interface ComposerDraft {
  templateId?: string;
  templateName: string;
  from: string;
  to: string;
  cc: string;
  bcc: string;
  replyTo: string;
  subject: string;
  html: string;
  text: string;
  variables: Record<string, string>;
  configurationSetName: string;
  tags: EmailTag[];
  useCloudTemplate: boolean;
  cloudTemplateName: string;
}

interface ComposerViewProps {
  draft: ComposerDraft;
  onChangeDraft: (updater: (prev: ComposerDraft) => ComposerDraft) => void;
  config: SesConfig;
  identities: SesIdentity[];
  configSets: string[];
  localTemplates: LocalTemplate[];
  cloudTemplates: CloudTemplateMeta[];
  onRefreshTemplates: () => Promise<void>;
  onRefreshHistory: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

type EditorTab = 'visual' | 'html' | 'text';
type SendMode = 'single' | 'bulk';

export function ComposerView({
  draft,
  onChangeDraft,
  config,
  identities,
  configSets,
  localTemplates,
  cloudTemplates,
  onRefreshTemplates,
  onRefreshHistory,
  onNotify,
}: ComposerViewProps) {
  const [editorTab, setEditorTab] = useState<EditorTab>('html');
  const [sendMode, setSendMode] = useState<SendMode>('single');
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [previewDarkBg, setPreviewDarkBg] = useState(false);
  const [showAdvancedHeaders, setShowAdvancedHeaders] = useState(false);
  const [varInputMode, setVarInputMode] = useState<'form' | 'json'>('form');
  const [newVarName, setNewVarName] = useState('');
  const [attachments, setAttachments] = useState<File[]>([]);
  const [sending, setSending] = useState(false);

  // Bulk state
  const [bulkRaw, setBulkRaw] = useState(
    `email,firstName,companyName,actionUrl\nalex@example.com,Alex,Acme Cloud,https://example.com/alex\npriya@example.com,Priya,Nova Labs,https://example.com/priya`
  );
  const [selectedBulkIdx, setSelectedBulkIdx] = useState(0);

  const attachInputRef = useRef<HTMLInputElement>(null);
  const csvInputRef = useRef<HTMLInputElement>(null);

  const verifiedSenders = useMemo(
    () => identities.filter((i) => i.sendingEnabled || i.verificationStatus === 'SUCCESS'),
    [identities]
  );

  const detectedVars = useMemo(
    () => extractTemplateVariables(draft.subject, draft.html, draft.text),
    [draft.subject, draft.html, draft.text]
  );

  const allVarKeys = useMemo(() => {
    const keys = new Set([...detectedVars, ...Object.keys(draft.variables || {})]);
    return Array.from(keys);
  }, [detectedVars, draft.variables]);

  const parsedBulk = useMemo(() => parseBulkInput(bulkRaw), [bulkRaw]);

  const activePreviewVars = useMemo(() => {
    if (sendMode === 'bulk' && parsedBulk.recipients[selectedBulkIdx]) {
      return {
        ...draft.variables,
        ...parsedBulk.recipients[selectedBulkIdx].data,
      };
    }
    return draft.variables;
  }, [sendMode, parsedBulk.recipients, selectedBulkIdx, draft.variables]);

  const renderedSubject = useMemo(
    () => renderClientPreview(draft.subject, activePreviewVars, false),
    [draft.subject, activePreviewVars]
  );

  const renderedHtml = useMemo(
    () => renderClientPreview(draft.html, activePreviewVars, true),
    [draft.html, activePreviewVars]
  );

  const bodyShell = useMemo(() => splitBodyShell(draft.html), [draft.html]);

  const totalAttachmentBytes = useMemo(
    () => attachments.reduce((sum, f) => sum + f.size, 0),
    [attachments]
  );

  const updateField = <K extends keyof ComposerDraft>(key: K, val: ComposerDraft[K]) => {
    onChangeDraft((prev) => ({ ...prev, [key]: val }));
  };

  const setVariableValue = (key: string, val: string) => {
    onChangeDraft((prev) => ({
      ...prev,
      variables: { ...prev.variables, [key]: val },
    }));
  };

  const handleLoadLocalTemplate = (id: string) => {
    const found = localTemplates.find((t) => t.id === id);
    if (!found) return;
    onChangeDraft((prev) => ({
      ...prev,
      templateId: found.id,
      templateName: found.name,
      subject: found.subject,
      html: found.html,
      text: found.text,
      variables: { ...(found.sampleData || {}), ...prev.variables, ...(found.sampleData || {}) },
      useCloudTemplate: false,
    }));
    onNotify('info', `Loaded template "${found.name}"`);
  };

  const handleSelectCloudTemplate = async (name: string) => {
    updateField('cloudTemplateName', name);
    if (!name) return;
    try {
      const { template } = await api.getCloudTemplate(name);
      onChangeDraft((prev) => ({
        ...prev,
        cloudTemplateName: name,
        subject: template.subject,
        html: template.html,
        text: template.text,
      }));
      onNotify('info', `Loaded SES Cloud template "${name}" for preview`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to load SES Cloud template');
    }
  };

  const handleSaveLocal = async () => {
    const name = window.prompt('Save local template as:', draft.templateName || 'My Email Template');
    if (!name?.trim()) return;
    try {
      const { template } = await api.saveLocalTemplate({
        id: draft.templateId,
        name: name.trim(),
        category: 'Custom',
        subject: draft.subject,
        html: draft.html,
        text: draft.text,
        sampleData: draft.variables,
      });
      onChangeDraft((prev) => ({
        ...prev,
        templateId: template.id,
        templateName: template.name,
      }));
      await onRefreshTemplates();
      onNotify('success', `Saved "${template.name}" to local library.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save template');
    }
  };

  const handlePushToCloud = async () => {
    const suggested = (draft.cloudTemplateName || draft.templateName || 'ses-template')
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '-');
    const name = window.prompt(
      'Amazon SES Cloud Template Name (letters, numbers, _ and -):',
      suggested
    );
    if (!name?.trim()) return;
    try {
      const res = await api.saveCloudTemplate({
        templateName: name.trim(),
        subject: draft.subject,
        html: draft.html,
        text: draft.text,
      });
      updateField('cloudTemplateName', res.templateName);
      await onRefreshTemplates();
      onNotify(
        'success',
        `SES Cloud Template "${res.templateName}" ${res.action || 'saved'} successfully.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to push SES template');
    }
  };

  const handleAutoPlainText = async () => {
    try {
      const { text } = await api.htmlToText(draft.html);
      updateField('text', text);
      onNotify('info', 'Plain-text version generated from HTML.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Conversion failed');
    }
  };

  const handleAttachments = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    setAttachments((prev) => [...prev, ...files]);
    e.target.value = '';
  };

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setBulkRaw(text);
    setSelectedBulkIdx(0);
    e.target.value = '';
  };

  const parseAddressList = (str: string) =>
    str
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);

  const handleSendSingle = async (isTest = false) => {
    let toList = parseAddressList(draft.to);
    if (isTest) {
      const testAddr = window.prompt(
        'Enter test recipient email address:',
        toList[0] || draft.from || ''
      );
      if (!testAddr?.trim()) return;
      toList = [testAddr.trim()];
    }

    setSending(true);
    try {
      const res = await api.sendSingleEmail(
        {
          from: draft.from,
          to: toList,
          cc: isTest ? [] : parseAddressList(draft.cc),
          bcc: isTest ? [] : parseAddressList(draft.bcc),
          replyTo: parseAddressList(draft.replyTo),
          subject: isTest ? `[TEST] ${draft.subject}` : draft.subject,
          html: draft.html,
          text: draft.text,
          variables: draft.variables,
          useCloudTemplate: draft.useCloudTemplate,
          cloudTemplateName: draft.cloudTemplateName,
          configurationSetName: draft.configurationSetName,
          tags: draft.tags,
          isTest,
        },
        attachments
      );
      await onRefreshHistory();
      onNotify(
        'success',
        `${res.simulated ? '[Simulated] ' : ''}Email sent! MessageId: ${res.messageId}`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to send email');
    } finally {
      setSending(false);
    }
  };

  const handleSendBulk = async () => {
    if (parsedBulk.error) {
      onNotify('error', parsedBulk.error);
      return;
    }
    if (parsedBulk.recipients.length === 0) {
      onNotify('error', 'No valid recipients parsed for bulk send.');
      return;
    }
    setSending(true);
    try {
      const res = await api.sendBulkEmails({
        from: draft.from,
        replyTo: parseAddressList(draft.replyTo),
        subject: draft.subject,
        html: draft.html,
        text: draft.text,
        defaultVariables: draft.variables,
        recipients: parsedBulk.recipients,
        useCloudTemplate: draft.useCloudTemplate,
        cloudTemplateName: draft.cloudTemplateName,
        configurationSetName: draft.configurationSetName,
        tags: draft.tags,
      });
      await onRefreshHistory();
      onNotify(
        res.failed === 0 ? 'success' : 'info',
        `${res.simulated ? '[Simulated] ' : ''}Bulk send finished: ${res.sent}/${res.total} sent, ${res.failed} failed.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Bulk send failed');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-2xl px-4 py-3 shadow-xs">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Single vs Bulk toggle */}
          <div className="inline-flex p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => setSendMode('single')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                sendMode === 'single'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <User className="w-3.5 h-3.5" />
              Single / Multi-To
            </button>
            <button
              type="button"
              onClick={() => setSendMode('bulk')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                sendMode === 'bulk'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              Bulk Personalized ({parsedBulk.recipients.length})
            </button>
          </div>

          {/* Load Template quick select */}
          <select
            value=""
            onChange={(e) => handleLoadLocalTemplate(e.target.value)}
            className="px-3 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-500"
          >
            <option value="" disabled>
              Load Starter / Saved Template...
            </option>
            {localTemplates.map((t) => (
              <option key={t.id} value={t.id}>
                [{t.category}] {t.name}
              </option>
            ))}
          </select>

          {/* SES Cloud Template mode checkbox */}
          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={draft.useCloudTemplate}
              onChange={(e) => updateField('useCloudTemplate', e.target.checked)}
              className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
            />
            Send via SES Cloud Template
          </label>

          {draft.useCloudTemplate && (
            <select
              value={draft.cloudTemplateName}
              onChange={(e) => handleSelectCloudTemplate(e.target.value)}
              className="px-2.5 py-1.5 text-xs font-medium bg-amber-50 border border-amber-200 rounded-lg text-amber-900"
            >
              <option value="">Select SES Cloud Template...</option>
              {cloudTemplates.map((ct) => (
                <option key={ct.templateName} value={ct.templateName}>
                  {ct.templateName}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSaveLocal}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
          >
            <Save className="w-3.5 h-3.5" />
            Save Local
          </button>
          <button
            type="button"
            onClick={handlePushToCloud}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg"
          >
            <CloudUpload className="w-3.5 h-3.5" />
            Save to SES Cloud
          </button>

          {sendMode === 'single' && (
            <button
              type="button"
              disabled={sending}
              onClick={() => handleSendSingle(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-50"
            >
              <TestTube2 className="w-3.5 h-3.5" />
              Send Test
            </button>
          )}

          <button
            type="button"
            disabled={sending}
            onClick={() => (sendMode === 'single' ? handleSendSingle(false) : handleSendBulk())}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg shadow-xs disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5 text-amber-400" />
            {sending
              ? 'Sending...'
              : sendMode === 'bulk'
                ? `Send Bulk (${parsedBulk.recipients.length})`
                : config.simulationMode
                  ? 'Simulate Send'
                  : 'Send via Amazon SES'}
          </button>
        </div>
      </div>

      {/* Main Split Workspace: Editor Left + Preview/Variables Right */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* LEFT COLUMN (7 cols): Envelope + Dual Editor */}
        <div className="xl:col-span-7 flex flex-col gap-4">
          {/* Envelope Card */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  From (Verified SES Identity)
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    list="ses-identities-list"
                    value={draft.from}
                    onChange={(e) => updateField('from', e.target.value)}
                    placeholder="no-reply@yourdomain.com"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                  <datalist id="ses-identities-list">
                    {verifiedSenders.map((id) => (
                      <option
                        key={id.identityName}
                        value={
                          id.identityType === 'DOMAIN'
                            ? `no-reply@${id.identityName}`
                            : id.identityName
                        }
                      />
                    ))}
                  </datalist>
                </div>
              </div>

              {sendMode === 'single' ? (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    To (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={draft.to}
                    onChange={(e) => updateField('to', e.target.value)}
                    placeholder="recipient@example.com, team@example.com"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Reply-To (optional)
                  </label>
                  <input
                    type="text"
                    value={draft.replyTo}
                    onChange={(e) => updateField('replyTo', e.target.value)}
                    placeholder="support@yourdomain.com"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              )}
            </div>

            {/* Subject */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-600">
                  Subject <span className="font-normal text-slate-400">(supports {'{{variables}}'})</span>
                </label>
                <button
                  type="button"
                  onClick={() => setShowAdvancedHeaders((s) => !s)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900"
                >
                  CC / BCC / Attachments / SES Options
                  {showAdvancedHeaders ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
              <input
                type="text"
                value={draft.subject}
                onChange={(e) => updateField('subject', e.target.value)}
                placeholder="Welcome to {{companyName}}, {{firstName}}!"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            {/* Advanced Headers & Attachments */}
            {showAdvancedHeaders && (
              <div className="pt-3 border-t border-slate-100 space-y-3">
                {sendMode === 'single' && (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">CC</label>
                      <input
                        type="text"
                        value={draft.cc}
                        onChange={(e) => updateField('cc', e.target.value)}
                        placeholder="cc@example.com"
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">BCC</label>
                      <input
                        type="text"
                        value={draft.bcc}
                        onChange={(e) => updateField('bcc', e.target.value)}
                        placeholder="bcc@example.com"
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Reply-To
                      </label>
                      <input
                        type="text"
                        value={draft.replyTo}
                        onChange={(e) => updateField('replyTo', e.target.value)}
                        placeholder="reply@example.com"
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      SES Configuration Set
                    </label>
                    <select
                      value={draft.configurationSetName}
                      onChange={(e) => updateField('configurationSetName', e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="">None (Default)</option>
                      {configSets.map((cs) => (
                        <option key={cs} value={cs}>
                          {cs}
                        </option>
                      ))}
                    </select>
                  </div>

                  {sendMode === 'single' && !draft.useCloudTemplate && (
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-xs font-medium text-slate-600">
                          Attachments ({(totalAttachmentBytes / (1024 * 1024)).toFixed(2)} / 10 MB)
                        </label>
                        <button
                          type="button"
                          onClick={() => attachInputRef.current?.click()}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:text-amber-800"
                        >
                          <Paperclip className="w-3.5 h-3.5" />
                          Attach File
                        </button>
                        <input
                          ref={attachInputRef}
                          type="file"
                          multiple
                          className="hidden"
                          onChange={handleAttachments}
                        />
                      </div>
                      {attachments.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {attachments.map((file, idx) => (
                            <span
                              key={`${file.name}-${idx}`}
                              className="inline-flex items-center gap-1 px-2 py-0.5 text-xs bg-slate-100 text-slate-700 rounded-md"
                            >
                              {file.name}
                              <button
                                type="button"
                                onClick={() =>
                                  setAttachments((prev) => prev.filter((_, i) => i !== idx))
                                }
                                className="text-slate-400 hover:text-rose-600"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                      ) : (
                        <div className="text-xs text-slate-400">No files attached.</div>
                      )}
                    </div>
                  )}
                </div>

                {/* SES Message Tags */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-slate-600">
                      SES Message Tags (Event Tracking)
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        updateField('tags', [...draft.tags, { name: '', value: '' }])
                      }
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                    >
                      <Plus className="w-3 h-3" />
                      Add Tag
                    </button>
                  </div>
                  {draft.tags.length > 0 && (
                    <div className="space-y-1.5">
                      {draft.tags.map((tag, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <input
                            type="text"
                            placeholder="Tag Name (e.g. campaign)"
                            value={tag.name}
                            onChange={(e) => {
                              const next = [...draft.tags];
                              next[idx] = { ...next[idx], name: e.target.value };
                              updateField('tags', next);
                            }}
                            className="flex-1 px-2 py-1 text-xs border border-slate-300 rounded"
                          />
                          <input
                            type="text"
                            placeholder="Tag Value (e.g. onboarding)"
                            value={tag.value}
                            onChange={(e) => {
                              const next = [...draft.tags];
                              next[idx] = { ...next[idx], value: e.target.value };
                              updateField('tags', next);
                            }}
                            className="flex-1 px-2 py-1 text-xs border border-slate-300 rounded"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateField(
                                'tags',
                                draft.tags.filter((_, i) => i !== idx)
                              )
                            }
                            className="p-1 text-slate-400 hover:text-rose-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Bulk Recipients CSV / JSON Card */}
          {sendMode === 'bulk' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Bulk Recipients & Personalization Data (CSV or JSON)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Each row sends a personalized email using the column values as{' '}
                    <code className="bg-slate-100 px-1 rounded">{'{{variables}}'}</code>.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => csvInputRef.current?.click()}
                  className="px-2.5 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg"
                >
                  Upload CSV / JSON
                </button>
                <input
                  ref={csvInputRef}
                  type="file"
                  accept=".csv,.json,.txt"
                  className="hidden"
                  onChange={handleCsvUpload}
                />
              </div>

              <textarea
                rows={4}
                value={bulkRaw}
                onChange={(e) => {
                  setBulkRaw(e.target.value);
                  setSelectedBulkIdx(0);
                }}
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                placeholder="email,firstName,companyName&#10;alice@example.com,Alice,Acme"
              />

              {parsedBulk.error ? (
                <div className="text-xs text-rose-600 font-medium">{parsedBulk.error}</div>
              ) : (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-medium text-slate-500 mr-1">
                    Preview as recipient:
                  </span>
                  {parsedBulk.recipients.slice(0, 12).map((r: BulkRecipient, idx: number) => (
                    <button
                      key={`${r.email}-${idx}`}
                      type="button"
                      onClick={() => setSelectedBulkIdx(idx)}
                      className={`px-2 py-0.5 text-xs rounded-md border ${
                        selectedBulkIdx === idx
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {r.email}
                    </button>
                  ))}
                  {parsedBulk.recipients.length > 12 && (
                    <span className="text-xs text-slate-400">
                      +{parsedBulk.recipients.length - 12} more
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Dual Editor Tabs (Visual WYSIWYG | Raw HTML | Plain Text) */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => setEditorTab('visual')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                    editorTab === 'visual'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                  Visual Editor
                </button>
                <button
                  type="button"
                  onClick={() => setEditorTab('html')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                    editorTab === 'html'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Code2 className="w-3.5 h-3.5 text-sky-600" />
                  HTML Code
                </button>
                <button
                  type="button"
                  onClick={() => setEditorTab('text')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                    editorTab === 'text'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5 text-emerald-600" />
                  Plain Text
                </button>
              </div>

              <span className="text-xs text-slate-400">
                {draft.html.length.toLocaleString()} chars HTML
              </span>
            </div>

            {editorTab === 'visual' && bodyShell.hasFullDoc && (
              <div className="flex items-center gap-2 px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                <span>
                  Editing inside <code className="font-mono">&lt;body&gt;</code> shell. Complex
                  table layouts are best edited in the <strong>HTML Code</strong> tab.
                </span>
              </div>
            )}

            {editorTab === 'visual' && (
              <RichTextEditor
                value={bodyShell.bodyInner}
                detectedVars={allVarKeys}
                onChange={(innerHtml) => updateField('html', bodyShell.wrapBody(innerHtml))}
              />
            )}

            {editorTab === 'html' && (
              <HtmlCodeEditor
                value={draft.html}
                detectedVars={allVarKeys}
                onChange={(code) => updateField('html', code)}
              />
            )}

            {editorTab === 'text' && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-500">
                    Plain-text fallback improves deliverability and spam score.
                  </span>
                  <button
                    type="button"
                    onClick={handleAutoPlainText}
                    className="px-2.5 py-1 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg"
                  >
                    Auto-generate from HTML
                  </button>
                </div>
                <textarea
                  rows={15}
                  value={draft.text}
                  onChange={(e) => updateField('text', e.target.value)}
                  placeholder="Optional plain-text version of your email..."
                  className="w-full px-3.5 py-3 text-sm font-mono border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN (5 cols): Dynamic Variables + Live Email Preview */}
        <div className="xl:col-span-5 flex flex-col gap-4 xl:sticky xl:top-4">
          {/* Dynamic Variables Panel */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Braces className="w-4 h-4 text-amber-600" />
                <h3 className="text-sm font-semibold text-slate-900">
                  Dynamic Template Variables ({allVarKeys.length})
                </h3>
              </div>

              <div className="inline-flex p-0.5 bg-slate-100 rounded-lg text-xs">
                <button
                  type="button"
                  onClick={() => setVarInputMode('form')}
                  className={`px-2 py-1 rounded-md font-medium ${
                    varInputMode === 'form' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                  }`}
                >
                  Fields
                </button>
                <button
                  type="button"
                  onClick={() => setVarInputMode('json')}
                  className={`px-2 py-1 rounded-md font-medium ${
                    varInputMode === 'json' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                  }`}
                >
                  JSON
                </button>
              </div>
            </div>

            {varInputMode === 'form' ? (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {allVarKeys.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    Add <code className="bg-slate-100 px-1 rounded">{'{{variableName}}'}</code>{' '}
                    anywhere in Subject or HTML to auto-generate dynamic inputs here.
                  </p>
                ) : (
                  allVarKeys.map((key) => (
                    <div key={key} className="grid grid-cols-12 gap-2 items-center">
                      <label className="col-span-5 text-xs font-mono text-slate-600 truncate" title={key}>
                        {`{{${key}}}`}
                      </label>
                      <input
                        type="text"
                        value={draft.variables[key] ?? ''}
                        onChange={(e) => setVariableValue(key, e.target.value)}
                        placeholder={`Value for ${key}`}
                        className="col-span-7 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>
                  ))
                )}

                <div className="flex gap-1.5 pt-2 border-t border-slate-100">
                  <input
                    type="text"
                    value={newVarName}
                    onChange={(e) => setNewVarName(e.target.value)}
                    placeholder="Add custom variable key..."
                    className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const clean = newVarName.trim().replace(/[{}]/g, '');
                      if (!clean) return;
                      setVariableValue(clean, draft.variables[clean] || '');
                      setNewVarName('');
                    }}
                    className="px-2.5 py-1.5 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800"
                  >
                    Add
                  </button>
                </div>
              </div>
            ) : (
              <textarea
                rows={6}
                value={JSON.stringify(draft.variables, null, 2)}
                onChange={(e) => {
                  try {
                    const parsed = JSON.parse(e.target.value);
                    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                      const normalized: Record<string, string> = {};
                      Object.entries(parsed).forEach(([k, v]) => {
                        normalized[k] = String(v ?? '');
                      });
                      updateField('variables', normalized);
                    }
                  } catch {
                    // Ignore partial JSON while typing
                  }
                }}
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            )}
          </div>

          {/* Live Rendered Email Preview */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
            <div className="flex items-center justify-between px-4 py-2.5 bg-slate-50 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <Eye className="w-4 h-4 text-slate-600" />
                <span className="text-xs font-semibold text-slate-800">Live Email Preview</span>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setPreviewDarkBg((d) => !d)}
                  title="Toggle preview backdrop"
                  className="p-1.5 rounded-md text-slate-500 hover:bg-slate-200"
                >
                  {previewDarkBg ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewDevice('desktop')}
                  title="Desktop preview"
                  className={`p-1.5 rounded-md ${
                    previewDevice === 'desktop'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-500 hover:bg-slate-200'
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewDevice('mobile')}
                  title="Mobile (375px) preview"
                  className={`p-1.5 rounded-md ${
                    previewDevice === 'mobile'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-500 hover:bg-slate-200'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Simulated Inbox Header */}
            <div className="px-4 py-2.5 border-b border-slate-100 bg-white space-y-1">
              <div className="text-xs text-slate-400">
                From:{' '}
                <span className="text-slate-700 font-medium">
                  {draft.from || 'no-reply@example.com'}
                </span>
              </div>
              <div className="text-sm font-semibold text-slate-900 truncate">
                {renderedSubject.output || '(No Subject)'}
              </div>
              {(renderedSubject.error || renderedHtml.error) && (
                <div className="text-xs text-rose-600">
                  Template error: {renderedSubject.error || renderedHtml.error}
                </div>
              )}
            </div>

            <div
              className={`p-3 flex justify-center overflow-auto transition-colors ${
                previewDarkBg ? 'bg-slate-900' : 'bg-slate-100'
              }`}
            >
              <iframe
                title="Live Email Preview"
                sandbox="allow-same-origin"
                srcDoc={
                  renderedHtml.output ||
                  '<p style="font-family:sans-serif;color:#94a3b8;padding:24px;">Start typing HTML or switch to the Visual Editor...</p>'
                }
                style={{
                  width: previewDevice === 'mobile' ? '375px' : '100%',
                  height: '460px',
                }}
                className="bg-white rounded-lg border border-slate-200 shadow-xs transition-all duration-200"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
