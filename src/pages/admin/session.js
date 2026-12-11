import { env } from 'cloudflare:workers';
import { isSameOrigin, readBytes } from '../../lib/domain.mjs';
import { clearLoginAttempts, createLocalSession, localLoginConfigured, reserveLoginAttempt, revokeLocalSession, sessionCookie, sessionMaxAge, verifyLocalCredentials } from '../../lib/access.mjs';

export async function POST({ request, url, locals, cookies, redirect }) {
  if (!locals.localSanctuary) return new Response('Not found.', { status: 404 });
  if (!isSameOrigin(request)) return new Response('Invalid request origin.', { status: 403 });
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/x-www-form-urlencoded') {
    return new Response('Unsupported form.', { status: 415 });
  }

  let values;
  try {
    const bytes = await readBytes(request, 4096);
    values = new URLSearchParams(new TextDecoder().decode(bytes));
  } catch {
    return new Response('Invalid form.', { status: 400 });
  }

  const { DB } = env;
  const cookieOptions = { path: '/admin', httpOnly: true, sameSite: 'strict', secure: url.protocol === 'https:' };
  const oldToken = cookies.get(sessionCookie)?.value;
  if (values.get('action') === 'logout') {
    await revokeLocalSession(DB, env, oldToken);
    cookies.delete(sessionCookie, cookieOptions);
    return redirect('/admin/login', 303);
  }
  if (values.get('action') !== 'login') return new Response('Invalid form.', { status: 400 });
  if (!localLoginConfigured(env)) return redirect('/admin/login?status=setup', 303);
  if (!(await reserveLoginAttempt(DB))) return redirect('/admin/login?status=wait', 303);
  if (!(await verifyLocalCredentials(env, values.get('username'), values.get('password')))) {
    return redirect('/admin/login?status=invalid', 303);
  }

  await revokeLocalSession(DB, env, oldToken);
  const token = await createLocalSession(DB, env);
  await clearLoginAttempts(DB);
  cookies.set(sessionCookie, token, { ...cookieOptions, maxAge: sessionMaxAge });
  return redirect('/admin', 303);
}
