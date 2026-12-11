import { clean, detectMedia, MAX_UPLOAD, message, readBytes, UUID, validDate } from './domain.mjs';

const PAGE_SIZE = 36;

export async function listEntries(db, query) {
  const where = [];
  const values = [];
  const kind = query.get('kind');
  const collection = query.get('collection');
  const search = clean(query.get('q'), 120);
  if (['memory', 'diary', 'note'].includes(kind)) {
    where.push('kind = ?');
    values.push(kind);
  }
  if (collection) {
    if (!UUID.test(collection)) return { entries: [], more: false };
    where.push('collection_id = ?');
    values.push(collection);
  }
  const media = query.get('media');
  if (media === 'video') where.push("media_type LIKE 'video/%'");
  if (media === 'image') where.push("media_type LIKE 'image/%'");
  if (query.get('favorites') === '1') where.push('favorite = 1');
  if (search) {
    where.push('(instr(lower(title), lower(?)) > 0 OR instr(lower(body), lower(?)) > 0 OR instr(happened_on, ?) > 0)');
    values.push(search, search, search);
  }
  const raw = Number(query.get('offset'));
  const offset = Number.isSafeInteger(raw) && raw > 0 ? raw : 0;
  const filter = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const { results } = await db.prepare(
    'SELECT * FROM entries ' + filter + ' ORDER BY happened_on DESC, created_at DESC, id DESC LIMIT ? OFFSET ?'
  ).bind(...values, PAGE_SIZE + 1, offset).all();
  return { entries: results.slice(0, PAGE_SIZE), more: results.length > PAGE_SIZE };
}

function fields(input) {
  return {
    title: clean(input.title, 120),
    body: clean(input.body, 16000),
    date: input.happened_on,
    collection: input.collection_id || null,
  };
}

async function validate(db, { title, date, collection }) {
  if (!title || !validDate(date)) return 'Add a title and a valid date.';
  if (collection && (!UUID.test(collection) || !(await db.prepare('SELECT id FROM collections WHERE id = ?').bind(collection).first()))) {
    return 'Choose an existing collection.';
  }
}

export async function upload(db, media, request, metadata) {
  const entry = fields(metadata);
  const error = await validate(db, entry);
  if (error) return message(error, 400);
  const name = clean(metadata.filename, 200) || 'memory';
  const size = Number(request.headers.get('content-length'));
  if (size > MAX_UPLOAD) return message('Uploads can be up to 40 MB.', 413);
  if (!Number.isSafeInteger(size) || size <= 0 || !request.body) return message('Upload a nonempty file with a known size.', 411);
  const reader = request.body.getReader();
  const first = [];
  const prefix = new Uint8Array(Math.min(64, size));
  let read = 0;
  while (read < prefix.length) {
    const { value, done } = await reader.read();
    if (done) break;
    first.push(value);
    prefix.set(value.subarray(0, prefix.length - read), read);
    read += value.length;
  }
  const type = detectMedia(prefix);
  if (!type) {
    await reader.cancel();
    return message('Upload a JPEG, PNG, WebP, GIF, MP4, WebM or MOV file.', 415);
  }
  const id = crypto.randomUUID();
  const { readable, writable } = new FixedLengthStream(size);
  const writer = writable.getWriter();
  const copy = async () => {
    try {
      for (const chunk of first) await writer.write(chunk);
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        await writer.write(value);
      }
      await writer.close();
    } catch (error) {
      await writer.abort(error);
      throw error;
    } finally {
      await reader.cancel().catch(() => {});
    }
  };
  try {
    await Promise.all([media.put(id, readable, { httpMetadata: { contentType: type } }), copy()]);
  } catch (error) {
    await writer.abort(error).catch(() => {});
    throw error;
  }
  try {
    await db.prepare("INSERT INTO entries(id, kind, title, body, happened_on, collection_id, media_type, filename, size) VALUES (?, 'memory', ?, ?, ?, ?, ?, ?, ?)")
      .bind(id, entry.title, entry.body, entry.date, entry.collection, type, name, size).run();
  } catch (error) {
    await media.delete(id);
    throw error;
  }
  return Response.json({ id, type }, { status: 201 });
}

export async function uploadThumbnail(db, media, request, id) {
  if (!UUID.test(id)) return message('Invalid memory.', 400);
  const entry = await db.prepare("SELECT id FROM entries WHERE id = ? AND media_type LIKE 'image/%'").bind(id).first();
  if (!entry) return message('Photo not found.', 404);
  const bytes = await readBytes(request, 256 * 1024);
  if (detectMedia(bytes) !== 'image/jpeg') return message('Expected a JPEG thumbnail.', 415);
  const key = id + '/thumbnail';
  await media.put(key, bytes, { httpMetadata: { contentType: 'image/jpeg' } });
  const status = await db.prepare('UPDATE entries SET thumbnail_size = ? WHERE id = ?').bind(bytes.length, id).run();
  if (!status.meta.changes) await media.delete(key);
  return message('Saved.');
}

export async function writeEntry(db, input) {
  const entry = fields(input);
  const error = await validate(db, entry);
  if (error) return message(error, 400);
  if (input.id) {
    const result = await db.prepare('UPDATE entries SET title = ?, body = ?, happened_on = ?, collection_id = ? WHERE id = ?')
      .bind(entry.title, entry.body, entry.date, entry.collection, input.id).run();
    return result.meta.changes ? message('Saved.') : message('Entry not found.', 404);
  }
  if (!['diary', 'note'].includes(input.kind)) return message('Choose diary or note.', 400);
  await db.prepare('INSERT INTO entries(id, kind, title, body, happened_on, collection_id) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), input.kind, entry.title, entry.body, entry.date, entry.collection).run();
  return message('Saved.', 201);
}

export async function favoriteEntry(db, input) {
  if (!UUID.test(input.id) || typeof input.favorite !== 'boolean') return message('Invalid favorite.', 400);
  const result = await db.prepare('UPDATE entries SET favorite = ? WHERE id = ?').bind(Number(input.favorite), input.id).run();
  return result.meta.changes ? message('Saved.') : message('Entry not found.', 404);
}

export async function cleanDeletedMedia(db, media) {
  const { results } = await db.prepare('SELECT id FROM media_deletions LIMIT 25').all();
  for (const { id } of results) {
    await media.delete([id, id + '/thumbnail']);
    await db.prepare('DELETE FROM media_deletions WHERE id = ?').bind(id).run();
  }
}

export async function deleteEntry(db, media, id) {
  if (!UUID.test(id)) return message('Invalid entry.', 400);
  await db.batch([
    db.prepare("INSERT OR IGNORE INTO media_deletions SELECT id FROM entries WHERE id = ? AND kind = 'memory'").bind(id),
    db.prepare('DELETE FROM entries WHERE id = ?').bind(id),
  ]);
  try {
    await cleanDeletedMedia(db, media);
  } catch (error) {
    console.error('Media deletion pending', error);
  }
  return message('Deleted.');
}

export async function saveCollection(db, input) {
  const name = clean(input.name, 100);
  const description = clean(input.description, 800);
  if (!name) return message('Give the collection a name.', 400);
  if (input.id) {
    const result = await db.prepare('UPDATE collections SET name = ?, description = ? WHERE id = ?').bind(name, description, input.id).run();
    return result.meta.changes ? message('Saved.') : message('Collection not found.', 404);
  }
  await db.prepare('INSERT INTO collections(id, name, description) VALUES (?, ?, ?)').bind(crypto.randomUUID(), name, description).run();
  return message('Collection created.', 201);
}
