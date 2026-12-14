const router=require('express').Router();
const {Notification}=require('../models');
const {auth}=require('../middleware/auth');
const {wrap,ok,paginate,objId,bad}=require('../utils/http');
router.use(auth);
router.get('/',wrap(async(req,res)=>{
  const {page,limit,skip}=paginate(req.query);
  const [items,unread]=await Promise.all([Notification.find({userId:req.user._id}).sort({createdAt:-1}).skip(skip).limit(limit).lean(),Notification.countDocuments({userId:req.user._id,read:false})]);
  ok(res,{items,unread,page});
}));
router.patch('/read-all',wrap(async(req,res)=>{await Notification.updateMany({userId:req.user._id,read:false},{$set:{read:true}});ok(res,{message:'All notifications read'});}));
router.patch('/:id/read',wrap(async(req,res)=>{
  if(!objId(req.params.id))bad(400,'Invalid id');
  const n=await Notification.findOneAndUpdate({_id:req.params.id,userId:req.user._id},{$set:{read:true}},{new:true});if(!n)bad(404,'Notification not found');ok(res,n);
}));
module.exports=router;
