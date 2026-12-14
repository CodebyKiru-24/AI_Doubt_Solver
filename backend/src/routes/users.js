const router = require('express').Router();
const bcrypt = require('bcryptjs');
const fs = require('fs');
const path = require('path');
const config = require('../config/env');
const {forgetChunks}=require('../services/retrieval');
const {User,Session,Doubt,Document,DocumentChunk,Quiz,ChatThread,ChatMessage,QuizAttempt,ForumPost,ForumReply,Notification,Reward,TeacherInvite,LANGS,SUBJECTS} = require('../models');
const {auth} = require('../middleware/auth');
const {wrap,ok,bad} = require('../utils/http');
const {safeUser} = require('../utils/security');
router.use(auth);
router.get('/me',wrap(async(req,res)=>ok(res,safeUser(req.user))));
router.patch('/me',wrap(async(req,res)=>{
  const allowed=['name','preferredLanguage','bio','district'];
  const patch={};
  for(const k of allowed)if(Object.prototype.hasOwnProperty.call(req.body,k))patch[k]=req.body[k];
  if(patch.name!==undefined && (typeof patch.name!=='string'||patch.name.trim().length<2||patch.name.length>80))bad(400,'Invalid name');
  if(patch.preferredLanguage!==undefined && !LANGS.includes(patch.preferredLanguage))bad(400,'Invalid language');
  if(patch.bio!==undefined && (typeof patch.bio!=='string'||patch.bio.length>300))bad(400,'Invalid bio');
  if(patch.district!==undefined && (typeof patch.district!=='string'||patch.district.length>80))bad(400,'Invalid district');
  const u=await User.findByIdAndUpdate(req.user._id,{$set:patch},{new:true,runValidators:true});ok(res,safeUser(u));
}));
router.patch('/me/password',wrap(async(req,res)=>{
  const {currentPassword,password}=req.body;
  if(typeof currentPassword!=='string'||typeof password!=='string'||password.length<10||password.length>100)bad(400,'Valid current and new passwords required');
  const u=await User.findById(req.user._id).select('+passwordHash');
  if(!(await bcrypt.compare(currentPassword,u.passwordHash)))bad(401,'Current password incorrect');
  u.passwordHash=await bcrypt.hash(password,12);await u.save();await Session.deleteMany({userId:u._id});
  res.clearCookie('ads_refresh',{path:'/api/v1/auth'});ok(res,{message:'Password changed. Please sign in again.'});
}));
router.get('/me/export',wrap(async(req,res)=>{
  const id=req.user._id;
  const [doubts,documents,quizzes,threads,posts]=await Promise.all([Doubt.find({student:id}).lean(),Document.find({uploader:id}).select('-storageName').lean(),QuizAttempt.find({student:id}).lean(),ChatThread.find({student:id}).lean(),ForumPost.find({author:id}).lean()]);
  res.set('Content-Disposition','attachment; filename="my-learning-data.json"');
  ok(res,{user:safeUser(req.user),doubts,documents,quizzes,threads,posts});
}));
const {eraseAccount}=require('../services/accountErasure');
router.delete('/me',wrap(async(req,res)=>{
  if(req.user.role==='admin')bad(403,'Transfer administrator ownership before deletion');
  const result=await eraseAccount(req.user._id);
  res.clearCookie('ads_refresh',{path:'/api/v1/auth'});ok(res,result);
}));

module.exports=router;
