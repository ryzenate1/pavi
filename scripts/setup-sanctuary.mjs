import { pbkdf2Sync, randomBytes } from 'node:crypto';
import { chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises';

const supplied = process.argv.includes('--stdin');
let password = '';
if (supplied) {
  process.stdin.setEncoding('utf8');
  for await (const part of process.stdin) password += part;
  password = password.replace(/\r?\n$/, '');
  if (password.length < 14 || password.length > 128 || /[\r\n]/.test(password)) {
    throw new Error('Use a single line of 14–128 characters.');
  }
} else password = randomBytes(20).toString('base64url');
const salt = randomBytes(24);
const hash = pbkdf2Sync(password, salt, 100_000, 32, 'sha256');
const verifier = salt.toString('hex') + ':' + hash.toString('hex');
const path = '.dev.vars';
const previous = await readFile(path, 'utf8').catch(error => {
  if (error.code === 'ENOENT') return '';
  throw error;
});
const preserved = previous.split('\n').filter(line => !/^\s*(?:export\s+)?(?:SANCTUARY_VERIFIER|LOCAL_ADMIN_KEY)\s*=/.test(line)).join('\n').trimEnd();
const temporary = path + '.' + randomBytes(8).toString('hex');
await writeFile(temporary, (preserved ? preserved + '\n' : '') + 'SANCTUARY_VERIFIER=' + verifier + '\n', { mode: 0o600, flag: 'wx' });
await rename(temporary, path);

for (const directory of ['.wrangler', '.wrangler/state', '.wrangler/state/v3']) {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await chmod(directory, 0o700);
}

if (supplied) console.log('Local password updated.');
else process.stdout.write('Username: pavithra\nPassword: ' + password + '\n');
