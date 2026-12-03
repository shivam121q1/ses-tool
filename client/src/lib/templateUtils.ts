import Handlebars from 'handlebars';
import type { BulkRecipient } from '../types/ses';

const HANDLEBARS_BUILTINS = new Set([
  'if',
  'unless',
  'each',
  'with',
  'lookup',
  'log',
  'else',
  'this',
]);

export function extractTemplateVariables(...sources: string[]): string[] {
  const found = new Set<string>();
  const regex = /\{\{\{?\s*([a-zA-Z0-9_.-]+)(?:\s+[^}]*)?\s*\}?\}\}/g;

  for (const src of sources) {
    if (!src) continue;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(src)) !== null) {
      const token = match[1];
      if (!token || token.startsWith('#') || token.startsWith('/') || token.startsWith('!')) continue;
      const root = token.split('.')[0];
      if (!HANDLEBARS_BUILTINS.has(root)) {
        found.add(token);
      }
    }
  }
  return Array.from(found);
}

export function renderClientPreview(
  source: string,
  variables: Record<string, string>,
  escapeHtml = true
): { output: string; error?: string } {
  if (!source) return { output: '' };
  try {
    const compiled = Handlebars.compile(source, { noEscape: !escapeHtml, strict: false });
    return { output: compiled(variables || {}) };
  } catch (err) {
    return {
      output: source,
      error: err instanceof Error ? err.message : 'Template syntax error',
    };
  }
}

/**
 * Simple client-side HTML prettifier for email templates.
 */
export function formatHtml(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const tokens = trimmed.replace(/>\s+</g, '>\n<').split('\n');
  let indent = 0;
  const voidTags = /^<(area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr|!DOCTYPE)/i;
  const closingTag = /^<\//;
  const selfClosing = /\/>$/;
  const inlineFull = /^<([a-zA-Z0-9-]+)([^>]*)>[^<]*<\/\1>$/;

  return tokens
    .map((line) => {
      const s = line.trim();
      if (!s) return '';
      if (closingTag.test(s)) {
        indent = Math.max(0, indent - 1);
      }
      const padded = `${'  '.repeat(indent)}${s}`;
      if (
        s.startsWith('<') &&
        !closingTag.test(s) &&
        !voidTags.test(s) &&
        !selfClosing.test(s) &&
        !inlineFull.test(s) &&
        !s.startsWith('<!--')
      ) {
        indent += 1;
      }
      return padded;
    })
    .filter(Boolean)
    .join('\n');
}

/**
 * Parse CSV or JSON string into BulkRecipient array.
 * CSV expects an `email` column (case-insensitive) plus any variable columns.
 */
export function parseBulkInput(input: string): { recipients: BulkRecipient[]; error?: string } {
  const trimmed = input.trim();
  if (!trimmed) return { recipients: [] };

  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (!Array.isArray(parsed)) {
        return { recipients: [], error: 'JSON input must be an array of objects.' };
      }
      const recipients: BulkRecipient[] = [];
      for (const item of parsed) {
        if (!item || typeof item.email !== 'string' || !item.email.trim()) continue;
        const data: Record<string, string> = {};
        if (item.data && typeof item.data === 'object') {
          Object.entries(item.data).forEach(([k, v]) => {
            data[k] = String(v ?? '');
          });
        } else {
          Object.entries(item).forEach(([k, v]) => {
            if (k !== 'email') data[k] = String(v ?? '');
          });
        }
        recipients.push({ email: item.email.trim(), data });
      }
      return { recipients };
    } catch (err) {
      return {
        recipients: [],
        error: err instanceof Error ? err.message : 'Invalid JSON format',
      };
    }
  }

  // Parse CSV
  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) {
    return {
      recipients: [],
      error: 'CSV requires a header row (including "email") and at least one data row.',
    };
  }

  const splitCsvLine = (line: string) => {
    const out: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    out.push(current.trim());
    return out;
  };

  const headers = splitCsvLine(lines[0]);
  const emailIdx = headers.findIndex((h) => h.toLowerCase() === 'email');
  if (emailIdx < 0) {
    return { recipients: [], error: 'CSV header must include an "email" column.' };
  }

  const recipients: BulkRecipient[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    const email = (cols[emailIdx] || '').trim();
    if (!email) continue;
    const data: Record<string, string> = {};
    headers.forEach((h, idx) => {
      if (idx !== emailIdx && h) {
        data[h] = cols[idx] ?? '';
      }
    });
    recipients.push({ email, data });
  }
  return { recipients };
}

/**
 * Extract body inner content and outer shell from full HTML documents
 * so Visual WYSIWYG editing doesn't erase <head>/<style>/wrapper tags.
 */
export function splitBodyShell(fullHtml: string): {
  hasFullDoc: boolean;
  bodyInner: string;
  wrapBody: (newBodyInner: string) => string;
} {
  const bodyMatch = fullHtml.match(/(<body[^>]*>)([\s\S]*?)(<\/body>)/i);
  if (!bodyMatch) {
    return {
      hasFullDoc: false,
      bodyInner: fullHtml,
      wrapBody: (inner) => inner,
    };
  }
  const idx = bodyMatch.index ?? 0;
  const prefix = fullHtml.slice(0, idx) + bodyMatch[1];
  const suffix = bodyMatch[3] + fullHtml.slice(idx + bodyMatch[0].length);
  return {
    hasFullDoc: true,
    bodyInner: bodyMatch[2],
    wrapBody: (inner) => `${prefix}\n${inner}\n${suffix}`,
  };
}
