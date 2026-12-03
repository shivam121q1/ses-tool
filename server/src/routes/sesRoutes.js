import express from 'express';
import multer from 'multer';
import {
  getConfig,
  updateConfig,
  getAccountStatus,
  listIdentities,
  createIdentity,
  deleteIdentity,
  listConfigurationSets,
  listCloudTemplates,
  getCloudTemplate,
  saveCloudTemplate,
  deleteCloudTemplate,
  sendSingleEmail,
  sendBulkEmails,
} from '../services/sesService.js';
import {
  getLocalTemplates,
  saveLocalTemplate,
  deleteLocalTemplate,
  getSendHistory,
  clearSendHistory,
} from '../config/store.js';
import {
  extractVariables,
  renderTemplate,
  generatePlainText,
} from '../services/templateEngine.js';

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB max SES raw message limit
    files: 10,
  },
});

const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

// Health & Config
router.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'amazon-ses-studio', timestamp: new Date().toISOString() });
});

router.get('/config', (_req, res) => {
  res.json(getConfig());
});

router.post(
  '/config',
  asyncHandler(async (req, res) => {
    const updated = await updateConfig(req.body || {});
    res.json(updated);
  })
);

router.get(
  '/account',
  asyncHandler(async (_req, res) => {
    const account = await getAccountStatus();
    res.json(account);
  })
);

// Identities
router.get(
  '/identities',
  asyncHandler(async (_req, res) => {
    const identities = await listIdentities();
    res.json({ identities });
  })
);

router.post(
  '/identities',
  asyncHandler(async (req, res) => {
    const result = await createIdentity(req.body?.identity);
    res.status(201).json(result);
  })
);

router.delete(
  '/identities/:identity',
  asyncHandler(async (req, res) => {
    const result = await deleteIdentity(decodeURIComponent(req.params.identity));
    res.json(result);
  })
);

// Configuration Sets
router.get(
  '/configuration-sets',
  asyncHandler(async (_req, res) => {
    const sets = await listConfigurationSets();
    res.json({ configurationSets: sets });
  })
);

// Template Utilities (Extract variables, Live server preview, HTML -> Text)
router.post('/templates/preview', (req, res, next) => {
  try {
    const { subject = '', html = '', text = '', variables = {} } = req.body || {};
    const detectedVariables = extractVariables(subject, html, text);
    const renderedSubject = renderTemplate(subject, variables, { escapeHtml: false });
    const renderedHtml = renderTemplate(html, variables, { escapeHtml: true });
    const renderedText = text?.trim()
      ? renderTemplate(text, variables, { escapeHtml: false })
      : generatePlainText(renderedHtml);

    res.json({
      detectedVariables,
      renderedSubject,
      renderedHtml,
      renderedText,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/templates/html-to-text', (req, res) => {
  const { html = '' } = req.body || {};
  res.json({ text: generatePlainText(html) });
});

// Local Saved Templates
router.get(
  '/templates/local',
  asyncHandler(async (_req, res) => {
    const templates = await getLocalTemplates();
    res.json({ templates });
  })
);

router.post(
  '/templates/local',
  asyncHandler(async (req, res) => {
    const saved = await saveLocalTemplate(req.body || {});
    res.status(201).json({ template: saved });
  })
);

router.delete(
  '/templates/local/:id',
  asyncHandler(async (req, res) => {
    const deleted = await deleteLocalTemplate(req.params.id);
    res.json({ deleted });
  })
);

// Amazon SES Cloud Templates
router.get(
  '/templates/cloud',
  asyncHandler(async (_req, res) => {
    const templates = await listCloudTemplates();
    res.json({ templates });
  })
);

router.get(
  '/templates/cloud/:name',
  asyncHandler(async (req, res) => {
    const template = await getCloudTemplate(decodeURIComponent(req.params.name));
    res.json({ template });
  })
);

router.post(
  '/templates/cloud',
  asyncHandler(async (req, res) => {
    const result = await saveCloudTemplate(req.body || {});
    res.status(201).json(result);
  })
);

router.delete(
  '/templates/cloud/:name',
  asyncHandler(async (req, res) => {
    const result = await deleteCloudTemplate(decodeURIComponent(req.params.name));
    res.json(result);
  })
);

// Send Single Email (supports multipart attachments OR JSON)
router.post(
  '/send',
  upload.array('attachments', 10),
  asyncHandler(async (req, res) => {
    let payload = req.body;
    if (typeof payload.payload === 'string') {
      payload = JSON.parse(payload.payload);
    }
    const result = await sendSingleEmail({
      ...payload,
      attachments: req.files || [],
    });
    res.json(result);
  })
);

// Send Bulk Personalized Emails
router.post(
  '/send/bulk',
  asyncHandler(async (req, res) => {
    const result = await sendBulkEmails(req.body || {});
    res.json(result);
  })
);

// Send History
router.get(
  '/history',
  asyncHandler(async (_req, res) => {
    const history = await getSendHistory();
    res.json({ history });
  })
);

router.delete(
  '/history',
  asyncHandler(async (_req, res) => {
    await clearSendHistory();
    res.json({ cleared: true });
  })
);

export default router;
