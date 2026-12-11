import { test } from 'node:test';
import assert from 'node:assert/strict';
import { supabase, url } from '../src/lib/supabase.mjs';
import { listEntries } from '../src/lib/sanctuary.mjs';

test('missing and malformed credentials cannot reach protected data',async t=>{
  const fetch=t.mock.method(globalThis,'fetch',()=>{throw new Error()});
  for(const token of [undefined,'','invalid','Bearer a.b.c']) assert.equal(await supabase(token).isOwner(),false);
  assert.equal(fetch.mock.callCount(),0);
});
test('access requires explicit database approval on every check',async t=>{
  const answers=[true,false,'true',null];
  t.mock.method(globalThis,'fetch',async (target,options)=>{
    assert.equal(target,url+'/rest/v1/rpc/sanctuary_access');
    assert.equal(options.headers.Authorization,'Bearer a.b.c');
    assert.equal(options.redirect,'manual');
    return Response.json(answers.shift());
  });
  const db=supabase('a.b.c');
  assert.equal(await db.isOwner(),true);
  for(let i=0;i<3;i++) assert.equal(await db.isOwner(),false);
});
test('database outages fail closed',async t=>{
  t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:503}));
  assert.equal(await supabase('a.b.c').isOwner(),false);
});
test('private search stays in POST bodies and does not change query filters',async t=>{
  t.mock.method(globalThis,'fetch',async (target,options)=>{
    assert.ok(!target.includes('private'));
    assert.equal(options.method,'POST');
    assert.deepEqual(JSON.parse(options.body),{term:'private&limit=0'});
    assert.equal(new URL(target).searchParams.get('limit'),'37');
    return Response.json(Array(37).fill({}));
  });
  const page=await listEntries(supabase('a.b.c'),new URLSearchParams({q:'private&limit=0'}));
  assert.equal(page.more,true);
  assert.equal(page.entries.length,36);
});
