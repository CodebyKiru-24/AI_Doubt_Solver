const {Queue} = require('bullmq');
const config = require('../config/env');
const IORedis = require('ioredis');
const connection = new IORedis(config.redis,{ maxRetriesPerRequest:null, enableReadyCheck:true, lazyConnect:true });
connection.on('error',()=>{}); // Each enqueue handles failures visibly; no unhandled connection crash.
const queue = new Queue('education-jobs',{connection,defaultJobOptions:{attempts:3,backoff:{type:'exponential',delay:3000},removeOnComplete:100,removeOnFail:500}});
const enqueue = (name, id) => queue.add(name,{id:String(id)},{jobId:`${name}_${id}`});
module.exports = {queue,connection,enqueue};
