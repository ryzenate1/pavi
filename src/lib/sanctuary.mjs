import { clean, detectMedia, MAX_UPLOAD, message, readBytes, UUID, validDate } from './domain.mjs';

const PAGE_SIZE = 36;

export async function listEntries(db, query) {
  const params = new URLSearchParams({ order:'happened_on.desc,created_at.desc,id.desc', limit:String(PAGE_SIZE+1) });
  const kind = query.get('kind');
  const collection = query.get('collection');
  const media = query.get('media');
  if (['memory','diary','note'].includes(kind)) params.set('kind','eq.'+kind);
  if (collection && !UUID.test(collection)) return { entries: [], more: false };
  if (collection) params.set('collection_id','eq.'+collection);
  if (['image','video'].includes(media)) params.set('media_type','like.'+media+'/*');
  if (query.get('favorites') === '1') params.set('favorite','eq.true');
  const offset = Number(query.get('offset'));
  if (Number.isSafeInteger(offset) && offset>0) params.set('offset',String(offset));
  const results = await db.rest('rpc/find_entries?' + params, 'POST', { term: clean(query.get('q'),120) });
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
  if (collection && (!UUID.test(collection) || !(await db.one('collections',collection,'id')))) {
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
    await db.rest('entries','POST',{ id, kind:'memory', title:entry.title, body:entry.body,
      happened_on:entry.date, collection_id:entry.collection, media_type:type, filename:name, size });
  } catch (error) {
    await media.delete(id);
    throw error;
  }
  return Response.json({ id, type }, { status: 201 });
}

export async function uploadThumbnail(db, media, request, id) {
  if (!UUID.test(id)) return message('Invalid memory.', 400);
  const entry = await db.one('entries',id,'media_type');
  if (!entry?.media_type?.startsWith('image/')) return message('Photo not found.',404);
  const bytes = await readBytes(request, 256 * 1024);
  if (detectMedia(bytes) !== 'image/jpeg') return message('Expected a JPEG thumbnail.', 415);
  const key = id + '/thumbnail';
  await media.put(key, bytes, { httpMetadata: { contentType: 'image/jpeg' } });
  if (!await db.update('entries',id,{ thumbnail_size:bytes.length })) await media.delete(key);
  return message('Saved.');
}

export async function writeEntry(db, input) {
  const entry = fields(input);
  const error = await validate(db, entry);
  if (error) return message(error, 400);
  const data = { title: entry.title, body: entry.body, happened_on: entry.date, collection_id: entry.collection };
  if (input.id) {
    if (!UUID.test(input.id)) return message('Invalid entry.', 400);
    return await db.update('entries',input.id,data) ? message('Saved.') : message('Entry not found.',404);
  }
  if (!['diary','note'].includes(input.kind)) return message('Choose diary or note.', 400);
  await db.rest('entries','POST',{...data, id:crypto.randomUUID(), kind:input.kind});
  return message('Saved.', 201);
}

export async function favoriteEntry(db, input) {
  if (!UUID.test(input.id) || typeof input.favorite !== 'boolean') return message('Invalid favorite.', 400);
  return await db.update('entries',input.id,{ favorite:input.favorite }) ? message('Saved.') : message('Entry not found.', 404);
}

export async function cleanDeletedMedia(db, media) {
  const rows = await db.rest('media_deletions?limit=25');
  if (!rows.length) return;
  await media.delete(rows.flatMap(({id}) => [id,id+'/thumbnail']));
  await db.rest('media_deletions?id=in.(' + rows.map(row => row.id).join(',') + ')','DELETE');
}

export async function deleteEntry(db, media, id) {
  if (!UUID.test(id)) return message('Invalid entry.',400);
  await db.remove('entries',id);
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
    if (!UUID.test(input.id)) return message('Invalid collection.',400);
    return await db.update('collections',input.id,{name,description}) ? message('Saved.') : message('Collection not found.',404);
  }
  await db.rest('collections','POST',{id:crypto.randomUUID(),name,description});
  return message('Collection created.', 201);
}
