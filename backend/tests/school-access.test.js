const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

// Inject only database stubs; exercise the real access-control source without
// relying on a running MongoDB service.
const code=fs.readFileSync(path.join(__dirname,'../src/services/access.js'),'utf8');
let lookup;
let selected='';
const User={findOne: query=>({select(fields){lookup=query;selected=fields;return Promise.resolve(User.result);}})};
const missing=(code,message)=>{const e=new Error(message);e.status=code;throw e;};
const moduleStub={exports:{}};
vm.runInNewContext(`(function(require,module,exports){${code}\n})`,{}, {filename:'access.js'})(name=>{
  if(name==='../models')return {User};
  if(name==='../utils/http')return {bad:missing};
  throw new Error('Unexpected dependency '+name);
},moduleStub,moduleStub.exports);
const {verifiedSchoolMember,canSeeDocument,documentFilter,canSeeStudent}=moduleStub.exports;
const A='a'.repeat(24),B='b'.repeat(24),studentId='c'.repeat(24),teacherId='d'.repeat(24);
const student={_id:studentId,isActive:true,role:'student',schoolId:A,
  schoolEnrollmentStatus:'pending',consentStatus:'approved',guardianConfirmedAt:new Date()};
const teacher={_id:teacherId,isActive:true,role:'teacher',schoolId:A,verifiedTeacher:true};
const schoolDoc={visibility:'school',schoolId:A,archived:false,uploader:teacherId};

test('a registrant cannot acquire school-only access by choosing a schoolId',()=>{
  assert.equal(verifiedSchoolMember(student),false);
  assert.equal(canSeeDocument(student,schoolDoc),false);
  assert.equal(JSON.stringify(documentFilter(student)).includes('schoolId'),false);
});
test('approved enrollment without guardian approval still cannot enter school',()=>{
  assert.equal(verifiedSchoolMember({...student,schoolEnrollmentStatus:'approved',consentStatus:'pending'}),false);
  assert.equal(verifiedSchoolMember({...student,schoolEnrollmentStatus:'approved',guardianConfirmedAt:null}),false);
  assert.equal(verifiedSchoolMember({...student,schoolEnrollmentStatus:'approved',isActive:false}),false);
});
test('verified member accesses own school but not another school',()=>{
  const authorized={...student,schoolEnrollmentStatus:'approved'};
  assert.equal(verifiedSchoolMember(authorized),true);
  assert.equal(canSeeDocument(authorized,schoolDoc),true);
  assert.equal(canSeeDocument(authorized,{...schoolDoc,schoolId:B}),false);
  assert.equal(canSeeDocument(authorized,{...schoolDoc,archived:true}),false);
});
test('unverified teachers cannot view school-only materials',()=>{
  assert.equal(verifiedSchoolMember({...teacher,verifiedTeacher:false}),false);
  assert.equal(canSeeDocument({...teacher,verifiedTeacher:false},{...schoolDoc,uploader:B}),false);
});
test('teacher can view only assigned enrolled students and model query selects role',async()=>{
  User.result={...student,role:'student',schoolEnrollmentStatus:'approved',assignedTeacher:teacherId};
  await canSeeStudent(teacher,studentId);
  assert.equal(selected.includes('role'),true);
  assert.equal(lookup.role,'student');
  User.result={...User.result,assignedTeacher:B};
  await assert.rejects(()=>canSeeStudent(teacher,studentId),e=>e.status===403);
  User.result={...User.result,assignedTeacher:teacherId,schoolId:B};
  await assert.rejects(()=>canSeeStudent(teacher,studentId),e=>e.status===403);
});
