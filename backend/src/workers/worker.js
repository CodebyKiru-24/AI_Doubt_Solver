require('../config/env');
const mongoose=require('mongoose');
const fs=require('fs');
const path=require('path');
const crypto=require('crypto');
const {Worker}=require('bullmq');
const {connection}=require('../services/queue');
const config=require('../config/env');
const {Doubt,Document,DocumentChunk,DocumentStudy,ChatMessage,ChatThread,Quiz,User}=require('../models');
const {request,upload}=require('../services/aiClient');
const {retrieve,indexChunks,forgetChunks}=require('../services/retrieval');
const {send}=require('../services/notify');
const {rewardOnce,recordLearningDay}=require('../utils/security');

function sliceChunks(text, page, section, maxChars=1100, overlap=140) {
  const out=[];let clean=String(text||'').replace(/\s+/g,' ').trim();
  if(!clean)return out;
  let start=0;
  while(start<clean.length){
    let end=Math.min(start+maxChars,clean.length);
    if(end<clean.length){let at=clean.lastIndexOf(' ',end);if(at>start+maxChars/2)end=at;}
    out.push({page,section,text:clean.slice(start,end).trim()});
    if(end===clean.length)break;
    start=Math.max(start+1,end-overlap);
  }
  return out;
}
async function indexDocument(id){
  const d=await Document.findById(id);
  if(!d||d.archived)return;
  d.status='processing';d.errorCode=undefined;d.indexedPages=0;await d.save();
  const stored=path.resolve(config.uploadDir,'documents',d.storageName);
  if(!stored.startsWith(path.resolve(config.uploadDir,'documents')+path.sep))throw Error('Invalid file reference');
  // Retried indexes always replace partial prior content; no stale chunks or phantom citations.
  const previous=await DocumentChunk.find({documentId:d._id});
  await forgetChunks(previous);await DocumentChunk.deleteMany({documentId:d._id});
  let offset=0,totalPages=null,chunkCount=0,unreadablePages=0;
  try {
    for (;;) {
      // Each request is a bounded extraction window, so 101+ page textbooks are fully covered.
      const result=await upload('/api/documents/extract',stored,d.originalName||'document.pdf',
        {language:d.language,pageOffset:offset,pageLimit:20});
      if(!Array.isArray(result.pages)||result.truncated||!Number.isInteger(result.totalPages)||
         !Number.isInteger(result.nextOffset) && result.nextOffset!==null)throw Error('Invalid extractor page window');
      if(totalPages===null)totalPages=result.totalPages;
      if(totalPages!==result.totalPages||result.pages.length===0&&result.done!==true)throw Error('Inconsistent extraction window');
      // Even successful indexing may skip illegible OCR pages; disclose this to learners.
      unreadablePages+=result.pages.filter(p=>!String(p.text||'').trim()).length;
      const raw=result.pages.flatMap(p=>sliceChunks(p.text,Number.isInteger(p.page)?p.page:undefined,p.section||undefined));
      if(chunkCount+raw.length>20000)throw Error('Document exceeds the 20,000-chunk safety limit; split into chapters');
      const inserted=[];
      for(let i=0;i<raw.length;i+=200){
        const batch=raw.slice(i,i+200).map((x,j)=>({...x,documentId:d._id,chunkIndex:chunkCount+i+j,embeddingId:crypto.randomUUID()}));
        inserted.push(...await DocumentChunk.insertMany(batch));
      }
      if(inserted.length&&config.embeddingsEnabled&&config.qdrantUrl)await indexChunks(d._id,inserted);
      chunkCount+=inserted.length;
      offset=result.nextOffset===null?totalPages:result.nextOffset;
      d.indexedPages=offset;d.chunkCount=chunkCount;d.pageCount=totalPages;await d.save();
      if(result.done)break;
      if(offset<=0||offset>=totalPages)throw Error('Extracted page pagination stalled');
    }
    if(chunkCount<1)throw Error('No readable text found in the document. OCR or source conversion may be required');
    d.status='ready';d.indexedAt=new Date();d.errorCode=undefined;
    d.indexingWarning=unreadablePages?`${unreadablePages} of ${totalPages} pages/sections contained no readable text and were not searchable.`:undefined;
    await d.save();
    await send(d.uploader,'document','Document ready',`${d.title} is indexed and available to students.`,`/documents/${d._id}`);
  } catch(e) {
    const partial=await DocumentChunk.find({documentId:d._id});
    await forgetChunks(partial);await DocumentChunk.deleteMany({documentId:d._id});
    d.chunkCount=0;d.indexedPages=0;d.errorCode=String(e.message).slice(0,150);await d.save();
    throw e;
  }
}

/** Re-entrant finish step; a worker crash after saving the answer cannot skip rewards/chat. */
async function finalizeDoubt(d){
  if(!d||d.status!=='answered'||!d.answer)return;
  if(d.finalizedAt)return;
  await ChatMessage.updateOne({doubtId:d._id,role:'assistant'},
    {$setOnInsert:{threadId:d.threadId,role:'assistant',text:d.answer,doubtId:d._id}},{upsert:true});
  if(d.threadId)await ChatThread.updateOne({_id:d.threadId},{$set:{updatedAt:new Date()}});
  await rewardOnce(d.student,`doubt:${d._id}`,10);
  await recordLearningDay(d.student);
  await send(d.student,'doubt','Your answer is ready',d.question.slice(0,100),
    `/doubts/${d._id}`,`doubt-answer:${d._id}`);
  await Doubt.updateOne({_id:d._id,status:'answered'},{$set:{finalizedAt:new Date()}});
}
async function answerDoubt(id){
  const d=await Doubt.findById(id);
  if(!d)return;
  if(d.status==='answered')return finalizeDoubt(d);
  d.status='processing';d.errorCode=undefined;await d.save();
  const prior=await ChatMessage.find({threadId:d.threadId,_id:{$ne:null},doubtId:{$ne:d._id}}).sort({createdAt:-1}).limit(12).lean();
  let sourceChunks=[];
  if(d.documentId)sourceChunks=await retrieve(d.documentId,d.question);
  const context=sourceChunks.map((c,i)=>({id:`S${i+1}`,text:c.text,page:c.page,section:c.section,chunkId:String(c._id)}));
  const result=await request('/api/answer',{
    question:d.question,subject:d.subject,grade:d.grade,language:d.requestedLanguage,
    history:prior.reverse().map(x=>({role:x.role,content:x.text})),
    sources:context,documentMode:!!d.documentId
  });
  if(!result.answer||typeof result.answer!=='string')throw Error('AI returned an empty answer');
  if(d.documentId&&!['cited','insufficient_evidence'].includes(result.groundingStatus))
    throw Error('Document answer failed evidence validation');
  if(d.documentId&&result.groundingStatus==='cited'&&!(result.used_source_ids||[]).length)
    throw Error('Document answer did not cite evidence');
  const used=Array.isArray(result.used_source_ids)?result.used_source_ids:[];
  const doc=d.documentId?await Document.findById(d.documentId).select('title').lean():null;
  d.answer=result.answer.slice(0,18000);
  d.deliveredLanguage=['en','ta','hi','te','ml'].includes(result.deliveredLanguage)?result.deliveredLanguage:'en';
  d.languageStatus=result.languageStatus||'uncertain';
  d.groundingStatus=result.groundingStatus||'general';
  d.model=result.model||'unknown';d.promptVersion='v3';d.usage=result.usage||{};
  d.sources=context.filter(x=>used.includes(x.id)).map(x=>({documentId:d.documentId,
    page:x.page,section:x.section,chunkId:x.chunkId,title:doc?.title||'Study material'}));
  d.topic=result.topic||d.subject;d.difficulty=result.difficulty||'medium';
  d.status='answered';d.finishedAt=new Date();
  await d.save();
  await finalizeDoubt(d);
}
async function reconcileUnfinishedAnswers(){
  const pending=await Doubt.find({status:'answered',finalizedAt:{$exists:false}})
    .sort({finishedAt:1}).limit(50);
  for(const d of pending){
    try{await finalizeDoubt(d);}catch(err){console.error('Answer reconciliation failed:',String(d._id),err.message);}
  }
}
/** Map-reduce across ALL document chunks, with a bounded explicit AI call budget.
 * Never silently summarize just the first excerpts. Long jobs run in BullMQ, not HTTP.
 */
async function studyDocument(id){
  const study=await DocumentStudy.findById(id);
  if(!study||study.status==='ready')return;
  const doc=await Document.findById(study.documentId);
  if(!doc||doc.archived||doc.status!=='ready')throw Error('Document unavailable for study');
  study.status='processing';study.errorCode=undefined;await study.save();
  const total=await DocumentChunk.countDocuments({documentId:doc._id});
  if(!total)throw Error('Document has no text chunks');
  const maxCalls=Math.max(1,Math.min(80,Number(process.env.MAX_STUDY_AI_CALLS||32)));
  let calls=0,processed=0,current='',partials=[],model='';
  const grade=study.grade||doc.grade||9,language=study.language||'en';
  async function summarize(excerpts,action='summary'){
    if(++calls>maxCalls)throw Error('Full-document study exceeds the configured AI budget; select a shorter chapter');
    const result=await request('/api/study',{action,grade,language,excerpts});
    if(!result.text||typeof result.text!=='string')throw Error('AI returned an empty study response');
    model=result.model||model;
    return result.text.trim();
  }
  const flush=async()=>{if(current.trim()){partials.push(await summarize(current));current='';}};
  const cursor=DocumentChunk.find({documentId:doc._id}).sort({chunkIndex:1}).cursor();
  for await(const chunk of cursor){
    const label=chunk.page?`Page ${chunk.page}`:(chunk.section||`Section ${chunk.chunkIndex+1}`);
    const excerpt=`${label}:\n${String(chunk.text||'').slice(0,1100)}\n`;
    if(current.length+excerpt.length>10500)await flush();
    current+=excerpt;processed++;
  }
  await flush();
  if(!partials.length)throw Error('No readable material to summarize');
  // Hierarchical reduction stays within prompt limits but considers every map section.
  while(partials.length>1){
    const next=[];let block='';
    for(const part of partials){
      if(block.length+part.length+40>10500){next.push(await summarize('SECTION SUMMARIES:\n'+block));block='';}
      block+='\n'+part+'\n';
    }
    if(block.trim())next.push(await summarize('SECTION SUMMARIES:\n'+block));
    if(next.length>=partials.length)throw Error('Document too long to reduce with available AI context');
    partials=next;
  }
  const finalText=study.action==='summary'?partials[0]:await summarize('WHOLE DOCUMENT SUMMARY:\n'+partials[0],study.action);
  study.text=finalText.slice(0,50000);study.model=model;
  study.coverage={processedChunks:processed,totalChunks:total,totalPages:doc.pageCount,strategy:'hierarchical-all-chunks'};
  study.status='ready';study.finishedAt=new Date();await study.save();
}

async function processJob(job){
  if(job.name==='answer-doubt')return answerDoubt(job.data.id);
  if(job.name==='index-document')return indexDocument(job.data.id);
  if(job.name==='study-document')return studyDocument(job.data.id);
  throw Error(`Unknown job ${job.name}`);
}
async function main(){
  await mongoose.connect(config.mongo,{serverSelectionTimeoutMS:15000});
  const worker=new Worker('education-jobs',processJob,{connection,concurrency:3,lockDuration:180000});
  worker.on('completed',job=>console.log(`Completed ${job.name} #${job.id}`));
  worker.on('failed',async(job,err)=>{
    console.error(`Job ${job?.name} #${job?.id} failed:`,err?.message);
    if(!job || job.attemptsMade < (job.opts.attempts||1))return;
    try {
      if(job.name==='answer-doubt')await Doubt.updateOne({_id:job.data.id,status:{$ne:'answered'}},{$set:{status:'failed',errorCode:'AI_PROCESSING_FAILED'}});
      if(job.name==='index-document')await Document.updateOne({_id:job.data.id,status:{$ne:'ready'}},{$set:{status:'failed',errorCode:'DOCUMENT_PROCESSING_FAILED'}});
      if(job.name==='study-document')await DocumentStudy.updateOne({_id:job.data.id,status:{$ne:'ready'}},{$set:{status:'failed',errorCode:err.message.slice(0,160)}});
    }catch(e){console.error('Failed to persist job failure',e.message);}
  });
  // Repair bookkeeping after interrupted jobs, including ones whose retries were exhausted.
  await reconcileUnfinishedAnswers();
  const reconciliation=setInterval(()=>reconcileUnfinishedAnswers().catch(e=>console.error('Reconciliation failed',e.message)),120000);
  reconciliation.unref?.();
  console.log('Education job worker ready');
}
if(require.main===module)main().catch(e=>{console.error('Worker startup failed',e.message);process.exit(1)});
module.exports={sliceChunks,answerDoubt,indexDocument,studyDocument,finalizeDoubt,reconcileUnfinishedAnswers};
