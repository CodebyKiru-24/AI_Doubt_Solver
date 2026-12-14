const axios = require('axios');
const FormData = require('form-data');
const fs = require('fs');
const config = require('../config/env');
const {HttpError} = require('../utils/http');
const client = axios.create({baseURL:config.aiUrl,timeout:90000,headers:{'X-Service-Key':config.aiKey},maxBodyLength:25*1024*1024});
async function request(path, payload) {
  try {return (await client.post(path,payload)).data;}
  catch(e){throw new HttpError(502,`AI processing unavailable (${e.response?.data?.code || e.code || 'UPSTREAM_ERROR'})`,'AI_SERVICE');}
}
async function upload(path,filePath,fileName,extra={}) {
  const data = new FormData(); data.append('file',fs.createReadStream(filePath),fileName);
  Object.entries(extra).forEach(([k,v])=>data.append(k,String(v)));
  try {return (await client.post(path,data,{headers:data.getHeaders(),maxContentLength:25*1024*1024,timeout:path==='/api/documents/extract'?210000:90000})).data;}
  catch(e){throw new HttpError(502,`Processing failed (${e.response?.data?.code || e.code || 'UPSTREAM_ERROR'})`,'AI_SERVICE');}
}
module.exports = { request,upload,client };
