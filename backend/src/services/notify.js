const {Notification} = require('../models');
let io;
function attach(s){io=s;}
async function send(userId,type,title,body,link='',eventKey=null) {
  let n,isNew=true;
  if(eventKey){
    const update=await Notification.updateOne({eventKey},
      {$setOnInsert:{userId,type,title,body,link,eventKey}},{upsert:true});
    isNew=!!update.upsertedCount;
    n=await Notification.findOne({eventKey});
  }else n=await Notification.create({userId,type,title,body,link});
  if(io&&isNew) io.to(`user:${userId}`).emit('notification', {id:n._id,type,title,body,link});
  return n;
}
module.exports = {attach,send};
