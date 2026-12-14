const router=require('express').Router();
const {User,Doubt,QuizAttempt,Document,ForumPost,School}=require('../models');
const {auth,roles}=require('../middleware/auth');
const {wrap,ok,bad,objId}=require('../utils/http');
const {canSeeStudent,verifiedSchoolMember}=require('../services/access');
router.use(auth);
router.get('/student',roles('student'),wrap(async(req,res)=>{
  const userId=req.user._id;
  const [total,answered,bookmarks,quizzes,correctAggregate,recent,subjects,docs]=await Promise.all([
    Doubt.countDocuments({student:userId}),Doubt.countDocuments({student:userId,status:'answered'}),Doubt.countDocuments({student:userId,isBookmarked:true}),
    QuizAttempt.countDocuments({student:userId}),QuizAttempt.aggregate([{$match:{student:userId}},{$group:{_id:null,avg:{$avg:'$percentage'}}}]),
    Doubt.find({student:userId}).sort({createdAt:-1}).limit(5).select('question subject status createdAt').lean(),
    Doubt.aggregate([{$match:{student:userId}},{$group:{_id:'$subject',count:{$sum:1},avgRating:{$avg:'$rating'}}},{$sort:{count:-1}}]),
    Document.countDocuments({uploader:userId,archived:false})
  ]);
  ok(res,{totalDoubts:total,answered,bookmarks,quizzes,averageScore:Math.round(correctAggregate[0]?.avg||0),points:req.user.points,streak:req.user.streak,documentsUploaded:docs,recentDoubts:recent,subjects});
}));
router.get('/teacher',roles('teacher','admin'),wrap(async(req,res)=>{
  if(req.user.role==='teacher'&&!req.user.verifiedTeacher)bad(403,'Teacher not verified');
  const students=await User.find(req.user.role==='admin'?{role:'student'}:{role:'student',assignedTeacher:req.user._id,schoolId:req.user.schoolId,schoolEnrollmentStatus:'approved',consentStatus:'approved'}).select('_id');
  const ids=students.map(s=>s._id);
  const base={student:{$in:ids}};
  const [totalDoubts,answered,weakTopics,latest,avg]=await Promise.all([
    Doubt.countDocuments(base),Doubt.countDocuments({...base,status:'answered'}),
    Doubt.aggregate([{$match:{...base,rating:{$in:[1,2]}}},{$group:{_id:{subject:'$subject',topic:'$topic'},count:{$sum:1}}},{$sort:{count:-1}},{$limit:8}]),
    Doubt.find(base).sort({createdAt:-1}).limit(8).select('student question subject status createdAt').populate('student','name').lean(),
    QuizAttempt.aggregate([{$match:{student:{$in:ids}}},{$group:{_id:null,avg:{$avg:'$percentage'}}}])
  ]);
  ok(res,{studentCount:ids.length,totalDoubts,answered,weakTopics,latestDoubts:latest,averageQuizScore:Math.round(avg[0]?.avg||0)});
}));
router.get('/teacher/students',roles('teacher','admin'),wrap(async(req,res)=>{
  const filter=req.user.role==='admin'?{role:'student'}:{role:'student',assignedTeacher:req.user._id,schoolId:req.user.schoolId,schoolEnrollmentStatus:'approved',consentStatus:'approved'};
  const users=await User.find(filter).sort({name:1}).limit(100).select('name grade points streak preferredLanguage schoolId').lean();ok(res,{items:users});
}));
router.get('/teacher/students/:id',roles('teacher','admin'),wrap(async(req,res)=>{
  if(!objId(req.params.id))bad(400,'Invalid student id');
  const student=await canSeeStudent(req.user,req.params.id);
  const [doubts,quizzes,recent]=await Promise.all([Doubt.countDocuments({student:student._id}),QuizAttempt.countDocuments({student:student._id}),Doubt.find({student:student._id}).sort({createdAt:-1}).limit(12).select('question subject status rating').lean()]);
  ok(res,{student:{id:student._id},doubts,quizzes,recent});
}));
router.get('/admin',roles('admin'),wrap(async(req,res)=>{
  const [students,teachers,schools,doubts,docs,forums]=await Promise.all([
    User.countDocuments({role:'student'}),User.countDocuments({role:'teacher'}),School.countDocuments(),Doubt.countDocuments(),Document.countDocuments({archived:false}),ForumPost.countDocuments()
  ]);
  ok(res,{students,teachers,schools,doubts,documents:docs,forumPosts:forums});
}));
module.exports=router;
