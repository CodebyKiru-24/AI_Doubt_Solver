const router=require('express').Router();
const {User,School,TeacherInvite,Report,ForumPost,SUBJECTS}=require('../models');
const {auth,roles}=require('../middleware/auth');
const {wrap,ok,bad,objId,paginate,string}=require('../utils/http');
const {token,hash,safeUser}=require('../utils/security');
const {send,available}=require('../services/mail');
const config=require('../config/env');
router.get('/schools',wrap(async(req,res)=>{
  const schools=await School.find({active:true}).sort({name:1}).select('name code district board state').limit(300).lean();ok(res,{items:schools});
}));
router.use(auth,roles('admin'));
router.post('/schools',wrap(async(req,res)=>{
  if(!string(req.body.name,150)||!string(req.body.code,30))bad(400,'School name and code required');
  try {const school=await School.create({name:req.body.name,code:req.body.code.trim().toUpperCase(),district:String(req.body.district||'').slice(0,80),board:String(req.body.board||'Tamil Nadu State Board').slice(0,120)});ok(res,school,201);}catch(e){if(e.code===11000)bad(409,'School code already exists');throw e;}
}));
router.get('/users',wrap(async(req,res)=>{
  const {page,limit,skip}=paginate(req.query);
  const filter={};if(req.query.role){if(!['student','teacher','admin'].includes(req.query.role))bad(400,'Invalid role');filter.role=req.query.role;}
  const [items,total]=await Promise.all([User.find(filter).select('name email role schoolId grade verifiedTeacher isActive consentStatus guardianConfirmedAt schoolEnrollmentStatus').sort({createdAt:-1}).skip(skip).limit(limit).lean(),User.countDocuments(filter)]);
  ok(res,{items,total,page});
}));
router.post('/teacher-invites',wrap(async(req,res)=>{
  const {email,schoolId,subjects=[]}=req.body;
  if(typeof email!=='string'||!/^\S+@\S+\.\S+$/.test(email)||!objId(schoolId)||!Array.isArray(subjects)||!subjects.every(x=>SUBJECTS.includes(x)))bad(400,'Invalid invitation details');
  if(!await School.exists({_id:schoolId,active:true}))bad(404,'School not found');
  if(await User.exists({email:email.toLowerCase()}))bad(409,'User already exists');
  if(!available()&&!config.dev&&!config.localInvites)bad(503,'Configure SMTP to send teacher invitations (or enable localhost-only local invitations)');
  const raw=token();
  await TeacherInvite.create({email:email.toLowerCase(),schoolId,subjects,tokenHash:hash(raw),expiresAt:new Date(Date.now()+7*86400000),invitedBy:req.user._id});
  const link=`${config.publicUrl}/teacher-accept?token=${encodeURIComponent(raw)}`;
  if(available())await send(email,'Teacher invitation',`You have been invited to AI_Doubt_Solver. Accept within seven days: ${link}`);
  ok(res,(config.dev||config.localInvites)&&!available()?{message:'Local development invitation link (do not share publicly)',link}:{message:'Invitation created and sent'},201);
}));
router.patch('/users/:id/active',wrap(async(req,res)=>{
  if(!objId(req.params.id)||typeof req.body.isActive!=='boolean')bad(400,'Invalid request');
  if(String(req.params.id)===String(req.user._id))bad(400,'Cannot deactivate own administrator account');
  const u=await User.findByIdAndUpdate(req.params.id,{$set:{isActive:req.body.isActive}},{new:true});if(!u)bad(404,'User not found');ok(res,safeUser(u));
}));
router.patch('/users/:id/consent',wrap(async(req,res)=>{
  if(!objId(req.params.id)||!['pending','approved'].includes(req.body.status))bad(400,'Invalid consent status');
  const u=await User.findOne({_id:req.params.id,role:'student'});if(!u)bad(404,'Student not found');
  if(req.body.status==='approved'&&!u.guardianConfirmedAt)bad(409,'Guardian email confirmation is required before admin approval');
  u.consentStatus=req.body.status;
  if(req.body.status!=='approved')u.schoolEnrollmentStatus='pending';
  u.guardianConsentReviewedAt=new Date();u.guardianConsentReviewedBy=req.user._id;await u.save();
  ok(res,{id:u._id,consentStatus:u.consentStatus,guardianConfirmedAt:u.guardianConfirmedAt});
}));
// School membership must be verified independently of selecting a school at signup.
// Admin approval represents an out-of-band school enrollment check, not an automated verification.
router.patch('/users/:id/enrollment',wrap(async(req,res)=>{
  if(!objId(req.params.id)||!['pending','approved','rejected'].includes(req.body.status))bad(400,'Invalid enrollment status');
  const u=await User.findOne({_id:req.params.id,role:'student',isActive:true});if(!u)bad(404,'Student not found');
  if(req.body.status==='approved'){
    if(!u.schoolId||!(await School.exists({_id:u.schoolId,active:true})))bad(409,'Student must select an active school');
    if(u.consentStatus!=='approved'||!u.guardianConfirmedAt)bad(409,'Verified guardian consent must be approved first');
  }
  u.schoolEnrollmentStatus=req.body.status;
  u.schoolEnrollmentReviewedAt=new Date();u.schoolEnrollmentReviewedBy=req.user._id;
  if(req.body.status!=='approved')u.assignedTeacher=undefined;
  await u.save();
  ok(res,{id:u._id,schoolEnrollmentStatus:u.schoolEnrollmentStatus});
}));
router.post('/assign',wrap(async(req,res)=>{
  const {studentId,teacherId}=req.body;
  if(!objId(studentId)||!objId(teacherId))bad(400,'Invalid student or teacher id');
  const teacher=await User.findOne({_id:teacherId,role:'teacher',verifiedTeacher:true,isActive:true});
  const student=await User.findOne({_id:studentId,role:'student',isActive:true});
  if(!teacher||!student||student.consentStatus!=='approved'||!student.guardianConfirmedAt||student.schoolEnrollmentStatus!=='approved'||!teacher.schoolId||String(teacher.schoolId)!==String(student.schoolId))bad(400,'Student and verified teacher must belong to the same school');
  student.assignedTeacher=teacher._id;await student.save();ok(res,{studentId,teacherId});
}));
router.get('/reports',wrap(async(req,res)=>{
  const items=await Report.find({status:'open'}).sort({createdAt:-1}).limit(100).populate('postId','title').select('postId reason createdAt status').lean();ok(res,{items});
}));
router.patch('/reports/:id',wrap(async(req,res)=>{
  if(!objId(req.params.id)||!['reviewed','dismissed'].includes(req.body.status))bad(400,'Invalid status');
  const report=await Report.findByIdAndUpdate(req.params.id,{$set:{status:req.body.status}},{new:true});if(!report)bad(404,'Report not found');ok(res,report);
}));
module.exports=router;
