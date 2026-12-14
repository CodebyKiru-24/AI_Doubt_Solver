import {test} from 'node:test';
import assert from 'node:assert/strict';
import {drainPendingQuestions} from '../src/offline/sync.mjs';

const OWNER='a'.repeat(24);
function makeStore(total){
  const items=new Map(Array.from({length:total},(_,i)=>[String(i),{
    id:String(i),question:`Question ${i}?`,subject:'Science',grade:9,language:'en'}]));
  return {items,read:async()=>Array.from(items.values()),remove:async id=>{items.delete(id);}};
}
test('25 queued offline questions drain in 10,10,5 batches exactly once',async()=>{
  const store=makeStore(25),batches=[],received=[],progress=[];
  const result=await drainPendingQuestions({owner:OWNER,read:store.read,remove:store.remove,
    send:async batch=>{batches.push(batch.length);received.push(...batch.map(i=>i.idempotencyKey));
      return {items:batch.map(i=>({id:`server:${i.idempotencyKey}`,idempotencyKey:i.idempotencyKey}))};},
    onProgress:x=>progress.push(x)});
  assert.deepEqual(batches,[10,10,5]);
  assert.equal(new Set(received).size,25);
  assert.equal(result.sent,25);
  assert.equal(result.remaining,0);
  assert.equal(store.items.size,0);
  assert.equal(progress.at(-1).remaining,0);
});
test('failed items stay queued for retry; successful items are not resent',async()=>{
  const store=makeStore(13),attempted=[];
  const send=async batch=>({items:batch.map(item=>{
    attempted.push(item.idempotencyKey);
    return item.idempotencyKey==='7'?{idempotencyKey:'7',error:'temporary'}:
      {idempotencyKey:item.idempotencyKey,id:'server:'+item.idempotencyKey};})});
  const first=await drainPendingQuestions({owner:OWNER,read:store.read,remove:store.remove,send});
  assert.equal(first.sent,12);assert.equal(first.failed,1);
  assert.equal(store.items.size,1);
  const second=await drainPendingQuestions({owner:OWNER,read:store.read,remove:store.remove,
    send:async batch=>({items:batch.map(item=>({idempotencyKey:item.idempotencyKey,id:'server:7'}))})});
  assert.equal(second.sent,1);assert.equal(store.items.size,0);
});
test('partial server response does not discard unacknowledged questions',async()=>{
  const store=makeStore(2);
  const result=await drainPendingQuestions({owner:OWNER,read:store.read,remove:store.remove,
    send:async ()=>({items:[{idempotencyKey:'0',id:'server:0'}]})});
  assert.equal(result.sent,1);assert.equal(result.failed,1);
  assert.equal(store.items.has('1'),true);
});
test('queue limits request batches and responds to cancellation',async()=>{
  const store=makeStore(25);
  await assert.rejects(()=>drainPendingQuestions({owner:OWNER,read:store.read,send:()=>{},remove:store.remove,batchSize:11}),/Invalid batch size/);
  const result=await drainPendingQuestions({owner:OWNER,read:store.read,send:()=>{throw Error('Should not call server')},remove:store.remove,shouldContinue:()=>false});
  assert.equal(result.sent,0);assert.equal(result.remaining,25);
});
