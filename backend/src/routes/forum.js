const router=require('express').Router();
const {ForumPost,ForumReply,ForumLike,Report,User,SUBJECTS}=require('../models');
const {auth,approvedStudent}=require('../middleware/auth');
const {wrap,ok,bad,paginate,objId,string}=require('../utils/http');
const {send}=require('../services/notify');
const {verifiedSchoolMember}=require('../services/access');
router.use(auth,approvedStudent,(req,res,next)=>{
  if(req.user.role==='student'&&!verifiedSchoolMember(req.user))return next(new (require('../utils/http').HttpError)(403,'School enrollment has not been verified','ENROLLMENT_REQUIRED'));
  next();
});
function forumFilter(user){
  if(user.role==='admin')return {};
  // Community discussions are visible within verified schools; school-less notices are global.
  if(verifiedSchoolMember(user))return {$or:[{schoolId:user.schoolId},{schoolId:null}]};
  return {schoolId:null};
}
function canSeePost(user,post){
  if(!post)return false;
  return user.role==='admin'||!post.schoolId||
    (verifiedSchoolMember(user)&&String(post.schoolId)===String(user.schoolId));
}

const publicAuthor = u => u?{id:u._id,name:u.name?.split(' ')[0]||'Learner',role:u.role}:null;
const format = p => ({...p,author:publicAuthor(p.author)});
router.get('/',wrap(async(req,res)=>{
  const {page,limit,skip}=paginate(req.query);
  const filter=forumFilter(req.user);
  if(req.query.subject){if(!SUBJECTS.includes(req.query.subject))bad(400,'Invalid subject');filter.subject=req.query.subject;}
  const [items,total]=await Promise.all([ForumPost.find(filter).sort({pinned:-1,createdAt:-1}).skip(skip).limit(limit).populate('author','name role').lean(),ForumPost.countDocuments(filter)]);
  ok(res,{items:items.map(format),total,page,pages:Math.ceil(total/limit)});
}));
router.post('/',approvedStudent,wrap(async(req,res)=>{
  const {title,content,subject}=req.body;
  if(!string(title,180)||!string(content,3000)||!SUBJECTS.includes(subject))bad(400,'Valid title, content and subject required');
  const p=await ForumPost.create({author:req.user._id,schoolId:req.user.schoolId||null,title:title.trim(),content:content.trim(),subject,tags:Array.isArray(req.body.tags)?req.body.tags.slice(0,5).filter(x=>typeof x==='string'&&x.length<=30):[]});
  ok(res,{id:p._id},201);
}));
router.get('/:id',wrap(async(req,res)=>{
  if(!objId(req.params.id))bad(400,'Invalid post id');
  const post=await ForumPost.findById(req.params.id).populate('author','name role').lean();
  if(!canSeePost(req.user,post))bad(404,'Post not found');
  const replies=await ForumReply.find({postId:post._id}).sort({createdAt:1}).limit(200).populate('author','name role').lean();
  const liked=!!(await ForumLike.exists({postId:post._id,userId:req.user._id}));
  ok(res,{...format(post),liked,replies:replies.map(format)});
}));
router.post('/:id/replies',approvedStudent,wrap(async(req,res)=>{
  if(!objId(req.params.id)||!string(req.body.content,2000))bad(400,'Valid reply required');
  const p=await ForumPost.findById(req.params.id);if(!canSeePost(req.user,p))bad(404,'Post not found');
  const r=await ForumReply.create({postId:p._id,author:req.user._id,content:req.body.content.trim(),teacherAnswer:req.user.role==='teacher'&&req.user.verifiedTeacher});
  await ForumPost.updateOne({_id:p._id},{$inc:{repliesCount:1}});
  if(String(p.author)!==String(req.user._id))await send(p.author,'forum','New reply',`${req.user.name.split(' ')[0]} replied to your discussion`,`/forum/${p._id}`);
  ok(res,{id:r._id},201);
}));
router.patch('/:id/like',wrap(async(req,res)=>{
  if(!objId(req.params.id))bad(400,'Invalid post id');
  const p=await ForumPost.findById(req.params.id);if(!canSeePost(req.user,p))bad(404,'Post not found');
  let liked;
  const deleted=await ForumLike.findOneAndDelete({postId:p._id,userId:req.user._id});
  if(deleted){liked=false;await ForumPost.updateOne({_id:p._id,likesCount:{$gt:0}},{$inc:{likesCount:-1}});}
  else {try{await ForumLike.create({postId:p._id,userId:req.user._id});await ForumPost.updateOne({_id:p._id},{$inc:{likesCount:1}});liked=true;}catch(e){if(e.code!==11000)throw e;liked=true;}}
  ok(res,{liked});
}));
router.patch('/:id/accept/:replyId',wrap(async(req,res)=>{
  if(!objId(req.params.id)||!objId(req.params.replyId))bad(400,'Invalid id');
  const post=await ForumPost.findById(req.params.id);if(!post)bad(404,'Post not found');
  const teacher=req.user.role==='teacher'&&req.user.verifiedTeacher&&post.schoolId&&String(post.schoolId)===String(req.user.schoolId);
  if(String(post.author)!==String(req.user._id)&&req.user.role!=='admin'&&!teacher)bad(403,'Not permitted');
  const r=await ForumReply.findOne({_id:req.params.replyId,postId:post._id});if(!r)bad(404,'Reply not found');
  await ForumReply.updateMany({postId:post._id},{$set:{accepted:false}});
  r.accepted=true;await r.save();post.resolved=true;await post.save();ok(res,{accepted:r._id});
}));
router.patch('/:id/pin',wrap(async(req,res)=>{
  if(!objId(req.params.id))bad(400,'Invalid post id');
  const p=await ForumPost.findById(req.params.id);if(!canSeePost(req.user,p))bad(404,'Post not found');
  if(req.user.role!=='admin'&&!(req.user.role==='teacher'&&req.user.verifiedTeacher&&p.schoolId&&String(p.schoolId)===String(req.user.schoolId)))bad(403,'Not permitted');
  p.pinned=!p.pinned;await p.save();ok(res,{pinned:p.pinned});
}));
router.post('/:id/report',wrap(async(req,res)=>{
  if(!objId(req.params.id)||!string(req.body.reason,500))bad(400,'Reason required');
  const p=await ForumPost.findById(req.params.id);if(!canSeePost(req.user,p))bad(404,'Post not found');
  await Report.create({postId:p._id,reporter:req.user._id,reason:req.body.reason.trim()});ok(res,{message:'Report sent to moderators'},201);
}));
router.delete('/:id',wrap(async(req,res)=>{
  if(!objId(req.params.id))bad(400,'Invalid post id');
  const p=await ForumPost.findById(req.params.id);if(!canSeePost(req.user,p))bad(404,'Post not found');
  if(req.user.role!=='admin'&&String(p.author)!==String(req.user._id))bad(403,'Not permitted');
  await Promise.all([ForumReply.deleteMany({postId:p._id}),ForumLike.deleteMany({postId:p._id}),Report.deleteMany({postId:p._id}),p.deleteOne()]);
  ok(res,{message:'Discussion deleted'});
}));
module.exports=router;
