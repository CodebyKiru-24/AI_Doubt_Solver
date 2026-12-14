const axios=require('axios');
const {DocumentChunk} =require('../models');
const config=require('../config/env');
const {request}=require('./aiClient');
const collection='education_chunks_v1';
let ready=false;
const qdrant=axios.create({baseURL:config.qdrantUrl,timeout:12000});
async function ensureCollection(dim=1536) {
  if(ready)return;
  try { await qdrant.get(`/collections/${collection}`); }
  catch(e){ if(e.response?.status!==404)throw e;
    await qdrant.put(`/collections/${collection}`,{vectors:{size:dim,distance:'Cosine'}});
  }
  ready=true;
}
async function indexChunks(documentId, chunks){
  if(!config.embeddingsEnabled||!config.qdrantUrl)return;
  for(let i=0;i<chunks.length;i+=20){
    const batch=chunks.slice(i,i+20);
    const result=await request('/api/embeddings',{texts:batch.map(c=>c.text)});
    if(!Array.isArray(result.vectors)||result.vectors.length!==batch.length)throw Error('Invalid embedding response');
    await ensureCollection(result.vectors[0].length);
    await qdrant.put(`/collections/${collection}/points`,{points:batch.map((c,j)=>({id:c.embeddingId,vector:result.vectors[j],payload:{documentId:String(documentId),chunkId:String(c._id),page:c.page}}))},{params:{wait:true}});
  }
}
async function forgetChunks(chunks){
  if(!config.embeddingsEnabled||!config.qdrantUrl)return;
  const ids=chunks.map(c=>c.embeddingId).filter(Boolean);
  if(ids.length)await qdrant.post(`/collections/${collection}/points/delete`,{points:ids},{params:{wait:true}});
}
async function retrieve(documentId,question){
  let chunks=[];
  if(config.embeddingsEnabled&&config.qdrantUrl){
    try {
      const e=await request('/api/embeddings',{texts:[question]});
      const q=await qdrant.post(`/collections/${collection}/points/search`,{vector:e.vectors[0],limit:5,with_payload:true,filter:{must:[{key:'documentId',match:{value:String(documentId)}}]}});
      const ids=(q.data.result||[]).filter(x=>x.score>=0.2).map(x=>x.payload.chunkId);
      if(ids.length)chunks=await DocumentChunk.find({_id:{$in:ids},documentId}).lean();
      chunks.sort((a,b)=>ids.indexOf(String(a._id))-ids.indexOf(String(b._id)));
    } catch(e){console.warn('Vector retrieval unavailable; using lexical retrieval:',e.message);}
  }
  if(!chunks.length){
    const search=question.replace(/["\\]/g,' ').trim().slice(0,240);
    if(search){
      try { chunks=await DocumentChunk.find({documentId,$text:{$search:search}},{score:{$meta:'textScore'}}).sort({score:{$meta:'textScore'}}).limit(5).lean(); }
      catch(e){console.warn('Text index unavailable:',e.message);}
    }
  }
  return chunks.slice(0,5);
}
module.exports={indexChunks,forgetChunks,retrieve};
