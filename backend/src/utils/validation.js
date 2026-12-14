const {ZodError} = require('zod');
const {HttpError} = require('./http');
const body = schema => (req,res,next) => {
  try { req.body = schema.parse(req.body); next(); }
  catch(e) {
    if(e instanceof ZodError) next(new HttpError(400, e.issues.map(x=>`${x.path.join('.')||'field'}: ${x.message}`).join('; '),'VALIDATION'));
    else next(e);
  }
};
module.exports = body;
