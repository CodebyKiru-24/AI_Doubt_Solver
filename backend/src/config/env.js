require('dotenv').config();
const crypto = require('crypto');
const dev = process.env.NODE_ENV !== 'production';
const mandatory = (key) => {
  const value = process.env[key];
  if (!value || ['dev_key', 'secret', 'changeme', 'your-secret'].includes(value.toLowerCase()) || /^(REPLACE|GENERATE|YOUR_)/i.test(value)) {
    throw new Error(`Missing or insecure required environment variable: ${key}`);
  }
  return value;
};
const config = {
  dev,
  port: Number(process.env.PORT || 5000),
  mongo: mandatory('MONGODB_URI'),
  jwtSecret: mandatory('JWT_SECRET'),
  aiUrl: process.env.AI_SERVICE_URL || 'http://ai-service:8000',
  aiKey: mandatory('AI_SERVICE_KEY'),
  redis: process.env.REDIS_URL || 'redis://redis:6379',
  publicUrl: process.env.FRONTEND_URL || 'http://localhost:8080',
  origins: (process.env.ALLOWED_ORIGINS || 'http://localhost:5173,http://localhost:8080').split(',').map(s => s.trim()),
  uploadDir: process.env.UPLOAD_DIR || '/app/uploads',
  mailFrom: process.env.SMTP_FROM || 'AI_Doubt_Solver <noreply@example.invalid>',
  maxAiDaily: Math.max(1, Number(process.env.AI_DAILY_LIMIT || 20)),
  cookieSecure: process.env.COOKIE_SECURE === 'true' || (!dev && process.env.COOKIE_SECURE !== 'false'),
  qdrantUrl: process.env.QDRANT_URL || '',
  embeddingsEnabled: process.env.EMBEDDINGS_ENABLED === 'true',
  localInvites: process.env.LOCAL_INVITE_LINKS === 'true' && /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\/?$/.test(process.env.FRONTEND_URL || 'http://localhost:8080'),
  secretFingerprint: crypto.createHash('sha256').update(mandatory('AI_SERVICE_KEY')).digest('hex').slice(0, 6)
};
if (config.jwtSecret.length < 32 || config.aiKey.length < 32) throw new Error('JWT_SECRET and AI_SERVICE_KEY must each be at least 32 characters');
module.exports = config;
