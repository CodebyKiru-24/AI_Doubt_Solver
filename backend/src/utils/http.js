class HttpError extends Error {
  constructor(status, message, code = 'REQUEST_ERROR') { super(message); this.status = status; this.code = code; }
}
const wrap = fn => (req,res,next) => Promise.resolve(fn(req,res,next)).catch(next);
const ok = (res, data, status = 200) => res.status(status).json({ success: true, data });
const bad = (status, message, code) => { throw new HttpError(status, message, code); };
const paginate = (query) => {
  const p = Number(query.page || 1), l = Number(query.limit || 12);
  if (!Number.isInteger(p) || p < 1 || !Number.isInteger(l) || l < 1 || l > 50) bad(400,'Invalid pagination');
  return { page: p, limit: l, skip: (p-1)*l };
};
const objId = v => /^[a-f0-9]{24}$/i.test(String(v || ''));
const string = (v, max = 300) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
module.exports = { HttpError, wrap, ok, bad, paginate, objId, string };
