const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../src/services/accountErasure.js'),'utf8');
function setup(){
  const operations=[];
  const list=['User','Session','Doubt','Document','DocumentChunk','Quiz','ChatThread','ChatMessage',
    'QuizAttempt','ForumPost','ForumReply','ForumLike','Report','Notification','Reward','DocumentStudy',
    'TeacherInvite','AiUsage'];
  const models={};
  for(const name of list){
    const record=(op,args)=>{operations.push([name,op,args]);return Promise.resolve({});};
    models[name]={
      deleteMany: (...args)=>record('deleteMany',args),
      updateMany: (...args)=>record('updateMany',args),
      deleteOne: (...args)=>record('deleteOne',args),
      find:()=>({select:()=>Promise.resolve([]),distinct:()=>Promise.resolve([]),then:(resolve,reject)=>Promise.resolve([]).then(resolve,reject)}),
      findById:()=>({select:()=>Promise.resolve({_id:'a'.repeat(24),role:'student'})}),
      countDocuments:()=>Promise.resolve(0),
      updateOne:(...args)=>record('updateOne',args)
    };
  }
  const mod={exports:{}};
  vm.runInNewContext(`(function(require,module,exports){${source}\n})`,{},
    {filename:'accountErasure.js'})(name=>{
      if(name==='fs'||name==='path')return require(name);
      if(name==='../config/env')return {uploadDir:'/tmp/unused'};
      if(name==='../models')return models;
      if(name==='./retrieval')return {forgetChunks:async()=>{}};
      throw Error('Unexpected dependency '+name);
    },mod,mod.exports);
  return {...mod.exports,operations};
}
test('account erasure handles audit, likes, invitations, sessions, rewards, usage and post identities',async()=>{
  const {eraseAccount,operations}=setup();
  const result=await eraseAccount('a'.repeat(24));
  for(const entity of ['AiUsage','ForumLike','Report','Session','Reward','QuizAttempt','Doubt','ChatMessage','DocumentStudy']){
    assert.ok(operations.some(([name,op])=>name===entity&&op==='deleteMany'),`Deletion missing ${entity}`);
  }
  for(const entity of ['TeacherInvite','User','ForumPost','ForumReply']){
    assert.ok(operations.some(([name,op])=>name===entity&&op==='updateMany'),`Anonymization missing ${entity}`);
  }
  assert.equal(operations.at(-1)[0],'User');
  assert.equal(operations.at(-1)[1],'deleteOne');
  assert.match(result.message,/Backup and third-party retention/);
});
