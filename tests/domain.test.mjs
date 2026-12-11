import assert from 'node:assert/strict';
import { test } from 'node:test';
import { detectMedia, parseRange, safeLink, validDate, isSameOrigin } from '../src/lib/domain.mjs';

test('only recognized media containers are accepted', () => {
  assert.equal(detectMedia(new Uint8Array([255,216,255,224])), 'image/jpeg');
  assert.equal(detectMedia(new TextEncoder().encode('<svg xmlns=evil>')), null);
  assert.equal(detectMedia(new TextEncoder().encode('0000ftypisom')), 'video/mp4');
  assert.equal(detectMedia(new TextEncoder().encode('0000ftypheic')), null);
});
test('partial content is bounded and malformed ranges are rejected', () => {
  assert.deepEqual(parseRange('bytes=5-99', 10), { offset: 5, length: 5 });
  assert.deepEqual(parseRange('bytes=-4', 10), { offset: 6, length: 4 });
  assert.equal(parseRange('bytes=10-', 10), false);
  assert.equal(parseRange('bytes=1-2,4-5', 10), false);
  assert.equal(parseRange(null, 10), null);
});
test('published links, calendar dates and write origins are validated', () => {
  assert.equal(safeLink('javascript:alert(1)'), '');
  assert.equal(safeLink('https://example.com'), 'https://example.com/');
  assert.equal(validDate('2024-02-29'), true);
  assert.equal(validDate('2025-02-29'), false);
  assert.equal(isSameOrigin(new Request('https://home.example/admin/api', {headers:{origin:'https://evil.example'}})), false);
  assert.equal(isSameOrigin(new Request('https://home.example/admin/api', {headers:{origin:'https://home.example'}})), true);
});

test('stored portfolio rows expose only validated public fields and links', async () => {
  const { getPortfolio } = await import('../src/lib/portfolio.mjs');
  const content = JSON.stringify({
    name: 'Pavithra', email: 'broken-address', privateNote: 'private',
    projects: [{ title: 'One', url: 'javascript:alert(1)', secret: 'private', image: '/admin/media/test' }],
    links: [{ title: 'Invalid', url: 'data:text/html,unsafe' }, { title: 'Home', url: 'https://example.org' }],
    skills: null,
  });
  const result = await getPortfolio({ prepare: () => ({ first: async () => ({ content }) }) });
  assert.equal(result.email, '');
  assert.equal(result.projects[0].title, 'One');
  assert.equal(result.projects[0].url, '');
  assert.equal(result.projects[0].image, undefined);
  assert.ok(!JSON.stringify(result).includes('private'));
  assert.deepEqual(result.skills, []);
  assert.equal(result.links.length, 1);
  assert.equal(result.links[0].url, 'https://example.org/');
});
