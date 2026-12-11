import { env, waitUntil } from 'cloudflare:workers';
import { isSameOrigin, message, readBytes, UUID } from '../../lib/domain.mjs';
import { getPortfolio, savePortfolio } from '../../lib/portfolio.mjs';
import { cleanDeletedMedia, deleteEntry, favoriteEntry, listEntries, saveCollection, upload, uploadThumbnail, writeEntry } from '../../lib/sanctuary.mjs';

const decoder = new TextDecoder('utf-8', { fatal: true });

export async function GET({ url, locals }) {
  if (!locals.owner) return message('Sign in required.', 403);
  const { DB, MEDIA } = env;
  const action = url.searchParams.get('action');
  if (action === 'portfolio') return Response.json(await getPortfolio(DB));
  if (action === 'collections') {
    const { results } = await DB.prepare(`SELECT c.*, count(e.id) AS total,
      (SELECT id FROM entries WHERE collection_id = c.id AND media_type LIKE 'image/%' ORDER BY happened_on DESC, created_at DESC LIMIT 1) AS cover
      FROM collections c LEFT JOIN entries e ON c.id = e.collection_id
      GROUP BY c.id ORDER BY c.created_at DESC, c.id DESC`).all();
    waitUntil(cleanDeletedMedia(DB, MEDIA).catch(error => console.error('Media deletion pending', error)));
    return Response.json(results);
  }
  return Response.json(await listEntries(DB, url.searchParams));
}

export async function POST({ request, url, locals }) {
  if (!locals.owner || !isSameOrigin(request)) return message('Access denied.', 403);
  const { DB, MEDIA } = env;
  const action = url.searchParams.get('action');
  try {
    if (action === 'thumbnail') return await uploadThumbnail(DB, MEDIA, request, url.searchParams.get('id'));
    if (action === 'upload') {
      let metadata;
      try {
        metadata = JSON.parse(decodeURIComponent(request.headers.get('x-memory') ?? ''));
        if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) throw new SyntaxError();
      } catch {
        return message('Invalid upload details.', 400);
      }
      return await upload(DB, MEDIA, request, metadata);
    }
    if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') return message('Expected JSON.', 415);
    let input;
    try {
      input = JSON.parse(decoder.decode(await readBytes(request, 256 * 1024)));
      if (!input || Array.isArray(input) || typeof input !== 'object') throw new SyntaxError();
    } catch (error) {
      if (error instanceof RangeError) throw error;
      return message('Invalid JSON.', 400);
    }
    switch (action) {
      case 'search': {
        const query = new URLSearchParams();
        for (const key of ['kind', 'collection', 'q', 'favorites', 'offset', 'media']) {
          if (typeof input[key] === 'string') query.set(key, input[key]);
        }
        return Response.json(await listEntries(DB, query));
      }
      case 'entry': return await writeEntry(DB, input);
      case 'favorite': return await favoriteEntry(DB, input);
      case 'delete': return await deleteEntry(DB, MEDIA, input.id);
      case 'collection': return await saveCollection(DB, input);
      case 'delete-collection':
        if (!UUID.test(input.id)) return message('Invalid collection.', 400);
        await DB.prepare('DELETE FROM collections WHERE id = ?').bind(input.id).run();
        return message('Collection deleted.');
      case 'portfolio': {
        const error = await savePortfolio(DB, input);
        return error ? message(error, 400) : message('Portfolio published.');
      }
      default: return message('Unknown action.', 404);
    }
  } catch (error) {
    if (error instanceof RangeError) return message('This file or request is too large. Uploads can be up to 40 MB.', 413);
    console.error('Sanctuary write failed', error);
    return message('Could not save your changes. Try again.', 500);
  }
}
