import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

// A browser-compatible in-memory CacheStorage fake. This test exercises real
// AES-GCM encrypted file *and* metadata code without a network or live backend.
const nativeRequest=globalThis.Request;
class BrowserRequest extends nativeRequest{
  constructor(input,init){super(typeof input==='string'&&input.startsWith('/')?'https://school.test'+input:input,init);}
}
globalThis.Request=BrowserRequest;
class Cache{
  constructor(){this.data=new Map();}
  key(req){return typeof req==='string'?new BrowserRequest(req).url:req.url;}
  async put(req,res){this.data.set(this.key(req),res.clone());}
  async match(req){return this.data.get(this.key(req))?.clone()||undefined;}
  async delete(req){return this.data.delete(this.key(req));}
  async keys(){return Array.from(this.data.keys(),url=>new BrowserRequest(url));}
}
const stores=new Map();
globalThis.caches={open:async name=>{if(!stores.has(name))stores.set(name,new Cache());return stores.get(name);},
  delete:async name=>stores.delete(name)};
const passphrase='teacher-study-offline-passphrase-123';
globalThis.window={caches:globalThis.caches,prompt:()=>passphrase};
Object.defineProperty(globalThis,'navigator',{configurable:true,value:{storage:{estimate:async()=>({quota:1_000_000_000,usage:1_000})}}});
const source=await readFile(new URL('../src/offline/store.js',import.meta.url),'utf8');
const load=async suffix=>import('data:text/javascript;base64,'+Buffer.from(source).toString('base64')+'#'+suffix);
const offline=await load('first');
const owner='a'.repeat(24),other='b'.repeat(24),id='c'.repeat(24);
const body='A complete short science lesson with actual information.';
const meta={_id:id,title:'Science chapter notes',description:'For grade 9',originalName:'lesson.txt',
  subject:'Science',grade:9,chapter:'Lesson 1',mimeType:'text/plain',bytes:body.length,pageCount:1,
  uploader:{_id:'d'.repeat(24),name:'Teacher'}};

test('saved text remains available encrypted after a new page/module instance',async()=>{
  await offline.cacheDocument(id,new Blob([body],{type:'text/plain'}),meta,owner);
  const fresh=await load('reload'); // Simulates module reload and lost in-memory encryption key
  const info=await fresh.cachedDocumentMetadata(id,owner);
  assert.equal(info.title,meta.title);
  assert.equal(info.ownerId,owner);
  const downloaded=await fresh.cachedDocument(id,owner);
  assert.equal(await downloaded.text(),body);
  assert.equal(downloaded.type,'text/plain');
  const offlineIndex=await fresh.listCachedDocumentMetadata(owner);
  assert.equal(offlineIndex.length,1);
});
test('unauthorized account does not find another account cached learning material',async()=>{
  assert.equal(await offline.cachedDocument(id,other),null);
  assert.equal(await offline.cachedDocumentMetadata(id,other),null);
  assert.deepEqual(await offline.listCachedDocumentMetadata(other),[]);
});
test('cached data is actually ciphertext and a wrong passphrase cannot unlock',async()=>{
  const cache=await caches.open('ai-doubt-solver-encrypted-documents-v2');
  const response=await cache.match(`/private-study/${owner}/${id}/file`);
  assert.ok(response);
  assert.equal(response.headers.get('X-Encryption'),'AES-256-GCM');
  assert.ok(!Buffer.from(await response.arrayBuffer()).toString('utf8').includes(body));
  window.prompt=()=> 'wrong-passphrase-blah';
  const wrong=await load('wrong');
  await assert.rejects(()=>wrong.cachedDocument(id,owner),/incorrect passphrase|corrupted/);
  window.prompt=()=>passphrase;
});
test('saved file and metadata can both be removed for an account',async()=>{
  await offline.removeCachedDocument(id,owner);
  assert.equal(await offline.cachedDocument(id,owner),null);
  assert.equal(await offline.cachedDocumentMetadata(id,owner),null);
});
