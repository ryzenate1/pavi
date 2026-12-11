import { env } from 'cloudflare:workers';
import { defineMiddleware } from 'astro:middleware';
import { allowLocalSanctuary, readLocalSession, sessionCookie } from './lib/access.mjs';
import { isSameOrigin } from './lib/domain.mjs';

export const onRequest = defineMiddleware(async ({ request, url, locals, cookies, redirect }, next) => {
  const privateRoute = /^\/admin(?:\/|$)/i.test(url.pathname);
  const loginRoute = url.pathname === '/admin/login';
  const sessionRoute = url.pathname === '/admin/session';
  let response;
  if (privateRoute && !allowLocalSanctuary(url, import.meta.env.DEV)) {
    response = new Response('Not found.', { status: 404 });
  } else if (privateRoute && !['GET', 'HEAD', 'OPTIONS'].includes(request.method) && !isSameOrigin(request)) {
    response = new Response('Invalid request origin.', { status: 403 });
  } else if (privateRoute) {
    locals.localSanctuary = true;
    if (!sessionRoute) locals.owner = await readLocalSession(env.DB, env, cookies.get(sessionCookie)?.value);
    if (loginRoute && locals.owner) response = redirect('/admin', 303);
    else if (loginRoute || sessionRoute || locals.owner) response = await next();
    else if (url.pathname === '/admin' && ['GET', 'HEAD'].includes(request.method)) response = redirect('/admin/login', 303);
    else response = new Response('Sign in required.', { status: 401 });
  } else {
    response = await next();
  }
  const headers = new Headers(response.headers);
  // Astro normalizes route matching. Private endpoints also check authorization at their entry points.
  headers.set('Cache-Control', privateRoute ? 'no-store, private' : 'no-cache');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'DENY');
  // Same-origin form submissions need an Origin header for the write guard.
  const privateDocument = privateRoute && headers.get('Content-Type')?.startsWith('text/html');
  headers.set('Referrer-Policy', privateDocument ? 'same-origin' : 'no-referrer');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  headers.set('Cross-Origin-Resource-Policy', 'same-origin');
  if (!headers.has('Content-Security-Policy')) headers.set('Content-Security-Policy', [
    "default-src 'none'", "script-src 'self'",
    "style-src 'self'" + (import.meta.env.DEV ? " 'unsafe-inline'" : ''), "font-src 'self'",
    "img-src 'self' blob:", "media-src 'self' blob:", "connect-src 'self'" + (import.meta.env.DEV ? ' ws: wss:' : ''),
    "base-uri 'none'", "frame-ancestors 'none'", "form-action 'self'",
  ].join('; '));
  if (url.protocol === 'https:') headers.set('Strict-Transport-Security', 'max-age=31536000');
  if (privateRoute) headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
});
