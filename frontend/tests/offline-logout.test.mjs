import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const saved=new Map();
globalThis.localStorage={getItem:k=>saved.get(k)||null,setItem:(k,v)=>saved.set(k,v),removeItem:k=>saved.delete(k)};
const original=await readFile(new URL('../src/api/client.js',import.meta.url),'utf8');
// Vite supplies import.meta.env at build time. Test the same API client in Node.
const source=original.replaceAll('import.meta.env.VITE_API_URL',"({VITE_API_URL:'/api/v1'}).VITE_API_URL");
const client=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));

test('offline sign-out blocks refresh and never restores the previous session',async()=>{
  let calls=0;
  globalThis.fetch=async()=>{calls++;throw new TypeError('Failed to fetch');};
  client.markSignoutPending();
  await assert.rejects(()=>client.revokePendingSignout(),e=>e.code==='NETWORK_UNAVAILABLE');
  await assert.rejects(()=>client.refreshSession(),e=>e.code==='SIGNED_OUT');
  assert.equal(calls,1); // Only attempted server logout, never a refresh.
  assert.equal(client.signoutStatus(),'pending');
});
test('reconnection sends server revocation and keeps browser signed out',async()=>{
  const urls=[];
  globalThis.fetch=async url=>{urls.push(url);return {ok:true,status:200}};
  await client.revokePendingSignout();
  assert.deepEqual(urls,['/api/v1/auth/logout']);
  assert.equal(client.signoutStatus(),'done');
  await assert.rejects(()=>client.refreshSession(),e=>e.code==='SIGNED_OUT');
  assert.deepEqual(urls,['/api/v1/auth/logout']);
});
test('new explicit login may clear signout marker',async()=>{
  client.clearSignout();
  assert.equal(client.signoutStatus(),null);
  globalThis.fetch=async()=>({ok:true,status:200,json:async()=>({data:{accessToken:'test-token',user:{role:'student'}}})});
  const result=await client.refreshSession();
  assert.equal(result.accessToken,'test-token');
});
