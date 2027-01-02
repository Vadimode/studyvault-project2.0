import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import path from 'node:path';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { db } from './db.js';
import {
  buildStructureTree,
  findCurriculumForGroup,
  getAllGroups,
  getCurrentSemester,
  getGroupById,
  normalizeName,
  scoreGroupMatch
} from './academic.js';
import {
  ALLOWED_EXTENSIONS,
  MAX_WEB_FILE_BYTES,
  MAX_UPLOADS_BYTES,
  getUploadsUsage,
  isPathInsideDir,
  sanitizeOriginalName,
  validateFileSignature
} from './files.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const app = express();
const PORT = Number(process.env.PORT || 3000);
const secret = process.env.JWT_SECRET;
if (!secret || secret.length < 32) throw new Error('Укажите JWT_SECRET длиной не менее 32 символов в .env');
if (process.env.NODE_ENV === 'production' && secret.length < 48) {
  throw new Error('В production используйте JWT_SECRET длиной не менее 48 символов');
}
if (process.env.NODE_ENV !== 'production' && secret.length < 48) {
  console.warn('⚠️ JWT_SECRET короче 48 символов — для продакшена сгенерируйте ключ длиной 64+ символа');
}

app.disable('x-powered-by');
app.set('trust proxy', 1);
const isHttpsPublic = String(process.env.PUBLIC_URL || '').startsWith('https://');
app.use(helmet({
  hsts: isHttpsPublic ? undefined : false,
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      scriptSrcAttr: ["'none'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:'],
      connectSrc: ["'self'"],
      frameSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
      upgradeInsecureRequests: isHttpsPublic ? [] : null
    }
  }
}));
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

// Счётчик HTTP-запросов для Prometheus (/api/metrics)
const httpRequestsTotal = new Map();
app.use((req, res, next) => {
  res.on('finish', () => {
    if (req.path === '/api/metrics') return;
    const statusClass = `${Math.floor(res.statusCode / 100)}xx`;
    const key = `${req.method}|${statusClass}`;
    httpRequestsTotal.set(key, (httpRequestsTotal.get(key) || 0) + 1);
  });
  next();
});

// Защита от CSRF: для изменяющих запросов проверяем Origin / Referer
const publicOrigin = (() => {
  try { return process.env.PUBLIC_URL ? new URL(process.env.PUBLIC_URL).origin : null; }
  catch { return null; }
})();
app.use('/api', (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const host = req.get('host');
  const origin = req.get('origin');
  const referer = req.get('referer');
  const isAllowed = raw => {
    try {
      const u = new URL(raw);
      return u.host === host || (publicOrigin && u.origin === publicOrigin);
    } catch { return false; }
  };
  if (origin && !isAllowed(origin)) return res.status(403).json({ error: 'Запрос отклонён (недопустимый Origin)' });
  if (!origin && referer && !isAllowed(referer)) return res.status(403).json({ error: 'Запрос отклонён (недопустимый Referer)' });
  next();
});

app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false }));
app.use('/api', rateLimit({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: true, legacyHeaders: false }));
const uploadLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 15, standardHeaders: true, legacyHeaders: false, message: { error: 'Слишком много загрузок, попробуйте через 15 минут' } });

const uploadDir = path.resolve(root, 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });
const storage = multer.diskStorage({
 destination: (_req, _file, cb) => cb(null, uploadDir),
 filename: (_req, file, cb) => cb(null, `${Date.now()}-${randomUUID()}${path.extname(file.originalname).toLowerCase()}`)
});
const allowed = ALLOWED_EXTENSIONS;
const upload = multer({
 storage,
 defParamCharset: 'utf8',
 limits: { fileSize: MAX_WEB_FILE_BYTES },
 fileFilter: (_req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase();
  cb(allowed.has(ext) ? null : new Error('Недопустимый формат файла'), allowed.has(ext));
 }
});

function maskEmail(email) {
 const str = String(email || '');
 const at = str.indexOf('@');
 if (at <= 0) return 'Студент';
 const local = str.slice(0, at);
 const domain = str.slice(at + 1);
 return `${local[0]}***@${domain}`;
}

function issueToken(user) { return jwt.sign({ sub: user.id, role: user.role, email: user.email }, secret, { algorithm: 'HS256', expiresIn: '7d' }); }
function serializeUser(user) {
 const group = user.group_id ? getGroupById(user.group_id) : null;
 return {
  id: user.id,
  email: user.email,
  role: user.role,
  group_id: user.group_id ?? null,
  telegram_id: user.telegram_id ?? null,
  telegram_linked: Boolean(user.telegram_id),
  group
 };
}
function auth(req, res, next) {
 const token = req.cookies.sv_session || (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
 if (!token) return res.status(401).json({ error: 'Требуется вход' });
 try {
  const payload = jwt.verify(token, secret, { algorithms: ['HS256'] });
  const user = db.prepare('SELECT id,email,role,is_banned,group_id,telegram_id FROM users WHERE id=?').get(payload.sub);
  if (!user || user.is_banned) return res.status(401).json({ error: 'Аккаунт недоступен' });
  req.user = user; next();
 } catch { return res.status(401).json({ error: 'Сессия истекла. Войдите снова.' }); }
}
function optionalUser(req) {
 const token = req.cookies.sv_session || (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
 if (!token) return null;
 try {
  const payload = jwt.verify(token, secret, { algorithms: ['HS256'] });
  const user = db.prepare('SELECT id,email,role,is_banned,group_id,telegram_id FROM users WHERE id=?').get(payload.sub);
  return user && !user.is_banned ? user : null;
 } catch { return null; }
}
function staff(req,res,next){ if(!['admin','moderator'].includes(req.user.role)) return res.status(403).json({error:'Недостаточно прав'}); next(); }
function admin(req,res,next){ if(req.user.role !== 'admin') return res.status(403).json({error:'Только для администратора'}); next(); }
function audit(actor, action, details=''){ db.prepare('INSERT INTO audit_log(actor,action,details) VALUES(?,?,?)').run(actor,action,details); }

app.post('/api/auth/register', (req,res) => {
 const email = String(req.body.email || '').trim().toLowerCase();
 const password = String(req.body.password || '');
 const pdnConsent = req.body.pdn_consent === true || req.body.pdn_consent === 'true';
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8) return res.status(400).json({error:'Укажите корректную почту и пароль от 8 символов'});
 if(!pdnConsent) return res.status(400).json({error:'Необходимо дать отдельное согласие на обработку персональных данных'});
 try {
  const result = db.prepare('INSERT INTO users(email,password_hash,pdn_consent_at) VALUES(?,?,CURRENT_TIMESTAMP)').run(email,bcrypt.hashSync(password,12));
  const user = {id:Number(result.lastInsertRowid),email,role:'user'};
  res.cookie('sv_session',issueToken(user),{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',maxAge:7*86400000});
  audit(email,'register','pdn_consent_accepted'); res.status(201).json({user});
 } catch { res.status(409).json({error:'Пользователь с такой почтой уже существует'}); }
});
app.post('/api/auth/login',(req,res)=>{
 const email=String(req.body.email||'').trim().toLowerCase(); const password=String(req.body.password||'');
 const user=db.prepare('SELECT * FROM users WHERE email=?').get(email);
 if(!user || !bcrypt.compareSync(password,user.password_hash) || user.is_banned) return res.status(401).json({error:'Неверная почта или пароль'});
 res.cookie('sv_session',issueToken(user),{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',maxAge:7*86400000});
 audit(email,'login'); res.json({user:serializeUser(user)});
});
app.post('/api/auth/logout',(_req,res)=>res.clearCookie('sv_session').json({ok:true}));
app.get('/api/auth/me',auth,(req,res)=>res.json({user:serializeUser(req.user)}));
app.patch('/api/auth/me',auth,(req,res)=>{
 const hasGroup = Object.prototype.hasOwnProperty.call(req.body || {}, 'group_id');
 if (!hasGroup) return res.status(400).json({ error: 'Укажите group_id' });
 const rawGroup = req.body.group_id;
 if (rawGroup === null || rawGroup === '') {
  db.prepare('UPDATE users SET group_id = NULL WHERE id = ?').run(req.user.id);
  audit(req.user.email, 'profile_group_cleared');
  const updated = db.prepare('SELECT id,email,role,is_banned,group_id,telegram_id FROM users WHERE id=?').get(req.user.id);
  return res.json({ user: serializeUser(updated) });
 }
 const group = getGroupById(rawGroup);
 if (!group) return res.status(404).json({ error: 'Группа не найдена' });
 db.prepare('UPDATE users SET group_id = ? WHERE id = ?').run(group.id, req.user.id);
 audit(req.user.email, 'profile_group_updated', group.raw_code);
 const updated = db.prepare('SELECT id,email,role,is_banned,group_id,telegram_id FROM users WHERE id=?').get(req.user.id);
 return res.json({ user: serializeUser(updated) });
});

// ---------- Привязка Telegram к аккаунту сайта (одноразовый код) ----------
const botUsername = String(process.env.TELEGRAM_BOT_USERNAME || 'TheStudyVault_Bot').replace(/^@/, '');

function hashResetToken(token) {
 return createHash('sha256').update(String(token)).digest('hex');
}

function generateLinkCode() {
 const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
 const bytes = randomBytes(6);
 let out = '';
 for (let i = 0; i < 6; i++) out += alphabet[bytes[i] % alphabet.length];
 return out;
}

app.post('/api/auth/telegram/link-code', auth, (req, res) => {
 db.prepare("DELETE FROM telegram_link_codes WHERE user_id = ? OR expires_at <= datetime('now')").run(req.user.id);
 let code = generateLinkCode();
 while (db.prepare('SELECT 1 FROM telegram_link_codes WHERE code = ?').get(code)) {
  code = generateLinkCode();
 }
 db.prepare("INSERT INTO telegram_link_codes (code, user_id, expires_at) VALUES (?, ?, datetime('now', '+10 minutes'))")
   .run(code, req.user.id);
 const row = db.prepare('SELECT expires_at FROM telegram_link_codes WHERE code = ?').get(code);
 res.json({
  code,
  expires_at: row.expires_at,
  bot_username: botUsername,
  deep_link: `https://t.me/${botUsername}?start=link_${code}`
 });
});

app.delete('/api/auth/telegram/link', auth, (req, res) => {
 db.prepare('UPDATE users SET telegram_id = NULL WHERE id = ?').run(req.user.id);
 audit(req.user.email, 'telegram_unlinked');
 const updated = db.prepare('SELECT id,email,role,is_banned,group_id,telegram_id FROM users WHERE id=?').get(req.user.id);
 res.json({ user: serializeUser(updated) });
});

// ---------- Смена и сброс пароля ----------
app.post('/api/auth/change-password', auth, (req, res) => {
 const currentPassword = String(req.body?.currentPassword || '');
 const newPassword = String(req.body?.newPassword || '');
 if (newPassword.length < 8 || newPassword.length > 128) {
  return res.status(400).json({ error: 'Новый пароль должен быть от 8 до 128 символов' });
 }
 const user = db.prepare('SELECT id,email,role,password_hash FROM users WHERE id=?').get(req.user.id);
 if (!user || !bcrypt.compareSync(currentPassword, user.password_hash)) {
  return res.status(400).json({ error: 'Текущий пароль указан неверно' });
 }
 db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(newPassword, 12), user.id);
 res.cookie('sv_session', issueToken(user), { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 7 * 86400000 });
 audit(user.email, 'password_changed');
 res.json({ ok: true });
});

app.post('/api/auth/forgot-password', async (req, res) => {
 const email = String(req.body?.email || '').trim().toLowerCase();
 if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  return res.status(400).json({ error: 'Укажите корректную почту' });
 }
 const user = db.prepare('SELECT id,email,telegram_id,is_banned FROM users WHERE email=?').get(email);
 const genericMsg = 'Если аккаунт существует, одноразовый код сброса отправлен (в привязанный Telegram; в локальном режиме — в лог сервера).';
 if (!user || user.is_banned) {
  return res.json({ ok: true, message: genericMsg });
 }
 db.prepare("DELETE FROM password_resets WHERE user_id = ? OR expires_at <= datetime('now')").run(user.id);
 const rawToken = randomBytes(24).toString('hex');
 db.prepare("INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES (?, ?, datetime('now', '+30 minutes'))")
   .run(hashResetToken(rawToken), user.id);
 audit(user.email, 'password_reset_requested');

 let sentViaTg = false;
 const tgBotToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
 if (user.telegram_id && tgBotToken) {
  try {
   const tgResp = await fetch(`https://api.telegram.org/bot${tgBotToken}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
     chat_id: user.telegram_id,
     text: `🔑 Сброс пароля StudyVault (${user.email})\n\nОдноразовый код (действует 30 минут):\n${rawToken}\n\nЕсли это были не вы — просто проигнорируйте сообщение.`
    })
   });
   sentViaTg = tgResp.ok;
  } catch {}
 }
 if (!sentViaTg) {
  console.log(`[password-reset] ${user.email}: код сброса (30 мин) -> ${rawToken}`);
 }
 res.json({ ok: true, deliveredViaTelegram: sentViaTg, message: genericMsg });
});

app.post('/api/auth/reset-password', (req, res) => {
 const rawToken = String(req.body?.token || '').trim();
 const newPassword = String(req.body?.newPassword || '');
 if (!rawToken || rawToken.length < 16) return res.status(400).json({ error: 'Укажите корректный код сброса' });
 if (newPassword.length < 8 || newPassword.length > 128) return res.status(400).json({ error: 'Новый пароль должен быть от 8 до 128 символов' });

 const row = db.prepare(`
  SELECT pr.token_hash, pr.user_id, u.email
  FROM password_resets pr
  JOIN users u ON u.id = pr.user_id
  WHERE pr.token_hash = ? AND pr.expires_at > datetime('now') AND u.is_banned = 0
 `).get(hashResetToken(rawToken));
 if (!row) return res.status(400).json({ error: 'Код сброса недействителен или истёк' });

 db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(newPassword, 12), row.user_id);
 db.prepare('DELETE FROM password_resets WHERE user_id = ?').run(row.user_id);
 audit(row.email, 'password_reset_completed');
 res.json({ ok: true });
});

// Кэш справочников в памяти (обновляется при перезапуске сервера)
const structureCache = new Map();
let cachedGroups = null;
function getCachedGroups() {
 if (!cachedGroups) cachedGroups = getAllGroups();
 return cachedGroups;
}

app.get('/api/structure', (req, res) => {
 const includeArchive = req.query.includeArchive === '1' || req.query.includeArchive === 'true';
 const key = includeArchive ? 'all' : 'active';
 if (!structureCache.has(key)) {
  structureCache.set(key, buildStructureTree({ includeArchive }));
 }
 res.json({ institutes: structureCache.get(key) });
});

app.get('/api/groups', (req, res) => {
 const rawQ = String(req.query.q || '').trim();
 const includeArchive = req.query.includeArchive === '1' || req.query.includeArchive === 'true';
 const cutoff = new Date().getFullYear() - 6;
 const limit = Math.min(Math.max(Number(req.query.limit) || 30, 1), 200);
 const instituteId = req.query.institute_id ? Number(req.query.institute_id) : null;
 const specialityId = req.query.speciality_id ? Number(req.query.speciality_id) : null;
 const levelCode = req.query.level_code ? String(req.query.level_code).trim() : '';
 const enrollmentYear = req.query.enrollment_year ? Number(req.query.enrollment_year) : null;

 const scored = [];
 for (const g of getCachedGroups()) {
  if (!includeArchive && g.enrollment_year < cutoff) continue;
  if (instituteId && g.institute_id !== instituteId) continue;
  if (specialityId && g.speciality_id !== specialityId) continue;
  if (levelCode && g.level_code !== levelCode) continue;
  if (enrollmentYear && g.enrollment_year !== enrollmentYear) continue;
  const rank = rawQ ? scoreGroupMatch(g, rawQ) : 0;
  if (rank < 0) continue;
  scored.push({ g, rank });
 }

 if (rawQ) {
  scored.sort((a, b) =>
   a.rank - b.rank ||
   b.g.enrollment_year - a.g.enrollment_year ||
   a.g.raw_code.localeCompare(b.g.raw_code, 'ru')
  );
 }

 const total = scored.length;
 const groups = scored.slice(0, limit).map(({ g }) => {
  const { _search, _compact, _rawNorm, _rawCompact, ...rest } = g;
  return rest;
 });

 res.json({ groups, total });
});

app.get('/api/groups/:id/curriculum', (req, res) => {
 const group = getGroupById(req.params.id);
 if (!group) return res.status(404).json({ error: 'Группа не найдена' });
 const currentSemester = getCurrentSemester(group.enrollment_year);
 const requestedSemester = req.query.semester ? Number(req.query.semester) : null;
 const curriculum = findCurriculumForGroup(group);

 if (!curriculum) {
  return res.json({
   group,
   currentSemester,
   requestedSemester,
   curriculum: null,
   disciplines: []
  });
 }

 const discRows = db.prepare(`
  SELECT
    d.id,
    d.name,
    cd.semester,
    cd.control_type,
    cd.code_index,
    (SELECT COUNT(*) FROM materials m WHERE m.status = 'approved' AND m.discipline_id = d.id) AS materials_count
  FROM curriculum_disciplines cd
  JOIN disciplines d ON d.id = cd.discipline_id
  WHERE cd.curriculum_id = ?
    ${requestedSemester ? 'AND cd.semester = ?' : ''}
  ORDER BY cd.semester, d.name
 `).all(...(requestedSemester ? [curriculum.id, requestedSemester] : [curriculum.id]));

 const topicsStmt = db.prepare(`
  SELECT id, semester, order_num, title
  FROM topics
  WHERE discipline_id = ?
    AND (curriculum_id = ? OR curriculum_id IS NULL)
    AND (? IS NULL OR semester IS NULL OR semester = ?)
  ORDER BY order_num, id
 `);

 const viewer = optionalUser(req);
 const topicProgress = new Map();
 if (viewer) {
  const rows = db.prepare("SELECT entity_id, status FROM user_progress WHERE user_id = ? AND entity_type = 'topic'").all(viewer.id);
  for (const r of rows) topicProgress.set(r.entity_id, r.status);
 }

 const disciplines = discRows.map(d => {
  const topics = topicsStmt.all(d.id, curriculum.id, d.semester, d.semester).map(t => ({
   ...t,
   status: topicProgress.get(t.id) || 'todo'
  }));
  const done_topics = topics.filter(t => t.status === 'done').length;
  const repeat_topics = topics.filter(t => t.status === 'repeat').length;
  return { ...d, topics, done_topics, repeat_topics };
 });

 res.json({
  group,
  currentSemester,
  requestedSemester,
  curriculum,
  disciplines
 });
});

// ---------- Прогресс подготовки пользователя ----------
app.get('/api/progress', auth, (req, res) => {
 const entityType = req.query.entity_type ? String(req.query.entity_type).trim() : '';
 const rows = ['topic', 'material'].includes(entityType)
  ? db.prepare('SELECT entity_type, entity_id, status, updated_at FROM user_progress WHERE user_id = ? AND entity_type = ? ORDER BY updated_at DESC').all(req.user.id, entityType)
  : db.prepare('SELECT entity_type, entity_id, status, updated_at FROM user_progress WHERE user_id = ? ORDER BY updated_at DESC').all(req.user.id);

 const summary = { done: 0, repeat: 0, learning: 0, total: rows.length };
 for (const r of rows) {
  if (r.status === 'done') summary.done++;
  else if (r.status === 'repeat') summary.repeat++;
  else if (r.status === 'learning') summary.learning++;
 }
 res.json({ progress: rows, summary });
});

app.put('/api/progress', auth, (req, res) => {
 const entityType = String(req.body?.entity_type || '').trim();
 const entityId = Number(req.body?.entity_id);
 const status = String(req.body?.status || '').trim();

 if (!['topic', 'material'].includes(entityType)) return res.status(400).json({ error: 'Недопустимый entity_type' });
 if (!Number.isInteger(entityId) || entityId <= 0) return res.status(400).json({ error: 'Некорректный entity_id' });
 if (!['todo', 'learning', 'repeat', 'done'].includes(status)) return res.status(400).json({ error: 'Недопустимый status' });

 if (entityType === 'topic') {
  const exists = db.prepare('SELECT id FROM topics WHERE id = ?').get(entityId);
  if (!exists) return res.status(404).json({ error: 'Тема не найдена' });
 } else {
  const exists = db.prepare('SELECT id FROM materials WHERE id = ?').get(entityId);
  if (!exists) return res.status(404).json({ error: 'Материал не найден' });
 }

 if (status === 'todo') {
  db.prepare('DELETE FROM user_progress WHERE user_id = ? AND entity_type = ? AND entity_id = ?')
    .run(req.user.id, entityType, entityId);
 } else {
  db.prepare(`
   INSERT INTO user_progress (user_id, entity_type, entity_id, status, updated_at)
   VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
   ON CONFLICT(user_id, entity_type, entity_id) DO UPDATE SET
     status = excluded.status,
     updated_at = CURRENT_TIMESTAMP
  `).run(req.user.id, entityType, entityId, status);
 }

 res.json({ ok: true, entity_type: entityType, entity_id: entityId, status });
});

app.delete('/api/progress/discipline/:disciplineId', auth, (req, res) => {
 const disciplineId = Number(req.params.disciplineId);
 if (!Number.isInteger(disciplineId) || disciplineId <= 0) return res.status(400).json({ error: 'Некорректный disciplineId' });
 const result = db.prepare(`
  DELETE FROM user_progress
  WHERE user_id = ? AND entity_type = 'topic'
    AND entity_id IN (SELECT id FROM topics WHERE discipline_id = ?)
 `).run(req.user.id, disciplineId);
 res.json({ ok: true, deleted: result.changes });
});

app.get('/api/materials',(req,res)=>{
 const q=normalizeName(req.query.q||'');
 const where=["m.status='approved'"];
 const params=[];

 const semester=req.query.semester ? Number(req.query.semester) : null;
 if(Number.isInteger(semester) && semester>0){ where.push('m.semester = ?'); params.push(semester); }

 const scope=String(req.query.scope||'').trim();
 if(['group','speciality','subject'].includes(scope)){ where.push('m.scope = ?'); params.push(scope); }

 const groupId=req.query.group_id ? Number(req.query.group_id) : null;
 if(Number.isInteger(groupId) && groupId>0){ where.push('m.group_id = ?'); params.push(groupId); }

 const specId=req.query.speciality_id ? Number(req.query.speciality_id) : null;
 if(Number.isInteger(specId) && specId>0){ where.push('m.speciality_id = ?'); params.push(specId); }

 const instId=req.query.institute_id ? Number(req.query.institute_id) : null;
 if(Number.isInteger(instId) && instId>0){ where.push('m.institute_id = ?'); params.push(instId); }

 const levelCode=String(req.query.level_code||'').trim();
 if(levelCode){ where.push('m.level_code = ?'); params.push(levelCode); }

 const enrollmentYear=req.query.enrollment_year ? Number(req.query.enrollment_year) : null;
 if(Number.isInteger(enrollmentYear) && enrollmentYear>0){ where.push('m.enrollment_year = ?'); params.push(enrollmentYear); }

 const disciplineId=req.query.discipline_id ? Number(req.query.discipline_id) : null;
 if(Number.isInteger(disciplineId) && disciplineId>0){ where.push('m.discipline_id = ?'); params.push(disciplineId); }

 const topicId=req.query.topic_id ? Number(req.query.topic_id) : null;
 if(Number.isInteger(topicId) && topicId>0){ where.push('m.topic_id = ?'); params.push(topicId); }

 // Умный режим "для группы": своя группа + своё направление/уровень + общие по дисциплине
 const forGroup = req.query.for_group_id ? getGroupById(req.query.for_group_id) : null;
 let orderBy = 'm.created_at DESC';
 const orderParams = [];
 if (forGroup) {
  where.push("(m.group_id = ? OR (m.scope = 'speciality' AND m.speciality_id = ? AND m.level_code = ?) OR m.scope = 'subject')");
  params.push(forGroup.id, forGroup.speciality_id, forGroup.level_code);
  orderBy = "CASE WHEN m.group_id = ? THEN 0 WHEN m.scope = 'speciality' AND m.speciality_id = ? THEN 1 ELSE 2 END, m.created_at DESC";
  orderParams.push(forGroup.id, forGroup.speciality_id);
 }

 let rows=db.prepare(`
  SELECT
   m.id,m.title,m.subject,m.semester,m.tags,m.original_name,m.created_at,
   m.scope,m.group_id,m.speciality_id,m.institute_id,m.level_code,m.enrollment_year,m.discipline_id,m.topic_id,
   u.email AS author,
   g.raw_code AS group_code,
   s.name AS speciality_name,
   i.name AS institute_name,
   d.name AS discipline_name,
   t.title AS topic_title
  FROM materials m
  LEFT JOIN users u ON u.id=m.uploaded_by
  LEFT JOIN groups g ON g.id=m.group_id
  LEFT JOIN specialities s ON s.id=m.speciality_id
  LEFT JOIN institutes i ON i.id=m.institute_id
  LEFT JOIN disciplines d ON d.id=m.discipline_id
  LEFT JOIN topics t ON t.id=m.topic_id
  WHERE ${where.join(' AND ')}
  ORDER BY ${orderBy}
 `).all(...params, ...orderParams);

 if (q) {
  rows = rows.filter(r =>
   normalizeName(`${r.title} ${r.subject} ${r.tags} ${r.group_code || ''} ${r.discipline_name || ''} ${r.topic_title || ''}`).includes(q)
  );
 }

 rows = rows.map(r => ({ ...r, author: r.author ? maskEmail(r.author) : null }));
 res.json({materials:rows});
});
app.post('/api/materials',auth,uploadLimiter,upload.single('file'),(req,res)=>{
 if(!req.file) return res.status(400).json({error:'Прикрепите файл'});
 const cleanup = () => { try { fs.unlinkSync(req.file.path); } catch {} };
 const usageBefore = getUploadsUsage(uploadDir);
 if (usageBefore.bytes > MAX_UPLOADS_BYTES) {
  cleanup();
  return res.status(507).json({ error: 'Хранилище переполнено — обратитесь к администратору' });
 }
 const ext = path.extname(req.file.originalname).toLowerCase();
 if (!validateFileSignature(req.file.path, ext)) {
  cleanup();
  return res.status(400).json({ error: 'Содержимое файла не соответствует указанному расширению' });
 }
 const safeOriginalName = sanitizeOriginalName(req.file.originalname);
 const {title,subject,semester,tags=''}=req.body;
 if(!title || !subject || !Number.isInteger(Number(semester))) { cleanup(); return res.status(400).json({error:'Заполните название, дисциплину и семестр'}); }

 const requestedScope = ['group','speciality','subject'].includes(req.body.scope) ? req.body.scope : 'subject';
 let groupId = null;
 let specialityId = null;
 let instituteId = null;
 let levelCode = null;
 let enrollmentYear = null;

 if (requestedScope === 'group') {
  const group = getGroupById(req.body.group_id || req.user.group_id);
  if (!group) { cleanup(); return res.status(400).json({error:'Для привязки к группе укажите корректную группу'}); }
  groupId = group.id;
  specialityId = group.speciality_id;
  instituteId = group.institute_id;
  levelCode = group.level_code;
  enrollmentYear = group.enrollment_year;
 } else if (requestedScope === 'speciality') {
  const specId = Number(req.body.speciality_id);
  const spec = Number.isInteger(specId) ? db.prepare('SELECT id, institute_id FROM specialities WHERE id = ?').get(specId) : null;
  if (!spec) { cleanup(); return res.status(400).json({error:'Для привязки к направлению укажите speciality_id'}); }
  specialityId = spec.id;
  instituteId = spec.institute_id;
  levelCode = req.body.level_code ? String(req.body.level_code).trim() : null;
  enrollmentYear = req.body.enrollment_year ? Number(req.body.enrollment_year) : null;
 }

 const disciplineId = req.body.discipline_id ? Number(req.body.discipline_id) : null;
 const topicId = req.body.topic_id ? Number(req.body.topic_id) : null;

 const result=db.prepare(`
  INSERT INTO materials(
   title,subject,semester,tags,file_name,original_name,uploaded_by,
   scope,group_id,speciality_id,institute_id,level_code,enrollment_year,discipline_id,topic_id
  ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
 `).run(
  String(title).slice(0,160),
  String(subject).slice(0,100),
  Number(semester),
  JSON.stringify(String(tags).split(',').map(x=>x.trim()).filter(Boolean)),
  req.file.filename,
  safeOriginalName,
  req.user.id,
  requestedScope,
  groupId,
  specialityId,
  instituteId,
  levelCode,
  enrollmentYear,
  Number.isInteger(disciplineId) && disciplineId > 0 ? disciplineId : null,
  Number.isInteger(topicId) && topicId > 0 ? topicId : null
 );
 audit(req.user.email,'material_submitted',String(result.lastInsertRowid)); res.status(201).json({id:Number(result.lastInsertRowid),status:'pending',scope:requestedScope});
});
const INLINE_MIME = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8'
};

app.get('/api/materials/:id/file',auth,(req,res)=>{
 const item=db.prepare('SELECT * FROM materials WHERE id=?').get(Number(req.params.id));
 if(!item || (item.status!=='approved' && !['admin','moderator'].includes(req.user.role))) return res.status(404).json({error:'Файл не найден'});
 const filePath = path.resolve(uploadDir, item.file_name);
 if (!isPathInsideDir(uploadDir, filePath) || !fs.existsSync(filePath)) {
  return res.status(404).json({ error: 'Файл отсутствует на сервере' });
 }
 const safeName = sanitizeOriginalName(item.original_name);
 const ext = path.extname(item.file_name).toLowerCase();
 const wantInline = req.query.inline === '1' && Boolean(INLINE_MIME[ext]);

 if (wantInline) {
  res.setHeader('Content-Type', INLINE_MIME[ext]);
  res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(safeName)}`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.sendFile(filePath);
 }

 if(item.status==='approved') db.prepare('UPDATE materials SET downloads = COALESCE(downloads, 0) + 1 WHERE id = ?').run(item.id);
 const asciiFallback = safeName.replace(/[^\x20-\x7e]/g, '_') || 'file';
 res.setHeader('Content-Disposition', `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(safeName)}`);
 res.sendFile(filePath);
});

app.get('/api/admin/overview',auth,staff,(_req,res)=>res.json({
 users:db.prepare('SELECT COUNT(*) n FROM users').get().n,
 materials:db.prepare('SELECT COUNT(*) n FROM materials').get().n,
 pending:db.prepare("SELECT COUNT(*) n FROM materials WHERE status='pending'").get().n,
 approved:db.prepare("SELECT COUNT(*) n FROM materials WHERE status='approved'").get().n,
 groups:db.prepare('SELECT COUNT(*) n FROM groups').get().n,
 curricula:db.prepare('SELECT COUNT(*) n FROM curricula').get().n,
 disciplines:db.prepare('SELECT COUNT(*) n FROM disciplines').get().n,
 topics:db.prepare('SELECT COUNT(*) n FROM topics').get().n,
 downloads:db.prepare('SELECT COALESCE(SUM(downloads),0) n FROM materials').get().n
}));

app.get('/api/admin/stats',auth,staff,(_req,res)=>{
 const cutoff=new Date().getFullYear()-6;
 const totalUsers=db.prepare('SELECT COUNT(*) n FROM users').get().n;
 const bannedUsers=db.prepare('SELECT COUNT(*) n FROM users WHERE is_banned=1').get().n;
 const usersWithGroup=db.prepare('SELECT COUNT(*) n FROM users WHERE group_id IS NOT NULL').get().n;
 const newUsers7d=db.prepare("SELECT COUNT(*) n FROM users WHERE created_at >= datetime('now','-7 days')").get().n;
 const tgProfiles=db.prepare('SELECT COUNT(*) n FROM telegram_profiles').get().n;
 const tgWithGroup=db.prepare('SELECT COUNT(*) n FROM telegram_profiles WHERE group_id IS NOT NULL').get().n;

 const matByStatus=db.prepare('SELECT status, COUNT(*) n FROM materials GROUP BY status').all();
 const matByScope=db.prepare('SELECT scope, COUNT(*) n FROM materials GROUP BY scope').all();
 const statusMap={pending:0,approved:0,rejected:0};
 matByStatus.forEach(r=>{statusMap[r.status]=r.n;});
 const scopeMap={group:0,speciality:0,subject:0};
 matByScope.forEach(r=>{scopeMap[r.scope]=r.n;});

 const totalDownloads=db.prepare('SELECT COALESCE(SUM(downloads),0) n FROM materials').get().n;
 const topMaterials=db.prepare(`
  SELECT m.id,m.title,m.subject,m.status,COALESCE(m.downloads,0) AS downloads,g.raw_code AS group_code
  FROM materials m LEFT JOIN groups g ON g.id=m.group_id
  ORDER BY downloads DESC, m.created_at DESC LIMIT 5
 `).all();

 const progressRows=db.prepare('SELECT status, COUNT(*) n FROM user_progress GROUP BY status').all();
 const progress={done:0,repeat:0,learning:0,total:0};
 progressRows.forEach(r=>{
  progress[r.status]=(progress[r.status]||0)+r.n;
  progress.total+=r.n;
 });

 const totalGroups=db.prepare('SELECT COUNT(*) n FROM groups').get().n;
 const activeGroups=db.prepare('SELECT COUNT(*) n FROM groups WHERE enrollment_year >= ?').get(cutoff).n;
 const totalSpecs=db.prepare('SELECT COUNT(*) n FROM specialities').get().n;
 const specsWithFgos=db.prepare('SELECT COUNT(*) n FROM specialities WHERE fgos_code IS NOT NULL').get().n;
 const totalCurricula=db.prepare('SELECT COUNT(*) n FROM curricula').get().n;
 const totalDisciplines=db.prepare('SELECT COUNT(*) n FROM disciplines').get().n;
 const totalTopics=db.prepare('SELECT COUNT(*) n FROM topics').get().n;
 const discWithTopics=db.prepare('SELECT COUNT(DISTINCT discipline_id) n FROM topics').get().n;
 const discWithMaterials=db.prepare("SELECT COUNT(DISTINCT discipline_id) n FROM materials WHERE status='approved' AND discipline_id IS NOT NULL").get().n;

 const topGroups=db.prepare(`
  SELECT g.raw_code, s.name AS speciality_name, COUNT(*) AS members
  FROM (
    SELECT group_id FROM users WHERE group_id IS NOT NULL
    UNION ALL
    SELECT group_id FROM telegram_profiles WHERE group_id IS NOT NULL
  ) u
  JOIN groups g ON g.id = u.group_id
  JOIN specialities s ON s.id = g.speciality_id
  GROUP BY g.id
  ORDER BY members DESC, g.raw_code
  LIMIT 6
 `).all();

 const topInstitutes=db.prepare(`
  SELECT i.name, i.branch, COUNT(DISTINCT g.id) AS groups_count, COUNT(DISTINCT s.id) AS specs_count
  FROM institutes i
  JOIN specialities s ON s.institute_id = i.id
  JOIN groups g ON g.speciality_id = s.id AND g.enrollment_year >= ?
  GROUP BY i.id
  ORDER BY groups_count DESC
  LIMIT 6
 `).all(cutoff);

 const topDisciplines=db.prepare(`
  SELECT d.name, COUNT(m.id) AS materials_count
  FROM materials m
  JOIN disciplines d ON d.id = m.discipline_id
  WHERE m.status = 'approved'
  GROUP BY d.id
  ORDER BY materials_count DESC
  LIMIT 6
 `).all();

 // Размеры БД и папки uploads/ + лимит хранилища
 let dbBytes=0;
 try { dbBytes = fs.statSync(path.join(root,'data','studyvault.db')).size; } catch {}
 const upUsage = getUploadsUsage(uploadDir);

 res.json({
  users: { total: totalUsers, banned: bannedUsers, withGroup: usersWithGroup, new7d: newUsers7d, tgProfiles, tgWithGroup },
  materials: { total: statusMap.pending+statusMap.approved+statusMap.rejected, byStatus: statusMap, byScope: scopeMap, totalDownloads, top: topMaterials },
  progress,
  academic: { totalGroups, activeGroups, totalSpecs, specsWithFgos, totalCurricula, totalDisciplines, totalTopics, discWithTopics, discWithMaterials },
  topGroups,
  topInstitutes,
  topDisciplines,
  storage: {
   dbBytes,
   uploadsBytes: upUsage.bytes,
   uploadsFiles: upUsage.files,
   uploadsLimitBytes: upUsage.limitBytes,
   uploadsPercent: upUsage.percent,
   isUploadsNearLimit: upUsage.percent >= 80
  }
 });
});
app.get('/api/admin/users',auth,admin,(_req,res)=>res.json({
 users:db.prepare(`
  SELECT u.id,u.email,u.role,u.is_banned,u.created_at,u.group_id,g.raw_code AS group_code
  FROM users u
  LEFT JOIN groups g ON g.id=u.group_id
  ORDER BY u.created_at DESC LIMIT 200
 `).all()
}));
app.get('/api/admin/materials',auth,staff,(_req,res)=>res.json({
 materials:db.prepare(`
  SELECT
   m.*,
   u.email AS author,
   g.raw_code AS group_code,
   s.name AS speciality_name,
   i.name AS institute_name,
   d.name AS discipline_name,
   t.title AS topic_title
  FROM materials m
  LEFT JOIN users u ON u.id=m.uploaded_by
  LEFT JOIN groups g ON g.id=m.group_id
  LEFT JOIN specialities s ON s.id=m.speciality_id
  LEFT JOIN institutes i ON i.id=m.institute_id
  LEFT JOIN disciplines d ON d.id=m.discipline_id
  LEFT JOIN topics t ON t.id=m.topic_id
  ORDER BY
   CASE WHEN m.status='pending' THEN 0 WHEN m.status='approved' THEN 1 ELSE 2 END,
   m.created_at DESC
  LIMIT 300
 `).all()
}));
app.patch('/api/admin/materials/:id',auth,staff,(req,res)=>{
 const id=Number(req.params.id);
 const existing=db.prepare('SELECT * FROM materials WHERE id=?').get(id);
 if(!existing) return res.status(404).json({error:'Материал не найден'});

 const status=req.body.status;
 if(status && !['approved','rejected','pending'].includes(status)) return res.status(400).json({error:'Недопустимый статус'});

 const scope=req.body.scope;
 if(scope && !['group','speciality','subject'].includes(scope)) return res.status(400).json({error:'Недопустимый scope'});

 const updates=[];
 const params=[];
 if(status){ updates.push('status=?'); params.push(status); }
 if(scope){ updates.push('scope=?'); params.push(scope); }
 if(typeof req.body.subject==='string' && req.body.subject.trim()){
  updates.push('subject=?'); params.push(req.body.subject.trim().slice(0,100));
 }
 if(req.body.semester!==undefined && Number.isInteger(Number(req.body.semester)) && Number(req.body.semester)>0){
  updates.push('semester=?'); params.push(Number(req.body.semester));
 }
 if(Object.prototype.hasOwnProperty.call(req.body,'group_id')){
  if(req.body.group_id===null || req.body.group_id===''){
   updates.push('group_id=NULL','speciality_id=NULL','institute_id=NULL','level_code=NULL','enrollment_year=NULL');
  } else {
   const g=getGroupById(req.body.group_id);
   if(!g) return res.status(404).json({error:'Группа не найдена'});
   updates.push('group_id=?','speciality_id=?','institute_id=?','level_code=?','enrollment_year=?');
   params.push(g.id,g.speciality_id,g.institute_id,g.level_code,g.enrollment_year);
  }
 }
 if(!updates.length) return res.status(400).json({error:'Нет полей для обновления'});
 params.push(id);
 db.prepare(`UPDATE materials SET ${updates.join(', ')} WHERE id=?`).run(...params);
 audit(req.user.email,'material_updated',`${id}:${status||existing.status}`);
 res.json({ok:true});
});
app.delete('/api/admin/materials/:id',auth,staff,(req,res)=>{
 const id=Number(req.params.id);
 const item=db.prepare('SELECT id,file_name,title FROM materials WHERE id=?').get(id);
 if(!item) return res.status(404).json({error:'Материал не найден'});
 db.prepare('DELETE FROM materials WHERE id=?').run(id);
 try { fs.unlinkSync(path.join(uploadDir,item.file_name)); } catch {}
 audit(req.user.email,'material_deleted',`${id}:${item.title}`);
 res.json({ok:true});
});
app.patch('/api/admin/users/:id',auth,admin,(req,res)=>{
 const targetId = Number(req.params.id);
 if (!Number.isInteger(targetId) || targetId <= 0) return res.status(400).json({ error: 'Некорректный id пользователя' });
 const {role,is_banned}=req.body;
 if(role && !['user','moderator','admin'].includes(role)) return res.status(400).json({error:'Недопустимая роль'});
 if(targetId === req.user.id && role && role !== 'admin') return res.status(400).json({error:'Нельзя снять права администратора с самого себя'});
 if(targetId === req.user.id && is_banned === true) return res.status(400).json({error:'Нельзя заблокировать самого себя'});
 if(role) db.prepare('UPDATE users SET role=? WHERE id=?').run(role,targetId);
 if(typeof is_banned==='boolean') db.prepare('UPDATE users SET is_banned=? WHERE id=?').run(is_banned?1:0,targetId);
 audit(req.user.email,'user_updated',String(targetId)); res.json({ok:true});
});
app.get('/api/admin/audit',auth,admin,(_req,res)=>res.json({logs:db.prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT 100').all()}));

app.get('/api/admin/tg-staff',auth,admin,(_req,res)=>res.json({
 profiles:db.prepare(`
  SELECT tp.telegram_id, tp.username, tp.first_name, tp.role, tp.updated_at, g.raw_code AS group_code
  FROM telegram_profiles tp
  LEFT JOIN groups g ON g.id = tp.group_id
  ORDER BY
    CASE WHEN tp.role='admin' THEN 0 WHEN tp.role='moderator' THEN 1 ELSE 2 END,
    tp.updated_at DESC
  LIMIT 200
 `).all()
}));

app.patch('/api/admin/tg-staff/:telegramId',auth,admin,(req,res)=>{
 const tgId = String(req.params.telegramId || '').trim();
 if (!/^\d{3,20}$/.test(tgId)) return res.status(400).json({ error: 'Некорректный Telegram ID' });
 const role = String(req.body?.role || '').trim();
 if (!['user', 'moderator', 'admin'].includes(role)) return res.status(400).json({ error: 'Недопустимая роль' });
 db.prepare(`
  INSERT INTO telegram_profiles (telegram_id, role, updated_at)
  VALUES (?, ?, CURRENT_TIMESTAMP)
  ON CONFLICT(telegram_id) DO UPDATE SET
    role = excluded.role,
    updated_at = CURRENT_TIMESTAMP
 `).run(tgId, role);
 audit(req.user.email, 'tg_role_updated', `${tgId}:${role}`);
 res.json({ ok: true, telegram_id: tgId, role });
});

app.use(express.static(path.join(root,'public')));
app.get('/admin',(req,res)=>res.sendFile(path.join(root,'public','admin.html')));
app.get('/privacy',(_req,res)=>res.sendFile(path.join(root,'public','privacy.html')));
app.get('/consent',(_req,res)=>res.sendFile(path.join(root,'public','consent.html')));
app.get('/api/health',(_req,res)=>res.json({
 ok:true,
 service:'StudyVault',
 version:process.env.APP_VERSION||'dev'
}));
app.get('/api/ready',(_req,res)=>{
 try {
  const row=db.prepare('SELECT 1 AS ok').get();
  if(!row || row.ok!==1) throw new Error('DB check failed');
  res.json({ok:true,db:'ok',service:'StudyVault',version:process.env.APP_VERSION||'dev'});
 } catch {
  res.status(503).json({ok:false,db:'error',service:'StudyVault'});
 }
});
app.get('/api/metrics',(_req,res)=>{
 let dbUp = 1;
 let usersTotal = 0;
 let botProfilesTotal = 0;
 const matCounts = { pending: 0, approved: 0, rejected: 0 };
 try {
  db.prepare('SELECT 1').get();
  usersTotal = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  botProfilesTotal = db.prepare('SELECT COUNT(*) AS c FROM telegram_profiles').get().c;
  for (const r of db.prepare('SELECT status, COUNT(*) AS c FROM materials GROUP BY status').all()) {
   if (r.status in matCounts) matCounts[r.status] = r.c;
  }
 } catch {
  dbUp = 0;
 }
 const usage = getUploadsUsage(uploadDir);
 const lines = [
  '# HELP studyvault_up StudyVault HTTP process availability.',
  '# TYPE studyvault_up gauge',
  'studyvault_up 1',
  '# HELP studyvault_db_up SQLite database reachability (1 = ok, 0 = error).',
  '# TYPE studyvault_db_up gauge',
  `studyvault_db_up ${dbUp}`,
  '# HELP studyvault_uptime_seconds Process uptime in seconds.',
  '# TYPE studyvault_uptime_seconds gauge',
  `studyvault_uptime_seconds ${Math.round(process.uptime())}`,
  '# HELP studyvault_memory_rss_bytes Resident set size memory in bytes.',
  '# TYPE studyvault_memory_rss_bytes gauge',
  `studyvault_memory_rss_bytes ${process.memoryUsage().rss}`,
  '# HELP studyvault_users_total Total registered web users.',
  '# TYPE studyvault_users_total gauge',
  `studyvault_users_total ${usersTotal}`,
  '# HELP studyvault_bot_profiles_total Total Telegram bot profiles.',
  '# TYPE studyvault_bot_profiles_total gauge',
  `studyvault_bot_profiles_total ${botProfilesTotal}`,
  '# HELP studyvault_materials_total Materials count by moderation status.',
  '# TYPE studyvault_materials_total gauge',
  `studyvault_materials_total{status="pending"} ${matCounts.pending}`,
  `studyvault_materials_total{status="approved"} ${matCounts.approved}`,
  `studyvault_materials_total{status="rejected"} ${matCounts.rejected}`,
  '# HELP studyvault_uploads_bytes Total bytes stored in uploads directory.',
  '# TYPE studyvault_uploads_bytes gauge',
  `studyvault_uploads_bytes ${usage.bytes}`,
  '# HELP studyvault_uploads_limit_bytes Configured uploads quota in bytes.',
  '# TYPE studyvault_uploads_limit_bytes gauge',
  `studyvault_uploads_limit_bytes ${usage.limitBytes}`,
  '# HELP studyvault_http_requests_total Total HTTP requests by method and status class.',
  '# TYPE studyvault_http_requests_total counter'
 ];
 for (const [key, count] of httpRequestsTotal.entries()) {
  const [method, statusClass] = key.split('|');
  lines.push(`studyvault_http_requests_total{method="${method}",status="${statusClass}"} ${count}`);
 }
 res.set('Content-Type', 'text/plain; version=0.0.4; charset=utf-8').send(lines.join('\n') + '\n');
});
app.use((req,res,next)=>{ if(req.path.startsWith('/api/')) return res.status(404).json({error:'API endpoint не найден'}); next(); });
app.use((req,res)=>res.status(404).sendFile(path.join(root,'public','404.html')));
app.use((err,req,res,_next)=>{
 console.error(err);
 if(res.headersSent) return;
 const status=err.status || (err.code==='LIMIT_FILE_SIZE'?413:500);
 if(req.path.startsWith('/api/')) return res.status(status).json({error:status===500?'Внутренняя ошибка сервера':err.message});
 res.status(status).sendFile(path.join(root,'public','500.html'));
});

app.listen(PORT,()=>console.log(`StudyVault запущен: http://localhost:${PORT}`));
