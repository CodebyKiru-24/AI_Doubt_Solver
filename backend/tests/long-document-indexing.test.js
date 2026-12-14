const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const source=fs.readFileSync(path.join(__dirname,'../src/workers/worker.js'),'utf8');
const folder='/tmp/ai-doubt-solver-test-uploads';
const d={_id:'a'.repeat(24),storageName:'sample.pdf',originalName:'school-textbook.pdf',language:'en',
  title:'A 101-page textbook',uploader:'b'.repeat(24),status:'queued',archived:false,
  async save(){this.savedCount=(this.savedCount||0)+1;}};
let pages=101, calls=0, rows=[];
const Document={findById:async()=>d};
const DocumentChunk={
  find:async()=>rows.slice(),
  deleteMany:async()=>{rows=[];},
  insertMany:async items=>{rows.push(...items);return items;}
};
const noop=async()=>{};
const dependency=name=>{
  if(name==='../config/env')return {uploadDir:folder,embeddingsEnabled:false,qdrantUrl:''};
  if(name==='mongoose')return {connect:noop};
  if(name==='bullmq')return {Worker:class{}};
  if(name==='../services/queue')return {connection:{}};
  if(name==='../models')return {Document,DocumentChunk};
  if(name==='../services/aiClient')return {upload:async(endpoint,location,filename,opts)=>{
    assert.equal(endpoint,'/api/documents/extract');
    assert.equal(opts.pageLimit,20);calls++;
    const offset=opts.pageOffset;
    const window=Array.from({length:Math.min(opts.pageLimit,pages-offset)},(_,i)=>({
      page:offset+i+1,text:`Chapter learning topic explained clearly on page ${offset+i+1}.` }));
    const next=offset+window.length;
    return {pages:window,totalPages:pages,nextOffset:next>=pages?null:next,done:next>=pages,truncated:false};
  },request:noop};
  if(name==='../services/retrieval')return {retrieve:noop,indexChunks:noop,forgetChunks:noop};
  if(name==='../services/notify')return {send:noop};
  if(name==='../utils/security')return {rewardOnce:noop,recordLearningDay:noop};
  if(name==='fs')return fs;
  if(name==='path')return path;
  if(name==='crypto')return require('crypto');
  throw Error('Unexpected import '+name);
};
const exported={exports:{}};
vm.runInNewContext(`(function(require,module,exports,process){${source}\n})`,{},
  {filename:'worker.js'})(dependency,exported,exported.exports,process);

test('the actual worker indexes all 101 pages in 6 bounded batches',async()=>{
  await exported.exports.indexDocument(d._id);
  assert.equal(calls,6);
  assert.equal(rows.length,101);
  assert.equal(rows[100].page,101);
  assert.equal(d.indexedPages,101);
  assert.equal(d.chunkCount,101);
  assert.equal(d.pageCount,101);
  assert.equal(d.status,'ready');
});
