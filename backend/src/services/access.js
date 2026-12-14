const {User} = require('../models');
const {bad} = require('../utils/http');
/** Only verified enrollment, independently from the self-reported school choice, grants private-school access. */
function verifiedSchoolMember(user) {
  if (!user?.schoolId || !user?.isActive) return false;
  if (user.role === 'teacher') return user.verifiedTeacher === true;
  if (user.role === 'student') return user.schoolEnrollmentStatus === 'approved' &&
    user.consentStatus === 'approved' && Boolean(user.guardianConfirmedAt);
  return user.role === 'admin';
}
function documentFilter(user) {
  if(user.role==='admin')return {archived:false};
  const access=[{visibility:'public'},{visibility:'private',uploader:user._id}];
  if(verifiedSchoolMember(user))access.push({visibility:'school',schoolId:user.schoolId});
  return {archived:false,$or:access};
}
function canSeeDocument(user,doc) {
  if(!doc||doc.archived)return false;
  if(user.role==='admin'||String(doc.uploader)===String(user._id)||doc.visibility==='public')return true;
  return doc.visibility==='school'&&verifiedSchoolMember(user)&&String(doc.schoolId)===String(user.schoolId);
}
function canManageDocument(user,doc) {
  return !!doc && (user.role==='admin'||(user.role==='teacher'&&verifiedSchoolMember(user)&&String(doc.uploader)===String(user._id)));
}
async function canSeeStudent(requester,studentId){
  const student=await User.findOne({_id:studentId,role:'student'}).select('role assignedTeacher schoolId schoolEnrollmentStatus consentStatus guardianConfirmedAt isActive');
  if(!student)bad(404,'Student not found');
  if(requester.role==='admin'||String(requester._id)===String(studentId))return student;
  if(requester.role==='teacher'&&verifiedSchoolMember(requester)&&verifiedSchoolMember(student)&&
    String(student.schoolId)===String(requester.schoolId)&&String(student.assignedTeacher)===String(requester._id))return student;
  bad(403,'You cannot access this student');
}
module.exports={verifiedSchoolMember,documentFilter,canSeeDocument,canManageDocument,canSeeStudent};
