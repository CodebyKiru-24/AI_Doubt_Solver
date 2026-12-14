/** Encrypted, per-account offline queue and document cache for shared devices.
 * A passphrase is held in this tab's memory only. No answer/question/document is stored unencrypted.
 * This is not a substitute for device disk encryption or a verifiable identity check.
 */
const DB='ai-doubt-solver-offline-v4';
const STORE='pending';
const CACHE='ai-doubt-solver-encrypted-documents-v2';
const MAX_DOC=12*1024*1024;
const MAX_TOTAL=60*1024*1024;
const te=new TextEncoder();
const td=new TextDecoder();
let passphrase=null;
const safePart=x=>encodeURIComponent(String(x));
const fileKey=(id,owner)=>new Request(`/private-study/${safePart(owner)}/${safePart(id)}/file`);
const metaKey=(id,owner)=>new Request(`/private-study/${safePart(owner)}/${safePart(id)}/meta`);
function requireOwner(owner){
  if(typeof owner!=='string'||!/^[a-f0-9]{24}$/i.test(owner))throw Error('A signed-in account is required to access private offline data.');
}
function getPassphrase(){
  if(passphrase)return passphrase;
  const supplied=window.prompt('Private learning data is encrypted. Enter your offline passphrase (12+ characters). You will need the same passphrase after refreshing or restarting the app.');
  if(!supplied||supplied.length<12)throw Error('Enter an offline passphrase with at least 12 characters to unlock private offline data.');
  passphrase=supplied;
  return supplied;
}
function requireCrypto(){
  if(!globalThis.crypto?.subtle)throw Error('Encrypted offline storage requires HTTPS or localhost.');
}
async function cipherKey(salt){
  requireCrypto();
  const seed=await crypto.subtle.importKey('raw',te.encode(getPassphrase()),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:250000,hash:'SHA-256'},seed,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
async function encrypt(bytes){
  requireCrypto();
  const salt=crypto.getRandomValues(new Uint8Array(16));
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv},await cipherKey(salt),bytes);
  return {encrypted,salt,iv};
}
async function decrypt(record){
  requireCrypto();
  try {
    return await crypto.subtle.decrypt({name:'AES-GCM',iv:Uint8Array.from(record.iv)},
      await cipherKey(Uint8Array.from(record.salt)),record.encrypted);
  }catch{
    passphrase=null;
    throw Error('Cannot unlock offline data: incorrect passphrase or corrupted encrypted content.');
  }
}
async function openDB(){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open(DB,1);
    req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(STORE))req.result.createObjectStore(STORE,{keyPath:'id'});};
    req.onsuccess=()=>{req.result.onversionchange=()=>req.result.close();resolve(req.result);};
    req.onerror=()=>reject(req.error||Error('Offline database cannot be opened'));
    req.onblocked=()=>reject(Error('Close other tabs to access offline data'));
  });
}
async function transact(mode,method,value){
  const db=await openDB();
  return new Promise((resolve,reject)=>{
    let result;const tx=db.transaction(STORE,mode),store=tx.objectStore(STORE);
    const req=store[method](...(value===undefined?[]:[value]));
    req.onsuccess=()=>{result=req.result;};
    tx.oncomplete=()=>{db.close();resolve(result);};
    tx.onerror=()=>{db.close();reject(tx.error||Error('Offline data transaction failed'));};
    tx.onabort=()=>{db.close();reject(tx.error||Error('Offline data transaction cancelled'));};
  });
}
export async function saveOfflineQuestion(value){
  requireOwner(value.userId);
  if(!value.id||typeof value.question!=='string'||!value.question.trim())throw Error('Invalid pending question');
  const bytes=te.encode(JSON.stringify(value));
  const e=await encrypt(bytes);
  await transact('readwrite','put',{id:value.id,userId:value.userId,createdAt:value.createdAt||Date.now(),
    salt:Array.from(e.salt),iv:Array.from(e.iv),encrypted:e.encrypted});
}
export async function pendingQuestions(owner){
  requireOwner(owner);
  const entries=(await transact('readonly','getAll')).filter(q=>q.userId===owner);
  const list=[];
  for(const q of entries){
    if(!q.encrypted)throw Error('This device contains an old unencrypted queue. Clear site data before continuing.');
    const decoded=JSON.parse(td.decode(await decrypt(q)));
    if(decoded.userId!==owner||decoded.id!==q.id)throw Error('Offline account mismatch');
    list.push(decoded);
  }
  return list.sort((a,b)=>a.createdAt-b.createdAt);
}
export async function removeOfflineQuestion(id){await transact('readwrite','delete',id);}
function headersFor(e,type){
  return {'X-Encryption':'AES-256-GCM','X-Salt':JSON.stringify(Array.from(e.salt)),
    'X-IV':JSON.stringify(Array.from(e.iv)),'X-Original-Type':type};
}
async function cacheEncrypted(cache,key,bytes,type){
  const e=await encrypt(bytes);
  await cache.put(key,new Response(e.encrypted,{headers:headersFor(e,type)}));
}
async function readEncrypted(response){
  return decrypt({encrypted:await response.arrayBuffer(),
    salt:JSON.parse(response.headers.get('X-Salt')||'[]'),
    iv:JSON.parse(response.headers.get('X-IV')||'[]')});
}
export async function cacheDocument(id,blob,metadata,owner){
  requireOwner(owner);
  if(!('caches' in window))throw Error('This browser cannot save private offline materials.');
  if(!metadata||String(metadata._id)!==String(id))throw Error('Document metadata is required for offline access.');
  if(blob.size>MAX_DOC)throw Error('This document exceeds the 12 MB offline limit.');
  const cache=await caches.open(CACHE);let used=0;
  for(const request of await cache.keys()){
    if(request.url===fileKey(id,owner).url||request.url===metaKey(id,owner).url)continue;
    const response=await cache.match(request);used+=(await response.blob()).size;
  }
  if(used+blob.size+8192>MAX_TOTAL)throw Error('Offline document storage is full (60 MB). Delete a saved file before saving another.');
  const estimate=await navigator.storage?.estimate?.();
  if(estimate?.quota&&estimate.usage+blob.size+8192>estimate.quota*0.9)throw Error('Device storage is almost full.');
  const safeMeta={_id:id,title:metadata.title,description:metadata.description||'',originalName:metadata.originalName,
    mimeType:metadata.mimeType,bytes:metadata.bytes,subject:metadata.subject,grade:metadata.grade,
    chapter:metadata.chapter,unit:metadata.unit,status:'ready',pageCount:metadata.pageCount,ownerId:owner,
    uploader:metadata.uploader};
  // Write metadata first, but remove it if file encryption fails (all-or-nothing user-visible save).
  await cacheEncrypted(cache,metaKey(id,owner),te.encode(JSON.stringify(safeMeta)),'application/json');
  try {await cacheEncrypted(cache,fileKey(id,owner),await blob.arrayBuffer(),blob.type||metadata.mimeType||'application/octet-stream');}
  catch(e){await cache.delete(metaKey(id,owner));throw e;}
}
export async function cachedDocumentMetadata(id,owner){
  requireOwner(owner);
  if(!('caches' in window))return null;
  const cache=await caches.open(CACHE),response=await cache.match(metaKey(id,owner));
  if(!response)return null;
  const meta=JSON.parse(td.decode(await readEncrypted(response)));
  if(meta.ownerId!==owner||String(meta._id)!==String(id))throw Error('This document belongs to a different account.');
  return meta;
}
export async function listCachedDocumentMetadata(owner){
  requireOwner(owner);if(!('caches' in window))return [];
  const cache=await caches.open(CACHE),keys=await cache.keys(),items=[];
  const prefix=`/private-study/${safePart(owner)}/`;
  for(const request of keys){
    const url=new URL(request.url);
    if(!url.pathname.startsWith(prefix)||!url.pathname.endsWith('/meta'))continue;
    const parts=url.pathname.split('/');const id=decodeURIComponent(parts[parts.length-2]);
    const meta=await cachedDocumentMetadata(id,owner);
    if(meta&&await cache.match(fileKey(id,owner)))items.push(meta);
  }
  return items;
}
export async function cachedDocument(id,owner){
  requireOwner(owner);
  if(!('caches' in window))return null;
  const cache=await caches.open(CACHE),response=await cache.match(fileKey(id,owner));
  if(!response)return null;
  // Require matching encrypted account-scoped metadata; prevent a file-only wrong-account open.
  const meta=await cachedDocumentMetadata(id,owner);
  if(!meta)return null;
  return new Blob([await readEncrypted(response)],{type:response.headers.get('X-Original-Type')||meta.mimeType||'application/octet-stream'});
}
export async function removeCachedDocument(id,owner){
  requireOwner(owner);if(!('caches' in window))return;
  const cache=await caches.open(CACHE);
  await Promise.all([cache.delete(fileKey(id,owner)),cache.delete(metaKey(id,owner))]);
}
export async function clearPrivateOffline(){
  passphrase=null;
  const errors=[];
  try{
    await new Promise((resolve,reject)=>{
      const req=indexedDB.deleteDatabase(DB);
      const timer=setTimeout(()=>reject(Error('Offline database is blocked by another tab')),2500);
      req.onsuccess=()=>{clearTimeout(timer);resolve();};
      req.onerror=()=>{clearTimeout(timer);reject(req.error||Error('Unable to delete offline questions'));};
      req.onblocked=()=>{clearTimeout(timer);reject(Error('Close other tabs to erase offline questions'));};
    });
  }catch(e){errors.push(e.message);}
  if('caches' in window){
    for(const name of [CACHE,'insightai-encrypted-documents-v1','insightai-user-documents','vidya-user-documents']){
      try{await caches.delete(name);}catch(e){errors.push(e.message);}
    }
  }
  if(errors.length)throw Error('Some private offline data could not be erased: '+errors.join('; ')+'. Close other tabs and clear browser site data.');
}
