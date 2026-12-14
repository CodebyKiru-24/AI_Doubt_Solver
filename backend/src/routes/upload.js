const router=require('express').Router();
const multer=require('multer');
const fs=require('fs');
const os=require('os');
const path=require('path');
const crypto=require('crypto');
const {auth,approvedStudent}=require('../middleware/auth');
const {wrap,ok,bad}=require('../utils/http');
const {upload}=require('../services/aiClient');
const IMAGE=['image/jpeg','image/png','image/webp'];
const AUDIO=['audio/webm','audio/ogg','audio/mp4','audio/mpeg','audio/wav','audio/x-wav','audio/aac'];
const file=multer({storage:multer.memoryStorage(),limits:{files:1,fileSize:10*1024*1024}}).single('file');
router.use(auth);
async function proxy(req,res,kind){
  if(!req.file)bad(400,'Choose a file');
  const mime=(req.file.mimetype||'').split(';')[0];
  const isImage=kind==='ocr';
  if(!(isImage?IMAGE:AUDIO).includes(mime))bad(415,`Unsupported ${isImage?'image':'audio'} type`);
  const detected=await (await import('file-type')).fileTypeFromBuffer(req.file.buffer);
  if(!detected || (isImage?!IMAGE.includes(detected.mime):!['audio/ogg','audio/mpeg','audio/mp4','audio/wav','video/webm','audio/webm','video/mp4','audio/aac'].includes(detected.mime)))bad(415,'File contents do not match expected media type');
  const suffix=detected.ext==='webm'?'webm':detected.ext==='mp4'?'m4a':detected.ext||'bin';
  const p=path.join(os.tmpdir(),`ads_${crypto.randomUUID()}.${suffix}`);
  await fs.promises.writeFile(p,req.file.buffer,{mode:0o600});
  try {
    const result=await upload(isImage?'/api/ocr':'/api/stt',p,path.basename(p),{language:String(req.body.language||'en').slice(0,2)});
    ok(res,result);
  }finally{await fs.promises.unlink(p).catch(()=>{});}
}
router.post('/image',approvedStudent,file,wrap((req,res)=>proxy(req,res,'ocr')));
router.post('/audio',approvedStudent,file,wrap((req,res)=>proxy(req,res,'stt')));
module.exports=router;
