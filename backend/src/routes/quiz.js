const router=require('express').Router();
const {Quiz,QuizAttempt,User,Doubt,Document,SUBJECTS}=require('../models');
const {auth,approvedStudent}=require('../middleware/auth');
const {wrap,ok,bad,paginate,objId,string}=require('../utils/http');
const {request}=require('../services/aiClient');
const {checkAiQuota,rewardOnce}=require('../utils/security');
const {canSeeDocument,verifiedSchoolMember}=require('../services/access');
router.use(auth);
function publicQuiz(q){const x=q.toObject?q.toObject():q;return {...x,questions:x.questions.map(({_id,question,options})=>({_id,question,options}))};}
router.post('/generate',approvedStudent,wrap(async(req,res)=>{
  if(req.user.role!=='student')bad(403,'Only students can take quizzes');
  const {subject,topic='',grade,documentId}=req.body;
  const g=Number(grade||req.user.grade||9);
  if(!SUBJECTS.includes(subject)||!Number.isInteger(g)||g<1||g>12||typeof topic!=='string'||topic.length>120)bad(400,'Invalid subject, grade or topic');
  let context='';
  if(documentId){
    if(!objId(documentId))bad(400,'Invalid document id');
    const doc=await Document.findById(documentId);
    if(!canSeeDocument(req.user,doc)||doc.status!=='ready')bad(403,'Document unavailable');
    const chunks=await require('../models').DocumentChunk.find({documentId}).sort({page:1}).limit(5).lean();
    context=chunks.map(c=>c.text).join('\n').slice(0,6000);
  }
  await checkAiQuota(req.user._id);
  const result=await request('/api/quiz',{subject,topic,grade:g,count:5,context});
  if(!Array.isArray(result.questions)||result.questions.length<1)bad(502,'Quiz could not be generated');
  const clean=result.questions.slice(0,10).map(q=>({question:String(q.question||'').slice(0,1000),options:Array.isArray(q.options)?q.options.map(String).slice(0,4):[],correctIndex:Number(q.correctIndex),explanation:String(q.explanation||'').slice(0,1000)}));
  if(clean.some(q=>q.options.length!==4||q.options.some(x=>!x.trim())||new Set(q.options.map(x=>x.trim().toLowerCase())).size!==4||!q.question.trim()||!q.explanation.trim()||!Number.isInteger(q.correctIndex)||q.correctIndex<0||q.correctIndex>3))bad(502,'AI returned an invalid quiz');
  // Structural checks cannot prove factual correctness; provide the generated explanation for student review.
  const quiz=await Quiz.create({creator:req.user._id,subject,topic,grade:g,documentId:documentId||null,questions:clean});
  ok(res,publicQuiz(quiz),201);
}));
router.get('/history',wrap(async(req,res)=>{
  const {page,limit,skip}=paginate(req.query);
  const [items,total]=await Promise.all([QuizAttempt.find({student:req.user._id}).populate('quizId','subject topic grade').sort({createdAt:-1}).skip(skip).limit(limit).lean(),QuizAttempt.countDocuments({student:req.user._id})]);
  ok(res,{items,total,page});
}));
router.get('/leaderboard',wrap(async(req,res)=>{
  if(!verifiedSchoolMember(req.user))return ok(res,{items:[]});
  const users=await User.find({schoolId:req.user.schoolId,role:'student',isActive:true,schoolEnrollmentStatus:'approved',consentStatus:'approved',guardianConfirmedAt:{$exists:true,$ne:null}}).sort({points:-1}).limit(20).select('name points streak').lean();
  // Display names without emails, grade or other identifying school records.
  ok(res,{items:users.map((u,i)=>({rank:i+1,id:u._id,displayName:u.name.split(/\s+/)[0]+' '+(u.name.split(/\s+/)[1]?.[0]||'')+'.',points:u.points,streak:u.streak}))});
}));
router.get('/:id',wrap(async(req,res)=>{
  if(!objId(req.params.id))bad(400,'Invalid quiz id');
  const q=await Quiz.findById(req.params.id);
  if(!q||String(q.creator)!==String(req.user._id))bad(404,'Quiz not found');
  ok(res,publicQuiz(q));
}));
router.post('/:id/submit',wrap(async(req,res)=>{
  if(!objId(req.params.id))bad(400,'Invalid quiz id');
  const q=await Quiz.findById(req.params.id);
  if(!q||String(q.creator)!==String(req.user._id))bad(404,'Quiz not found');
  const selections=req.body.selections;
  if(!Array.isArray(selections)||selections.length!==q.questions.length||!selections.every(x=>Number.isInteger(x)&&x>=-1&&x<4))bad(400,'Invalid quiz responses');
  if(await QuizAttempt.exists({student:req.user._id,quizId:q._id}))bad(409,'Quiz already submitted');
  const score=q.questions.reduce((n,x,i)=>n+(x.correctIndex===selections[i]?1:0),0);
  const total=q.questions.length;
  let a;
  try {a=await QuizAttempt.create({student:req.user._id,quizId:q._id,selections,score,total,percentage:Math.round(score/total*100)});}
  catch(e){if(e.code===11000)bad(409,'Quiz already submitted');throw e;}
  await rewardOnce(req.user._id,`quiz:${q._id}:${req.user._id}`,score*2);
  ok(res,{attemptId:a._id,score,total,percentage:a.percentage,answers:q.questions.map((x,i)=>({correctIndex:x.correctIndex,selectedIndex:selections[i],right:x.correctIndex===selections[i],explanation:x.explanation}))},201);
}));
module.exports=router;
