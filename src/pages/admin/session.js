import { env } from 'cloudflare:workers';
import { isSameOrigin, readBytes } from '../../lib/domain.mjs';
import { supabase, sessionCookie } from '../../lib/supabase.mjs';

export async function POST({ request, url, locals, cookies, redirect }) {
  if (!locals.sanctuary) return new Response('Not found.', { status: 404 });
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

  const cookieOptions = { path: '/admin', httpOnly: true, sameSite: 'strict', secure: url.protocol === 'https:' };
  if (values.get('action') === 'logout') {
    cookies.delete(sessionCookie, cookieOptions);
    try { await locals.db.signOut(); }
    catch (error) {
      if (![401,403].includes(error.status)) return new Response('Local cookie cleared. Server sign-out failed.',{status:503});
    }
    return redirect('/admin/login',303);
  }
  if (values.get('action') !== 'login') return new Response('Invalid form.', { status: 400 });
  const { success } = await env.LOGIN_LIMIT.limit({ key: request.headers.get('CF-Connecting-IP') || 'local' });
  if (!success) return redirect('/admin/login?status=wait',303);
  const name = values.get('username')?.trim().toLowerCase();
  const email = name === 'pavithra' ? env.PAVITHRA_EMAIL : name === 'riyaz' ? env.RIYAZ_EMAIL : name;
  const password = values.get('password');
  if (!email?.includes('@') || !password || password.length>256) return redirect('/admin/login?status=invalid',303);
  try {
    const session = await supabase().signIn(email,password);
    const db = supabase(session.access_token);
    if (!await db.isOwner()) {
      await db.signOut();
      return redirect('/admin/login?status=invalid',303);
    }
    cookies.set(sessionCookie,session.access_token,{...cookieOptions,maxAge:Math.min(session.expires_in,3600)});
    return redirect('/admin',303);
  } catch (error) {
    return redirect('/admin/login?status='+(error.status===429?'wait':'invalid'),303);
  }
}
