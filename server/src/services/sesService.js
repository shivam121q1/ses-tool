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
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderTemplate, generatePlainText } from './templateEngine.js';
import { appendSendHistory } from '../config/store.js';
import {
  isCredentialsLocked,
  isPasswordRequired,
  isPlatformAuthenticated,
  getExistingUserSession,
  ensureUserSessionId,
} from '../middleware/auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENV_PATH = path.resolve(__dirname, '../../../.env');

const platformState = {
  region: process.env.AWS_REGION || 'us-east-1',
  accessKeyId: process.env.AWS_ACCESS_KEY_ID || '',
  secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || '',
  sessionToken: process.env.AWS_SESSION_TOKEN || '',
  defaultFrom: process.env.SES_DEFAULT_FROM || '',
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

export function hasPlatformCredentials() {
  return Boolean(
    (process.env.AWS_ACCESS_KEY_ID || platformState.accessKeyId) &&
      (process.env.AWS_SECRET_ACCESS_KEY || platformState.secretAccessKey)
  );
}

function getPlatformCreds() {
  return {
    region: platformState.region || process.env.AWS_REGION || 'us-east-1',
    accessKeyId: platformState.accessKeyId || process.env.AWS_ACCESS_KEY_ID || '',
    secretAccessKey: platformState.secretAccessKey || process.env.AWS_SECRET_ACCESS_KEY || '',
    sessionToken: platformState.sessionToken || process.env.AWS_SESSION_TOKEN || '',
    defaultFrom: platformState.defaultFrom || process.env.SES_DEFAULT_FROM || '',
  };
}

function maskKey(key) {
  if (!key) return '';
  if (key.length <= 8) return '****';
  return `${key.slice(0, 4)}••••${key.slice(-4)}`;
}

const byokClientCache = new Map();

function getCachedByokClient(byok) {
  const fingerprint = crypto
    .createHash('sha256')
    .update(
      `${byok.region}|${byok.accessKeyId}|${byok.secretAccessKey}|${byok.sessionToken || ''}`
    )
    .digest('hex');

  if (byokClientCache.has(fingerprint)) {
    return byokClientCache.get(fingerprint);
  }
  const credentials = {
    accessKeyId: byok.accessKeyId,
    secretAccessKey: byok.secretAccessKey,
  };
  if (byok.sessionToken) credentials.sessionToken = byok.sessionToken;
  const client = new SESv2Client({
    region: byok.region || 'us-east-1',
    credentials,
  });
  if (byokClientCache.size >= 50) {
    const oldestKey = byokClientCache.keys().next().value;
    byokClientCache.delete(oldestKey);
  }
  byokClientCache.set(fingerprint, client);
  return client;
}

/**
 * Resolve effective execution context ('platform' | 'byok' | 'simulation') for a request.
 * Supports stateless frontend-held BYOK headers as well as session cookies.
 */
export function resolveContext(req) {
  const userSession = getExistingUserSession(req);
  const platformAuthed = isPlatformAuthenticated(req);
  const passwordReq = isPasswordRequired();
  const hasPlatformKeys = hasPlatformCredentials();

  const headerMode = String(req.headers['x-ses-mode'] || '').toLowerCase();
  const headerByokKey = String(req.headers['x-aws-access-key-id'] || '').trim();
  const headerByokSecret = String(req.headers['x-aws-secret-access-key'] || '').trim();
  const headerByokRegion = String(req.headers['x-aws-region'] || '').trim();
  const headerByokToken = String(req.headers['x-aws-session-token'] || '').trim();
  const headerDefaultFrom = String(req.headers['x-ses-default-from'] || '').trim();

  if (headerMode === 'byok' && headerByokKey && headerByokSecret) {
    return {
      mode: 'byok',
      modeChosen: true,
      platformAuthed,
      passwordRequired: passwordReq,
      byok: {
        region: headerByokRegion || 'us-east-1',
        accessKeyId: headerByokKey,
        secretAccessKey: headerByokSecret,
        sessionToken: headerByokToken,
        defaultFrom: headerDefaultFrom,
        client: null,
      },
    };
  }

  let mode =
    headerMode === 'platform' || headerMode === 'byok' || headerMode === 'simulation'
      ? headerMode
      : userSession?.mode;

  if (!mode) {
    if (passwordReq) {
      mode = platformAuthed ? 'platform' : 'simulation';
    } else {
      mode = hasPlatformKeys ? 'platform' : 'simulation';
    }
  }

  return {
    mode,
    modeChosen:
      Boolean(headerMode) || Boolean(userSession?.mode) || !passwordReq || platformAuthed,
    platformAuthed,
    passwordRequired: passwordReq,
    byok: userSession?.byok || null,
  };
}

function assertPlatformAuthorized(ctx) {
  if (ctx.mode === 'platform' && ctx.passwordRequired && !ctx.platformAuthed) {
    const err = new Error('Platform AWS SES requires the platform access password.');
    err.statusCode = 401;
    err.code = 'UNAUTHORIZED';
    throw err;
  }
}

function getClient(ctx) {
  if (ctx.mode === 'simulation') {
    throw new Error('Cannot instantiate live SESv2Client while in Simulation Mode.');
  }

  if (ctx.mode === 'byok') {
    const byok = ctx.byok;
    if (!byok || !byok.accessKeyId || !byok.secretAccessKey) {
      const err = new Error(
        'Your AWS SES keys are not configured for BYOK Mode. Open Connection Settings and enter your AWS Access Key ID & Secret Access Key.'
      );
      err.statusCode = 400;
      throw err;
    }
    if (!byok.client) {
      byok.client = getCachedByokClient(byok);
    }
    return {
      client: byok.client,
      region: byok.region || 'us-east-1',
      defaultFrom: byok.defaultFrom || '',
    };
  }

  // Platform mode
  assertPlatformAuthorized(ctx);
  const creds = getPlatformCreds();
  if (!creds.accessKeyId || !creds.secretAccessKey) {
    throw new Error(
      'Platform AWS credentials are not configured on the server. Add AWS keys in .env or switch to Bring Your Own Key (BYOK) / Simulation Mode.'
    );
  }
  if (!platformState.client) {
    const credentials = {
      accessKeyId: creds.accessKeyId,
      secretAccessKey: creds.secretAccessKey,
    };
    if (creds.sessionToken) credentials.sessionToken = creds.sessionToken;
    platformState.client = new SESv2Client({
      region: creds.region,
      credentials,
    });
  }
  return {
    client: platformState.client,
    region: creds.region,
    defaultFrom: creds.defaultFrom,
  };
}

export function getConfig(ctx) {
  const platformCreds = getPlatformCreds();
  const locked = isCredentialsLocked() || ctx.passwordRequired;

  if (ctx.mode === 'byok') {
    const byok = ctx.byok || {};
    return {
      mode: 'byok',
      region: byok.region || 'us-east-1',
      accessKeyIdMasked: maskKey(byok.accessKeyId),
      hasSecret: Boolean(byok.secretAccessKey),
      hasSessionToken: Boolean(byok.sessionToken),
      defaultFrom: byok.defaultFrom || '',
      simulationMode: false,
      hasCredentials: Boolean(byok.accessKeyId && byok.secretAccessKey),
      credentialsLocked: false,
      platformAvailable: hasPlatformCredentials(),
      passwordRequired: ctx.passwordRequired,
      platformAuthenticated: ctx.platformAuthed,
    };
  }

  if (ctx.mode === 'simulation') {
    return {
      mode: 'simulation',
      region: ctx.byok?.region || platformCreds.region,
      accessKeyIdMasked: '',
      hasSecret: false,
      hasSessionToken: false,
      defaultFrom: ctx.byok?.defaultFrom || '',
      simulationMode: true,
      hasCredentials: false,
      credentialsLocked: false,
      platformAvailable: hasPlatformCredentials(),
      passwordRequired: ctx.passwordRequired,
      platformAuthenticated: ctx.platformAuthed,
    };
  }

  // Platform mode
  const hidePlatformKey = locked;
  return {
    mode: 'platform',
    region: platformCreds.region,
    accessKeyIdMasked: hidePlatformKey
      ? hasPlatformCredentials()
        ? 'Managed by Platform'
        : ''
      : maskKey(platformCreds.accessKeyId),
    hasSecret: Boolean(platformCreds.secretAccessKey),
    hasSessionToken: Boolean(platformCreds.sessionToken),
    defaultFrom: platformCreds.defaultFrom,
    simulationMode: false,
    hasCredentials: hasPlatformCredentials(),
    credentialsLocked: locked,
    platformAvailable: hasPlatformCredentials(),
    passwordRequired: ctx.passwordRequired,
    platformAuthenticated: ctx.platformAuthed,
  };
}

export async function updateConfig(req, res, updates = {}) {
  const { session } = ensureUserSessionId(req, res);
  const requestedMode =
    updates.mode ||
    (updates.simulationMode === true
      ? 'simulation'
      : updates.accessKeyId || updates.secretAccessKey
        ? 'byok'
        : session.mode || (isPasswordRequired() ? 'simulation' : 'platform'));

  if (requestedMode === 'simulation') {
    session.mode = 'simulation';
    if (typeof updates.region === 'string' && updates.region.trim()) {
      session.byok.region = updates.region.trim();
    }
    if (typeof updates.defaultFrom === 'string') {
      session.byok.defaultFrom = updates.defaultFrom.trim();
    }
    return getConfig(resolveContext(req));
  }

  if (requestedMode === 'byok') {
    session.mode = 'byok';
    if (typeof updates.region === 'string' && updates.region.trim()) {
      session.byok.region = updates.region.trim();
    }
    if (typeof updates.accessKeyId === 'string' && updates.accessKeyId.trim()) {
      session.byok.accessKeyId = updates.accessKeyId.trim();
    }
    if (typeof updates.secretAccessKey === 'string' && updates.secretAccessKey.trim()) {
      session.byok.secretAccessKey = updates.secretAccessKey.trim();
    }
    if (typeof updates.sessionToken === 'string') {
      session.byok.sessionToken = updates.sessionToken.trim();
    }
    if (typeof updates.defaultFrom === 'string') {
      session.byok.defaultFrom = updates.defaultFrom.trim();
    }
    session.byok.client = null;
    return getConfig(resolveContext(req));
  }

  // requestedMode === 'platform'
  if (isPasswordRequired() && !isPlatformAuthenticated(req)) {
    const err = new Error('Platform AWS SES requires entering the platform password first.');
    err.statusCode = 401;
    throw err;
  }

  session.mode = 'platform';

  // Only allow editing server .env platform credentials when unlocked and no password lock
  const wantsEditPlatformKeys = Boolean(
    updates.accessKeyId || updates.secretAccessKey || updates.saveToEnv
  );
  if (wantsEditPlatformKeys) {
    if (isCredentialsLocked() || isPasswordRequired()) {
      const err = new Error(
        'Platform AWS credentials are locked by the administrator. Switch to BYOK Mode to use your own AWS keys.'
      );
      err.statusCode = 403;
      throw err;
    }
    if (typeof updates.region === 'string' && updates.region.trim()) {
      platformState.region = updates.region.trim();
    }
    if (typeof updates.accessKeyId === 'string' && updates.accessKeyId.trim()) {
      platformState.accessKeyId = updates.accessKeyId.trim();
    }
    if (typeof updates.secretAccessKey === 'string' && updates.secretAccessKey.trim()) {
      platformState.secretAccessKey = updates.secretAccessKey.trim();
    }
    if (typeof updates.sessionToken === 'string') {
      platformState.sessionToken = updates.sessionToken.trim();
    }
    if (typeof updates.defaultFrom === 'string') {
      platformState.defaultFrom = updates.defaultFrom.trim();
    }
    platformState.client = null;

    if (updates.saveToEnv) {
      const lines = [
        `AWS_REGION=${platformState.region}`,
        `AWS_ACCESS_KEY_ID=${platformState.accessKeyId}`,
        `AWS_SECRET_ACCESS_KEY=${platformState.secretAccessKey}`,
        `AWS_SESSION_TOKEN=${platformState.sessionToken}`,
        `SES_DEFAULT_FROM=${platformState.defaultFrom}`,
        `APP_ACCESS_PASSWORD=${process.env.APP_ACCESS_PASSWORD || ''}`,
        `LOCK_AWS_CREDENTIALS=${process.env.LOCK_AWS_CREDENTIALS || 'false'}`,
        `PORT=${process.env.PORT || 4000}`,
      ];
      await fs.writeFile(ENV_PATH, lines.join('\n') + '\n', 'utf8');
    }
  }

  return getConfig(resolveContext(req));
}

export async function getAccountStatus(ctx) {
  if (ctx.mode === 'simulation') {
    return {
      mode: 'simulation',
      region: ctx.byok?.region || platformState.region,
      sendingEnabled: true,
      productionAccessEnabled: false,
      enforcementStatus: 'HEALTHY',
      sendQuota: {
        max24HourSend: 50000,
        maxSendRate: 14,
        sentLast24Hours: 128,
      },
      message: 'Running in Local Simulation Mode.',
    };
  }

  const { client, region } = getClient(ctx);
  const data = await client.send(new GetAccountCommand({}));
  return {
    mode: ctx.mode,
    region,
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

export async function listIdentities(ctx) {
  if (ctx.mode === 'simulation') {
    return simulatedIdentities;
  }

  const { client } = getClient(ctx);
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

export async function createIdentity(ctx, emailIdentity) {
  if (!emailIdentity?.trim()) {
    throw new Error('Email address or domain is required.');
  }
  const clean = emailIdentity.trim();

  if (ctx.mode === 'simulation') {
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

  const { client } = getClient(ctx);
  const res = await client.send(new CreateEmailIdentityCommand({ EmailIdentity: clean }));
  return {
    identityName: clean,
    identityType: res.IdentityType,
    verificationStatus: res.VerifiedForSendingStatus ? 'SUCCESS' : 'PENDING',
    dkimTokens: res.DkimAttributes?.Tokens || [],
  };
}

export async function deleteIdentity(ctx, emailIdentity) {
  if (ctx.mode === 'simulation') {
    const idx = simulatedIdentities.findIndex((i) => i.identityName === emailIdentity);
    if (idx >= 0) simulatedIdentities.splice(idx, 1);
    return { deleted: true };
  }
  const { client } = getClient(ctx);
  await client.send(new DeleteEmailIdentityCommand({ EmailIdentity: emailIdentity }));
  return { deleted: true };
}

export async function listConfigurationSets(ctx) {
  if (ctx.mode === 'simulation') {
    return ['default-tracking-set', 'transactional-events'];
  }
  const { client } = getClient(ctx);
  const res = await client.send(new ListConfigurationSetsCommand({ PageSize: 100 }));
  return res.ConfigurationSets || [];
}

export async function listCloudTemplates(ctx) {
  if (ctx.mode === 'simulation') {
    return Array.from(simulatedCloudTemplates.values()).map((t) => ({
      templateName: t.templateName,
      createdTimestamp: new Date().toISOString(),
    }));
  }
  const { client } = getClient(ctx);
  const res = await client.send(new ListEmailTemplatesCommand({ PageSize: 100 }));
  return (res.TemplatesMetadata || []).map((t) => ({
    templateName: t.TemplateName,
    createdTimestamp: t.CreatedTimestamp,
  }));
}

export async function getCloudTemplate(ctx, templateName) {
  if (ctx.mode === 'simulation') {
    const tpl = simulatedCloudTemplates.get(templateName);
    if (!tpl) throw new Error(`Simulated template "${templateName}" not found.`);
    return tpl;
  }
  const { client } = getClient(ctx);
  const res = await client.send(new GetEmailTemplateCommand({ TemplateName: templateName }));
  return {
    templateName: res.TemplateName,
    subject: res.TemplateContent?.Subject || '',
    html: res.TemplateContent?.Html || '',
    text: res.TemplateContent?.Text || '',
  };
}

export async function saveCloudTemplate(
  ctx,
  { templateName, subject, html, text, updateIfExists = true }
) {
  if (!templateName?.trim()) throw new Error('SES Template Name is required.');
  const cleanName = templateName.trim();

  if (ctx.mode === 'simulation') {
    simulatedCloudTemplates.set(cleanName, {
      templateName: cleanName,
      subject: subject || '',
      html: html || '',
      text: text || '',
    });
    return { templateName: cleanName, simulated: true };
  }

  const { client } = getClient(ctx);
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

export async function deleteCloudTemplate(ctx, templateName) {
  if (ctx.mode === 'simulation') {
    simulatedCloudTemplates.delete(templateName);
    return { deleted: true };
  }
  const { client } = getClient(ctx);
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

export async function sendSingleEmail(ctx, payload) {
  const defaultFrom =
    ctx.mode === 'byok'
      ? ctx.byok?.defaultFrom
      : ctx.mode === 'platform'
        ? getPlatformCreds().defaultFrom
        : ctx.byok?.defaultFrom;

  const from = (payload.from || defaultFrom || '').trim();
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

  if (ctx.mode === 'simulation') {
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
    const { client } = getClient(ctx);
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
      mode: ctx.mode,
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
      mode: ctx.mode,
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

export async function sendBulkEmails(ctx, payload) {
  const defaultFrom =
    ctx.mode === 'byok'
      ? ctx.byok?.defaultFrom
      : ctx.mode === 'platform'
        ? getPlatformCreds().defaultFrom
        : ctx.byok?.defaultFrom;

  const from = (payload.from || defaultFrom || '').trim();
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

  if (ctx.mode === 'simulation') {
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
    return {
      ok: true,
      simulated: true,
      total: results.length,
      sent: results.length,
      failed: 0,
      results,
      log,
    };
  }

  const { client } = getClient(ctx);

  if (useCloudTemplate) {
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
    mode: ctx.mode,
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
