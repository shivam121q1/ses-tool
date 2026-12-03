import { useRef } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { html } from '@codemirror/lang-html';
import { oneDark } from '@codemirror/theme-one-dark';
import { Wand2, Upload, Braces, LayoutTemplate } from 'lucide-react';
import { formatHtml } from '../lib/templateUtils';

interface HtmlCodeEditorProps {
  value: string;
  onChange: (code: string) => void;
  detectedVars: string[];
}

const EMAIL_SHELL_SNIPPET = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>{{subject}}</title>
</head>
<body style="margin:0;padding:32px 16px;background-color:#f4f6f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:12px;padding:32px;border:1px solid #e2e8f0;">
          <tr>
            <td style="color:#1e293b;font-size:15px;line-height:1.65;">
              <h1 style="margin:0 0 12px;font-size:22px;color:#0f172a;">Hello {{firstName}},</h1>
              <p style="margin:0 0 16px;">Write your dynamic HTML email template here.</p>
              <a href="{{actionUrl}}" style="display:inline-block;padding:12px 24px;background:#2563eb;color:#ffffff;text-decoration:none;border-radius:6px;font-weight:600;">Take Action</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

export function HtmlCodeEditor({ value, onChange, detectedVars }: HtmlCodeEditorProps) {
  const fileRef = useRef<HTMLInputElement>(null);

  const handleImportHtml = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    onChange(text);
    e.target.value = '';
  };

  const handleFormat = () => {
    onChange(formatHtml(value));
  };

  const insertToken = (token: string) => {
    onChange(`${value}${value.endsWith('\n') || !value ? '' : '\n'}{{${token}}}`);
  };

  return (
    <div className="flex flex-col border border-slate-800 rounded-xl overflow-hidden bg-[#282c34]">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-slate-900 border-b border-slate-800">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleFormat}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded bg-slate-800 text-slate-200 hover:bg-slate-700"
          >
            <Wand2 className="w-3.5 h-3.5 text-amber-400" />
            Format HTML
          </button>
          <button
            type="button"
            onClick={() => onChange(EMAIL_SHELL_SNIPPET)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded bg-slate-800 text-slate-200 hover:bg-slate-700"
          >
            <LayoutTemplate className="w-3.5 h-3.5 text-sky-400" />
            Insert Email Boilerplate
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded bg-slate-800 text-slate-200 hover:bg-slate-700"
          >
            <Upload className="w-3.5 h-3.5 text-emerald-400" />
            Import .html
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".html,.htm,text/html"
            className="hidden"
            onChange={handleImportHtml}
          />
        </div>

        <div className="flex items-center gap-1 overflow-x-auto">
          <Braces className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          {(detectedVars.length > 0 ? detectedVars.slice(0, 4) : ['firstName', 'companyName']).map(
            (v) => (
              <button
                key={v}
                type="button"
                onClick={() => insertToken(v)}
                className="px-1.5 py-0.5 text-[11px] font-mono bg-slate-800 text-amber-300 hover:bg-slate-700 rounded shrink-0"
              >
                {`{{${v}}}`}
              </button>
            )
          )}
        </div>
      </div>

      <CodeMirror
        value={value}
        height="440px"
        theme={oneDark}
        extensions={[html()]}
        onChange={(val) => onChange(val)}
        basicSetup={{
          lineNumbers: true,
          foldGutter: true,
          autocompletion: true,
          highlightActiveLine: true,
        }}
      />
    </div>
  );
}
