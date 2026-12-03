import Handlebars from 'handlebars';
import { convert as htmlToTextConvert } from 'html-to-text';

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

/**
 * Compile and render a Handlebars template string with provided variables.
 * Uses noEscape: false for text/subject safety or raw triple-stache when needed.
 */
export function renderTemplate(source, variables = {}, options = { escapeHtml: true }) {
  if (!source) return '';
  const compiled = Handlebars.compile(source, {
    noEscape: !options.escapeHtml,
    strict: false,
  });
  return compiled(variables || {});
}

/**
 * Extract unique {{variable}} placeholder names from subject, html, and text strings.
 */
export function extractVariables(...sources) {
  const found = new Set();
  const regex = /\{\{\{?\s*([a-zA-Z0-9_.-]+)(?:\s+[^}]*)?\s*\}?\}\}/g;

  for (const src of sources) {
    if (!src || typeof src !== 'string') continue;
    let match;
    while ((match = regex.exec(src)) !== null) {
      const token = match[1];
      if (!token) continue;
      if (token.startsWith('#') || token.startsWith('/') || token.startsWith('!')) continue;
      const rootKey = token.split('.')[0];
      if (!HANDLEBARS_BUILTINS.has(rootKey)) {
        found.add(token);
      }
    }
  }
  return Array.from(found);
}

/**
 * Convert HTML content into a clean plain-text fallback for multipart emails.
 */
export function generatePlainText(html) {
  if (!html) return '';
  return htmlToTextConvert(html, {
    wordwrap: 80,
    selectors: [
      { selector: 'a', options: { hideLinkHrefIfSameAsText: true } },
      { selector: 'img', format: 'skip' },
    ],
  }).trim();
}
