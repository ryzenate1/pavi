// This is a publishable project identifier. All data access runs under RLS.
export const url = 'https://uwjrrozhqmuwhjywlynn.supabase.co';
const apikey = 'sb_publishable_m8-dnX7CseglY1G7yPECrg_T-5wriHj';
export const sessionCookie = 'sanctuary_access';

export function supabase(token) {
  const headers = { apikey };
  if (token) headers.Authorization = 'Bearer ' + token;
  async function request(path, options = {}) {
    const response = await fetch(url + path, {
      ...options, redirect: 'manual', headers: { ...headers, ...options.headers }
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw Object.assign(new Error('Supabase request failed (' + response.status + ')'), { status: response.status });
    }
    return response;
  }
  async function json(path, method = 'GET', data, prefer) {
    const response = await request(path, {
      method, body: JSON.stringify(data),
      headers: { 'Content-Type': 'application/json', ...(prefer ? { Prefer: prefer } : {}) }
    });
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  }
  const rest = (table, ...args) => json('/rest/v1/' + table, ...args);
  const object = '/storage/v1/object/';
  return {
    rest,
    signIn: (email, password) => json('/auth/v1/token?grant_type=password', 'POST', { email, password }),
    signOut: () => json('/auth/v1/logout?scope=local', 'POST'),
    async isOwner() {
      if (!token || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) return false;
      try { return await rest('rpc/sanctuary_access', 'POST', {}) === true; }
      catch { return false; }
    },
    async one(table, id, columns='*') {
      return (await rest(table + '?' + new URLSearchParams({ id: 'eq.' + id, select: columns })))[0];
    },
    async update(table, id, changes) {
      return (await rest(table + '?id=eq.' + encodeURIComponent(id), 'PATCH', changes, 'return=representation')).length > 0;
    },
    remove: (table, id) => rest(table + '?id=eq.' + encodeURIComponent(id), 'DELETE'),
    media: {
      async put(key, body, {httpMetadata}) {
        const response = await request(object + 'sanctuary/' + key, {
          method: 'POST', body, headers: { 'Content-Type': httpMetadata.contentType, 'cache-control':'0' }
        });
        await response.body?.cancel();
      },
      delete: keys => json(object + 'sanctuary', 'DELETE', { prefixes: [keys].flat() }),
      async read(key, range, head) {
        const headers = range ? { Range: 'bytes=' + range.offset + '-' + (range.offset + range.length - 1) } : {};
        const response = await request(object + 'authenticated/sanctuary/' + key, { headers, method: head ? 'HEAD' : 'GET' });
        if (!head && range && response.status !== 206) throw new Error('Invalid range response');
        return response;
      }
    }
  };
}
