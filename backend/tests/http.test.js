const test=require('node:test');
const assert=require('node:assert/strict');
const {paginate,objId,string,HttpError}=require('../src/utils/http');
test('pagination enforces bounds and stable skip',()=>{
  assert.deepEqual(paginate({page:'3',limit:'10'}),{page:3,limit:10,skip:20});
  assert.throws(()=>paginate({limit:'1000'}),HttpError);
  assert.throws(()=>paginate({page:'something'}),HttpError);
});
test('mongo ids require actual 24 hex characters',()=>{
  assert.equal(objId('507f1f77bcf86cd799439011'),true);
  assert.equal(objId('anything[$ne]=1'),false);
  assert.equal(objId(''),false);
});
test('valid text must be a nonempty bounded string',()=>{
  assert.equal(string('What is gravity?',200),true);
  assert.equal(string('   ',200),false);
  assert.equal(string('x'.repeat(201),200),false);
});
