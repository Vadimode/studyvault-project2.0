import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { db } from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const app = express();
const PORT = Number(process.env.PORT || 3000);
const secret = process.env.JWT_SECRET;
if (!secret || secret.length < 32) throw new Error('Укажите JWT_SECRET длиной не менее 32 символов в .env');

app.disable('x-powered-by');
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false }));

const uploadDir = path.resolve(root, 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });
const storage = multer.diskStorage({
 destination: (_req, _file, cb) => cb(null, uploadDir),
 filename: (_req, file, cb) => cb(null, `${Date.now()}-${randomUUID()}${path.extname(file.originalname).toLowerCase()}`)
});
const allowed = new Set(['.pdf','.doc','.docx','.png','.jpg','.jpeg','.txt','.md']);
const upload = multer({ storage, limits: { fileSize: 25 * 1024 * 1024 }, fileFilter: (_req, file, cb) => {
 const ext = path.extname(file.originalname).toLowerCase();
 cb(allowed.has(ext) ? null : new Error('Недопустимый формат файла'), allowed.has(ext));
}});

function issueToken(user) { return jwt.sign({ sub: user.id, role: user.role, email: user.email }, secret, { expiresIn: '7d' }); }
function auth(req, res, next) {
 const token = req.cookies.sv_session || (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
 if (!token) return res.status(401).json({ error: 'Требуется вход' });
 try {
  const payload = jwt.verify(token, secret);
  const user = db.prepare('SELECT id,email,role,is_banned FROM users WHERE id=?').get(payload.sub);
  if (!user || user.is_banned) return res.status(401).json({ error: 'Аккаунт недоступен' });
  req.user = user; next();
 } catch { return res.status(401).json({ error: 'Сессия истекла. Войдите снова.' }); }
}
function staff(req,res,next){ if(!['admin','moderator'].includes(req.user.role)) return res.status(403).json({error:'Недостаточно прав'}); next(); }
function admin(req,res,next){ if(req.user.role !== 'admin') return res.status(403).json({error:'Только для администратора'}); next(); }
function audit(actor, action, details=''){ db.prepare('INSERT INTO audit_log(actor,action,details) VALUES(?,?,?)').run(actor,action,details); }

app.post('/api/auth/register', (req,res) => {
 const email = String(req.body.email || '').trim().toLowerCase();
 const password = String(req.body.password || '');
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8) return res.status(400).json({error:'Укажите корректную почту и пароль от 8 символов'});
 try {
  const result = db.prepare('INSERT INTO users(email,password_hash) VALUES(?,?)').run(email,bcrypt.hashSync(password,12));
  const user = {id:Number(result.lastInsertRowid),email,role:'user'};
  res.cookie('sv_session',issueToken(user),{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',maxAge:7*86400000});
  audit(email,'register'); res.status(201).json({user});
 } catch { res.status(409).json({error:'Пользователь с такой почтой уже существует'}); }
});
app.post('/api/auth/login',(req,res)=>{
 const email=String(req.body.email||'').trim().toLowerCase(); const password=String(req.body.password||'');
 const user=db.prepare('SELECT * FROM users WHERE email=?').get(email);
 if(!user || !bcrypt.compareSync(password,user.password_hash) || user.is_banned) return res.status(401).json({error:'Неверная почта или пароль'});
 res.cookie('sv_session',issueToken(user),{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',maxAge:7*86400000});
 audit(email,'login'); res.json({user:{id:user.id,email:user.email,role:user.role}});
});
app.post('/api/auth/logout',(_req,res)=>res.clearCookie('sv_session').json({ok:true}));
app.get('/api/auth/me',auth,(req,res)=>res.json({user:req.user}));

app.get('/api/materials',(req,res)=>{
 const q=String(req.query.q||'').trim();
 const rows=db.prepare(`SELECT m.id,m.title,m.subject,m.semester,m.tags,m.original_name,m.created_at,u.email AS author
 FROM materials m LEFT JOIN users u ON u.id=m.uploaded_by WHERE m.status='approved'
 AND (?='' OR m.title LIKE ? OR m.subject LIKE ? OR m.tags LIKE ?) ORDER BY m.created_at DESC`).all(q,`%${q}%`,`%${q}%`,`%${q}%`);
 res.json({materials:rows});
});
app.post('/api/materials',auth,upload.single('file'),(req,res)=>{
 if(!req.file) return res.status(400).json({error:'Прикрепите файл'});
 const {title,subject,semester,tags=''}=req.body;
 if(!title || !subject || !Number.isInteger(Number(semester))) { fs.unlinkSync(req.file.path); return res.status(400).json({error:'Заполните название, дисциплину и семестр'}); }
 const result=db.prepare('INSERT INTO materials(title,subject,semester,tags,file_name,original_name,uploaded_by) VALUES(?,?,?,?,?,?,?)')
 .run(String(title).slice(0,160),String(subject).slice(0,100),Number(semester),JSON.stringify(String(tags).split(',').map(x=>x.trim()).filter(Boolean)),req.file.filename,req.file.originalname,req.user.id);
 audit(req.user.email,'material_submitted',String(result.lastInsertRowid)); res.status(201).json({id:Number(result.lastInsertRowid),status:'pending'});
});
app.get('/api/materials/:id/file',auth,(req,res)=>{
 const item=db.prepare('SELECT * FROM materials WHERE id=?').get(Number(req.params.id));
 if(!item || (item.status!=='approved' && !['admin','moderator'].includes(req.user.role))) return res.status(404).json({error:'Файл не найден'});
 res.download(path.join(uploadDir,item.file_name),item.original_name);
});

app.get('/api/admin/overview',auth,staff,(_req,res)=>res.json({
 users:db.prepare('SELECT COUNT(*) n FROM users').get().n,
 materials:db.prepare('SELECT COUNT(*) n FROM materials').get().n,
 pending:db.prepare("SELECT COUNT(*) n FROM materials WHERE status='pending'").get().n,
 downloads:0
}));
app.get('/api/admin/users',auth,admin,(_req,res)=>res.json({users:db.prepare('SELECT id,email,role,is_banned,created_at FROM users ORDER BY created_at DESC LIMIT 200').all()}));
app.get('/api/admin/materials',auth,staff,(_req,res)=>res.json({materials:db.prepare(`SELECT m.*,u.email author FROM materials m LEFT JOIN users u ON u.id=m.uploaded_by ORDER BY m.created_at DESC LIMIT 300`).all()}));
app.patch('/api/admin/materials/:id',auth,staff,(req,res)=>{
 const status=req.body.status; if(!['approved','rejected','pending'].includes(status)) return res.status(400).json({error:'Недопустимый статус'});
 const result=db.prepare('UPDATE materials SET status=? WHERE id=?').run(status,Number(req.params.id));
 if(!result.changes) return res.status(404).json({error:'Материал не найден'});
 audit(req.user.email,'material_status',`${req.params.id}:${status}`); res.json({ok:true});
});
app.patch('/api/admin/users/:id',auth,admin,(req,res)=>{
 const {role,is_banned}=req.body;
 if(role && !['user','moderator','admin'].includes(role)) return res.status(400).json({error:'Недопустимая роль'});
 if(role) db.prepare('UPDATE users SET role=? WHERE id=?').run(role,Number(req.params.id));
 if(typeof is_banned==='boolean') db.prepare('UPDATE users SET is_banned=? WHERE id=?').run(is_banned?1:0,Number(req.params.id));
 audit(req.user.email,'user_updated',String(req.params.id)); res.json({ok:true});
});
app.get('/api/admin/audit',auth,admin,(_req,res)=>res.json({logs:db.prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT 100').all()}));

app.use('/uploads',express.static(uploadDir,{fallthrough:false, dotfiles:'deny'}));
app.use(express.static(path.join(root,'public')));
app.get('/admin',(req,res)=>res.sendFile(path.join(root,'public','admin.html')));
app.get('/api/health',(_req,res)=>res.json({ok:true,service:'StudyVault'}));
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
