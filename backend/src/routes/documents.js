const router=require('express').Router();
const multer=require('multer');
const crypto=require('crypto');
const fs=require('fs');
const path=require('path');
const {Document,DocumentChunk,DocumentStudy,SUBJECTS,LANGS}=require('../models');
const {auth,roles,approvedStudent}=require('../middleware/auth');
const {wrap,ok,bad,paginate,objId,string}=require('../utils/http');
const {documentFilter,canSeeDocument,canManageDocument}=require('../services/access');
const {enqueue}=require('../services/queue');
const {forgetChunks}=require('../services/retrieval');
const {request,client}=require('../services/aiClient');
const FormData=require('form-data');
const {checkAiQuota}=require('../utils/security');
const config=require('../config/env');
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:15*1024*1024,files:1}});
const known={pdf:'application/pdf',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation',txt:'text/plain'};
router.use(auth);
router.get('/',wrap(async(req,res)=>{
  const {page,limit,skip}=paginate(req.query);
  const filter=documentFilter(req.user);
  if(req.query.subject && SUBJECTS.includes(req.query.subject))filter.subject=req.query.subject;
  if(req.query.grade!==undefined){const g=Number(req.query.grade);if(!Number.isInteger(g)||g<1||g>12)bad(400,'Invalid grade');filter.$and=[{$or:[{grade:g},{grade:null}]}];}
  if(req.query.search){if(typeof req.query.search!=='string'||req.query.search.length>100)bad(400,'Invalid search');filter.title={$regex:req.query.search.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),$options:'i'};}
  const [items,total]=await Promise.all([Document.find(filter).select('-storageName').sort({createdAt:-1}).skip(skip).limit(limit).populate('uploader','name role').lean(),Document.countDocuments(filter)]);
  ok(res,{items,total,page,pages:Math.ceil(total/limit)});
}));
router.post('/upload',roles('teacher','admin'),upload.single('file'),wrap(async(req,res)=>{
  if(req.user.role==='teacher'&&!req.user.verifiedTeacher)bad(403,'Teacher verification required');
  if(!req.file||!req.file.size)bad(400,'File required');
  const ext=path.extname(req.file.originalname).toLowerCase().slice(1);
  if(!Object.keys(known).includes(ext))bad(415,'Use PDF, DOCX, PPTX or TXT');
  let detected;
  try { detected=await (await import('file-type')).fileTypeFromBuffer(req.file.buffer); }
  catch(e){bad(500,'File validation unavailable');}
  if(ext==='txt'){
    if(detected||req.file.buffer.includes(0))bad(415,'Invalid plain-text file');
  } else if(!detected || !(detected.ext===ext||(ext==='docx'&&detected.ext==='zip')||(ext==='pptx'&&detected.ext==='zip')))bad(415,'File contents do not match its extension');
  // Validate actual internal Office/PDF structure before saving, including zip bombs.
  // This does not replace a separately deployed malware scanning solution.
  const preflight=new FormData();
  preflight.append('file',req.file.buffer,{filename:req.file.originalname,contentType:req.file.mimetype});
  let preflightInfo;
  try {preflightInfo=(await client.post('/api/documents/preflight',preflight,{headers:preflight.getHeaders(),timeout:60000})).data;}
  catch(e){if(e.response?.status===422)bad(415,'Unsafe or malformed document');bad(503,'Document security validation unavailable');}
  const {title,subject,description='',unit='',chapter='',board='',visibility,language='en',grade}=req.body;
  if(!string(title,150)||!SUBJECTS.includes(subject)||!LANGS.includes(language))bad(400,'Title, subject and language are required');
  const g=grade?Number(grade):null;
  if(g!==null&&(!Number.isInteger(g)||g<1||g>12))bad(400,'Invalid grade');
  const vis=visibility||(req.user.role==='admin'?'public':'school');
  if(!['public','school','private'].includes(vis))bad(400,'Invalid visibility');
  if(req.user.role==='teacher'&&vis==='public')bad(403,'Only administrators can publish public documents');
  if(vis==='school'&&!req.user.schoolId)bad(400,'A school is required for school documents');
  const folder=path.resolve(config.uploadDir,'documents');
  await fs.promises.mkdir(folder,{recursive:true});
  const stored=crypto.randomUUID()+'.'+ext;
  await fs.promises.writeFile(path.join(folder,stored),req.file.buffer,{flag:'wx',mode:0o600});
  let doc;
  try {
    doc=await Document.create({uploader:req.user._id,schoolId:req.user.schoolId||null,title,description,subject,grade:g,unit,chapter,board,language,visibility:vis,originalName:path.basename(req.file.originalname).slice(0,180),storageName:stored,mimeType:known[ext],bytes:req.file.size,pageCount:preflightInfo?.pageCount||0,sha256:crypto.createHash('sha256').update(req.file.buffer).digest('hex')});
    await enqueue('index-document',doc._id);
  }catch(e){if(doc){doc.status='failed';doc.errorCode='QUEUE_UNAVAILABLE';await doc.save();}else await fs.promises.unlink(path.join(folder,stored)).catch(()=>{});throw e;}
  ok(res,{id:doc._id,status:doc.status,title:doc.title},202);
}));
router.get('/:id',wrap(async(req,res)=>{
  if(!objId(req.params.id))bad(400,'Invalid document id');
  const doc=await Document.findById(req.params.id).lean();
  if(!canSeeDocument(req.user,doc))bad(404,'Document not found');
  delete doc.storageName;ok(res,doc);
}));
router.get('/:id/file',wrap(async(req,res)=>{
  if(!objId(req.params.id))bad(400,'Invalid document id');
  const doc=await Document.findById(req.params.id).lean();
  if(!canSeeDocument(req.user,doc))bad(404,'Document not found');
  const file=path.resolve(config.uploadDir,'documents',doc.storageName);
  if(!file.startsWith(path.resolve(config.uploadDir,'documents')+path.sep))bad(500,'Unsafe file path');
  try{await fs.promises.access(file);}catch{bad(404,'File no longer available');}
  res.set('Content-Type',doc.mimeType||'application/octet-stream');
  res.set('X-Content-Type-Options','nosniff');
  res.set('Cache-Control','private, no-store');
  if(req.query.preview==='1'&&doc.mimeType==='application/pdf'){
    res.set('Content-Disposition','inline');return fs.createReadStream(file).pipe(res);
  }
  res.download(file,doc.originalName||'study-material',e=>{if(e&&!res.headersSent)res.status(500).end();});
}));
router.patch('/:id',roles('teacher','admin'),wrap(async(req,res)=>{
  if(!objId(req.params.id))bad(400,'Invalid document id');
  const doc=await Document.findById(req.params.id);
  if(!doc||!canManageDocument(req.user,doc))bad(404,'Document not found');
  const patch={};for(const k of ['title','description','unit','chapter','board','visibility'])if(Object.prototype.hasOwnProperty.call(req.body,k))patch[k]=req.body[k];
  if(patch.title!==undefined&&!string(patch.title,150))bad(400,'Invalid title');
  if(patch.description!==undefined&&(typeof patch.description!=='string'||patch.description.length>2000))bad(400,'Invalid description');
  if(patch.visibility && (!['private','school','public'].includes(patch.visibility)||(patch.visibility==='public'&&req.user.role!=='admin')))bad(400,'Invalid visibility');
  Object.assign(doc,patch);await doc.save();ok(res,{id:doc._id,title:doc.title});
}));
router.delete('/:id',roles('teacher','admin'),wrap(async(req,res)=>{
  if(!objId(req.params.id))bad(400,'Invalid document id');
  const doc=await Document.findById(req.params.id);
  if(!doc||!canManageDocument(req.user,doc))bad(404,'Document not found');
  doc.archived=true;await doc.save();ok(res,{message:'Document archived'});
}));
// Full-document AI study aids are processed in a background queue (not the first 12 chunks).
router.post('/:id/study',approvedStudent,wrap(async(req,res)=>{
  if(!objId(req.params.id))bad(400,'Invalid document id');
  const doc=await Document.findById(req.params.id);
  if(!canSeeDocument(req.user,doc)||doc.status!=='ready')bad(404,'Document unavailable');
  const action=req.body?.action;
  if(!['summary','definitions','questions','flashcards'].includes(action))bad(400,'Unsupported study tool');
  if(!(await DocumentChunk.exists({documentId:doc._id})))bad(400,'Document has no readable text');
  await checkAiQuota(req.user._id);
  const study=await DocumentStudy.create({requester:req.user._id,documentId:doc._id,
    action,language:req.user.preferredLanguage||'en',grade:doc.grade||req.user.grade||9});
  try{await enqueue('study-document',study._id);}
  catch(e){study.status='failed';study.errorCode='QUEUE_UNAVAILABLE';await study.save();throw e;}
  ok(res,{id:study._id,status:study.status},202);
}));
router.get('/:id/study/:jobId',wrap(async(req,res)=>{
  if(!objId(req.params.id)||!objId(req.params.jobId))bad(400,'Invalid study request');
  const doc=await Document.findById(req.params.id);
  if(!canSeeDocument(req.user,doc))bad(404,'Document not available');
  const study=await DocumentStudy.findOne({_id:req.params.jobId,documentId:doc._id,requester:req.user._id})
    .select('action status text model coverage errorCode finishedAt').lean();
  if(!study)bad(404,'Study request not found');
  ok(res,study);
}));
router.get('/:id/citations',wrap(async(req,res)=>{
  if(!objId(req.params.id))bad(400,'Invalid document id');
  const doc=await Document.findById(req.params.id);
  if(!canSeeDocument(req.user,doc))bad(404,'Document not found');
  const {page,limit,skip}=paginate(req.query);
  const chunks=await DocumentChunk.find({documentId:doc._id}).sort({page:1,chunkIndex:1}).skip(skip).limit(limit).select('page text').lean();
  ok(res,{items:chunks,page});
}));
module.exports=router;
