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
    const healthRes = await fetch(`${baseUrl}/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.ok, true);

    const accRes = await fetch(`${baseUrl}/account`);
    assert.equal(accRes.status, 200);
    const acc = await accRes.json();
    assert.equal(acc.mode, 'simulation');

    const tplRes = await fetch(`${baseUrl}/templates/local`);
    const tplData = await tplRes.json();
    assert.ok(Array.isArray(tplData.templates) && tplData.templates.length >= 3);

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

test('Platform AWS mode requires password while BYOK mode works with user own keys', async () => {
  const prevPassword = process.env.APP_ACCESS_PASSWORD;
  const prevLocked = process.env.LOCK_AWS_CREDENTIALS;
  process.env.APP_ACCESS_PASSWORD = 'super-secret-pass';
  process.env.LOCK_AWS_CREDENTIALS = 'true';

  const app = createApp();
  const server = app.listen(0);
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api`;

  try {
    const statusBefore = await (await fetch(`${baseUrl}/auth/status`)).json();
    assert.equal(statusBefore.passwordRequired, true);
    assert.equal(statusBefore.authenticated, false);

    // Trying to switch to Platform AWS without password must fail with 401
    const unauthPlatform = await fetch(`${baseUrl}/config`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'platform' }),
    });
    assert.equal(unauthPlatform.status, 401);

    // BYOK user does NOT need platform password — can configure their own key directly
    const byokRes = await fetch(`${baseUrl}/config`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'byok',
        region: 'ap-south-1',
        accessKeyId: 'AKIAUSERBYOK123456',
        secretAccessKey: 'user-secret-key',
        defaultFrom: 'me@myuserdomain.com',
      }),
    });
    assert.equal(byokRes.status, 200);
    const byokJson = await byokRes.json();
    assert.equal(byokJson.mode, 'byok');
    assert.equal(byokJson.region, 'ap-south-1');
    assert.equal(byokJson.hasCredentials, true);
    assert.equal(byokJson.credentialsLocked, false);

    // Platform password login unlocks Platform mode
    const badLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'wrong' }),
    });
    assert.equal(badLogin.status, 401);

    const goodLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'super-secret-pass' }),
    });
    assert.equal(goodLogin.status, 200);
    const loginJson = await goodLogin.json();
    assert.ok(loginJson.token);

    // Bearer token + x-ses-mode: platform works cross-origin without cookies
    const cfgRes = await fetch(`${baseUrl}/config`, {
      headers: {
        Authorization: `Bearer ${loginJson.token}`,
        'x-ses-mode': 'platform',
      },
    });
    assert.equal(cfgRes.status, 200);
    const cfgJson = await cfgRes.json();
    assert.equal(cfgJson.mode, 'platform');
    assert.equal(cfgJson.credentialsLocked, true);

    // Stateless frontend-held BYOK headers work without platform password or cookies
    const statelessByok = await fetch(`${baseUrl}/config`, {
      headers: {
        'x-ses-mode': 'byok',
        'x-aws-region': 'eu-west-1',
        'x-aws-access-key-id': 'AKIASTATELESS9999',
        'x-aws-secret-access-key': 'stateless-secret',
      },
    });
    assert.equal(statelessByok.status, 200);
    const statelessJson = await statelessByok.json();
    assert.equal(statelessJson.mode, 'byok');
    assert.equal(statelessJson.region, 'eu-west-1');
    assert.equal(statelessJson.hasCredentials, true);
  } finally {
    if (prevPassword === undefined) delete process.env.APP_ACCESS_PASSWORD;
    else process.env.APP_ACCESS_PASSWORD = prevPassword;
    if (prevLocked === undefined) delete process.env.LOCK_AWS_CREDENTIALS;
    else process.env.LOCK_AWS_CREDENTIALS = prevLocked;
    server.close();
  }
});
