import { env } from 'cloudflare:workers';
import { parseRange, UUID } from '../../../lib/domain.mjs';

const extensions = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif',
  'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov',
};

async function respond({ request, params, url, locals }, head = false) {
  if (!locals.owner) return new Response(null, { status: 403 });
  const { id } = params;
  if (!UUID.test(id)) return new Response(null, { status: 404 });
  const row = await env.DB.prepare('SELECT size, media_type, filename, thumbnail_size FROM entries WHERE id = ? AND media_type IS NOT NULL').bind(id).first();
  if (!row || !extensions[row.media_type]) return new Response(null, { status: 404 });
  const download = url.searchParams.has('download');
  const thumbnail = !download && url.searchParams.has('thumb') && row.thumbnail_size;
  const size = thumbnail ? row.thumbnail_size : row.size;
  const type = thumbnail ? 'image/jpeg' : row.media_type;
  const key = thumbnail ? id + '/thumbnail' : id;
  const range = parseRange(request.headers.get('range'), size);
  const headers = new Headers({
    'Accept-Ranges': 'bytes',
    'Content-Type': type,
    'Cache-Control': 'no-store, private',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox;",
  });
  if (range === false) {
    headers.set('Content-Range', 'bytes */' + size);
    return new Response(null, { status: 416, headers });
  }
  const name = row.filename.replace(/\.[a-z0-9]{1,8}$/i, '').replace(/[^a-zA-Z0-9 _.-]/g, '_').slice(0, 100) || 'memory';
  headers.set('Content-Disposition', (download ? 'attachment' : 'inline') + '; filename="' + name + '.' + extensions[type] + '"');
  if (range) headers.set('Content-Range', 'bytes ' + range.offset + '-' + (range.offset + range.length - 1) + '/' + size);
  headers.set('Content-Length', String(range?.length ?? size));
  const object = head ? await env.MEDIA.head(key) : await env.MEDIA.get(key, range ? { range } : undefined);
  if (!object) return new Response(null, { status: 404 });
  return new Response(head ? null : object.body, { status: range ? 206 : 200, headers });
}

export const GET = context => respond(context);
export const HEAD = context => respond(context, true);
