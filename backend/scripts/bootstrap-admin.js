require('../src/config/env');
const bcrypt=require('bcryptjs');
const mongoose=require('mongoose');
const {User}=require('../src/models');
const config=require('../src/config/env');
(async()=>{
  const email=process.env.ADMIN_EMAIL?.trim()?.toLowerCase();
  const password=process.env.ADMIN_PASSWORD;
  if(!email||!/^\S+@\S+\.\S+$/.test(email)||!password||password.length<12)throw Error('Provide ADMIN_EMAIL and ADMIN_PASSWORD of at least 12 characters');
  await mongoose.connect(config.mongo);
  if(await User.exists({email}))throw Error('Admin email already exists. Refusing to change its role.');
  const u=await User.create({name:'Platform Administrator',email,passwordHash:await bcrypt.hash(password,12),role:'admin',isActive:true,consentStatus:'not_required',verifiedEmail:true});
  console.log('Admin created:',u.email);
  await mongoose.disconnect();
})().catch(e=>{console.error(e.message);process.exit(1)});
