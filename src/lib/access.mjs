const encoder = new TextEncoder();
const tokenPattern = /^[0-9a-f]{64}$/;
const verifierPattern = /^[0-9a-f]{48}:[0-9a-f]{64}$/;
export const localUser = 'pavithra';
export const sessionCookie = 'sanctuary_session';
export const sessionMaxAge = 8 * 60 * 60;
const idleLimit = 30 * 60;
const nowSeconds = () => Math.floor(Date.now() / 1000);
const fromHex = value => Uint8Array.from(value.match(/../g), byte => parseInt(byte, 16));
const toHex = bytes => [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('');

export function allowLocalSanctuary(url, development) {
  return development && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
}

export function localLoginConfigured(env) {
  return verifierPattern.test(env.SANCTUARY_VERIFIER ?? '');
}

export async function verifyLocalCredentials(env, username, password) {
  if (!localLoginConfigured(env) || typeof password !== 'string' || !password || password.length > 256) return false;
  const [salt, expectedHash] = env.SANCTUARY_VERIFIER.split(':');
  const passwordKey = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const hash = new Uint8Array(await crypto.subtle.deriveBits({
    name: 'PBKDF2',
    salt: fromHex(salt),
    iterations: 100_000,
    hash: 'SHA-256',
  }, passwordKey, 256));
  let difference = 0;
  const expected = fromHex(expectedHash);
  for (let index = 0; index < expected.length; index++) difference |= expected[index] ^ hash[index];
  return difference === 0 && username === localUser;
}

async function sessionId(env, token) {
  if (!localLoginConfigured(env) || !tokenPattern.test(token ?? '')) return null;
  // Rotating the owner verifier invalidates all tokens immediately.
  const key = await crypto.subtle.importKey('raw', encoder.encode(env.SANCTUARY_VERIFIER), {
    name: 'HMAC', hash: 'SHA-256',
  }, false, ['sign']);
  return toHex(new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(token))));
}

export async function createLocalSession(db, env, now = nowSeconds()) {
  const token = toHex(crypto.getRandomValues(new Uint8Array(32)));
  const id = await sessionId(env, token);
  if (!id) throw new Error('Sanctuary login is not configured.');
  await db.prepare('DELETE FROM sanctuary_sessions WHERE expires_at <= ? OR last_seen <= ?').bind(now, now - idleLimit).run();
  await db.prepare('INSERT INTO sanctuary_sessions (id, expires_at, last_seen) VALUES (?, ?, ?)').bind(id, now + sessionMaxAge, now).run();
  return token;
}

export async function readLocalSession(db, env, token, now = nowSeconds()) {
  const id = await sessionId(env, token);
  if (!id) return false;
  const session = await db.prepare('SELECT last_seen FROM sanctuary_sessions WHERE id = ? AND expires_at > ? AND last_seen > ?')
    .bind(id, now, now - idleLimit).first();
  if (!session) return false;
  if (now - session.last_seen >= 60) {
    await db.prepare('UPDATE sanctuary_sessions SET last_seen = MAX(last_seen, ?) WHERE id = ?').bind(now, id).run();
  }
  return true;
}

export async function revokeLocalSession(db, env, token) {
  const id = await sessionId(env, token);
  if (id) await db.prepare('DELETE FROM sanctuary_sessions WHERE id = ?').bind(id).run();
}

export async function reserveLoginAttempt(db, now = nowSeconds()) {
  const cutOff = now - 600;
  const result = await db.prepare(`
    INSERT INTO sanctuary_login_limit (id, window_start, attempts) VALUES (1, ?, 1)
    ON CONFLICT(id) DO UPDATE SET
      attempts = CASE WHEN window_start <= ? THEN 1 ELSE attempts + 1 END,
      window_start = CASE WHEN window_start <= ? THEN excluded.window_start ELSE window_start END
    WHERE window_start <= ? OR attempts < 8
  `).bind(now, cutOff, cutOff, cutOff).run();
  return result.meta.changes > 0;
}

export async function clearLoginAttempts(db) {
  await db.prepare('DELETE FROM sanctuary_login_limit WHERE id = 1').run();
}
