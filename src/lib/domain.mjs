const decoder = new TextDecoder();
const MAX_SAFE = Number.MAX_SAFE_INTEGER;
export const MAX_UPLOAD = 40 * 1024 * 1024;
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function detectMedia(bytes) {
  const tag = (start, end) => decoder.decode(bytes.slice(start, end));
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
  if (bytes[0] === 137 && tag(1, 4) === 'PNG' && bytes[4] === 13 && bytes[5] === 10 && bytes[6] === 26 && bytes[7] === 10) return 'image/png';
  if (tag(0, 4) === 'RIFF' && tag(8, 12) === 'WEBP') return 'image/webp';
  if (tag(0, 6) === 'GIF89a' || tag(0, 6) === 'GIF87a') return 'image/gif';
  if (tag(4, 8) === 'ftyp' && /^(isom|iso[2-9]|mp4[12]|avc1|M4V )$/.test(tag(8, 12))) return 'video/mp4';
  if (tag(4, 12) === 'ftypqt  ') return 'video/quicktime';
  if (bytes[0] === 26 && bytes[1] === 69 && bytes[2] === 223 && bytes[3] === 163 && tag(0, 64).includes('webm')) return 'video/webm';
  return null;
}

export function parseRange(value, size) {
  if (value === null) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(value);
  if (!match || (!match[1] && !match[2]) || size <= 0) return false;
  const start = Number(match[1]);
  const end = match[2] ? Number(match[2]) : MAX_SAFE;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)) return false;
  if (!match[1]) return end ? { offset: Math.max(0, size - end), length: Math.min(size, end) } : false;
  if (start >= size || end < start) return false;
  return { offset: start, length: Math.min(size - 1, end) - start + 1 };
}

export function safeLink(value) {
  if (typeof value !== 'string' || !value) return '';
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
}

export function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
}

export function isSameOrigin(request) {
  return request.headers.get('origin') === new URL(request.url).origin;
}

export function clean(value, limit) {
  return typeof value === 'string' ? value.trim().slice(0, limit) : '';
}

export function message(text, status = 200) {
  return Response.json({ message: text }, { status });
}

export async function readBytes(request, limit) {
  const size = Number(request.headers.get('content-length'));
  if (size > limit) throw new RangeError('Request too large.');
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks = [];
  let length = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > limit) {
        await reader.cancel();
        throw new RangeError('Request too large.');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}
