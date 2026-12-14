const nodemailer = require('nodemailer');
const {HttpError} = require('../utils/http');
const config = require('../config/env');
function available(){return !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);}
async function send(to,subject,text){
  if(!available()) throw new HttpError(503,'Email service is not configured','MAIL_UNAVAILABLE');
  const transporter=nodemailer.createTransport({host:process.env.SMTP_HOST,port:Number(process.env.SMTP_PORT||587),secure:Number(process.env.SMTP_PORT)===465,auth:{user:process.env.SMTP_USER,pass:process.env.SMTP_PASS}});
  await transporter.sendMail({from:config.mailFrom,to,subject,text});
}
module.exports = {send,available};
