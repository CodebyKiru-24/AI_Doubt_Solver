/** Account-erasure inventory. Deletion is repeatable and the user record is deleted LAST.
 * A mid-operation failure must not produce a false success: retry from an active account.
 * Backups and third-party AI provider retention require an operational retention policy.
 */
const fs=require('fs');
const path=require('path');
const config=require('../config/env');
const {
  User,Session,Doubt,Document,DocumentChunk,Quiz,ChatThread,ChatMessage,
  QuizAttempt,ForumPost,ForumReply,ForumLike,Report,Notification,Reward,DocumentStudy,
  TeacherInvite,AiUsage
}=require('../models');
const {forgetChunks}=require('./retrieval');

async function eraseAccount(id){
  const user=await User.findById(id).select('_id role');
  if(!user)throw Error('Account no longer exists');
  if(user.role==='admin')throw Error('Administrator ownership must be transferred first');
  const documents=await Document.find({uploader:id});
  for(const doc of documents){
    const parts=await DocumentChunk.find({documentId:doc._id});
    await forgetChunks(parts); // A failed vector removal must stop a full-delete success response.
    await DocumentChunk.deleteMany({documentId:doc._id});
    if(doc.storageName){
      const folder=path.resolve(config.uploadDir,'documents');
      const file=path.resolve(folder,doc.storageName);
      if(!file.startsWith(folder+path.sep))throw Error('Unsafe stored document path');
      try{await fs.promises.unlink(file);}catch(e){if(e.code!=='ENOENT')throw e;}
    }
    // Remove broken citations from other students' previously generated answers.
    await Doubt.updateMany({documentId:doc._id},{$unset:{documentId:''},$pull:{sources:{documentId:doc._id}}});
    await Doubt.updateMany({'sources.documentId':doc._id},{$pull:{sources:{documentId:doc._id}}});
    await ChatThread.updateMany({documentId:doc._id},{$unset:{documentId:''}});
    await Quiz.updateMany({documentId:doc._id},{$unset:{documentId:''}});
    await DocumentStudy.deleteMany({documentId:doc._id});
    await Document.deleteOne({_id:doc._id});
  }
  const quizzes=await Quiz.find({creator:id}).select('_id');
  await QuizAttempt.deleteMany({quizId:{$in:quizzes.map(q=>q._id)}});
  await Quiz.deleteMany({creator:id});
  const threads=await ChatThread.find({student:id}).select('_id');
  await ChatMessage.deleteMany({threadId:{$in:threads.map(t=>t._id)}});
  await ChatMessage.deleteMany({doubtId:{$in:(await Doubt.find({student:id}).select('_id')).map(d=>d._id)}});
  // Purge owner-specific activity, caches in the browser are cleared separately.
  await Doubt.deleteMany({student:id});
  await QuizAttempt.deleteMany({student:id});
  await DocumentStudy.deleteMany({requester:id});
  await ChatThread.deleteMany({student:id});
  await Session.deleteMany({userId:id});
  await Reward.deleteMany({userId:id});
  await Notification.deleteMany({userId:id});
  await AiUsage.deleteMany({userId:id});

  const userPosts=await ForumPost.find({author:id}).select('_id');
  const postIds=userPosts.map(p=>p._id);
  const affectedLikes=await ForumLike.find({userId:id}).distinct('postId');
  await ForumLike.deleteMany({userId:id});
  for(const postId of affectedLikes){
    const remaining=await ForumLike.countDocuments({postId});
    await ForumPost.updateOne({_id:postId},{$set:{likesCount:remaining}});
  }
  await Report.deleteMany({reporter:id});
  await Report.deleteMany({postId:{$in:postIds}});
  await Notification.deleteMany({link:{$in:postIds.map(x=>`/forum/${x}`)}});
  // Keep shared conversation structure but remove the former author's content and identity.
  await ForumPost.updateMany({author:id},{$set:{title:'Removed user post',content:'This content was removed by its author.'},$unset:{author:''}});
  await ForumReply.updateMany({author:id},{$set:{content:'This reply was removed by its author.'},$unset:{author:''}});
  await TeacherInvite.updateMany({invitedBy:id},{$unset:{invitedBy:''}});
  await User.updateMany({assignedTeacher:id},{$unset:{assignedTeacher:''}});
  await User.updateMany({guardianConsentReviewedBy:id},{$unset:{guardianConsentReviewedBy:''}});
  await User.updateMany({schoolEnrollmentReviewedBy:id},{$unset:{schoolEnrollmentReviewedBy:''}});
  await User.deleteOne({_id:id});
  return {message:'Account and direct records removed. Shared discussion posts anonymized. Backup and third-party retention follow deployment policy.'};
}
module.exports={eraseAccount};
