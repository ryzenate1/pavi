import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

// The local Workers simulator adds preview secrets to the server output.
const result = spawnSync('astro', ['build'], {
  env: { ...process.env, CLOUDFLARE_ENV: 'production' },
  stdio: 'inherit',
});
rmSync('dist/server/.dev.vars', { force: true });
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);

const config = JSON.parse(readFileSync('dist/server/wrangler.json', 'utf8'));
if (config.r2_buckets?.length || config.vars?.SANCTUARY_VERIFIER) {
  throw new Error('Production build contains a local Sanctuary binding.');
}
for (const file of readdirSync('dist', { recursive: true, withFileTypes: true })) {
  if (/^(?:\.dev\.vars|\.env|\.wrangler)(?:\.|$)|\.(?:sqlite|db)(?:-|$)/i.test(file.name)) {
    throw new Error('Private file in production output: ' + join(file.parentPath, file.name));
  }
}
