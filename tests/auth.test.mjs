import assert from 'node:assert/strict';
import { pbkdf2Sync } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { allowLocalSanctuary, createLocalSession, readLocalSession, revokeLocalSession, verifyLocalCredentials, reserveLoginAttempt } from '../src/lib/access.mjs';

const password = 'secret-fixture-generated-for-tests-only';
const salt = '01'.repeat(24);
const verifier = salt + ':' + pbkdf2Sync(password, Buffer.from(salt, 'hex'), 100_000, 32, 'sha256').toString('hex');
const env = { SANCTUARY_VERIFIER: verifier };

function localDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../migrations/0004_local_sanctuary.sql', import.meta.url), 'utf8'));
  return {
    db,
    binding: {
      prepare(sql) {
        const statement = db.prepare(sql);
        return { bind: (...values) => ({
          run: async () => ({ meta: { changes: Number(statement.run(...values).changes) } }),
          first: async () => statement.get(...values) ?? null,
        }) };
      },
    },
  };
}

test('local Sanctuary denies remote hostnames and production mode', () => {
  assert.equal(allowLocalSanctuary(new URL('http://127.0.0.1/admin'), true), true);
  assert.equal(allowLocalSanctuary(new URL('http://127.0.0.1/admin'), false), false);
  assert.equal(allowLocalSanctuary(new URL('https://home.example/admin'), true), false);
});

test('only the single owner and matching password verifier can sign in', async () => {
  assert.equal(await verifyLocalCredentials(env, 'pavithra', password), true);
  assert.equal(await verifyLocalCredentials(env, 'guest', password), false);
  assert.equal(await verifyLocalCredentials(env, 'pavithra', 'wrong'), false);
  assert.equal(await verifyLocalCredentials({}, 'pavithra', password), false);
});

test('session tokens are hashed, tied to the verifier, expire, and can be revoked', async () => {
  const { db, binding } = localDb();
  const token = await createLocalSession(binding, env, 1000);
  assert.equal(db.prepare('SELECT id FROM sanctuary_sessions').get().id.includes(token), false);
  assert.equal(await readLocalSession(binding, env, token, 1001), true);
  assert.equal(await readLocalSession(binding, { SANCTUARY_VERIFIER: '02'.repeat(24) + ':' + verifier.split(':')[1] }, token, 1001), false);
  assert.equal(await readLocalSession(binding, env, token, 2801), false);
  await revokeLocalSession(binding, env, token);
  assert.equal(await readLocalSession(binding, env, token, 1001), false);
  db.close();
});

test('failed sign-in attempts are rate limited across database requests', async () => {
  const { db, binding } = localDb();
  for (let attempt = 0; attempt < 8; attempt++) assert.equal(await reserveLoginAttempt(binding, 1000), true);
  assert.equal(await reserveLoginAttempt(binding, 1001), false);
  assert.equal(await reserveLoginAttempt(binding, 1600), true);
  db.close();
});
