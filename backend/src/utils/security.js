const crypto = require('crypto');
const { User, Reward, AiUsage } = require('../models');
const { bad } = require('./http');
const config = require('../config/env');
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const token = () => crypto.randomBytes(48).toString('base64url');
const cookieOpts = () => ({ httpOnly: true, secure: config.cookieSecure, sameSite: 'lax', path: '/api/v1/auth', maxAge: 30*24*3600*1000 });
const dayISO = (date = new Date()) => new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
const safeUser = u => {
  const v = u.toObject ? u.toObject() : {...u};
  for (const x of ['passwordHash','resetHash','resetUntil','__v']) delete v[x];
  return v;
};
async function rewardOnce(userId, key, amount) {
  let record;
  try { record=await Reward.create({userId,key,amount}); }
  catch(err){ if(err.code===11000)return false; throw err; }
  try { await User.updateOne({_id:userId},{$inc:{points:amount}}); return true; }
  catch(err){await Reward.deleteOne({_id:record._id}).catch(()=>{}); throw err;}
}
async function recordLearningDay(userId) {
  const today=dayISO();
  const yesterday=dayISO(new Date(Date.now()-24*3600*1000));
  const u=await User.findById(userId).select('lastActiveDay streak');
  if(!u||u.lastActiveDay===today)return;
  const cond={_id:userId,lastActiveDay:{$ne:today}};
  const update=u.lastActiveDay===yesterday
    ? {$set:{lastActiveDay:today},$inc:{streak:1}}
    : {$set:{lastActiveDay:today,streak:1}};
  await User.updateOne(cond,update);
}
async function checkAiQuota(userId) {
  const day = dayISO();
  const u = await AiUsage.findOneAndUpdate({userId,day},{$inc:{count:1}}, {upsert:true,new:true,setDefaultsOnInsert:true});
  if (u.count > config.maxAiDaily) {
    await AiUsage.updateOne({_id:u._id},{$inc:{count:-1}});
    bad(429,`Daily AI question limit reached (${config.maxAiDaily}). Try again tomorrow.`, 'AI_QUOTA');
  }
}
module.exports = {hash,token,cookieOpts,dayISO,safeUser,rewardOnce,recordLearningDay,checkAiQuota};
