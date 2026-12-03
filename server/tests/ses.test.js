import test from 'node:test';
import assert from 'node:assert/strict';
import { extractVariables, renderTemplate, generatePlainText } from '../src/services/templateEngine.js';
import { createApp } from '../src/index.js';

test('extractVariables finds unique Handlebars tokens across subject, html, and text', () => {
  const vars = extractVariables(
    'Hello {{firstName}} from {{company}}',
    '<p>Hi {{firstName}}, your code is {{{otpCode}}}.</p>{{#if promo}}<span>{{promoCode}}</span>{{/if}}',
    'Code: {{otpCode}} - {{supportEmail}}'
  );
  assert.deepEqual(vars.sort(), ['company', 'firstName', 'otpCode', 'promoCode', 'supportEmail']);
});

test('renderTemplate interpolates variables and generatePlainText strips tags', () => {
  const html = renderTemplate('<h1>Hi {{name}}</h1><p>Welcome to <strong>{{app}}</strong>.</p>', {
    name: 'Shivam',
    app: 'SES Studio',
  });
  assert.equal(html, '<h1>Hi Shivam</h1><p>Welcome to <strong>SES Studio</strong>.</p>');
  const text = generatePlainText(html);
  assert.match(text, /HI SHIVAM/i);
  assert.match(text, /Welcome to SES Studio\./);
});

test('API routes respond correctly in simulation mode', async () => {
  const app = createApp();
  const server = app.listen(0);
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api`;

  try {
    // Health check
    const healthRes = await fetch(`${baseUrl}/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.ok, true);

    // Account status in simulation mode
    const accRes = await fetch(`${baseUrl}/account`);
    assert.equal(accRes.status, 200);
    const acc = await accRes.json();
    assert.equal(acc.mode, 'simulation');

    // Local templates seeded
    const tplRes = await fetch(`${baseUrl}/templates/local`);
    const tplData = await tplRes.json();
    assert.ok(Array.isArray(tplData.templates) && tplData.templates.length >= 3);

    // Send simulated email with dynamic variables
    const sendRes = await fetch(`${baseUrl}/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: 'no-reply@example.com',
        to: 'user@example.com',
        subject: 'Hello {{name}}',
        html: '<p>Welcome {{name}} to {{product}}</p>',
        variables: { name: 'Alex', product: 'SES Studio' },
      }),
    });
    assert.equal(sendRes.status, 200);
    const sendJson = await sendRes.json();
    assert.equal(sendJson.ok, true);
    assert.equal(sendJson.simulated, true);
    assert.match(sendJson.messageId, /^sim-/);
    assert.equal(sendJson.log.subject, 'Hello Alex');
    assert.equal(sendJson.log.renderedHtml, '<p>Welcome Alex to SES Studio</p>');
  } finally {
    server.close();
  }
});
