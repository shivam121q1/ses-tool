import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../../data');

const TEMPLATES_FILE = path.join(DATA_DIR, 'templates.json');
const HISTORY_FILE = path.join(DATA_DIR, 'history.json');

const STARTER_TEMPLATES = [
  {
    id: 'starter-welcome',
    name: 'Welcome Onboarding',
    category: 'Transactional',
    subject: 'Welcome to {{companyName}}, {{firstName}}!',
    html: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Welcome</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f6f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 4px 20px rgba(15,23,42,0.08);">
          <tr>
            <td style="background:linear-gradient(135deg,#0f172a 0%,#1e3a8a 100%);padding:32px;text-align:center;color:#ffffff;">
              <p style="margin:0 0 8px;font-size:12px;letter-spacing:1.6px;text-transform:uppercase;color:#93c5fd;">{{companyName}}</p>
              <h1 style="margin:0;font-size:26px;font-weight:700;">Welcome aboard, {{firstName}}!</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:32px;color:#334155;font-size:15px;line-height:1.65;">
              <p style="margin:0 0 16px;">Hi {{firstName}},</p>
              <p style="margin:0 0 16px;">We are excited to have you on <strong>{{companyName}}</strong>. Your workspace <strong>{{workspaceName}}</strong> is ready to go.</p>
              <p style="margin:0 0 24px;">Click the button below to complete your setup and explore your dashboard:</p>
              <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 auto 24px;">
                <tr>
                  <td style="border-radius:8px;background:#2563eb;">
                    <a href="{{actionUrl}}" target="_blank" style="display:inline-block;padding:13px 28px;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;">Launch Workspace</a>
                  </td>
                </tr>
              </table>
              <p style="margin:0;color:#64748b;font-size:13px;">If you have any questions, reply directly to this email or contact {{supportEmail}}.</p>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 32px;background:#f8fafc;border-top:1px solid #e2e8f0;text-align:center;color:#94a3b8;font-size:12px;">
              &copy; {{year}} {{companyName}}. Sent via Amazon SES.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`,
    text: 'Hi {{firstName}},\n\nWelcome to {{companyName}}! Your workspace {{workspaceName}} is ready.\nLaunch here: {{actionUrl}}\n\nNeed help? Reach us at {{supportEmail}}.',
    sampleData: {
      companyName: 'Acme Cloud',
      firstName: 'Alex',
      workspaceName: 'Production Analytics',
      actionUrl: 'https://example.com/onboarding',
      supportEmail: 'support@example.com',
      year: '2026',
    },
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'starter-otp',
    name: 'Verification Code / OTP',
    category: 'Security',
    subject: 'Your {{companyName}} verification code: {{otpCode}}',
    html: `<!DOCTYPE html>
<html lang="en">
<body style="margin:0;padding:32px 16px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
    <tr>
      <td align="center">
        <table role="presentation" width="520" cellspacing="0" cellpadding="0" style="max-width:520px;width:100%;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;padding:32px;">
          <tr>
            <td>
              <h2 style="margin:0 0 12px;color:#0f172a;font-size:20px;">Verify your sign-in</h2>
              <p style="margin:0 0 20px;color:#475569;font-size:15px;line-height:1.6;">Hi {{firstName}}, use the one-time verification code below to confirm your identity. This code expires in <strong>{{expiryMinutes}} minutes</strong>.</p>
              <div style="background:#f1f5f9;border:1px dashed #94a3b8;border-radius:10px;padding:18px;text-align:center;margin:0 0 20px;">
                <span style="font-family:'Courier New',monospace;font-size:32px;font-weight:700;letter-spacing:8px;color:#0f172a;">{{otpCode}}</span>
              </div>
              <p style="margin:0;color:#64748b;font-size:13px;">If you didn't request this code from {{companyName}}, you can safely ignore this message.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`,
    text: 'Hi {{firstName}},\n\nYour {{companyName}} verification code is {{otpCode}}. It expires in {{expiryMinutes}} minutes.',
    sampleData: {
      companyName: 'Acme Cloud',
      firstName: 'Alex',
      otpCode: '482910',
      expiryMinutes: '10',
    },
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'starter-invoice',
    name: 'Payment Receipt / Invoice',
    category: 'Billing',
    subject: 'Receipt #{{invoiceNumber}} from {{companyName}} ({{amount}})',
    html: `<!DOCTYPE html>
<html lang="en">
<body style="margin:0;padding:32px 16px;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0;">
          <tr>
            <td style="padding:28px 32px;background:#0f172a;color:#ffffff;">
              <table width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="font-size:18px;font-weight:700;">{{companyName}}</td>
                  <td align="right" style="font-size:13px;color:#94a3b8;">Receipt #{{invoiceNumber}}</td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:32px;">
              <p style="margin:0 0 8px;font-size:14px;color:#64748b;">Amount Paid</p>
              <p style="margin:0 0 24px;font-size:32px;font-weight:700;color:#0f172a;">{{amount}}</p>
              <table width="100%" cellspacing="0" cellpadding="8" style="border-top:1px solid #e2e8f0;border-bottom:1px solid #e2e8f0;font-size:14px;color:#334155;">
                <tr>
                  <td style="color:#64748b;">Customer</td>
                  <td align="right" style="font-weight:600;">{{customerName}}</td>
                </tr>
                <tr>
                  <td style="color:#64748b;">Plan</td>
                  <td align="right" style="font-weight:600;">{{planName}}</td>
                </tr>
                <tr>
                  <td style="color:#64748b;">Billing Date</td>
                  <td align="right" style="font-weight:600;">{{billingDate}}</td>
                </tr>
              </table>
              <p style="margin:24px 0 0;text-align:center;">
                <a href="{{invoiceUrl}}" style="display:inline-block;padding:11px 24px;background:#0f172a;color:#ffffff;text-decoration:none;border-radius:6px;font-size:14px;font-weight:600;">Download PDF Invoice</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`,
    text: 'Receipt #{{invoiceNumber}} from {{companyName}}\nAmount Paid: {{amount}}\nCustomer: {{customerName}}\nPlan: {{planName}}\nDate: {{billingDate}}\nDownload: {{invoiceUrl}}',
    sampleData: {
      companyName: 'Acme Cloud',
      invoiceNumber: 'INV-2026-0891',
      amount: '$49.00',
      customerName: 'Alex Rivera',
      planName: 'Pro Team Monthly',
      billingDate: 'Dec 03, 2026',
      invoiceUrl: 'https://example.com/invoices/INV-2026-0891',
    },
    updatedAt: new Date().toISOString(),
  },
];

async function ensureDataDir() {
  await fs.mkdir(DATA_DIR, { recursive: true });
}

async function readJsonFile(filePath, fallback) {
  await ensureDataDir();
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    if (err.code === 'ENOENT') {
      await writeJsonFile(filePath, fallback);
      return fallback;
    }
    throw err;
  }
}

async function writeJsonFile(filePath, data) {
  await ensureDataDir();
  await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf8');
}

export async function getLocalTemplates() {
  return readJsonFile(TEMPLATES_FILE, STARTER_TEMPLATES);
}

export async function saveLocalTemplate(template) {
  const list = await getLocalTemplates();
  const now = new Date().toISOString();
  const id = template.id || `tpl-${Date.now()}`;
  const entry = {
    id,
    name: template.name?.trim() || 'Untitled Template',
    category: template.category?.trim() || 'Custom',
    subject: template.subject || '',
    html: template.html || '',
    text: template.text || '',
    sampleData: template.sampleData || {},
    updatedAt: now,
  };
  const idx = list.findIndex((t) => t.id === id);
  if (idx >= 0) {
    list[idx] = entry;
  } else {
    list.unshift(entry);
  }
  await writeJsonFile(TEMPLATES_FILE, list);
  return entry;
}

export async function deleteLocalTemplate(id) {
  const list = await getLocalTemplates();
  const filtered = list.filter((t) => t.id !== id);
  await writeJsonFile(TEMPLATES_FILE, filtered);
  return filtered.length !== list.length;
}

export async function getSendHistory() {
  return readJsonFile(HISTORY_FILE, []);
}

export async function appendSendHistory(record) {
  const history = await getSendHistory();
  const entry = {
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    ...record,
  };
  history.unshift(entry);
  // Keep latest 250 logs
  const trimmed = history.slice(0, 250);
  await writeJsonFile(HISTORY_FILE, trimmed);
  return entry;
}

export async function clearSendHistory() {
  await writeJsonFile(HISTORY_FILE, []);
}
