const config=require('./config/env');
const crypto=require('crypto');
const express=require('express');
const http=require('http');
const helmet=require('helmet');
const cors=require('cors');
const compression=require('compression');
const cookieParser=require('cookie-parser');
const rateLimit=require('express-rate-limit');
const mongoose=require('mongoose');
const jwt=require('jsonwebtoken');
const {Server}=require('socket.io');
const {User}=require('./models');
const {HttpError}=require('./utils/http');
const notify=require('./services/notify');
const app=express();
app.disable('x-powered-by');
app.set('trust proxy',process.env.TRUST_PROXY==='true'?1:false);
app.use((req,res,next)=>{req.requestId=crypto.randomUUID();res.setHeader('X-Request-ID',req.requestId);next();});
app.use(helmet());
app.use(cors({origin(origin,callback){if(!origin||config.origins.includes(origin))return callback(null,true);return callback(new HttpError(403,'Origin not allowed','CORS'));},credentials:true}));
app.use(compression());
app.use(cookieParser());
app.use(express.json({limit:'256kb'}));
app.use(rateLimit({windowMs:15*60000,limit:300,standardHeaders:'draft-7',legacyHeaders:false}));
app.get('/health',(req,res)=>res.json({status:'ok',service:'api'}));
app.get('/ready',async(req,res)=>res.status(mongoose.connection.readyState===1?200:503).json({database:mongoose.connection.readyState===1?'connected':'unavailable'}));
const api=express.Router();
api.use('/auth',rateLimit({windowMs:15*60000,limit:60,standardHeaders:'draft-7',legacyHeaders:false}),require('./routes/auth'));
api.use('/users',require('./routes/users'));
api.use('/admin',require('./routes/admin'));
api.use('/dashboard',require('./routes/dashboard'));
api.use('/doubts',require('./routes/doubts'));
api.use('/documents',require('./routes/documents'));
api.use('/quizzes',require('./routes/quiz'));
api.use('/forum',require('./routes/forum'));
api.use('/notifications',require('./routes/notifications'));
api.use('/upload',rateLimit({windowMs:15*60000,limit:50}),require('./routes/upload'));
app.use('/api/v1',api);
app.use((req,res,next)=>next(new HttpError(404,'Endpoint not found','NOT_FOUND')));
app.use((err,req,res,next)=>{
  const status=err.status|| (err.code==='LIMIT_FILE_SIZE'?413:err.name==='ValidationError'||err.name==='CastError'?400:500);
  if(status>=500)console.error(`[${req.requestId}]`,err.stack||err.message);
  res.status(status).json({success:false,message:status>=500?'Internal service error':err.message,code:err.code||'ERROR',requestId:req.requestId});
});
const server=http.createServer(app);
const io=new Server(server,{cors:{origin:config.origins,credentials:true},path:'/socket.io'});
io.use(async(socket,next)=>{
  try {
    const raw=socket.handshake.auth?.token;
    if(typeof raw!=='string')throw Error('Missing access token');
    const payload=jwt.verify(raw,config.jwtSecret,{algorithms:['HS256']});
    const user=await User.findOne({_id:payload.sub,isActive:true});if(!user)throw Error('User unavailable');
    socket.data.userId=String(user._id);next();
  }catch(e){next(new Error('Unauthenticated'));}
});
io.on('connection',socket=>{socket.join(`user:${socket.data.userId}`);});
notify.attach(io);
async function start(){
  await mongoose.connect(config.mongo,{serverSelectionTimeoutMS:20000});
  server.listen(config.port,'0.0.0.0',()=>console.log(`API ready on ${config.port}`));
}
if(require.main===module)start().catch(err=>{console.error('API startup failed:',err.message);process.exit(1)});
module.exports={app,start};
