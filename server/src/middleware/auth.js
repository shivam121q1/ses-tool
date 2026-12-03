import crypto from 'node:crypto';

const PLATFORM_COOKIE = 'ses_studio_session';
const USER_SID_COOKIE = 'ses_user_sid';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const runtimeSecret = crypto.randomBytes(32).toString('hex');

// In-memory store for per-browser BYOK & mode preferences (never touches owner's .env)
const userSessions = new Map();

function getAuthSecret() {
  return process.env.APP_AUTH_SECRET?.trim() || runtimeSecret;
}

export function getAccessPassword() {
  return process.env.APP_ACCESS_PASSWORD?.trim() || '';
}

export function isPasswordRequired() {
  return Boolean(getAccessPassword());
}

export function isCredentialsLocked() {
  return String(process.env.LOCK_AWS_CREDENTIALS || '').toLowerCase() === 'true';
}

function sha256Buffer(value) {
  return crypto.createHash('sha256').update(String(value), 'utf8').digest();
}

export function verifyAccessPassword(candidate) {
  const expected = getAccessPassword();
  if (!expected) return true;
  if (typeof candidate !== 'string' || !candidate) return false;
  return crypto.timingSafeEqual(sha256Buffer(candidate), sha256Buffer(expected));
}

export function createSessionToken() {
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const payload = String(expiresAt);
  const sig = crypto.createHmac('sha256', getAuthSecret()).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token) {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [expiresStr, sigHex] = parts;
  const expiresAt = Number(expiresStr);
  if (!Number.isFinite(expiresAt) || Date.now() > expiresAt) return false;

  const expectedSig = crypto
    .createHmac('sha256', getAuthSecret())
    .update(expiresStr)
    .digest('hex');

  if (sigHex.length !== expectedSig.length) return false;
  return crypto.timingSafeEqual(Buffer.from(sigHex, 'hex'), Buffer.from(expectedSig, 'hex'));
}

function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  cookieHeader.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx <= 0) return;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    out[key] = val;
  });
  return out;
}

export function extractPlatformToken(req) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[PLATFORM_COOKIE] || '';
}

export function isPlatformAuthenticated(req) {
  if (!isPasswordRequired()) return true;
  const token = extractPlatformToken(req);
  return verifySessionToken(token);
}

export function setPlatformSessionCookie(res, token) {
  res.cookie(PLATFORM_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_TTL_MS,
  });
}

export function clearPlatformSessionCookie(res) {
  res.clearCookie(PLATFORM_COOKIE, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
  });
}

export function ensureUserSessionId(req, res) {
  const cookies = parseCookies(req.headers.cookie);
  let sid = cookies[USER_SID_COOKIE];
  if (!sid || !userSessions.has(sid)) {
    if (!sid || !/^[a-f0-9]{32}$/.test(sid)) {
      sid = crypto.randomBytes(16).toString('hex');
    }
    if (!userSessions.has(sid)) {
      userSessions.set(sid, {
        mode: null, // 'platform' | 'byok' | 'simulation'
        byok: {
          region: 'us-east-1',
          accessKeyId: '',
          secretAccessKey: '',
          sessionToken: '',
          defaultFrom: '',
          client: null,
        },
        updatedAt: Date.now(),
      });
    }
    res.cookie(USER_SID_COOKIE, sid, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: SESSION_TTL_MS,
    });
  }
  const entry = userSessions.get(sid);
  entry.updatedAt = Date.now();
  req._userSession = entry;
  return { sid, session: entry };
}

export function getExistingUserSession(req) {
  if (req._userSession) {
    return req._userSession;
  }
  const cookies = parseCookies(req.headers.cookie);
  const sid = cookies[USER_SID_COOKIE];
  if (sid && userSessions.has(sid)) {
    const entry = userSessions.get(sid);
    entry.updatedAt = Date.now();
    return entry;
  }
  return null;
}
