import { DatabaseSync } from 'node:sqlite';
import bcrypt from 'bcryptjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import 'dotenv/config';

const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(here, '../data');
fs.mkdirSync(dataDir, { recursive: true });
export const db = new DatabaseSync(path.join(dataDir, 'studyvault.db'));
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;')

db.exec(`
CREATE TABLE IF NOT EXISTS users (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 email TEXT NOT NULL UNIQUE,
 password_hash TEXT NOT NULL,
 role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user','moderator','admin')),
 telegram_id TEXT UNIQUE,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 is_banned INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS materials (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 title TEXT NOT NULL,
 subject TEXT NOT NULL,
 semester INTEGER NOT NULL,
 tags TEXT NOT NULL DEFAULT '[]',
 file_name TEXT NOT NULL,
 original_name TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
 uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS audit_log (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 actor TEXT NOT NULL,
 action TEXT NOT NULL,
 details TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Справочник структуры вуза (СКФУ)
CREATE TABLE IF NOT EXISTS institutes (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 name TEXT NOT NULL UNIQUE,
 branch TEXT NOT NULL DEFAULT 'Ставрополь',
 is_branch INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS specialities (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 institute_id INTEGER NOT NULL REFERENCES institutes(id) ON DELETE CASCADE,
 name TEXT NOT NULL,
 fgos_code TEXT,
 UNIQUE(institute_id, name)
);

CREATE TABLE IF NOT EXISTS groups (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 external_id TEXT NOT NULL UNIQUE,
 speciality_id INTEGER NOT NULL REFERENCES specialities(id) ON DELETE CASCADE,
 level TEXT NOT NULL,
 level_code TEXT NOT NULL,
 form_code TEXT,
 enrollment_year INTEGER NOT NULL,
 group_number INTEGER,
 suffix TEXT,
 raw_code TEXT NOT NULL
);

-- Учебные планы, дисциплины и темы
CREATE TABLE IF NOT EXISTS curricula (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 fgos_code TEXT NOT NULL,
 speciality_name TEXT NOT NULL,
 profile TEXT NOT NULL DEFAULT '',
 level_code TEXT NOT NULL,
 form_code TEXT,
 admission_year INTEGER NOT NULL,
 branch TEXT NOT NULL DEFAULT 'Ставрополь',
 source_url TEXT,
 UNIQUE(fgos_code, profile, level_code, form_code, admission_year, branch)
);

CREATE TABLE IF NOT EXISTS disciplines (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 name TEXT NOT NULL,
 normalized_name TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS curriculum_disciplines (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 curriculum_id INTEGER NOT NULL REFERENCES curricula(id) ON DELETE CASCADE,
 discipline_id INTEGER NOT NULL REFERENCES disciplines(id) ON DELETE CASCADE,
 semester INTEGER NOT NULL,
 control_type TEXT,
 code_index TEXT,
 UNIQUE(curriculum_id, discipline_id, semester)
);

CREATE TABLE IF NOT EXISTS topics (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 discipline_id INTEGER NOT NULL REFERENCES disciplines(id) ON DELETE CASCADE,
 curriculum_id INTEGER REFERENCES curricula(id) ON DELETE SET NULL,
 semester INTEGER,
 order_num INTEGER NOT NULL DEFAULT 0,
 title TEXT NOT NULL
);

-- Прогресс подготовки пользователя к сессии
CREATE TABLE IF NOT EXISTS user_progress (
 user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 entity_type TEXT NOT NULL CHECK(entity_type IN ('topic', 'material')),
 entity_id INTEGER NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('todo', 'learning', 'repeat', 'done')),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY (user_id, entity_type, entity_id)
);

-- Профиль пользователя Telegram (привязка группы без обязательного входа на сайт)
CREATE TABLE IF NOT EXISTS telegram_profiles (
 telegram_id TEXT PRIMARY KEY,
 group_id INTEGER REFERENCES groups(id) ON DELETE SET NULL,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Одноразовые коды привязки Telegram к аккаунту сайта
CREATE TABLE IF NOT EXISTS telegram_link_codes (
 code TEXT PRIMARY KEY,
 user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 expires_at TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Одноразовые токены сброса пароля (хранится только SHA-256 хеш)
CREATE TABLE IF NOT EXISTS password_resets (
 token_hash TEXT PRIMARY KEY,
 user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 expires_at TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
`);

function ensureColumn(table, column, definition) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!cols.some(c => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

// Безопасные миграции существующих таблиц
ensureColumn('users', 'group_id', 'INTEGER REFERENCES groups(id) ON DELETE SET NULL');
ensureColumn('users', 'pdn_consent_at', 'TEXT');

ensureColumn('materials', 'scope', "TEXT NOT NULL DEFAULT 'subject' CHECK(scope IN ('group','speciality','subject'))");
ensureColumn('materials', 'group_id', 'INTEGER REFERENCES groups(id) ON DELETE SET NULL');
ensureColumn('materials', 'speciality_id', 'INTEGER REFERENCES specialities(id) ON DELETE SET NULL');
ensureColumn('materials', 'institute_id', 'INTEGER REFERENCES institutes(id) ON DELETE SET NULL');
ensureColumn('materials', 'level_code', 'TEXT');
ensureColumn('materials', 'enrollment_year', 'INTEGER');
ensureColumn('materials', 'discipline_id', 'INTEGER REFERENCES disciplines(id) ON DELETE SET NULL');
ensureColumn('materials', 'topic_id', 'INTEGER REFERENCES topics(id) ON DELETE SET NULL');
ensureColumn('materials', 'downloads', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('telegram_profiles', 'role', "TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user','moderator','admin'))");
ensureColumn('telegram_profiles', 'username', 'TEXT');
ensureColumn('telegram_profiles', 'first_name', 'TEXT');
ensureColumn('telegram_profiles', 'pdn_consent_at', 'TEXT');

db.exec(`
CREATE INDEX IF NOT EXISTS idx_groups_spec_level ON groups(speciality_id, level_code, enrollment_year);
CREATE INDEX IF NOT EXISTS idx_groups_raw ON groups(raw_code);
CREATE INDEX IF NOT EXISTS idx_materials_group ON materials(group_id);
CREATE INDEX IF NOT EXISTS idx_materials_spec_level ON materials(speciality_id, level_code, semester);
CREATE INDEX IF NOT EXISTS idx_materials_discipline ON materials(discipline_id, topic_id);
CREATE INDEX IF NOT EXISTS idx_cd_curriculum_sem ON curriculum_disciplines(curriculum_id, semester);
CREATE INDEX IF NOT EXISTS idx_topics_disc ON topics(discipline_id, semester, order_num);
`);

const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
const adminPassword = process.env.ADMIN_PASSWORD;
const forceResetAdmin = process.env.FORCE_RESET_ADMIN === '1';
if (adminEmail && adminPassword) {
  if (adminPassword.length < 12) {
    console.warn('⚠️ Предупреждение: ADMIN_PASSWORD короче 12 символов — рекомендуем усилить пароль в .env');
  }
  const existingAdmin = db.prepare(
    'SELECT id FROM users WHERE email = ?'
  ).get(adminEmail);

  if (!existingAdmin) {
    const hash = bcrypt.hashSync(adminPassword, 12);
    db.prepare(
      'INSERT INTO users(email,password_hash,role) VALUES(?,?,?)'
    ).run(adminEmail, hash, 'admin');
    db.prepare(
      'INSERT INTO audit_log(actor,action,details) VALUES(?,?,?)'
    ).run('system', 'admin_created', adminEmail);
    console.log(`Создан локальный администратор: ${adminEmail}`);
  } else if (forceResetAdmin) {
    const hash = bcrypt.hashSync(adminPassword, 12);
    db.prepare(
      "UPDATE users SET password_hash = ?, role = 'admin', is_banned = 0 WHERE id = ?"
    ).run(hash, existingAdmin.id);
    db.prepare(
      'INSERT INTO audit_log(actor,action,details) VALUES(?,?,?)'
    ).run('system', 'admin_credentials_reset', adminEmail);
    console.log(`Пароль администратора сброшен (FORCE_RESET_ADMIN=1): ${adminEmail}`);
  }
}