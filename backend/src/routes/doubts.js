const router=require('express').Router();
const {Doubt,User,ChatThread,ChatMessage,Document,SUBJECTS,LANGS}=require('../models');
const {auth,approvedStudent}=require('../middleware/auth');
const {wrap,ok,bad,paginate,objId,string}=require('../utils/http');
const {canSeeDocument,canSeeStudent}=require('../services/access');
const {enqueue}=require('../services/queue');
const {checkAiQuota}=require('../utils/security');
const {client}=require('../services/aiClient');
router.use(auth);
function validateAsk(v){
  if(!string(v.question,5000)||v.question.trim().length<2)bad(400,'Enter a question (2-5000 characters)');
  if(!SUBJECTS.includes(v.subject))bad(400,'Choose a valid subject');
  if(v.language&&!LANGS.includes(v.language))bad(400,'Invalid language');
  if(v.inputType&&!['text','image','voice'].includes(v.inputType))bad(400,'Invalid input type');
  if(v.grade!==undefined&&(!Number.isInteger(Number(v.grade))||Number(v.grade)<1||Number(v.grade)>12))bad(400,'Invalid grade');
  if(v.idempotencyKey&&(typeof v.idempotencyKey!=='string'||v.idempotencyKey.length>100))bad(400,'Invalid submission id');
}
async function submit(req,v){
  validateAsk(v);
  if(v.idempotencyKey){const existing=await Doubt.findOne({student:req.user._id,idempotencyKey:v.idempotencyKey});if(existing)return existing;}
  let thread;
  if(v.threadId){
    if(!objId(v.threadId))bad(400,'Invalid conversation');
    thread=await ChatThread.findOne({_id:v.threadId,student:req.user._id});
    if(!thread)bad(404,'Conversation not found');
    if(v.documentId&&String(v.documentId)!==String(thread.documentId||''))bad(400,'Document must match the existing conversation');
  }
  let docId=v.documentId||thread?.documentId;
  if(docId){
    if(!objId(docId))bad(400,'Invalid document');
    const doc=await Document.findById(docId);
    if(!canSeeDocument(req.user,doc)||doc.status!=='ready')bad(400,'Document is not available for questions');
  }
  await checkAiQuota(req.user._id);
  if(!thread)thread=await ChatThread.create({student:req.user._id,title:v.question.slice(0,90),subject:v.subject,documentId:docId||null});
  let d;
  try {
    d=await Doubt.create({student:req.user._id,schoolId:req.user.schoolId||null,threadId:thread._id,documentId:docId||null,question:v.question.trim(),subject:v.subject,inputType:v.inputType||'text',originalText:typeof v.originalText==='string'?v.originalText.slice(0,5000):undefined,grade:Number(v.grade||req.user.grade||9),requestedLanguage:v.language||req.user.preferredLanguage||'en',idempotencyKey:v.idempotencyKey||undefined});
    await ChatMessage.create({threadId:thread._id,role:'user',text:d.question,doubtId:d._id});
    await enqueue('answer-doubt',d._id);
  } catch(e) {
    if(e.code===11000&&v.idempotencyKey){return await Doubt.findOne({student:req.user._id,idempotencyKey:v.idempotencyKey});}
    if(d){d.status='failed';d.errorCode='QUEUE_UNAVAILABLE';await d.save();}
    throw e;
  }
  return d;
}
router.post('/',approvedStudent,wrap(async(req,res)=>{
  if(req.user.role!=='student')bad(403,'Only students can submit doubts');
  const d=await submit(req,req.body);ok(res,{id:d._id,threadId:d.threadId,status:d.status},202);
}));
router.post('/sync',approvedStudent,wrap(async(req,res)=>{
  if(req.user.role!=='student')bad(403,'Only students can submit doubts');
  if(!Array.isArray(req.body.items)||req.body.items.length<1||req.body.items.length>10)bad(400,'Send 1-10 offline questions');
  const results=[];
  for(const item of req.body.items){
    try{const d=await submit(req,{question:item.question,subject:item.subject,language:item.language,grade:item.grade,inputType:'text',idempotencyKey:item.idempotencyKey});results.push({idempotencyKey:item.idempotencyKey,id:d._id,status:d.status});}
    catch(e){results.push({idempotencyKey:item?.idempotencyKey,error:e.message});}
  }
  ok(res,{items:results});
}));
router.get('/',wrap(async(req,res)=>{
  const {page,limit,skip}=paginate(req.query);
  const filter={student:req.user._id};
  if(req.query.subject){if(!SUBJECTS.includes(req.query.subject))bad(400,'Invalid subject');filter.subject=req.query.subject;}
  if(req.query.status){if(!['queued','processing','answered','failed'].includes(req.query.status))bad(400,'Invalid status');filter.status=req.query.status;}
  if(req.query.bookmarked==='true')filter.isBookmarked=true;
  const [items,total]=await Promise.all([Doubt.find(filter).select('-usage').sort({createdAt:-1}).skip(skip).limit(limit).lean(),Doubt.countDocuments(filter)]);
  ok(res,{items,total,page,pages:Math.ceil(total/limit)});
}));
router.get('/threads',wrap(async(req,res)=>{
  const {page,limit,skip}=paginate(req.query);
  const items=await ChatThread.find({student:req.user._id}).sort({updatedAt:-1}).skip(skip).limit(limit).lean();ok(res,{items,page});
}));
router.get('/threads/:id',wrap(async(req,res)=>{
  if(!objId(req.params.id))bad(400,'Invalid conversation');
  const thread=await ChatThread.findOne({_id:req.params.id,student:req.user._id});
  if(!thread)bad(404,'Conversation not found');
  const messages=await ChatMessage.find({threadId:thread._id}).sort({createdAt:1}).limit(120).lean();ok(res,{thread,messages});
}));
router.get('/:id',wrap(async(req,res)=>{
  if(!objId(req.params.id))bad(400,'Invalid doubt id');
  const d=await Doubt.findById(req.params.id);
  if(!d)bad(404,'Doubt not found');
  if(String(d.student)!==String(req.user._id))await canSeeStudent(req.user,d.student);
  ok(res,d);
}));
router.patch('/:id/bookmark',wrap(async(req,res)=>{
  const d=await Doubt.findOne({_id:objId(req.params.id)?req.params.id:null,student:req.user._id});if(!d)bad(404,'Doubt not found');
  d.isBookmarked=!d.isBookmarked;await d.save();ok(res,{isBookmarked:d.isBookmarked});
}));
router.patch('/:id/rate',wrap(async(req,res)=>{
  const rating=Number(req.body.rating);
  if(!Number.isInteger(rating)||rating<1||rating>5|| (req.body.feedback!==undefined&&(typeof req.body.feedback!=='string'||req.body.feedback.length>400)))bad(400,'Invalid feedback');
  const d=await Doubt.findOneAndUpdate({_id:objId(req.params.id)?req.params.id:null,student:req.user._id,status:'answered'},{$set:{rating,feedback:req.body.feedback||''}},{new:true});
  if(!d)bad(404,'Answered doubt not found');ok(res,{rating:d.rating});
}));
router.delete('/:id',wrap(async(req,res)=>{
  const d=await Doubt.findOneAndDelete({_id:objId(req.params.id)?req.params.id:null,student:req.user._id});if(!d)bad(404,'Doubt not found');
  await ChatMessage.deleteMany({doubtId:d._id});ok(res,{message:'Doubt deleted'});
}));
router.get('/:id/audio',wrap(async(req,res)=>{
  const d=await Doubt.findOne({_id:objId(req.params.id)?req.params.id:null,student:req.user._id,status:'answered'});
  if(!d)bad(404,'Answered doubt not found');
  const text=d.answer||'';
  try {
    const r=await client.post('/api/tts',{text,language:d.deliveredLanguage},{responseType:'arraybuffer',timeout:120000});
    res.set('Content-Type','audio/mpeg');res.set('Cache-Control','private, max-age=86400');res.send(Buffer.from(r.data));
  }catch(e){bad(502,'Audio is currently unavailable','TTS_UNAVAILABLE');}
}));
module.exports=router;
