const jwt = require('jsonwebtoken');
const {User} = require('../models');
const config = require('../config/env');
const {wrap,bad} = require('../utils/http');
const auth = wrap(async (req,res,next) => {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) bad(401,'Sign in required','UNAUTHENTICATED');
  let payload;
  try { payload = jwt.verify(header.slice(7), config.jwtSecret, { algorithms:['HS256'] }); }
  catch { bad(401,'Session expired or invalid','UNAUTHENTICATED'); }
  const user = await User.findOne({_id:payload.sub,isActive:true});
  if (!user) bad(401,'Account unavailable','UNAUTHENTICATED');
  req.user = user;
  next();
});
const roles = (...allowed) => (req,res,next) => allowed.includes(req.user?.role) ? next() : next(new (require('../utils/http').HttpError)(403,'Not permitted'));
const ownsOrTeaches = (user, student) => String(user._id) === String(student._id) || user.role === 'admin' || (user.role === 'teacher' && user.verifiedTeacher && student.assignedTeacher && String(student.assignedTeacher) === String(user._id) && String(student.schoolId) === String(user.schoolId));
const approvedStudent = (req,res,next) => { if(req.user?.role==='student' && req.user.consentStatus !== 'approved') return next(new (require('../utils/http').HttpError)(403,'Guardian consent has not been verified. Contact your school administrator.','CONSENT_REQUIRED')); next(); };
module.exports = { auth, roles, ownsOrTeaches, approvedStudent };
