import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Bot, InlineKeyboard, InputFile } from 'grammy';
import { db } from './db.js';
import {
  buildStructureTree,
  findCurriculumForGroup,
  getAllGroups,
  getArchiveCutoffYear,
  getCurrentSemester,
  getGroupById,
  normalizeName,
  scoreGroupMatch
} from './academic.js';
import {
  ALLOWED_EXTENSIONS,
  MAX_TELEGRAM_FILE_BYTES,
  MAX_UPLOADS_BYTES,
  getUploadsUsage,
  isPathInsideDir,
  sanitizeOriginalName,
  validateFileSignature
} from './files.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadDir = path.resolve(__dirname, '../uploads');
const siteUrl = (process.env.PUBLIC_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/+$/, '');

const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
if (!token) throw new Error('Добавьте TELEGRAM_BOT_TOKEN в .env');
const admins = new Set((process.env.TELEGRAM_ADMIN_IDS || '').split(',').map(x => x.trim()).filter(Boolean));

const bot = new Bot(token);

function hasPdnConsent(telegramId) {
  const tgId = String(telegramId);
  if (admins.has(tgId)) return true;
  const row = db.prepare('SELECT pdn_consent_at FROM telegram_profiles WHERE telegram_id = ?').get(tgId);
  return Boolean(row?.pdn_consent_at);
}

function grantPdnConsent(from) {
  if (!from?.id) return;
  const tgId = String(from.id);
  db.prepare(`
    INSERT INTO telegram_profiles (telegram_id, username, first_name, pdn_consent_at, updated_at)
    VALUES (?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
    ON CONFLICT(telegram_id) DO UPDATE SET
      username = COALESCE(excluded.username, telegram_profiles.username),
      first_name = COALESCE(excluded.first_name, telegram_profiles.first_name),
      pdn_consent_at = COALESCE(telegram_profiles.pdn_consent_at, CURRENT_TIMESTAMP),
      updated_at = CURRENT_TIMESTAMP
  `).run(tgId, from.username || null, from.first_name || null);
  db.prepare('INSERT INTO audit_log(actor,action,details) VALUES(?,?,?)')
    .run(`telegram:${tgId}`, 'pdn_consent_accepted', 'bot');
}

function buildConsentPromptText() {
  return (
    '🔒 Согласие на обработку персональных данных (152-ФЗ)\n\n' +
    'Для работы бота StudyVault сохраняются только минимальные данные:\n' +
    '• числовой Telegram ID\n' +
    '• имя и @username (если указан)\n' +
    '• выбранная учебная группа\n\n' +
    'ФИО, телефон, паспорт и номер студбилета НЕ собираются.\n\n' +
    `Политика ПДн: ${siteUrl}/privacy\n` +
    `Отдельное согласие: ${siteUrl}/consent\n\n` +
    'Нажмите кнопку ниже, чтобы подтвердить согласие и продолжить:'
  );
}

// Сохраняем имя/username Telegram-пользователя только после согласия на обработку ПДн (или для админов из .env)
function touchTelegramProfile(from) {
  if (!from?.id) return;
  if (!hasPdnConsent(from.id)) return;
  db.prepare(`
    INSERT INTO telegram_profiles (telegram_id, username, first_name, updated_at)
    VALUES (?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(telegram_id) DO UPDATE SET
      username = COALESCE(excluded.username, telegram_profiles.username),
      first_name = COALESCE(excluded.first_name, telegram_profiles.first_name),
      updated_at = CURRENT_TIMESTAMP
  `).run(String(from.id), from.username || null, from.first_name || null);
}

function getTelegramRole(telegramId) {
  const tgId = String(telegramId);
  if (admins.has(tgId)) return 'admin';
  const tp = db.prepare('SELECT role FROM telegram_profiles WHERE telegram_id = ?').get(tgId);
  if (tp?.role === 'admin' || tp?.role === 'moderator') return tp.role;
  const usr = db.prepare('SELECT role FROM users WHERE telegram_id = ? AND is_banned = 0').get(tgId);
  if (usr?.role === 'admin' || usr?.role === 'moderator') return usr.role;
  return 'user';
}

const isOwner = ctx => getTelegramRole(ctx.from?.id) === 'admin';
const isAdmin = ctx => ['admin', 'moderator'].includes(getTelegramRole(ctx.from?.id));

function getAllStaffTelegramIds() {
  const ids = new Set(admins);
  const rows = db.prepare("SELECT telegram_id FROM telegram_profiles WHERE role IN ('moderator','admin')").all();
  for (const r of rows) ids.add(String(r.telegram_id));
  const linked = db.prepare("SELECT telegram_id FROM users WHERE telegram_id IS NOT NULL AND is_banned = 0 AND role IN ('moderator','admin')").all();
  for (const r of linked) ids.add(String(r.telegram_id));
  return Array.from(ids);
}

bot.use(async (ctx, next) => {
  touchTelegramProfile(ctx.from);
  const label = ctx.message?.text || ctx.callbackQuery?.data || Object.keys(ctx.update).join(',');
  console.log(`[tg] from=${ctx.from?.id || '?'} ${label}`);
  await next();
});

let cachedGroups = null;
let cachedStructure = null;
const awaitingGroupSearch = new Set();
const uploadDrafts = new Map();
const DRAFT_TTL_MS = 30 * 60 * 1000;

fs.mkdirSync(uploadDir, { recursive: true });

function cleanupExpiredDrafts() {
  const now = Date.now();
  for (const [k, d] of uploadDrafts.entries()) {
    if (now - d.createdAt > DRAFT_TTL_MS) uploadDrafts.delete(k);
  }
}

function getDraft(tgId) {
  cleanupExpiredDrafts();
  const d = uploadDrafts.get(String(tgId));
  return d && Date.now() - d.createdAt <= DRAFT_TTL_MS ? d : null;
}

function clearDraft(tgId) {
  uploadDrafts.delete(String(tgId));
}

function getCachedGroups() {
  if (!cachedGroups) cachedGroups = getAllGroups();
  return cachedGroups;
}
function getCachedStructure() {
  if (!cachedStructure) cachedStructure = buildStructureTree({ includeArchive: false });
  return cachedStructure;
}

function buildGroupChoiceKeyboard() {
  return new InlineKeyboard()
    .text('🏛 Выбрать по институту', 'grp:inst:0').row()
    .text('🔎 Найти по коду или названию', 'grp:search').row();
}

function truncateLabel(str, max = 46) {
  const s = String(str || '');
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function renderInstitutePage(page = 0) {
  const insts = getCachedStructure();
  const pageSize = 8;
  const totalPages = Math.max(1, Math.ceil(insts.length / pageSize));
  const safePage = Math.max(0, Math.min(page, totalPages - 1));
  const slice = insts.slice(safePage * pageSize, safePage * pageSize + pageSize);
  const kb = new InlineKeyboard();
  slice.forEach((inst, i) => {
    const idx = safePage * pageSize + i;
    kb.text(truncateLabel(inst.name, 48), `grp:spec:${idx}:0`).row();
  });
  if (totalPages > 1) {
    if (safePage > 0) kb.text('‹ Назад', `grp:inst:${safePage - 1}`);
    kb.text(`${safePage + 1}/${totalPages}`, 'grp:noop');
    if (safePage < totalPages - 1) kb.text('Вперёд ›', `grp:inst:${safePage + 1}`);
    kb.row();
  }
  kb.text('🔎 Найти по коду', 'grp:search');
  return { text: '🏛 Выбери институт или филиал:', kb };
}

function renderSpecialityPage(instIdx, page = 0) {
  const inst = getCachedStructure()[instIdx];
  if (!inst) return null;
  const specs = inst.specialities;
  const pageSize = 8;
  const totalPages = Math.max(1, Math.ceil(specs.length / pageSize));
  const safePage = Math.max(0, Math.min(page, totalPages - 1));
  const slice = specs.slice(safePage * pageSize, safePage * pageSize + pageSize);
  const kb = new InlineKeyboard();
  slice.forEach((sp, i) => {
    const sIdx = safePage * pageSize + i;
    const label = sp.fgosCode ? `${sp.name} (${sp.fgosCode})` : sp.name;
    kb.text(truncateLabel(label, 52), `grp:lvl:${instIdx}:${sIdx}`).row();
  });
  if (totalPages > 1) {
    if (safePage > 0) kb.text('‹', `grp:spec:${instIdx}:${safePage - 1}`);
    kb.text(`${safePage + 1}/${totalPages}`, 'grp:noop');
    if (safePage < totalPages - 1) kb.text('›', `grp:spec:${instIdx}:${safePage + 1}`);
    kb.row();
  }
  kb.text('← К институтам', `grp:inst:${Math.floor(instIdx / 8)}`);
  return { text: `🏛 ${inst.name}\n\nВыбери направление:`, kb };
}

function renderLevelOrGroups(instIdx, specIdx) {
  const inst = getCachedStructure()[instIdx];
  const spec = inst?.specialities[specIdx];
  if (!inst || !spec) return null;
  // Если уровень один — сразу показываем группы без лишнего клика!
  if (spec.levels.length === 1) {
    return renderGroupPage(instIdx, specIdx, 0, 0);
  }
  const kb = new InlineKeyboard();
  spec.levels.forEach((lv, lIdx) => {
    kb.text(`${lv.level} (${lv.groups.length})`, `grp:list:${instIdx}:${specIdx}:${lIdx}:0`).row();
  });
  kb.text('← К направлениям', `grp:spec:${instIdx}:${Math.floor(specIdx / 8)}`);
  return { text: `🎓 ${spec.name}\n\nВыбери уровень обучения:`, kb };
}

function renderGroupPage(instIdx, specIdx, lvlIdx, page = 0) {
  const inst = getCachedStructure()[instIdx];
  const spec = inst?.specialities[specIdx];
  const lvl = spec?.levels[lvlIdx];
  if (!inst || !spec || !lvl) return null;
  const groups = lvl.groups;
  const pageSize = 10;
  const totalPages = Math.max(1, Math.ceil(groups.length / pageSize));
  const safePage = Math.max(0, Math.min(page, totalPages - 1));
  const slice = groups.slice(safePage * pageSize, safePage * pageSize + pageSize);
  const kb = new InlineKeyboard();
  for (let i = 0; i < slice.length; i += 2) {
    const g1 = slice[i];
    kb.text(`${g1.raw}`, `setgrp:${g1.id}`);
    if (slice[i + 1]) {
      const g2 = slice[i + 1];
      kb.text(`${g2.raw}`, `setgrp:${g2.id}`);
    }
    kb.row();
  }
  if (totalPages > 1) {
    if (safePage > 0) kb.text('‹', `grp:list:${instIdx}:${specIdx}:${lvlIdx}:${safePage - 1}`);
    kb.text(`${safePage + 1}/${totalPages}`, 'grp:noop');
    if (safePage < totalPages - 1) kb.text('›', `grp:list:${instIdx}:${specIdx}:${lvlIdx}:${safePage + 1}`);
    kb.row();
  }
  if (spec.levels.length > 1) {
    kb.text('← К уровням', `grp:lvl:${instIdx}:${specIdx}`);
  } else {
    kb.text('← К направлениям', `grp:spec:${instIdx}:${Math.floor(specIdx / 8)}`);
  }
  return { text: `👥 ${spec.name}\nУровень: ${lvl.level}\n\nВыбери свою группу:`, kb };
}

async function replyGroupSearch(ctx, q) {
  const cutoff = getArchiveCutoffYear();
  const scored = [];
  for (const g of getCachedGroups()) {
    if (g.enrollment_year < cutoff) continue;
    const rank = scoreGroupMatch(g, q);
    if (rank >= 0) scored.push({ g, rank });
  }
  scored.sort((a, b) =>
    a.rank - b.rank ||
    b.g.enrollment_year - a.g.enrollment_year ||
    a.g.raw_code.localeCompare(b.g.raw_code, 'ru')
  );

  const top = scored.slice(0, 8).map(x => x.g);
  if (!top.length) {
    return ctx.reply(
      `По запросу «${q}» группы не найдены.\nПопробуй короткий код (например, ПИЖ-26) или выбери кнопками:`,
      { reply_markup: buildGroupChoiceKeyboard() }
    );
  }

  if (top.length === 1) {
    setUserGroup(ctx.from.id, top[0].id);
    awaitingGroupSearch.delete(String(ctx.from.id));
    return ctx.reply(
      `✅ Группа сохранена: ${top[0].raw_code}\n` +
      `${top[0].speciality_name} · ${top[0].level} · ${top[0].current_semester} семестр\n\n` +
      'Открыть дисциплины семестра: /session'
    );
  }

  const kb = new InlineKeyboard();
  for (const g of top) {
    kb.text(`${g.raw_code} · ${g.speciality_name}`.slice(0, 60), `setgrp:${g.id}`).row();
  }
  kb.text('🏛 Выбрать по институту', 'grp:inst:0');
  return ctx.reply(`Найдено групп (${scored.length}). Выбери свою:`, { reply_markup: kb });
}

function getUserGroup(telegramId) {
  const tgId = String(telegramId);
  const prof = db.prepare('SELECT group_id FROM telegram_profiles WHERE telegram_id = ?').get(tgId);
  if (prof?.group_id) return getGroupById(prof.group_id);
  const usr = db.prepare('SELECT group_id FROM users WHERE telegram_id = ?').get(tgId);
  if (usr?.group_id) return getGroupById(usr.group_id);
  return null;
}

function setUserGroup(telegramId, groupId) {
  const tgId = String(telegramId);
  db.prepare(`
    INSERT INTO telegram_profiles (telegram_id, group_id, updated_at)
    VALUES (?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(telegram_id) DO UPDATE SET
      group_id = excluded.group_id,
      updated_at = CURRENT_TIMESTAMP
  `).run(tgId, groupId);
  db.prepare('UPDATE users SET group_id = ? WHERE telegram_id = ?').run(groupId, tgId);
}

function scopeText(m) {
  if (m.scope === 'group' && m.group_code) return m.group_code;
  if (m.scope === 'speciality' && m.speciality_name) return m.speciality_name;
  return 'Общий';
}

const MATERIAL_QUERY = `
  SELECT
    m.id, m.title, m.subject, m.semester, m.tags, m.file_name, m.original_name,
    m.scope, m.group_id, m.speciality_id, m.level_code, m.discipline_id,
    g.raw_code AS group_code,
    s.name AS speciality_name,
    d.name AS discipline_name,
    t.title AS topic_title,
    u.email AS author
  FROM materials m
  LEFT JOIN groups g ON g.id = m.group_id
  LEFT JOIN specialities s ON s.id = m.speciality_id
  LEFT JOIN disciplines d ON d.id = m.discipline_id
  LEFT JOIN topics t ON t.id = m.topic_id
  LEFT JOIN users u ON u.id = m.uploaded_by
`;

function getLinkedWebUser(telegramId) {
  return db.prepare('SELECT id, email, role, group_id FROM users WHERE telegram_id = ? AND is_banned = 0')
    .get(String(telegramId));
}

async function consumeLinkCode(ctx, rawCode) {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(code)) {
    return ctx.reply('Укажи 6-значный код из личного кабинета на сайте: /linkacc ABC123');
  }
  const row = db.prepare(`
    SELECT c.code, c.user_id, u.email, u.group_id
    FROM telegram_link_codes c
    JOIN users u ON u.id = c.user_id
    WHERE c.code = ? AND c.expires_at > datetime('now') AND u.is_banned = 0
  `).get(code);
  if (!row) {
    return ctx.reply('⚠️ Код недействителен или истёк (действует 10 минут). Сгенерируй новый в личном кабинете на сайте.');
  }
  const tgId = String(ctx.from.id);
  db.prepare('UPDATE users SET telegram_id = NULL WHERE telegram_id = ?').run(tgId);
  db.prepare('UPDATE users SET telegram_id = ? WHERE id = ?').run(tgId, row.user_id);
  db.prepare('DELETE FROM telegram_link_codes WHERE user_id = ?').run(row.user_id);

  // Синхронизируем группу между сайтом и ботом
  const tp = db.prepare('SELECT group_id FROM telegram_profiles WHERE telegram_id = ?').get(tgId);
  if (row.group_id && !tp?.group_id) {
    db.prepare('UPDATE telegram_profiles SET group_id = ? WHERE telegram_id = ?').run(row.group_id, tgId);
  } else if (!row.group_id && tp?.group_id) {
    db.prepare('UPDATE users SET group_id = ? WHERE id = ?').run(tp.group_id, row.user_id);
  }
  db.prepare('INSERT INTO audit_log(actor,action,details) VALUES(?,?,?)')
    .run(`telegram:${tgId}`, 'telegram_linked', row.email);

  return ctx.reply(
    `✅ Аккаунт привязан: ${row.email}\n\n` +
    'Теперь группа и прогресс подготовки (user_progress) общие на сайте и в боте.\n' +
    'Посмотреть прогресс: /progress'
  );
}

async function sendWelcome(ctx) {
  const group = getUserGroup(ctx.from.id);
  const linked = getLinkedWebUser(ctx.from.id);
  const groupLine = group
    ? `\nТвоя группа: ${group.raw_code} (${group.current_semester} сем.)`
    : '\nГруппа ещё не выбрана — нажми кнопку ниже:';
  const accLine = linked
    ? `\nАккаунт сайта: ${linked.email} ✅`
    : '\nАккаунт сайта не привязан (/linkacc КОД из профиля)';

  await ctx.reply(
    `Привет! Это StudyVault — твоя библиотека конспектов и подготовки к сессии СКФУ.${groupLine}${accLine}\n\n` +
    'Команды:\n' +
    '/group — выбрать или сменить группу\n' +
    '/session [семестр] — дисциплины, темы и материалы семестра\n' +
    '/progress — твой прогресс подготовки (общий с сайтом)\n' +
    '/upload — как загрузить конспект прямо через бота\n' +
    '/catalog — последние материалы (с приоритетом твоей группы)\n' +
    '/search <запрос> — поиск по предмету, теме, тегу или группе\n' +
    '/linkacc <код> — привязать аккаунт сайта\n' +
    '/privacy — политика обработки ПДн (152-ФЗ)\n' +
    '/link — адрес сайта\n' +
    '/admin — панель администратора',
    group ? undefined : { reply_markup: buildGroupChoiceKeyboard() }
  );
}

bot.command('start', async ctx => {
  const startPayload = (ctx.match || '').trim();
  if (!hasPdnConsent(ctx.from.id)) {
    const kb = new InlineKeyboard().text('✅ Согласен на обработку ПДн', 'pdn:accept');
    return ctx.reply(buildConsentPromptText(), { reply_markup: kb });
  }
  if (startPayload.startsWith('link_')) {
    return consumeLinkCode(ctx, startPayload.slice(5));
  }
  return sendWelcome(ctx);
});

bot.callbackQuery('pdn:accept', async ctx => {
  grantPdnConsent(ctx.from);
  await ctx.answerCallbackQuery({ text: 'Согласие сохранено' });
  await ctx.editMessageText('✅ Согласие на обработку персональных данных сохранено.').catch(() => {});
  return sendWelcome(ctx);
});

bot.command('privacy', ctx =>
  ctx.reply(
    '🔒 Обработка персональных данных (152-ФЗ)\n\n' +
    'Бот сохраняет: Telegram ID, имя, @username и выбранную группу. ' +
    'ФИО, телефон, паспорт и номер студбилета не собираются.\n\n' +
    `Политика ПДн: ${siteUrl}/privacy\n` +
    `Отдельное согласие: ${siteUrl}/consent\n\n` +
    'Отвязать аккаунт сайта: /unlink\n' +
    'Отозвать согласие и удалить данные: @vad1mu6'
  )
);

bot.command('linkacc', async ctx => consumeLinkCode(ctx, ctx.match));

bot.command('unlink', async ctx => {
  const linked = getLinkedWebUser(ctx.from.id);
  if (!linked) return ctx.reply('Telegram сейчас не привязан ни к одному аккаунту сайта.');
  db.prepare('UPDATE users SET telegram_id = NULL WHERE id = ?').run(linked.id);
  db.prepare('INSERT INTO audit_log(actor,action,details) VALUES(?,?,?)')
    .run(`telegram:${ctx.from.id}`, 'telegram_unlinked', linked.email);
  return ctx.reply(`Аккаунт ${linked.email} отвязан от Telegram.`);
});

bot.command('progress', async ctx => {
  const linked = getLinkedWebUser(ctx.from.id);
  if (!linked) {
    return ctx.reply(
      'Чтобы видеть и отмечать общий прогресс подготовки прямо в Telegram, привяжи аккаунт сайта:\n\n' +
      `1. Войди на ${siteUrl}\n` +
      '2. В личном кабинете нажми «Получить код привязки»\n' +
      '3. Отправь сюда: /linkacc КОД'
    );
  }
  const rows = db.prepare(`
    SELECT d.name AS disc_name, up.status, COUNT(*) AS cnt
    FROM user_progress up
    JOIN topics t ON t.id = up.entity_id AND up.entity_type = 'topic'
    JOIN disciplines d ON d.id = t.discipline_id
    WHERE up.user_id = ?
    GROUP BY d.id, up.status
    ORDER BY d.name
  `).all(linked.id);

  let done = 0, repeat = 0, learning = 0;
  const byDisc = new Map();
  for (const r of rows) {
    if (r.status === 'done') done += r.cnt;
    else if (r.status === 'repeat') repeat += r.cnt;
    else if (r.status === 'learning') learning += r.cnt;
    if (!byDisc.has(r.disc_name)) byDisc.set(r.disc_name, { done: 0, repeat: 0 });
    if (r.status === 'done') byDisc.get(r.disc_name).done += r.cnt;
    if (r.status === 'repeat') byDisc.get(r.disc_name).repeat += r.cnt;
  }

  const lines = Array.from(byDisc.entries()).slice(0, 10)
    .map(([name, s]) => `• ${name}: ✅ ${s.done}${s.repeat ? ` · 🔁 ${s.repeat}` : ''}`);

  return ctx.reply(
    `🎯 Твой прогресс (${linked.email})\n\n` +
    `Выучено тем: ${done}\n` +
    `На повторе: ${repeat}\n` +
    `В процессе: ${learning}` +
    (lines.length ? `\n\nПо дисциплинам:\n${lines.join('\n')}` : '\n\nОтмечай темы в /session или на сайте!')
  );
});

bot.command('link', ctx =>
  ctx.reply(`StudyVault сайт: ${siteUrl}\n(Если сервер запущен локально, ссылка откроется только на этом компьютере.)`)
);

bot.command('group', async ctx => {
  awaitingGroupSearch.delete(String(ctx.from.id));
  const q = ctx.match?.trim();
  if (!q) {
    const current = getUserGroup(ctx.from.id);
    const header = current
      ? `Твоя текущая группа: ${current.raw_code}\nНаправление: ${current.speciality_name}\nУровень: ${current.level} · Текущий семестр: ${current.current_semester}\n\nКак выбрать другую группу?`
      : 'Группа пока не выбрана.\n\nВыбери удобный способ:';
    return ctx.reply(header, { reply_markup: buildGroupChoiceKeyboard() });
  }
  return replyGroupSearch(ctx, q);
});

bot.callbackQuery('grp:noop', ctx => ctx.answerCallbackQuery());

bot.callbackQuery('grp:search', async ctx => {
  awaitingGroupSearch.add(String(ctx.from.id));
  await ctx.answerCallbackQuery();
  await ctx.editMessageText(
    '🔎 Отправь следующим сообщением код группы или часть направления — например:\n' +
    '• ПИЖ-26\n• программная 26\n• юрп 25\n• невинномысск 25\n\n' +
    '(Команду /group писать не нужно.)'
  );
});

bot.callbackQuery(/^grp:inst:(\d+)$/, async ctx => {
  awaitingGroupSearch.delete(String(ctx.from.id));
  const view = renderInstitutePage(Number(ctx.match[1]));
  await ctx.answerCallbackQuery();
  await ctx.editMessageText(view.text, { reply_markup: view.kb });
});

bot.callbackQuery(/^grp:spec:(\d+):(\d+)$/, async ctx => {
  const view = renderSpecialityPage(Number(ctx.match[1]), Number(ctx.match[2]));
  if (!view) return ctx.answerCallbackQuery({ text: 'Институт не найден' });
  await ctx.answerCallbackQuery();
  await ctx.editMessageText(view.text, { reply_markup: view.kb });
});

bot.callbackQuery(/^grp:lvl:(\d+):(\d+)$/, async ctx => {
  const view = renderLevelOrGroups(Number(ctx.match[1]), Number(ctx.match[2]));
  if (!view) return ctx.answerCallbackQuery({ text: 'Направление не найдено' });
  await ctx.answerCallbackQuery();
  await ctx.editMessageText(view.text, { reply_markup: view.kb });
});

bot.callbackQuery(/^grp:list:(\d+):(\d+):(\d+):(\d+)$/, async ctx => {
  const view = renderGroupPage(
    Number(ctx.match[1]),
    Number(ctx.match[2]),
    Number(ctx.match[3]),
    Number(ctx.match[4])
  );
  if (!view) return ctx.answerCallbackQuery({ text: 'Список групп не найден' });
  await ctx.answerCallbackQuery();
  await ctx.editMessageText(view.text, { reply_markup: view.kb });
});

bot.callbackQuery(/^setgrp:(\d+)$/, async ctx => {
  awaitingGroupSearch.delete(String(ctx.from.id));
  const group = getGroupById(Number(ctx.match[1]));
  if (!group) return ctx.answerCallbackQuery({ text: 'Группа не найдена' });
  setUserGroup(ctx.from.id, group.id);
  await ctx.answerCallbackQuery({ text: `Выбрана ${group.raw_code}` });
  await ctx.editMessageText(
    `✅ Группа сохранена: ${group.raw_code}\n` +
    `Направление: ${group.speciality_name}\n` +
    `Уровень: ${group.level} · Текущий семестр: ${group.current_semester}\n\n` +
    'Открыть дисциплины семестра: /session'
  );
});

bot.command('session', async ctx => {
  const group = getUserGroup(ctx.from.id);
  if (!group) {
    return ctx.reply('Сначала выбери свою группу:', { reply_markup: buildGroupChoiceKeyboard() });
  }
  const arg = ctx.match?.trim();
  const sem = arg && /^\d+$/.test(arg) ? Math.max(1, Math.min(12, Number(arg))) : getCurrentSemester(group.enrollment_year);
  const curriculum = findCurriculumForGroup(group);

  if (!curriculum) {
    return ctx.reply(`Для группы ${group.raw_code} (${group.speciality_name}) учебный план пока не загружен.`);
  }

  const discs = db.prepare(`
    SELECT
      d.id, d.name, cd.semester, cd.control_type, cd.code_index,
      (SELECT COUNT(*) FROM topics t WHERE t.discipline_id = d.id AND (t.curriculum_id = cd.curriculum_id OR t.curriculum_id IS NULL) AND (t.semester IS NULL OR t.semester = cd.semester)) AS topics_count,
      (SELECT COUNT(*) FROM materials m WHERE m.status = 'approved' AND m.discipline_id = d.id) AS materials_count
    FROM curriculum_disciplines cd
    JOIN disciplines d ON d.id = cd.discipline_id
    WHERE cd.curriculum_id = ? AND cd.semester = ?
    ORDER BY
      CASE WHEN cd.control_type LIKE 'Экзамен%' THEN 0 WHEN cd.control_type LIKE 'Зачёт с%' THEN 1 ELSE 2 END,
      d.name
  `).all(curriculum.id, sem);

  if (!discs.length) {
    return ctx.reply(`В учебном плане ${group.raw_code} нет дисциплин для ${sem} семестра. Попробуй, например: /session 1`);
  }

  const lines = discs.map(d => {
    const icon = /экзамен/i.test(d.control_type || '') ? '🔴' : /оценкой/i.test(d.control_type || '') ? '🟡' : '🟢';
    return `${icon} ${d.name} (${d.control_type || '—'}) · тем: ${d.topics_count}, файлов: ${d.materials_count}`;
  });

  const kb = new InlineKeyboard();
  discs.slice(0, 10).forEach(d => {
    kb.text(`${d.name}`.slice(0, 56), `disc:${d.id}:${sem}`).row();
  });

  await ctx.reply(
    `📚 ${group.raw_code} — ${sem} семестр\n` +
    (curriculum.profile ? `Профиль: ${curriculum.profile}\n` : '') +
    `\n${lines.join('\n')}\n\n` +
    'Выбери дисциплину ниже, чтобы посмотреть темы и материалы:',
    { reply_markup: kb }
  );
});

async function renderDisciplineMessage(telegramId, discId, sem) {
  const disc = db.prepare('SELECT id, name FROM disciplines WHERE id = ?').get(discId);
  if (!disc) return null;
  const linked = getLinkedWebUser(telegramId);

  const topics = db.prepare(`
    SELECT id, title FROM topics
    WHERE discipline_id = ? AND (semester IS NULL OR semester = ?)
    ORDER BY order_num, id LIMIT 15
  `).all(discId, sem);

  const statusMap = new Map();
  if (linked && topics.length) {
    const pRows = db.prepare("SELECT entity_id, status FROM user_progress WHERE user_id = ? AND entity_type = 'topic'").all(linked.id);
    for (const r of pRows) statusMap.set(r.entity_id, r.status);
  }

  const mats = db.prepare(`
    ${MATERIAL_QUERY}
    WHERE m.status = 'approved' AND (m.discipline_id = ? OR LOWER(TRIM(m.subject)) = LOWER(TRIM(?)))
    ORDER BY m.created_at DESC LIMIT 6
  `).all(discId, disc.name);

  let text = `📘 ${disc.name} (${sem} сем.)\n`;
  const kb = new InlineKeyboard();

  if (topics.length) {
    text += `\nТемы (${topics.length}):\n` + topics.map((t, i) => {
      const st = statusMap.get(t.id);
      const badge = st === 'done' ? '✅ ' : st === 'repeat' ? '🔁 ' : '';
      return `${i + 1}. ${badge}${t.title}`;
    }).join('\n');

    if (linked) {
      text += '\n\nНажми на номер темы, чтобы переключить: не начато → ✅ выучено → 🔁 повторить:';
      topics.forEach((t, i) => {
        const st = statusMap.get(t.id);
        const icon = st === 'done' ? '✅' : st === 'repeat' ? '🔁' : '▫️';
        kb.text(`${icon} ${i + 1}`, `tprog:${t.id}:${discId}:${sem}`);
        if ((i + 1) % 5 === 0) kb.row();
      });
      if (topics.length % 5 !== 0) kb.row();
    } else {
      text += '\n\n(Привяжи аккаунт через /linkacc КОД, чтобы отмечать прогресс здесь.)';
    }
  } else {
    text += '\nТемы из РПД пока не добавлены.';
  }

  if (mats.length) {
    text += `\n\nМатериалы (${mats.length}):`;
    mats.forEach(m => kb.text(`📄 ${m.title}`.slice(0, 58), `mat:${m.id}`).row());
  } else {
    text += `\n\nМатериалов пока нет — отправь файл прямо сюда или загрузи на ${siteUrl}/#upload`;
  }

  return { text: text.slice(0, 4000), kb: kb.inline_keyboard.length ? kb : undefined };
}

bot.callbackQuery(/^disc:(\d+):(\d+)$/, async ctx => {
  const view = await renderDisciplineMessage(ctx.from.id, Number(ctx.match[1]), Number(ctx.match[2]));
  if (!view) return ctx.answerCallbackQuery({ text: 'Дисциплина не найдена' });
  await ctx.answerCallbackQuery();
  await ctx.reply(view.text, view.kb ? { reply_markup: view.kb } : undefined);
});

bot.callbackQuery(/^tprog:(\d+):(\d+):(\d+)$/, async ctx => {
  const topicId = Number(ctx.match[1]);
  const discId = Number(ctx.match[2]);
  const sem = Number(ctx.match[3]);
  const linked = getLinkedWebUser(ctx.from.id);
  if (!linked) return ctx.answerCallbackQuery({ text: 'Сначала привяжи аккаунт: /linkacc КОД', show_alert: true });

  const cur = db.prepare("SELECT status FROM user_progress WHERE user_id = ? AND entity_type = 'topic' AND entity_id = ?")
    .get(linked.id, topicId);
  const next = !cur ? 'done' : cur.status === 'done' ? 'repeat' : 'todo';

  if (next === 'todo') {
    db.prepare("DELETE FROM user_progress WHERE user_id = ? AND entity_type = 'topic' AND entity_id = ?").run(linked.id, topicId);
  } else {
    db.prepare(`
      INSERT INTO user_progress (user_id, entity_type, entity_id, status, updated_at)
      VALUES (?, 'topic', ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(user_id, entity_type, entity_id) DO UPDATE SET status = excluded.status, updated_at = CURRENT_TIMESTAMP
    `).run(linked.id, topicId, next);
  }

  const label = next === 'done' ? '✅ Выучено' : next === 'repeat' ? '🔁 Повторить' : '▫️ Сброшено';
  await ctx.answerCallbackQuery({ text: label });
  const view = await renderDisciplineMessage(ctx.from.id, discId, sem);
  if (view) {
    await ctx.editMessageText(view.text, view.kb ? { reply_markup: view.kb } : undefined).catch(() => {});
  }
});

bot.command('catalog', async ctx => {
  const group = getUserGroup(ctx.from.id);
  const rows = group
    ? db.prepare(`
        ${MATERIAL_QUERY}
        WHERE m.status = 'approved'
          AND (m.group_id = ? OR (m.scope = 'speciality' AND m.speciality_id = ? AND m.level_code = ?) OR m.scope = 'subject')
        ORDER BY
          CASE WHEN m.group_id = ? THEN 0 WHEN m.scope = 'speciality' AND m.speciality_id = ? THEN 1 ELSE 2 END,
          m.created_at DESC
        LIMIT 10
      `).all(group.id, group.speciality_id, group.level_code, group.id, group.speciality_id)
    : db.prepare(`${MATERIAL_QUERY} WHERE m.status = 'approved' ORDER BY m.created_at DESC LIMIT 10`).all();

  if (!rows.length) {
    return ctx.reply(`Пока нет опубликованных материалов. Загрузи первый на сайте: ${siteUrl}/#upload`);
  }

  const kb = new InlineKeyboard();
  rows.forEach(x => kb.text(`[${scopeText(x)}] ${x.title}`.slice(0, 60), `mat:${x.id}`).row());
  const header = group
    ? `Последние материалы для ${group.raw_code} (и общие):`
    : 'Последние материалы StudyVault:';
  await ctx.reply(header, { reply_markup: kb });
});

bot.command('search', async ctx => {
  const q = normalizeName(ctx.match?.trim() || '');
  if (!q) return ctx.reply('Напиши запрос после команды: /search алгебра');

  const all = db.prepare(`${MATERIAL_QUERY} WHERE m.status = 'approved' ORDER BY m.created_at DESC`).all();
  const rows = all.filter(m =>
    normalizeName(`${m.title} ${m.subject} ${m.tags} ${m.group_code || ''} ${m.discipline_name || ''} ${m.topic_title || ''}`).includes(q)
  ).slice(0, 10);

  if (!rows.length) return ctx.reply(`По запросу «${ctx.match.trim()}» ничего не найдено.`);
  const kb = new InlineKeyboard();
  rows.forEach(x => kb.text(`[${scopeText(x)}] ${x.title}`.slice(0, 60), `mat:${x.id}`).row());
  await ctx.reply(`Результаты поиска «${ctx.match.trim()}»:`, { reply_markup: kb });
});

bot.callbackQuery(/^mat:(\d+)$/, async ctx => {
  const item = db.prepare(`${MATERIAL_QUERY} WHERE m.id = ? AND m.status = 'approved'`).get(Number(ctx.match[1]));
  if (!item) return ctx.answerCallbackQuery({ text: 'Материал больше недоступен' });
  await ctx.answerCallbackQuery();

  const caption =
    `📚 ${item.title}\n` +
    `Контекст: ${scopeText(item)}\n` +
    `Предмет: ${item.discipline_name || item.subject} · ${item.semester} сем.` +
    (item.topic_title ? `\nТема: ${item.topic_title}` : '') +
    `\nФайл: ${item.original_name}`;

  const filePath = path.resolve(uploadDir, item.file_name);
  if (isPathInsideDir(uploadDir, filePath) && fs.existsSync(filePath)) {
    try {
      await ctx.replyWithDocument(new InputFile(filePath, item.original_name), { caption });
      db.prepare('UPDATE materials SET downloads = COALESCE(downloads, 0) + 1 WHERE id = ?').run(item.id);
      return;
    } catch (err) {
      console.error('Ошибка отправки файла:', err.message);
    }
  }
  await ctx.reply(`${caption}\n\nСкачать на сайте: ${siteUrl}`);
});

bot.command('admin', async ctx => {
  if (!isAdmin(ctx)) return ctx.reply('⛔ Нет доступа. Обратись к главному администратору — он выдаст роль через /addmod или в веб-админке.');
  const users = db.prepare('SELECT COUNT(*) n FROM users').get().n;
  const total = db.prepare('SELECT COUNT(*) n FROM materials').get().n;
  const pending = db.prepare("SELECT COUNT(*) n FROM materials WHERE status='pending'").get().n;
  const groups = db.prepare('SELECT COUNT(*) n FROM groups').get().n;
  const curricula = db.prepare('SELECT COUNT(*) n FROM curricula').get().n;
  const topics = db.prepare('SELECT COUNT(*) n FROM topics').get().n;
  const ownerHint = isOwner(ctx)
    ? '\n\nУправление модераторами (без перезапуска):\n/mods — список модераторов\n/addmod <tg_id> — выдать роль модератора\n/delmod <tg_id> — снять роль модератора'
    : '';
  await ctx.reply(
    `🛠 StudyVault Admin (${getTelegramRole(ctx.from.id)})\n` +
    `Пользователей: ${users}\n` +
    `Материалов: ${total} (на модерации: ${pending})\n` +
    `Групп: ${groups} · УП: ${curricula} · Тем: ${topics}\n\n` +
    `/pending — очередь модерации\n/stats — статистика${ownerHint}`
  );
});

bot.command('mods', async ctx => {
  if (!isOwner(ctx)) return ctx.reply('⛔ Только для главного администратора.');
  const dbStaff = db.prepare("SELECT telegram_id, username, first_name, role FROM telegram_profiles WHERE role IN ('moderator','admin') ORDER BY role, telegram_id").all();
  const envLine = admins.size ? Array.from(admins).map(id => `• ${id} — admin (.env)`).join('\n') : '• нет';
  const dbLine = dbStaff.length
    ? dbStaff.map(p => `• ${p.telegram_id}${p.username ? ` (@${p.username})` : p.first_name ? ` (${p.first_name})` : ''} — ${p.role}`).join('\n')
    : '• нет';
  await ctx.reply(
    `👥 Модераторы и админы Telegram:\n\nИз .env (главные):\n${envLine}\n\nИз базы (без перезапуска):\n${dbLine}\n\n` +
    'Добавить: /addmod <tg_id>\nУбрать: /delmod <tg_id>'
  );
});

bot.command('addmod', async ctx => {
  if (!isOwner(ctx)) return ctx.reply('⛔ Только для главного администратора.');
  const tgId = (ctx.match || '').trim();
  if (!/^\d{3,20}$/.test(tgId)) {
    return ctx.reply('Укажи числовой Telegram ID: /addmod 123456789\n(Узнать его можно в /admin → Пользователи → Telegram-модераторы.)');
  }
  db.prepare(`
    INSERT INTO telegram_profiles (telegram_id, role, updated_at)
    VALUES (?, 'moderator', CURRENT_TIMESTAMP)
    ON CONFLICT(telegram_id) DO UPDATE SET
      role = CASE WHEN telegram_profiles.role = 'admin' THEN 'admin' ELSE 'moderator' END,
      updated_at = CURRENT_TIMESTAMP
  `).run(tgId);
  db.prepare('INSERT INTO audit_log(actor,action,details) VALUES(?,?,?)')
    .run(`telegram:${ctx.from.id}`, 'tg_role_updated', `${tgId}:moderator`);
  await ctx.reply(`✅ Пользователю ${tgId} выдана роль moderator — действует сразу, без перезапуска.`);
});

bot.command('delmod', async ctx => {
  if (!isOwner(ctx)) return ctx.reply('⛔ Только для главного администратора.');
  const tgId = (ctx.match || '').trim();
  if (!/^\d{3,20}$/.test(tgId)) {
    return ctx.reply('Укажи числовой Telegram ID: /delmod 123456789');
  }
  if (admins.has(tgId)) {
    return ctx.reply('⚠️ Этот ID закреплён в .env — снять его можно только там.');
  }
  db.prepare("UPDATE telegram_profiles SET role = 'user', updated_at = CURRENT_TIMESTAMP WHERE telegram_id = ?").run(tgId);
  db.prepare('INSERT INTO audit_log(actor,action,details) VALUES(?,?,?)')
    .run(`telegram:${ctx.from.id}`, 'tg_role_updated', `${tgId}:user`);
  await ctx.reply(`✅ Роль модератора для ${tgId} снята.`);
});

bot.command('stats', ctx => {
  if (!isAdmin(ctx)) return ctx.reply('⛔ Нет доступа.');
  const users = db.prepare('SELECT COUNT(*) n FROM users').get().n;
  const usersWithGroup = db.prepare('SELECT COUNT(*) n FROM users WHERE group_id IS NOT NULL').get().n;
  const banned = db.prepare('SELECT COUNT(*) n FROM users WHERE is_banned = 1').get().n;
  const new7d = db.prepare("SELECT COUNT(*) n FROM users WHERE created_at >= datetime('now','-7 days')").get().n;
  const tgUsers = db.prepare('SELECT COUNT(*) n FROM telegram_profiles').get().n;
  const tgWithGroup = db.prepare('SELECT COUNT(*) n FROM telegram_profiles WHERE group_id IS NOT NULL').get().n;

  const materials = db.prepare('SELECT COUNT(*) n FROM materials').get().n;
  const approved = db.prepare("SELECT COUNT(*) n FROM materials WHERE status='approved'").get().n;
  const pending = db.prepare("SELECT COUNT(*) n FROM materials WHERE status='pending'").get().n;
  const rejected = db.prepare("SELECT COUNT(*) n FROM materials WHERE status='rejected'").get().n;
  const downloads = db.prepare('SELECT COALESCE(SUM(downloads),0) n FROM materials').get().n;

  const progDone = db.prepare("SELECT COUNT(*) n FROM user_progress WHERE status='done'").get().n;
  const progRepeat = db.prepare("SELECT COUNT(*) n FROM user_progress WHERE status='repeat'").get().n;

  const groups = db.prepare('SELECT COUNT(*) n FROM groups').get().n;
  const curricula = db.prepare('SELECT COUNT(*) n FROM curricula').get().n;
  const disciplines = db.prepare('SELECT COUNT(*) n FROM disciplines').get().n;
  const topics = db.prepare('SELECT COUNT(*) n FROM topics').get().n;

  const topGroups = db.prepare(`
    SELECT g.raw_code, COUNT(*) AS cnt
    FROM (
      SELECT group_id FROM users WHERE group_id IS NOT NULL
      UNION ALL
      SELECT group_id FROM telegram_profiles WHERE group_id IS NOT NULL
    ) u
    JOIN groups g ON g.id = u.group_id
    GROUP BY g.id ORDER BY cnt DESC LIMIT 5
  `).all();

  const dbPath = path.resolve(__dirname, '../data/studyvault.db');
  const dbMb = fs.existsSync(dbPath) ? (fs.statSync(dbPath).size / 1024 / 1024).toFixed(2) : '0';
  const up = getUploadsUsage(uploadDir);
  const upMb = (up.bytes / 1024 / 1024).toFixed(1);
  const limMb = Math.round(up.limitBytes / 1024 / 1024);
  const warn = up.percent >= 80 ? ' ⚠️' : '';

  const topLine = topGroups.length
    ? `\n\n👥 Топ групп:\n` + topGroups.map(g => `• ${g.raw_code} — ${g.cnt}`).join('\n')
    : '';

  ctx.reply(
    `📊 Подробная статистика StudyVault\n\n` +
    `👤 Аудитория\n` +
    `• Сайт: ${users} (с группой: ${usersWithGroup}, бан: ${banned}, +${new7d} за 7 дн.)\n` +
    `• Telegram: ${tgUsers} (с группой: ${tgWithGroup})\n\n` +
    `📚 Контент\n` +
    `• Материалов: ${materials} (✅ ${approved} · ⏳ ${pending} · ❌ ${rejected})\n` +
    `• Скачиваний всего: ${downloads}\n\n` +
    `🎯 Подготовка к сессии\n` +
    `• Выучено тем: ${progDone} · На повторе: ${progRepeat}\n\n` +
    `🏛 База СКФУ (${dbMb} МБ)\n` +
    `• Групп: ${groups} · УП: ${curricula} · Дисциплин: ${disciplines} · Тем: ${topics}\n` +
    `• Хранилище uploads/: ${upMb} / ${limMb} МБ (${up.percent}%${warn}), файлов: ${up.files}` +
    topLine
  );
});

bot.command('pending', async ctx => {
  if (!isAdmin(ctx)) return ctx.reply('⛔ Нет доступа.');
  const rows = db.prepare(`${MATERIAL_QUERY} WHERE m.status = 'pending' ORDER BY m.created_at LIMIT 10`).all();
  if (!rows.length) return ctx.reply('Очередь модерации пуста.');
  for (const m of rows) {
    const kb = new InlineKeyboard()
      .text('👁 Открыть файл', `preview:${m.id}`).row()
      .text('✅ Опубликовать', `approve:${m.id}`)
      .text('❌ Отклонить', `reject:${m.id}`);
    await ctx.reply(
      `#${m.id} · [${scopeText(m)}] · ${m.semester} сем.\n` +
      `${m.discipline_name || m.subject}\n` +
      `${m.title}\n` +
      `Автор: ${m.author || '—'} · Файл: ${m.original_name}`,
      { reply_markup: kb }
    );
  }
});

bot.callbackQuery(/^preview:(\d+)$/, async ctx => {
  if (!isAdmin(ctx)) return ctx.answerCallbackQuery({ text: 'Нет доступа' });
  const item = db.prepare(`${MATERIAL_QUERY} WHERE m.id = ?`).get(Number(ctx.match[1]));
  if (!item) return ctx.answerCallbackQuery({ text: 'Материал не найден' });
  const filePath = path.resolve(uploadDir, item.file_name);
  if (!isPathInsideDir(uploadDir, filePath) || !fs.existsSync(filePath)) {
    return ctx.answerCallbackQuery({ text: 'Файл отсутствует на сервере', show_alert: true });
  }
  await ctx.answerCallbackQuery({ text: 'Отправляю файл…' });
  await ctx.replyWithDocument(new InputFile(filePath, item.original_name), {
    caption: `👁 Предпросмотр #${item.id} (${item.status})\n${item.title} · ${item.discipline_name || item.subject}`
  });
});

for (const status of ['approved', 'rejected']) {
  bot.callbackQuery(new RegExp(`^${status === 'approved' ? 'approve' : 'reject'}:(\\d+)$`), async ctx => {
    if (!isAdmin(ctx)) return ctx.answerCallbackQuery({ text: 'Нет доступа' });
    const id = Number(ctx.match[1]);
    db.prepare('UPDATE materials SET status = ? WHERE id = ?').run(status, id);
    db.prepare('INSERT INTO audit_log(actor,action,details) VALUES(?,?,?)')
      .run(`telegram:${ctx.from.id}`, 'material_status', `${id}:${status}`);
    await ctx.answerCallbackQuery({ text: status === 'approved' ? 'Опубликовано' : 'Отклонено' });
    await ctx.editMessageReplyMarkup({ reply_markup: new InlineKeyboard() });
  });
}

// ---------- Загрузка конспектов прямо через Telegram ----------
bot.command('upload', ctx =>
  ctx.reply(
    '📤 Как загрузить конспект прямо здесь:\n\n' +
    'Просто отправь в этот чат файл (PDF, DOC, DOCX, PNG, JPG, TXT, MD) или фотографию — до 20 МБ.\n' +
    'Подпись к файлу автоматически подставится как название.\n\n' +
    'Дальше я предложу выбрать кнопками:\n' +
    '1. Кому подходит материал (группе / направлению / общий)\n' +
    '2. Семестр\n' +
    '3. Дисциплину (из учебного плана твоей группы или вручную)\n\n' +
    'После этого материал сразу улетит в /pending на модерацию.'
  )
);

function renderUploadScopeStep(draft, group) {
  const kb = new InlineKeyboard();
  if (group) {
    kb.text(`👥 Моей группе (${group.raw_code})`, 'up:scope:group').row();
    kb.text('🎓 Всему направлению', 'up:scope:speciality').row();
  }
  kb.text('🌐 Общий по дисциплине', 'up:scope:subject').row();
  kb.text('❌ Отмена', 'up:cancel');
  return {
    text:
      `📤 Загрузка: ${draft.title}\n` +
      `Файл: ${draft.originalName}\n\n` +
      'Кому подходит этот материал?',
    kb
  };
}

function renderUploadSemesterStep(draft, group) {
  const currentSem = group ? getCurrentSemester(group.enrollment_year) : null;
  const kb = new InlineKeyboard();
  for (let s = 1; s <= 8; s++) {
    const label = currentSem === s ? `• ${s} •` : String(s);
    kb.text(label, `up:sem:${s}`);
    if (s === 4 || s === 8) kb.row();
  }
  kb.text('❌ Отмена', 'up:cancel');
  return {
    text: `📤 «${draft.title}»\n\nВыбери семестр:`,
    kb
  };
}

function renderUploadDisciplineStep(draft, group, page = 0) {
  let discs = [];
  if (group) {
    const cur = findCurriculumForGroup(group);
    if (cur) {
      discs = db.prepare(`
        SELECT d.id, d.name, cd.code_index
        FROM curriculum_disciplines cd
        JOIN disciplines d ON d.id = cd.discipline_id
        WHERE cd.curriculum_id = ? AND cd.semester = ?
        ORDER BY d.name
      `).all(cur.id, draft.semester);
    }
  }
  draft.disciplineOptions = discs;

  if (!discs.length) {
    draft.step = 'discipline_text';
    const kb = new InlineKeyboard().text('❌ Отмена', 'up:cancel');
    return {
      text:
        `📤 «${draft.title}» · ${draft.semester} сем.\n\n` +
        'Напиши следующим сообщением название дисциплины (например: Алгебра или Математический анализ):',
      kb
    };
  }

  const pageSize = 8;
  const totalPages = Math.max(1, Math.ceil(discs.length / pageSize));
  const safePage = Math.max(0, Math.min(page, totalPages - 1));
  const slice = discs.slice(safePage * pageSize, safePage * pageSize + pageSize);
  const kb = new InlineKeyboard();
  slice.forEach((d, i) => {
    const idx = safePage * pageSize + i;
    kb.text(truncateLabel(d.name, 48), `up:disc:${idx}`).row();
  });
  if (totalPages > 1) {
    if (safePage > 0) kb.text('‹', `up:dpage:${safePage - 1}`);
    kb.text(`${safePage + 1}/${totalPages}`, 'grp:noop');
    if (safePage < totalPages - 1) kb.text('›', `up:dpage:${safePage + 1}`);
    kb.row();
  }
  kb.text('✏️ Ввести вручную', 'up:disc_custom').text('❌ Отмена', 'up:cancel');
  return {
    text: `📤 «${draft.title}» · ${draft.semester} сем.\n\nВыбери дисциплину:`,
    kb
  };
}

async function finalizeTelegramUpload(ctx, draft) {
  const tgId = String(ctx.from.id);
  const userGroup = getUserGroup(tgId);
  const linkedUser = db.prepare('SELECT id, email FROM users WHERE telegram_id = ?').get(tgId);

  const fileInfo = await ctx.api.getFile(draft.fileId);
  if (!fileInfo.file_path) throw new Error('Telegram не вернул путь к файлу');
  const dlUrl = `https://api.telegram.org/file/bot${token}/${fileInfo.file_path}`;
  const resp = await fetch(dlUrl);
  if (!resp.ok) throw new Error(`Не удалось скачать файл из Telegram (HTTP ${resp.status})`);

  const buf = Buffer.from(await resp.arrayBuffer());
  if (buf.length > MAX_TELEGRAM_FILE_BYTES) {
    throw new Error('Файл превышает лимит 20 МБ');
  }
  const usageNow = getUploadsUsage(uploadDir);
  if (usageNow.bytes + buf.length > MAX_UPLOADS_BYTES) {
    throw new Error('Хранилище сервера переполнено — сообщите администратору');
  }

  const diskName = `${Date.now()}-${randomUUID()}${draft.ext}`;
  const diskPath = path.resolve(uploadDir, diskName);
  if (!isPathInsideDir(uploadDir, diskPath)) {
    throw new Error('Некорректный путь сохранения файла');
  }

  fs.writeFileSync(diskPath, buf);
  if (!validateFileSignature(diskPath, draft.ext)) {
    try { fs.unlinkSync(diskPath); } catch {}
    throw new Error('Содержимое файла не соответствует указанному расширению');
  }

  let groupId = null;
  let specialityId = null;
  let instituteId = null;
  let levelCode = null;
  let enrollmentYear = null;
  const scope = draft.scope || 'subject';

  if (scope === 'group' && userGroup) {
    groupId = userGroup.id;
    specialityId = userGroup.speciality_id;
    instituteId = userGroup.institute_id;
    levelCode = userGroup.level_code;
    enrollmentYear = userGroup.enrollment_year;
  } else if (scope === 'speciality' && userGroup) {
    specialityId = userGroup.speciality_id;
    instituteId = userGroup.institute_id;
    levelCode = userGroup.level_code;
    enrollmentYear = userGroup.enrollment_year;
  }

  const title = String(draft.title || draft.originalName).trim().slice(0, 160);
  const subject = String(draft.subject || '').trim().slice(0, 100);
  const semester = Number(draft.semester);
  const safeOriginal = sanitizeOriginalName(draft.originalName);

  const result = db.prepare(`
    INSERT INTO materials (
      title, subject, semester, tags, file_name, original_name, uploaded_by,
      scope, group_id, speciality_id, institute_id, level_code, enrollment_year, discipline_id, topic_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
  `).run(
    title,
    subject,
    semester,
    JSON.stringify(['telegram']),
    diskName,
    safeOriginal,
    linkedUser ? linkedUser.id : null,
    scope,
    groupId,
    specialityId,
    instituteId,
    levelCode,
    enrollmentYear,
    draft.disciplineId || null
  );

  const matId = Number(result.lastInsertRowid);
  const actorTag = ctx.from.username ? `telegram:${tgId} (@${ctx.from.username})` : `telegram:${tgId}`;
  db.prepare('INSERT INTO audit_log(actor,action,details) VALUES(?,?,?)')
    .run(actorTag, 'material_submitted_tg', `${matId}:${title}`);

  clearDraft(tgId);

  const scopeLabel = scope === 'group' && userGroup
    ? userGroup.raw_code
    : scope === 'speciality' && userGroup
      ? userGroup.speciality_name
      : 'Общий';

  // Уведомляем всех админов и модераторов (из .env + из БД без перезапуска)
  for (const adminId of getAllStaffTelegramIds()) {
    try {
      const kb = new InlineKeyboard()
        .text('👁 Открыть файл', `preview:${matId}`).row()
        .text('✅ Опубликовать', `approve:${matId}`)
        .text('❌ Отклонить', `reject:${matId}`);
      await ctx.api.sendMessage(
        adminId,
        `🆕 Новый материал на модерацию #${matId}\n` +
        `[${scopeLabel}] · ${semester} сем.\n` +
        `Предмет: ${subject}\n` +
        `Название: ${title}\n` +
        `Файл: ${safeOriginal}\n` +
        `От: ${ctx.from.first_name || ''}${ctx.from.username ? ` (@${ctx.from.username})` : ''} [${tgId}]`,
        { reply_markup: kb }
      );
    } catch (err) {
      console.error(`Не удалось уведомить админа ${adminId}:`, err.message);
    }
  }

  return { matId, title, subject, semester, scopeLabel, safeOriginal };
}

function startUploadDraft(ctx, { fileId, fileSize, originalName, ext }) {
  const tgId = String(ctx.from.id);
  awaitingGroupSearch.delete(tgId);

  if (fileSize && fileSize > MAX_TELEGRAM_FILE_BYTES) {
    return ctx.reply('⚠️ Файл больше 20 МБ — Telegram Bot API не позволяет его скачать. Загрузи этот файл через сайт (до 25 МБ).');
  }
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return ctx.reply(
      `⚠️ Формат «${ext || 'без расширения'}» не поддерживается.\n` +
      'Допустимые форматы: PDF, DOC, DOCX, PNG, JPG, TXT, MD.'
    );
  }

  const caption = (ctx.message.caption || '').trim();
  const baseTitle = path.basename(originalName, ext).replace(/[_-]+/g, ' ').trim();
  const suggestedTitle = (caption || baseTitle || 'Конспект').slice(0, 160);

  const draft = {
    createdAt: Date.now(),
    step: 'title',
    fileId,
    originalName: sanitizeOriginalName(originalName),
    ext,
    title: suggestedTitle,
    scope: 'subject',
    semester: null,
    subject: null,
    disciplineId: null,
    disciplineOptions: []
  };
  uploadDrafts.set(tgId, draft);

  const kb = new InlineKeyboard()
    .text(`✅ Оставить: ${truncateLabel(suggestedTitle, 32)}`, 'up:title_ok').row()
    .text('❌ Отмена', 'up:cancel');

  return ctx.reply(
    `📤 Файл получен: ${draft.originalName}\n\n` +
    `Название: «${draft.title}»\n` +
    'Нажми кнопку ниже, чтобы оставить это название, или отправь другое текстом:',
    { reply_markup: kb }
  );
}

bot.on('message:document', async ctx => {
  const doc = ctx.message.document;
  const originalName = doc.file_name || 'document.pdf';
  const ext = path.extname(originalName).toLowerCase();
  return startUploadDraft(ctx, {
    fileId: doc.file_id,
    fileSize: doc.file_size,
    originalName,
    ext
  });
});

bot.on('message:photo', async ctx => {
  const photos = ctx.message.photo;
  const best = photos[photos.length - 1];
  const originalName = `photo_${Date.now()}.jpg`;
  return startUploadDraft(ctx, {
    fileId: best.file_id,
    fileSize: best.file_size,
    originalName,
    ext: '.jpg'
  });
});

bot.callbackQuery('up:cancel', async ctx => {
  clearDraft(ctx.from.id);
  await ctx.answerCallbackQuery({ text: 'Отменено' });
  await ctx.editMessageText('❌ Загрузка отменена.');
});

bot.callbackQuery('up:title_ok', async ctx => {
  const draft = getDraft(ctx.from.id);
  if (!draft) return ctx.answerCallbackQuery({ text: 'Черновик истёк — отправь файл заново' });
  draft.step = 'scope';
  const view = renderUploadScopeStep(draft, getUserGroup(ctx.from.id));
  await ctx.answerCallbackQuery();
  await ctx.editMessageText(view.text, { reply_markup: view.kb });
});

bot.callbackQuery(/^up:scope:(group|speciality|subject)$/, async ctx => {
  const draft = getDraft(ctx.from.id);
  if (!draft) return ctx.answerCallbackQuery({ text: 'Черновик истёк — отправь файл заново' });
  draft.scope = ctx.match[1];
  draft.step = 'semester';
  const view = renderUploadSemesterStep(draft, getUserGroup(ctx.from.id));
  await ctx.answerCallbackQuery();
  await ctx.editMessageText(view.text, { reply_markup: view.kb });
});

bot.callbackQuery(/^up:sem:([1-8])$/, async ctx => {
  const draft = getDraft(ctx.from.id);
  if (!draft) return ctx.answerCallbackQuery({ text: 'Черновик истёк — отправь файл заново' });
  draft.semester = Number(ctx.match[1]);
  draft.step = 'discipline';
  const view = renderUploadDisciplineStep(draft, getUserGroup(ctx.from.id), 0);
  await ctx.answerCallbackQuery();
  await ctx.editMessageText(view.text, { reply_markup: view.kb });
});

bot.callbackQuery(/^up:dpage:(\d+)$/, async ctx => {
  const draft = getDraft(ctx.from.id);
  if (!draft) return ctx.answerCallbackQuery({ text: 'Черновик истёк — отправь файл заново' });
  const view = renderUploadDisciplineStep(draft, getUserGroup(ctx.from.id), Number(ctx.match[1]));
  await ctx.answerCallbackQuery();
  await ctx.editMessageText(view.text, { reply_markup: view.kb });
});

bot.callbackQuery('up:disc_custom', async ctx => {
  const draft = getDraft(ctx.from.id);
  if (!draft) return ctx.answerCallbackQuery({ text: 'Черновик истёк — отправь файл заново' });
  draft.step = 'discipline_text';
  await ctx.answerCallbackQuery();
  await ctx.editMessageText(
    `📤 «${draft.title}» · ${draft.semester} сем.\n\n` +
    'Напиши следующим сообщением название дисциплины:',
    { reply_markup: new InlineKeyboard().text('❌ Отмена', 'up:cancel') }
  );
});

bot.callbackQuery(/^up:disc:(\d+)$/, async ctx => {
  const draft = getDraft(ctx.from.id);
  if (!draft) return ctx.answerCallbackQuery({ text: 'Черновик истёк — отправь файл заново' });
  const chosen = draft.disciplineOptions?.[Number(ctx.match[1])];
  if (!chosen) return ctx.answerCallbackQuery({ text: 'Дисциплина не найдена' });
  draft.subject = chosen.name;
  draft.disciplineId = chosen.id;
  await ctx.answerCallbackQuery({ text: 'Сохраняем…' });
  try {
    const saved = await finalizeTelegramUpload(ctx, draft);
    await ctx.editMessageText(
      `✅ Отправлено на модерацию (#${saved.matId})!\n\n` +
      `Название: ${saved.title}\n` +
      `Предмет: ${saved.subject} · ${saved.semester} сем.\n` +
      `Контекст: ${saved.scopeLabel}\n` +
      `Файл: ${saved.safeOriginal}\n\n` +
      'После проверки администратором материал появится в /catalog и на сайте.'
    );
  } catch (err) {
    clearDraft(ctx.from.id);
    await ctx.editMessageText(`⚠️ Не удалось сохранить материал: ${err.message}`);
  }
});

// Обычный текст в режиме поиска группы или загрузки конспекта
bot.on('message:text', async ctx => {
  const text = ctx.message.text.trim();
  if (!text || text.startsWith('/')) return;
  const tgId = String(ctx.from.id);

  const draft = getDraft(tgId);
  if (draft && draft.step === 'title') {
    draft.title = text.slice(0, 160);
    draft.step = 'scope';
    const view = renderUploadScopeStep(draft, getUserGroup(tgId));
    return ctx.reply(view.text, { reply_markup: view.kb });
  }
  if (draft && draft.step === 'discipline_text') {
    draft.subject = text.slice(0, 100);
    draft.disciplineId = null;
    const waitMsg = await ctx.reply('Сохраняем файл и отправляем на модерацию…');
    try {
      const saved = await finalizeTelegramUpload(ctx, draft);
      return ctx.api.editMessageText(
        waitMsg.chat.id,
        waitMsg.message_id,
        `✅ Отправлено на модерацию (#${saved.matId})!\n\n` +
        `Название: ${saved.title}\n` +
        `Предмет: ${saved.subject} · ${saved.semester} сем.\n` +
        `Контекст: ${saved.scopeLabel}\n` +
        `Файл: ${saved.safeOriginal}\n\n` +
        'После проверки администратором материал появится в /catalog и на сайте.'
      );
    } catch (err) {
      clearDraft(tgId);
      return ctx.api.editMessageText(
        waitMsg.chat.id,
        waitMsg.message_id,
        `⚠️ Не удалось сохранить материал: ${err.message}`
      );
    }
  }

  if (awaitingGroupSearch.has(tgId)) {
    awaitingGroupSearch.delete(tgId);
    return replyGroupSearch(ctx, text);
  }
});

bot.catch(err => console.error('Telegram bot error:', err));

await bot.api.setMyCommands([
  { command: 'start', description: 'Меню и статус группы' },
  { command: 'group', description: 'Выбрать учебную группу кнопками или поиском' },
  { command: 'session', description: 'Дисциплины, темы и материалы семестра' },
  { command: 'progress', description: 'Мой прогресс подготовки (общий с сайтом)' },
  { command: 'upload', description: 'Загрузить конспект или фото на модерацию' },
  { command: 'linkacc', description: 'Привязать аккаунт сайта по коду' },
  { command: 'privacy', description: 'Политика обработки ПДн (152-ФЗ)' },
  { command: 'catalog', description: 'Последние материалы' },
  { command: 'search', description: 'Поиск по предметам и темам' },
  { command: 'link', description: 'Ссылка на сайт StudyVault' },
  { command: 'pending', description: 'Модерация (админ)' },
  { command: 'stats', description: 'Статистика (админ)' }
]).catch(() => {});

process.once('SIGINT', () => bot.stop());
process.once('SIGTERM', () => bot.stop());

await bot.start({
  timeoutSeconds: 15,
  allowed_updates: ['message', 'callback_query'],
  onStart: info => console.log(`StudyVault Telegram bot запущен: @${info.username} (ожидаю команды...)`)
});
