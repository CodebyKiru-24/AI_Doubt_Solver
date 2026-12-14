const mongoose = require('mongoose');
const { Schema, model } = mongoose;
const objectId = () => ({ type: Schema.Types.ObjectId });
const ref = (name, required = false) => ({ type: Schema.Types.ObjectId, ref: name, required });
const opts = { timestamps: true, versionKey: false };
const LANGS = ['en','ta','hi','te','ml'];
const SUBJECTS = ['Mathematics','Science','English','Social Science','General Knowledge','Computer Science'];

const user = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  email: { type: String, required: true, trim: true, lowercase: true, unique: true },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ['student','teacher','admin'], default: 'student' },
  schoolId: ref('School'), schoolEnrollmentStatus: { type: String, enum: ['pending','approved','rejected'], default: 'pending' }, schoolEnrollmentReviewedAt: Date, schoolEnrollmentReviewedBy: ref('User'), grade: { type: Number, min: 1, max: 12 },
  district: { type: String, maxlength: 80 }, state: { type: String, default: 'Tamil Nadu' },
  preferredLanguage: { type: String, enum: LANGS, default: 'en' },
  subjects: [{ type: String, enum: SUBJECTS }],
  assignedTeacher: ref('User'), verifiedTeacher: { type: Boolean, default: false },
  isActive: { type: Boolean, default: true },
  consentStatus: { type: String, enum: ['pending','approved','not_required'], default: 'pending' },
  guardianEmail: {type:String,lowercase:true,trim:true,select:false},
  guardianTokenHash: {type:String,select:false},
  guardianTokenExpires: {type:Date,select:false},
  guardianConfirmedAt: Date, guardianConsentReviewedAt: Date, guardianConsentReviewedBy: ref('User'),
  bio: { type: String, maxlength: 300, default: '' },
  points: { type: Number, default: 0 }, streak: { type: Number, default: 0 },
  lastActiveDay: String, badges: [{ name: String, earnedAt: Date }],
  resetHash: { type: String, select: false }, resetUntil: { type: Date, select: false },
  verifiedEmail: { type: Boolean, default: false }
}, opts);
user.index({ schoolId: 1, role: 1, grade: 1 });

const school = new Schema({
  name: { type: String, required: true, trim: true },
  code: { type: String, required: true, unique: true, uppercase: true, trim: true },
  district: String, state: { type: String, default: 'Tamil Nadu' },
  board: { type: String, default: 'Tamil Nadu State Board' },
  active: { type: Boolean, default: true }
}, opts);

const session = new Schema({
  userId: { ...ref('User', true), index: true },
  tokenHash: { type: String, required: true, unique: true, select: false },
  expiresAt: { type: Date, required: true }, lastUsedAt: Date,
  userAgent: { type: String, maxlength: 250 }, kind: { type: String, enum: ['refresh','verify'], default: 'refresh' }
}, opts);
session.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const doubt = new Schema({
  student: { ...ref('User', true), index: true }, schoolId: ref('School'),
  threadId: ref('ChatThread'), documentId: ref('Document'),
  question: { type: String, required: true, minlength: 2, maxlength: 5000 },
  inputType: { type: String, enum: ['text','image','voice'], default: 'text' },
  originalText: String, subject: { type: String, enum: SUBJECTS, required: true },
  grade: { type: Number, min: 1, max: 12, required: true },
  requestedLanguage: { type: String, enum: LANGS, default: 'en' },
  deliveredLanguage: { type: String, enum: LANGS, default: 'en' },
  answer: String, topic: String, difficulty: String,
  sources: [{ documentId: ref('Document'), page: Number, chunkId: String, title: String, section: String }],
  model: String, promptVersion: String, usage: Schema.Types.Mixed,
  status: { type: String, enum: ['queued','processing','answered','failed'], default: 'queued' },
  errorCode: String, isBookmarked: { type: Boolean, default: false },
  rating: { type: Number, min: 1, max: 5 }, feedback: { type: String, maxlength: 400 },
  idempotencyKey: { type: String, maxlength: 100 },
  finishedAt: Date, finalizedAt: Date, groundingStatus: {type:String,enum:['general','cited','insufficient_evidence']}, languageStatus: String
}, opts);
doubt.index({ student: 1, createdAt: -1 });
doubt.index({ student: 1, idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } });

const chatThread = new Schema({ student: { ...ref('User', true), index: true }, title: { type: String, maxlength: 160 }, subject: String, documentId: ref('Document') }, opts);
const chatMessage = new Schema({ threadId: { ...ref('ChatThread', true), index: true }, role: { type: String, enum: ['user','assistant'], required: true }, text: { type: String, required: true }, doubtId: ref('Doubt') }, opts);
chatMessage.index({ threadId: 1, createdAt: 1 });
chatMessage.index({ doubtId: 1, role: 1 }, {unique:true,partialFilterExpression:{doubtId:{$type:'objectId'}}});

const document = new Schema({
  uploader: { ...ref('User', true), index: true }, schoolId: ref('School'),
  title: { type: String, required: true, maxlength: 150 }, description: { type: String, maxlength: 2000, default: '' },
  originalName: String, storageName: String, mimeType: String, bytes: Number, sha256: String,
  subject: { type: String, enum: SUBJECTS, required: true }, grade: { type: Number, min: 1, max: 12 },
  board: String, unit: String, chapter: String, tags: [String],
  language: { type: String, enum: LANGS, default: 'en' },
  visibility: { type: String, enum: ['public','school','private'], default: 'school' },
  status: { type: String, enum: ['queued','processing','ready','failed'], default: 'queued' },
  pageCount: { type: Number, default: 0 }, indexedPages: { type: Number, default: 0 }, chunkCount: { type: Number, default: 0 },
  errorCode: String, indexingWarning: String, archived: { type: Boolean, default: false }, indexedAt: Date
}, opts);
document.index({ schoolId: 1, grade: 1, subject: 1, archived: 1 });
document.index({ title: 'text', description: 'text', tags: 'text', chapter: 'text' });
const chunk = new Schema({
  documentId: { ...ref('Document', true), index: true }, page: { type: Number, min: 1 },
  chunkIndex: Number, section: String, text: { type: String, required: true }, embeddingId: String
}, opts);
chunk.index({ text: 'text' });

const documentStudy=new Schema({
  documentId:{...ref('Document',true),index:true},
  requester:{...ref('User',true),index:true},
  action:{type:String,enum:['summary','definitions','questions','flashcards'],required:true},
  language:{type:String,enum:LANGS,default:'en'},
  grade:{type:Number,min:1,max:12,default:9},
  status:{type:String,enum:['queued','processing','ready','failed'],default:'queued'},
  text:{type:String,default:''},
  model:String,
  coverage:{processedChunks:Number,totalChunks:Number,totalPages:Number,strategy:String},
  errorCode:String,finishedAt:Date
},opts);

const quiz = new Schema({ creator: { ...ref('User', true) }, subject: { type: String, enum: SUBJECTS }, topic: String, grade: Number, documentId: ref('Document'),
  questions: [{ question: String, options: [String], correctIndex: Number, explanation: String }]
}, opts);
const attempt = new Schema({ student: { ...ref('User', true), index: true }, quizId: { ...ref('Quiz', true), required: true }, selections: [Number], score: {type:Number,min:0,required:true}, total: {type:Number,min:1,required:true}, percentage: {type:Number,min:0,max:100,required:true} }, opts);
attempt.index({ student: 1, createdAt: -1 });
attempt.index({ student: 1, quizId: 1 }, { unique: true });

const post = new Schema({ author: { ...ref('User', true) }, schoolId: ref('School'), title: { type: String, required: true, maxlength: 180 }, content: { type: String, required: true, maxlength: 3000 }, subject: { type: String, enum: SUBJECTS, required: true }, tags: [String], pinned: { type: Boolean, default: false }, resolved: { type: Boolean, default: false }, likesCount: { type: Number, default: 0 }, repliesCount: { type: Number, default: 0 } }, opts);
post.index({ createdAt: -1, subject: 1 });
const reply = new Schema({ postId: { ...ref('ForumPost', true), index: true }, author: { ...ref('User', true) }, content: { type: String, required: true, maxlength: 2000 }, accepted: { type: Boolean, default: false }, teacherAnswer: { type: Boolean, default: false } }, opts);
const like = new Schema({ postId: ref('ForumPost', true), userId: ref('User', true) }, opts);
like.index({ postId: 1, userId: 1 }, { unique: true });
const notification = new Schema({ userId: { ...ref('User', true), index: true }, type: String, title: String, body: String, link: String, eventKey: {type:String,unique:true,sparse:true}, read: { type: Boolean, default: false } }, opts);
notification.index({ userId: 1, createdAt: -1 });
const reward = new Schema({ userId: ref('User', true), key: { type: String, unique: true }, amount: Number }, opts);
const invite = new Schema({ email: { type: String, required: true, lowercase: true }, tokenHash: { type: String, required: true, unique: true }, schoolId: ref('School', true), subjects: [String], expiresAt: Date, usedAt: Date, invitedBy: ref('User') }, opts);
const report = new Schema({ postId: ref('ForumPost', true), reporter: ref('User', true), reason: { type: String, maxlength: 500 }, status: { type: String, enum: ['open','reviewed','dismissed'], default: 'open' } }, opts);
const aiUsage = new Schema({ userId: ref('User', true), day: { type: String, required: true }, count: { type: Number, default: 0 } }, opts);
aiUsage.index({ userId: 1, day: 1 }, { unique: true });

module.exports = {
  User: model('User', user), School: model('School', school), Session: model('Session', session),
  Doubt: model('Doubt', doubt), ChatThread: model('ChatThread', chatThread), ChatMessage: model('ChatMessage', chatMessage),
  Document: model('Document', document), DocumentChunk: model('DocumentChunk', chunk), DocumentStudy: model('DocumentStudy', documentStudy),
  Quiz: model('Quiz', quiz), QuizAttempt: model('QuizAttempt', attempt),
  ForumPost: model('ForumPost', post), ForumReply: model('ForumReply', reply), ForumLike: model('ForumLike', like),
  Notification: model('Notification', notification), Reward: model('Reward', reward),
  TeacherInvite: model('TeacherInvite', invite), Report: model('Report', report), AiUsage: model('AiUsage', aiUsage),
  LANGS, SUBJECTS
};
