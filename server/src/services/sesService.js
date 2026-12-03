import {
  SESv2Client,
  GetAccountCommand,
  ListEmailIdentitiesCommand,
  GetEmailIdentityCommand,
  CreateEmailIdentityCommand,
  DeleteEmailIdentityCommand,
  ListConfigurationSetsCommand,
  ListEmailTemplatesCommand,
  GetEmailTemplateCommand,
  CreateEmailTemplateCommand,
  UpdateEmailTemplateCommand,
  DeleteEmailTemplateCommand,
  SendEmailCommand,
  SendBulkEmailCommand,
} from '@aws-sdk/client-sesv2';
import MailComposer from 'nodemailer/lib/mail-composer/index.js';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderTemplate, generatePlainText } from './templateEngine.js';
import { appendSendHistory } from '../config/store.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENV_PATH = path.resolve(__dirname, '../../../.env');

const state = {
  region: process.env.AWS_REGION || 'us-east-1',
  accessKeyId: process.env.AWS_ACCESS_KEY_ID || '',
  secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || '',
  sessionToken: process.env.AWS_SESSION_TOKEN || '',
  defaultFrom: process.env.SES_DEFAULT_FROM || '',
  simulationMode: !(process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY),
  client: null,
};

const simulatedIdentities = [
  {
    identityName: 'no-reply@example.com',
    identityType: 'EMAIL_ADDRESS',
    verificationStatus: 'SUCCESS',
    sendingEnabled: true,
    dkimStatus: 'SUCCESS',
  },
  {
    identityName: 'marketing@example.com',
    identityType: 'EMAIL_ADDRESS',
    verificationStatus: 'SUCCESS',
    sendingEnabled: true,
    dkimStatus: 'SUCCESS',
  },
  {
    identityName: 'example.com',
    identityType: 'DOMAIN',
    verificationStatus: 'SUCCESS',
    sendingEnabled: true,
    dkimStatus: 'SUCCESS',
  },
];

const simulatedCloudTemplates = new Map([
  [
    'ses-sample-welcome',
    {
      templateName: 'ses-sample-welcome',
      subject: 'Welcome to {{companyName}}, {{firstName}}',
      html: '<h1>Hello {{firstName}}</h1><p>Welcome to {{companyName}} via Amazon SES Cloud Template.</p>',
      text: 'Hello {{firstName}}, Welcome to {{companyName}}!',
    },
  ],
]);

function hasCredentials() {
  return Boolean(state.accessKeyId && state.secretAccessKey);
}

function getClient() {
  if (state.simulationMode) {
    throw new Error('Cannot instantiate live SESv2Client while in Simulation Mode.');
  }
  if (!hasCredentials()) {
    throw new Error(
      'AWS credentials are not configured. Open Connection Settings to enter your AWS Access Key ID & Secret Access Key, or enable Simulation Mode.'
    );
  }
  if (!state.client) {
    const credentials = {
      accessKeyId: state.accessKeyId,
      secretAccessKey: state.secretAccessKey,
    };
    if (state.sessionToken) {
      credentials.sessionToken = state.sessionToken;
    }
    state.client = new SESv2Client({
      region: state.region,
      credentials,
    });
  }
  return state.client;
}

function maskKey(key) {
  if (!key) return '';
  if (key.length <= 8) return '****';
  return `${key.slice(0, 4)}••••${key.slice(-4)}`;
}

export function getConfig() {
  return {
    region: state.region,
    accessKeyIdMasked: maskKey(state.accessKeyId),
    hasSecret: Boolean(state.secretAccessKey),
    hasSessionToken: Boolean(state.sessionToken),
    defaultFrom: state.defaultFrom,
    simulationMode: state.simulationMode,
    hasCredentials: hasCredentials(),
  };
}

export async function updateConfig(updates) {
  if (typeof updates.region === 'string' && updates.region.trim()) {
    state.region = updates.region.trim();
  }
  if (typeof updates.accessKeyId === 'string') {
    state.accessKeyId = updates.accessKeyId.trim();
  }
  if (typeof updates.secretAccessKey === 'string' && updates.secretAccessKey.trim() !== '') {
    state.secretAccessKey = updates.secretAccessKey.trim();
  }
  if (typeof updates.sessionToken === 'string') {
    state.sessionToken = updates.sessionToken.trim();
  }
  if (typeof updates.defaultFrom === 'string') {
    state.defaultFrom = updates.defaultFrom.trim();
  }
  if (typeof updates.simulationMode === 'boolean') {
    state.simulationMode = updates.simulationMode;
  } else if (hasCredentials() && updates.simulationMode === undefined) {
    // Keep current simulationMode unless user passed it explicitly
  }

  state.client = null;

  if (updates.saveToEnv) {
    const lines = [
      `AWS_REGION=${state.region}`,
      `AWS_ACCESS_KEY_ID=${state.accessKeyId}`,
      `AWS_SECRET_ACCESS_KEY=${state.secretAccessKey}`,
      `AWS_SESSION_TOKEN=${state.sessionToken}`,
      `SES_DEFAULT_FROM=${state.defaultFrom}`,
      `PORT=${process.env.PORT || 4000}`,
    ];
    await fs.writeFile(ENV_PATH, lines.join('\n') + '\n', 'utf8');
  }

  return getConfig();
}

export async function getAccountStatus() {
  if (state.simulationMode) {
    return {
      mode: 'simulation',
      region: state.region,
      sendingEnabled: true,
      productionAccessEnabled: false,
      enforcementStatus: 'HEALTHY',
      sendQuota: {
        max24HourSend: 50000,
        maxSendRate: 14,
        sentLast24Hours: 128,
      },
      message: 'Running in Local Simulation Mode. Toggle Live AWS SES in Connection Settings when ready.',
    };
  }

  const client = getClient();
  const data = await client.send(new GetAccountCommand({}));
  return {
    mode: 'live',
    region: state.region,
    sendingEnabled: Boolean(data.SendingEnabled),
    productionAccessEnabled: Boolean(data.ProductionAccessEnabled),
    enforcementStatus: data.EnforcementStatus || 'UNKNOWN',
    sendQuota: {
      max24HourSend: data.SendQuota?.Max24HourSend ?? 0,
      maxSendRate: data.SendQuota?.MaxSendRate ?? 0,
      sentLast24Hours: data.SendQuota?.SentLast24Hours ?? 0,
    },
  };
}

export async function listIdentities() {
  if (state.simulationMode) {
    return simulatedIdentities;
  }

  const client = getClient();
  const listRes = await client.send(new ListEmailIdentitiesCommand({ PageSize: 100 }));
  const items = listRes.EmailIdentities || [];

  const detailed = await Promise.allSettled(
    items.map(async (item) => {
      const info = await client.send(
        new GetEmailIdentityCommand({ EmailIdentity: item.IdentityName })
      );
      return {
        identityName: item.IdentityName,
        identityType: item.IdentityType,
        verificationStatus: info.VerificationStatus || (item.SendingEnabled ? 'SUCCESS' : 'PENDING'),
        sendingEnabled: Boolean(item.SendingEnabled),
        dkimStatus: info.DkimAttributes?.Status || 'NOT_STARTED',
        dkimTokens: info.DkimAttributes?.Tokens || [],
      };
    })
  );

  return detailed.map((res, idx) =>
    res.status === 'fulfilled'
      ? res.value
      : {
          identityName: items[idx].IdentityName,
          identityType: items[idx].IdentityType,
          verificationStatus: items[idx].SendingEnabled ? 'SUCCESS' : 'PENDING',
          sendingEnabled: Boolean(items[idx].SendingEnabled),
          dkimStatus: 'UNKNOWN',
        }
  );
}

export async function createIdentity(emailIdentity) {
  if (!emailIdentity?.trim()) {
    throw new Error('Email address or domain is required.');
  }
  const clean = emailIdentity.trim();

  if (state.simulationMode) {
    const exists = simulatedIdentities.some((i) => i.identityName === clean);
    if (!exists) {
      simulatedIdentities.unshift({
        identityName: clean,
        identityType: clean.includes('@') ? 'EMAIL_ADDRESS' : 'DOMAIN',
        verificationStatus: 'PENDING',
        sendingEnabled: false,
        dkimStatus: clean.includes('@') ? 'NOT_APPLICABLE' : 'PENDING',
      });
    }
    return {
      identityName: clean,
      identityType: clean.includes('@') ? 'EMAIL_ADDRESS' : 'DOMAIN',
      verificationStatus: 'PENDING',
      simulated: true,
    };
  }

  const client = getClient();
  const res = await client.send(new CreateEmailIdentityCommand({ EmailIdentity: clean }));
  return {
    identityName: clean,
    identityType: res.IdentityType,
    verificationStatus: res.VerifiedForSendingStatus ? 'SUCCESS' : 'PENDING',
    dkimTokens: res.DkimAttributes?.Tokens || [],
  };
}

export async function deleteIdentity(emailIdentity) {
  if (state.simulationMode) {
    const idx = simulatedIdentities.findIndex((i) => i.identityName === emailIdentity);
    if (idx >= 0) simulatedIdentities.splice(idx, 1);
    return { deleted: true };
  }
  const client = getClient();
  await client.send(new DeleteEmailIdentityCommand({ EmailIdentity: emailIdentity }));
  return { deleted: true };
}

export async function listConfigurationSets() {
  if (state.simulationMode) {
    return ['default-tracking-set', 'transactional-events'];
  }
  const client = getClient();
  const res = await client.send(new ListConfigurationSetsCommand({ PageSize: 100 }));
  return res.ConfigurationSets || [];
}

export async function listCloudTemplates() {
  if (state.simulationMode) {
    return Array.from(simulatedCloudTemplates.values()).map((t) => ({
      templateName: t.templateName,
      createdTimestamp: new Date().toISOString(),
    }));
  }
  const client = getClient();
  const res = await client.send(new ListEmailTemplatesCommand({ PageSize: 100 }));
  return (res.TemplatesMetadata || []).map((t) => ({
    templateName: t.TemplateName,
    createdTimestamp: t.CreatedTimestamp,
  }));
}

export async function getCloudTemplate(templateName) {
  if (state.simulationMode) {
    const tpl = simulatedCloudTemplates.get(templateName);
    if (!tpl) throw new Error(`Simulated template "${templateName}" not found.`);
    return tpl;
  }
  const client = getClient();
  const res = await client.send(new GetEmailTemplateCommand({ TemplateName: templateName }));
  return {
    templateName: res.TemplateName,
    subject: res.TemplateContent?.Subject || '',
    html: res.TemplateContent?.Html || '',
    text: res.TemplateContent?.Text || '',
  };
}

export async function saveCloudTemplate({ templateName, subject, html, text, updateIfExists = true }) {
  if (!templateName?.trim()) throw new Error('SES Template Name is required.');
  const cleanName = templateName.trim();

  if (state.simulationMode) {
    simulatedCloudTemplates.set(cleanName, {
      templateName: cleanName,
      subject: subject || '',
      html: html || '',
      text: text || '',
    });
    return { templateName: cleanName, simulated: true };
  }

  const client = getClient();
  const payload = {
    TemplateName: cleanName,
    TemplateContent: {
      Subject: subject || '(No Subject)',
      Html: html || undefined,
      Text: text || generatePlainText(html) || undefined,
    },
  };

  try {
    await client.send(new CreateEmailTemplateCommand(payload));
    return { templateName: cleanName, action: 'created' };
  } catch (err) {
    if (updateIfExists && err.name === 'AlreadyExistsException') {
      await client.send(new UpdateEmailTemplateCommand(payload));
      return { templateName: cleanName, action: 'updated' };
    }
    throw err;
  }
}

export async function deleteCloudTemplate(templateName) {
  if (state.simulationMode) {
    simulatedCloudTemplates.delete(templateName);
    return { deleted: true };
  }
  const client = getClient();
  await client.send(new DeleteEmailTemplateCommand({ TemplateName: templateName }));
  return { deleted: true };
}

function buildRawMime({ from, to, cc, bcc, replyTo, subject, html, text, attachments, headers }) {
  return new Promise((resolve, reject) => {
    const composer = new MailComposer({
      from,
      to,
      cc: cc?.length ? cc : undefined,
      bcc: bcc?.length ? bcc : undefined,
      replyTo: replyTo?.length ? replyTo : undefined,
      subject,
      html,
      text,
      attachments: (attachments || []).map((att) => ({
        filename: att.originalname,
        content: att.buffer,
        contentType: att.mimetype,
      })),
      headers: headers && Object.keys(headers).length ? headers : undefined,
    });
    composer.compile().build((err, message) => {
      if (err) return reject(err);
      resolve(message);
    });
  });
}

function normalizeAddresses(val) {
  if (!val) return [];
  if (Array.isArray(val)) return val.map((v) => String(v).trim()).filter(Boolean);
  return String(val)
    .split(/[,;\n]+/)
    .map((v) => v.trim())
    .filter(Boolean);
}

export async function sendSingleEmail(payload) {
  const from = (payload.from || state.defaultFrom || '').trim();
  const to = normalizeAddresses(payload.to);
  const cc = normalizeAddresses(payload.cc);
  const bcc = normalizeAddresses(payload.bcc);
  const replyTo = normalizeAddresses(payload.replyTo);
  const variables = payload.variables || {};
  const tags = Array.isArray(payload.tags)
    ? payload.tags.filter((t) => t.name && t.value).map((t) => ({ Name: t.name, Value: t.value }))
    : [];
  const attachments = payload.attachments || [];

  if (!from) throw new Error('Sender (From) email address is required.');
  if (to.length === 0) throw new Error('At least one recipient (To) email address is required.');

  const useCloudTemplate = Boolean(payload.useCloudTemplate && payload.cloudTemplateName);
  const renderedSubject = useCloudTemplate
    ? `[Cloud Template: ${payload.cloudTemplateName}]`
    : renderTemplate(payload.subject || '', variables, { escapeHtml: false });
  const renderedHtml = useCloudTemplate
    ? ''
    : renderTemplate(payload.html || '', variables, { escapeHtml: true });
  const renderedText = useCloudTemplate
    ? ''
    : payload.text?.trim()
      ? renderTemplate(payload.text, variables, { escapeHtml: false })
      : generatePlainText(renderedHtml);

  if (!useCloudTemplate && !renderedSubject.trim()) {
    throw new Error('Email Subject is required.');
  }
  if (!useCloudTemplate && !renderedHtml.trim() && !renderedText.trim()) {
    throw new Error('Email body (HTML or Text) cannot be empty.');
  }

  if (state.simulationMode) {
    const fakeId = `sim-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const log = await appendSendHistory({
      mode: 'simulation',
      type: payload.isTest ? 'test' : 'single',
      status: 'SIMULATED',
      messageId: fakeId,
      from,
      to,
      cc,
      bcc,
      subject: renderedSubject,
      renderedHtml,
      variables,
      attachmentsCount: attachments.length,
    });
    return {
      ok: true,
      simulated: true,
      messageId: fakeId,
      log,
    };
  }

  try {
    const client = getClient();
    let command;

    if (useCloudTemplate) {
      command = new SendEmailCommand({
        FromEmailAddress: from,
        Destination: {
          ToAddresses: to,
          CcAddresses: cc.length ? cc : undefined,
          BccAddresses: bcc.length ? bcc : undefined,
        },
        ReplyToAddresses: replyTo.length ? replyTo : undefined,
        ConfigurationSetName: payload.configurationSetName || undefined,
        EmailTags: tags.length ? tags : undefined,
        Content: {
          Template: {
            TemplateName: payload.cloudTemplateName,
            TemplateData: JSON.stringify(variables || {}),
          },
        },
      });
    } else if (attachments.length > 0 || (payload.headers && Object.keys(payload.headers).length > 0)) {
      const rawBuffer = await buildRawMime({
        from,
        to,
        cc,
        bcc,
        replyTo,
        subject: renderedSubject,
        html: renderedHtml,
        text: renderedText,
        attachments,
        headers: payload.headers,
      });
      command = new SendEmailCommand({
        FromEmailAddress: from,
        Destination: {
          ToAddresses: to,
          CcAddresses: cc.length ? cc : undefined,
          BccAddresses: bcc.length ? bcc : undefined,
        },
        ConfigurationSetName: payload.configurationSetName || undefined,
        EmailTags: tags.length ? tags : undefined,
        Content: {
          Raw: { Data: rawBuffer },
        },
      });
    } else {
      command = new SendEmailCommand({
        FromEmailAddress: from,
        Destination: {
          ToAddresses: to,
          CcAddresses: cc.length ? cc : undefined,
          BccAddresses: bcc.length ? bcc : undefined,
        },
        ReplyToAddresses: replyTo.length ? replyTo : undefined,
        ConfigurationSetName: payload.configurationSetName || undefined,
        EmailTags: tags.length ? tags : undefined,
        Content: {
          Simple: {
            Subject: { Data: renderedSubject, Charset: 'UTF-8' },
            Body: {
              ...(renderedHtml ? { Html: { Data: renderedHtml, Charset: 'UTF-8' } } : {}),
              ...(renderedText ? { Text: { Data: renderedText, Charset: 'UTF-8' } } : {}),
            },
          },
        },
      });
    }

    const res = await client.send(command);
    const log = await appendSendHistory({
      mode: 'live',
      type: payload.isTest ? 'test' : 'single',
      status: 'SENT',
      messageId: res.MessageId,
      from,
      to,
      cc,
      bcc,
      subject: renderedSubject,
      renderedHtml,
      variables,
      attachmentsCount: attachments.length,
    });
    return {
      ok: true,
      simulated: false,
      messageId: res.MessageId,
      log,
    };
  } catch (err) {
    await appendSendHistory({
      mode: 'live',
      type: payload.isTest ? 'test' : 'single',
      status: 'FAILED',
      error: err.message,
      from,
      to,
      cc,
      bcc,
      subject: renderedSubject,
      variables,
    });
    throw err;
  }
}

export async function sendBulkEmails(payload) {
  const from = (payload.from || state.defaultFrom || '').trim();
  const replyTo = normalizeAddresses(payload.replyTo);
  const recipients = Array.isArray(payload.recipients) ? payload.recipients : [];
  const defaultVariables = payload.defaultVariables || {};
  const tags = Array.isArray(payload.tags)
    ? payload.tags.filter((t) => t.name && t.value).map((t) => ({ Name: t.name, Value: t.value }))
    : [];

  if (!from) throw new Error('Sender (From) email address is required.');
  if (recipients.length === 0) throw new Error('At least one bulk recipient entry is required.');

  const useCloudTemplate = Boolean(payload.useCloudTemplate && payload.cloudTemplateName);
  const results = [];

  if (state.simulationMode) {
    for (const r of recipients) {
      const merged = { ...defaultVariables, ...(r.data || {}) };
      const msgId = `sim-bulk-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      results.push({
        email: r.email,
        status: 'SIMULATED',
        messageId: msgId,
        subject: useCloudTemplate
          ? `[Cloud Template: ${payload.cloudTemplateName}]`
          : renderTemplate(payload.subject || '', merged, { escapeHtml: false }),
      });
    }
    const log = await appendSendHistory({
      mode: 'simulation',
      type: 'bulk',
      status: 'SIMULATED',
      from,
      to: recipients.map((r) => r.email),
      subject: payload.subject || `[Cloud Template: ${payload.cloudTemplateName}]`,
      bulkCount: results.length,
      results,
    });
    return { ok: true, simulated: true, total: results.length, sent: results.length, failed: 0, results, log };
  }

  const client = getClient();

  if (useCloudTemplate) {
    // SESv2 SendBulkEmailCommand allows up to 50 destinations per call
    const CHUNK_SIZE = 50;
    for (let i = 0; i < recipients.length; i += CHUNK_SIZE) {
      const chunk = recipients.slice(i, i + CHUNK_SIZE);
      const command = new SendBulkEmailCommand({
        FromEmailAddress: from,
        ReplyToAddresses: replyTo.length ? replyTo : undefined,
        ConfigurationSetName: payload.configurationSetName || undefined,
        DefaultEmailTags: tags.length ? tags : undefined,
        DefaultContent: {
          Template: {
            TemplateName: payload.cloudTemplateName,
            TemplateData: JSON.stringify(defaultVariables),
          },
        },
        BulkEmailEntries: chunk.map((r) => ({
          Destination: { ToAddresses: [r.email] },
          ReplacementEmailContent: {
            ReplacementTemplate: {
              ReplacementTemplateData: JSON.stringify({ ...defaultVariables, ...(r.data || {}) }),
            },
          },
        })),
      });
      const res = await client.send(command);
      (res.BulkEmailEntryResults || []).forEach((entryRes, idx) => {
        results.push({
          email: chunk[idx].email,
          status: entryRes.Status === 'SUCCESS' ? 'SENT' : entryRes.Status || 'FAILED',
          messageId: entryRes.MessageId,
          error: entryRes.Error,
        });
      });
    }
  } else {
    // Dynamic HTML per recipient with controlled concurrency
    const CONCURRENCY = 5;
    for (let i = 0; i < recipients.length; i += CONCURRENCY) {
      const batch = recipients.slice(i, i + CONCURRENCY);
      const settled = await Promise.allSettled(
        batch.map(async (r) => {
          const merged = { ...defaultVariables, ...(r.data || {}) };
          const subj = renderTemplate(payload.subject || '', merged, { escapeHtml: false });
          const html = renderTemplate(payload.html || '', merged, { escapeHtml: true });
          const text = payload.text?.trim()
            ? renderTemplate(payload.text, merged, { escapeHtml: false })
            : generatePlainText(html);

          const res = await client.send(
            new SendEmailCommand({
              FromEmailAddress: from,
              Destination: { ToAddresses: [r.email] },
              ReplyToAddresses: replyTo.length ? replyTo : undefined,
              ConfigurationSetName: payload.configurationSetName || undefined,
              EmailTags: tags.length ? tags : undefined,
              Content: {
                Simple: {
                  Subject: { Data: subj, Charset: 'UTF-8' },
                  Body: {
                    ...(html ? { Html: { Data: html, Charset: 'UTF-8' } } : {}),
                    ...(text ? { Text: { Data: text, Charset: 'UTF-8' } } : {}),
                  },
                },
              },
            })
          );
          return { email: r.email, status: 'SENT', messageId: res.MessageId };
        })
      );

      settled.forEach((s, idx) => {
        if (s.status === 'fulfilled') {
          results.push(s.value);
        } else {
          results.push({
            email: batch[idx].email,
            status: 'FAILED',
            error: s.reason?.message || 'Send failed',
          });
        }
      });
    }
  }

  const sentCount = results.filter((r) => r.status === 'SENT').length;
  const failedCount = results.length - sentCount;
  const log = await appendSendHistory({
    mode: 'live',
    type: 'bulk',
    status: failedCount === 0 ? 'SENT' : sentCount > 0 ? 'PARTIAL' : 'FAILED',
    from,
    to: recipients.map((r) => r.email),
    subject: payload.subject || `[Cloud Template: ${payload.cloudTemplateName}]`,
    bulkCount: results.length,
    sentCount,
    failedCount,
    results,
  });

  return {
    ok: failedCount === 0,
    simulated: false,
    total: results.length,
    sent: sentCount,
    failed: failedCount,
    results,
    log,
  };
}
