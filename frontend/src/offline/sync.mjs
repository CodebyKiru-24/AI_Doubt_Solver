/** Pure queue-drain logic. Handles any queue length with 10-item API batches.
 * Successful items are removed only after server confirmation. Idempotency keys
 * make a retried partial upload safe if the server already accepted it.
 */
export async function drainPendingQuestions({owner,read,send,remove,onProgress=()=>{},batchSize=10,shouldContinue=()=>true}){
  const pending=await read(owner);
  if(!Number.isInteger(batchSize)||batchSize<1||batchSize>10)throw Error('Invalid batch size');
  let sent=0,failed=0;
  for(let i=0;i<pending.length;i+=batchSize){
    if(!shouldContinue())break;
    const batch=pending.slice(i,i+batchSize);
    const result=await send(batch.map(x=>({question:x.question,subject:x.subject,language:x.language,
      grade:x.grade,idempotencyKey:x.id})));
    if(!Array.isArray(result?.items))throw Error('Invalid offline sync response');
    const byKey=new Map(result.items.map(x=>[x.idempotencyKey,x]));
    for(const item of batch){
      const row=byKey.get(item.id);
      if(row?.id&&!row.error){await remove(item.id);sent++;}else failed++;
    }
    onProgress({sent,failed,total:pending.length,remaining:pending.length-sent});
  }
  return {sent,failed,total:pending.length,remaining:pending.length-sent};
}
