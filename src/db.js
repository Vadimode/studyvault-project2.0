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
`);

const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
const adminPassword = process.env.ADMIN_PASSWORD;
if (adminEmail && adminPassword) {
  const existingAdmin = db.prepare(
    'SELECT id FROM users WHERE email = ?'
  ).get(adminEmail);

  const hash = bcrypt.hashSync(adminPassword, 12);

  if (existingAdmin) {
    db.prepare(
      "UPDATE users SET password_hash = ?, role = 'admin', is_banned = 0 WHERE id = ?"
    ).run(hash, existingAdmin.id);

    console.log(`Обновлён локальный администратор: ${adminEmail}`);
  } else {
    db.prepare(
      'INSERT INTO users(email,password_hash,role) VALUES(?,?,?)'
    ).run(adminEmail, hash, 'admin');

    console.log(`Создан локальный администратор: ${adminEmail}`);
  }

  db.prepare(
    'INSERT INTO audit_log(actor,action,details) VALUES(?,?,?)'
  ).run('system', 'admin_credentials_updated', adminEmail);
}