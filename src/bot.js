import 'dotenv/config';
import { Bot, InlineKeyboard } from 'grammy';
import { db } from './db.js';

const token = process.env.TELEGRAM_BOT_TOKEN;
if (!token) throw new Error('Добавьте TELEGRAM_BOT_TOKEN в .env');
const admins = new Set((process.env.TELEGRAM_ADMIN_IDS || '').split(',').map(x=>x.trim()).filter(Boolean));
const bot = new Bot(token);
const isAdmin = ctx => admins.has(String(ctx.from?.id));

bot.command('start', async ctx => ctx.reply(
 'Привет! Это StudyVault — твоя библиотека учебных материалов.\n\n' +
 'Команды:\n/catalog — каталог материалов\n/search запрос — поиск\n/link — адрес локального сайта\n/admin — панель администратора'
));
bot.command('link', ctx => ctx.reply('Локальный сайт: http://localhost:3000\nОн доступен только на компьютере, где запущен сервер.'));
bot.command('catalog', async ctx => {
 const rows=db.prepare("SELECT id,title,subject,semester FROM materials WHERE status='approved' ORDER BY created_at DESC LIMIT 10").all();
 if(!rows.length) return ctx.reply('Пока нет опубликованных материалов.');
 const kb=new InlineKeyboard(); rows.forEach(x=>kb.text(`${x.subject}: ${x.title}`.slice(0,60),`mat:${x.id}`).row());
 ctx.reply('Последние материалы StudyVault:',{reply_markup:kb});
});
bot.command('search', async ctx => {
 const q=ctx.match?.trim(); if(!q) return ctx.reply('Напиши запрос после команды: /search матанализ');
 const rows=db.prepare("SELECT id,title,subject,semester FROM materials WHERE status='approved' AND (title LIKE ? OR subject LIKE ? OR tags LIKE ?) LIMIT 8").all(`%${q}%`,`%${q}%`,`%${q}%`);
 if(!rows.length) return ctx.reply('Ничего не найдено.');
 const kb=new InlineKeyboard(); rows.forEach(x=>kb.text(`${x.subject}: ${x.title}`.slice(0,60),`mat:${x.id}`).row());
 ctx.reply(`Результаты поиска «${q}»:`,{reply_markup:kb});
});
bot.callbackQuery(/^mat:(\d+)$/, async ctx=>{
 const item=db.prepare("SELECT id,title,subject,semester,original_name FROM materials WHERE id=? AND status='approved'").get(Number(ctx.match[1]));
 if(!item) return ctx.answerCallbackQuery({text:'Материал больше недоступен'});
 await ctx.answerCallbackQuery();
 await ctx.reply(`📚 ${item.title}\nПредмет: ${item.subject}\nСеместр: ${item.semester}\nФайл: ${item.original_name}\n\nОткрой сайт на компьютере, чтобы скачать файл: http://localhost:3000`);
});
bot.command('admin', async ctx=>{
 if(!isAdmin(ctx)) return ctx.reply('⛔ Нет доступа. Ваш Telegram ID не добавлен в TELEGRAM_ADMIN_IDS.');
 const users=db.prepare('SELECT COUNT(*) n FROM users').get().n;
 const total=db.prepare('SELECT COUNT(*) n FROM materials').get().n;
 const pending=db.prepare("SELECT COUNT(*) n FROM materials WHERE status='pending'").get().n;
 ctx.reply(`🛠 StudyVault Admin\nПользователей: ${users}\nМатериалов: ${total}\nНа модерации: ${pending}\n\n/pending — очередь модерации\n/stats — статистика`);
});
bot.command('stats',ctx=>{
 if(!isAdmin(ctx)) return ctx.reply('⛔ Нет доступа.');
 const users=db.prepare('SELECT COUNT(*) n FROM users').get().n;
 const materials=db.prepare('SELECT COUNT(*) n FROM materials').get().n;
 const approved=db.prepare("SELECT COUNT(*) n FROM materials WHERE status='approved'").get().n;
 ctx.reply(`📊 Статистика\nПользователи: ${users}\nМатериалы: ${materials}\nОпубликовано: ${approved}`);
});
bot.command('pending',async ctx=>{
 if(!isAdmin(ctx)) return ctx.reply('⛔ Нет доступа.');
 const rows=db.prepare("SELECT id,title,subject FROM materials WHERE status='pending' ORDER BY created_at LIMIT 10").all();
 if(!rows.length) return ctx.reply('Очередь пуста.');
 for(const m of rows){
  const kb=new InlineKeyboard().text('Опубликовать',`approve:${m.id}`).text('Отклонить',`reject:${m.id}`);
  await ctx.reply(`#${m.id} · ${m.subject}\n${m.title}`,{reply_markup:kb});
 }
});
for(const status of ['approved','rejected']) bot.callbackQuery(new RegExp(`^${status==='approved'?'approve':'reject'}:(\\d+)$`),async ctx=>{
 if(!isAdmin(ctx)) return ctx.answerCallbackQuery({text:'Нет доступа'});
 const id=Number(ctx.match[1]); db.prepare('UPDATE materials SET status=? WHERE id=?').run(status,id);
 db.prepare('INSERT INTO audit_log(actor,action,details) VALUES(?,?,?)').run(`telegram:${ctx.from.id}`,'material_status',`${id}:${status}`);
 await ctx.answerCallbackQuery({text:status==='approved'?'Опубликовано':'Отклонено'});
 await ctx.editMessageReplyMarkup({reply_markup:new InlineKeyboard()});
});

bot.catch(err=>console.error('Telegram bot error:',err));
await bot.start();
console.log('StudyVault Telegram bot запущен');
