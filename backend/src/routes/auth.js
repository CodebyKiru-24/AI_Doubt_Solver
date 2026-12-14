const router = require('express').Router();
const {z} = require('zod');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const {User,Session,School,TeacherInvite,LANGS,SUBJECTS} = require('../models');
const {auth} = require('../middleware/auth');
const {wrap,ok,bad,objId} = require('../utils/http');
const {hash,token,cookieOpts,safeUser} = require('../utils/security');
const {send,available} = require('../services/mail');
const body = require('../utils/validation');
const config = require('../config/env');
const password = z.string().min(10).max(100);
const email = z.string().email().max(150).transform(s=>s.trim().toLowerCase());
const credentials = z.object({email,password:z.string().min(1)}).strict();
const signup = z.object({name:z.string().trim().min(2).max(80),email,password,grade:z.number().int().min(1).max(12),schoolId:z.string().regex(/^[a-f\d]{24}$/i).optional().nullable(),district:z.string().max(80).optional(),preferredLanguage:z.enum(LANGS).default('en'),guardianAcknowledged:z.literal(true),guardianEmail:email}).strict();
const signAccess = u => jwt.sign({},config.jwtSecret,{algorithm:'HS256',subject:String(u._id),expiresIn:'15m'});
async function issue(res,u,userAgent='') {
  const raw=token();
  await Session.create({userId:u._id,tokenHash:hash(raw),expiresAt:new Date(Date.now()+30*86400000),kind:'refresh',userAgent:String(userAgent).slice(0,250)});
  res.cookie('ads_refresh',raw,cookieOpts());
  return {accessToken:signAccess(u),user:safeUser(u)};
}
async function sendVerification(u){
  if(!available()) return false;
  const raw=token();
  await Session.create({userId:u._id,tokenHash:hash(raw),kind:'verify',expiresAt:new Date(Date.now()+86400000)});
  try { await send(u.email,'Verify your AI_Doubt_Solver email',`Verify your email: ${config.publicUrl}/verify-email?token=${encodeURIComponent(raw)}\nExpires in 24 hours.`); }
  catch(e){ await Session.deleteOne({tokenHash:hash(raw)}); return false; }
  return true;
}
router.post('/register',body(signup),wrap(async(req,res)=>{
  const {name,email,password:secret,grade,schoolId,district,preferredLanguage,guardianEmail} = req.body;
  if(guardianEmail===email)bad(400,'Guardian email must be different from student email');
  if (schoolId && !(await School.exists({_id:schoolId,active:true}))) bad(400,'School not found');
  if(await User.exists({email})) bad(409,'Email already registered');
  const passwordHash=await bcrypt.hash(secret,12);
  let u;
  try { u=await User.create({name,email,passwordHash,grade,schoolId:schoolId||null,district,preferredLanguage,role:'student',consentStatus:'pending',schoolEnrollmentStatus:'pending',guardianEmail}); }
  catch(e){if(e.code===11000)bad(409,'Email already registered'); throw e;}
  await sendVerification(u);
  // A student cannot approve their own consent. Guardian link confirms email control only.
  if(available()) {
    const raw=token();
    await User.updateOne({_id:u._id},{$set:{guardianTokenHash:hash(raw),guardianTokenExpires:new Date(Date.now()+48*3600000)}});
    try { await send(guardianEmail,'AI_Doubt_Solver: guardian learning permission',`A student registered for AI_Doubt_Solver with your email as their guardian contact. If you are their guardian and consent to their account being reviewed, open ${config.publicUrl}/guardian-confirm?token=${encodeURIComponent(raw)} within 48 hours. If you did not authorize this, ignore this email. This email check does not independently verify guardian identity.`); }
    catch(e){console.error('Guardian consent email delivery failed');} 
  }
  ok(res,await issue(res,u,req.headers['user-agent']),201);
}));
router.post('/login',body(credentials),wrap(async(req,res)=>{
  const u=await User.findOne({email:req.body.email,isActive:true}).select('+passwordHash');
  if(!u||!(await bcrypt.compare(req.body.password,u.passwordHash))) bad(401,'Invalid email or password');
  ok(res,await issue(res,u,req.headers['user-agent']));
}));
router.post('/refresh',wrap(async(req,res)=>{
  const raw=req.cookies?.ads_refresh;
  if(!raw||typeof raw!=='string')bad(401,'Session expired');
  const old=await Session.findOneAndDelete({tokenHash:hash(raw),kind:'refresh',expiresAt:{$gt:new Date()}}).select('+tokenHash');
  if(!old) {res.clearCookie('ads_refresh',cookieOpts());bad(401,'Session expired');}
  const u=await User.findOne({_id:old.userId,isActive:true});
  if(!u)bad(401,'Account unavailable');
  ok(res,await issue(res,u,req.headers['user-agent']));
}));
router.post('/logout',wrap(async(req,res)=>{
  const raw=req.cookies?.ads_refresh;
  if(raw)await Session.deleteOne({tokenHash:hash(raw),kind:'refresh'});
  res.clearCookie('ads_refresh',cookieOpts());
  ok(res,{message:'Logged out'});
}));
router.post('/logout-all',auth,wrap(async(req,res)=>{
  await Session.deleteMany({userId:req.user._id});
  res.clearCookie('ads_refresh',cookieOpts());ok(res,{message:'All sessions revoked'});
}));
router.post('/forgot-password',body(z.object({email}).strict()),wrap(async(req,res)=>{
  const response={message:'If that email exists, a reset link will be sent.'};
  const u=await User.findOne({email:req.body.email,isActive:true});
  if(u && available()) {
    const raw=token();
    u.resetHash=hash(raw);u.resetUntil=new Date(Date.now()+30*60000);
    await User.updateOne({_id:u._id},{$set:{resetHash:u.resetHash,resetUntil:u.resetUntil}});
    try {await send(u.email,'Reset your password',`Reset password: ${config.publicUrl}/reset-password?token=${encodeURIComponent(raw)}\nLink expires in 30 minutes.`);}catch(e){console.error('Password reset email could not be delivered');}
  }
  ok(res,response);
}));
router.post('/reset-password',body(z.object({token:z.string().min(30),password}).strict()),wrap(async(req,res)=>{
  const u=await User.findOne({resetHash:hash(req.body.token),resetUntil:{$gt:new Date()}}).select('+resetHash +resetUntil');
  if(!u)bad(400,'Invalid or expired password reset link');
  u.passwordHash=await bcrypt.hash(req.body.password,12);u.resetHash=undefined;u.resetUntil=undefined;await u.save();
  await Session.deleteMany({userId:u._id});ok(res,{message:'Password changed. Sign in again.'});
}));
router.post('/verify-email',body(z.object({token:z.string().min(30)}).strict()),wrap(async(req,res)=>{
  const t=await Session.findOneAndDelete({tokenHash:hash(req.body.token),kind:'verify',expiresAt:{$gt:new Date()}});
  if(!t)bad(400,'Invalid or expired email verification link');
  await User.updateOne({_id:t.userId},{$set:{verifiedEmail:true}});ok(res,{message:'Email verified'});
}));
router.post('/guardian/confirm',body(z.object({token:z.string().min(30)}).strict()),wrap(async(req,res)=>{
  const u=await User.findOne({guardianTokenHash:hash(req.body.token),guardianTokenExpires:{$gt:new Date()},role:'student'}).select('+guardianTokenHash +guardianTokenExpires');
  if(!u)bad(400,'Invalid or expired guardian confirmation');
  u.guardianConfirmedAt=new Date();u.guardianTokenHash=undefined;u.guardianTokenExpires=undefined;await u.save();
  ok(res,{message:'Guardian email confirmed. A school administrator must still review and approve student access.'});
}));
router.post('/teacher/accept',body(z.object({token:z.string().min(30),name:z.string().min(2).max(80),password}).strict()),wrap(async(req,res)=>{
  const invitation=await TeacherInvite.findOne({tokenHash:hash(req.body.token),usedAt:null,expiresAt:{$gt:new Date()}});
  if(!invitation)bad(400,'Invitation invalid or expired');
  if(await User.exists({email:invitation.email}))bad(409,'Email already registered');
  const u=await User.create({name:req.body.name,email:invitation.email,passwordHash:await bcrypt.hash(req.body.password,12),role:'teacher',schoolId:invitation.schoolId,subjects:invitation.subjects,verifiedTeacher:true,consentStatus:'not_required',schoolEnrollmentStatus:'approved'});
  invitation.usedAt=new Date();await invitation.save();
  await sendVerification(u);
  ok(res,await issue(res,u,req.headers['user-agent']),201);
}));
router.get('/me',auth,(req,res)=>ok(res,safeUser(req.user)));
module.exports = router;
