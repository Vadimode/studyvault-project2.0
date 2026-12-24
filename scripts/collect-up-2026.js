import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { db } from '../src/db.js';
import { normalizeName } from '../src/academic.js';

/**
 * Автосборщик только учебных планов (УП) с sveden.ncfu.ru (без скачивания сотен РПД).
 * Временные PDF сохраняются в os.tmpdir() и удаляются сразу после парсинга.
 *
 * Примеры:
 *   npm run collect:up -- --dry-run
 *   npm run collect:up -- --code=09.03 --skip-existing
 *   npm run collect:up -- --limit=10 --skip-existing
 */

const here = path.dirname(fileURLToPath(import.meta.url));
const BASE = 'https://sveden.ncfu.ru';
const EDUOP_URL = `${BASE}/sveden/education/eduop/`;

function getArg(name, fallback = null) {
  const prefix = `--${name}=`;
  const hit = process.argv.find(a => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : fallback;
}

const year = getArg('year', '2026');
const codePrefix = getArg('code', '');
const limit = Number(getArg('limit', '0')) || 0;
const delayMs = Number(getArg('delay', '250')) || 250;
const dryRun = process.argv.includes('--dry-run');
const skipExisting = process.argv.includes('--skip-existing');
const urlsFileArg = getArg('urls-file', path.resolve(here, `../data/up-${year}-urls.json`));

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function loadUpUrls() {
  if (urlsFileArg && fs.existsSync(urlsFileArg)) {
    const arr = JSON.parse(fs.readFileSync(urlsFileArg, 'utf8'));
    if (Array.isArray(arr) && arr.length) return arr;
  }
  console.log(`Загружаю индекс ${EDUOP_URL} (около 45 МБ, может занять ~25 сек)...`);
  const res = await fetch(EDUOP_URL);
  if (!res.ok) throw new Error(`HTTP ${res.status} при загрузке eduop/`);
  const html = await res.text();
  const re = /href="(\/sveden\/files\/[^"]+\.pdf)"/gi;
  const set = new Set();
  let m;
  while ((m = re.exec(html))) {
    const u = m[1];
    if (
      /(?:^|\/)UP[_-][^/]*\.pdf$/i.test(u) &&
      u.includes(year) &&
      !/List_izmenen|Izmenen|KUG|RPV|FOS|_RP_/i.test(u)
    ) {
      set.add(u);
    }
  }
  const urls = Array.from(set).sort();
  if (urlsFileArg) {
    fs.mkdirSync(path.dirname(urlsFileArg), { recursive: true });
    fs.writeFileSync(urlsFileArg, JSON.stringify(urls, null, 2) + '\n', 'utf8');
  }
  return urls;
}

function parseMetaFromPage1(page1Text, sourceUrl) {
  const flat = page1Text.replace(/\r/g, '');
  const fgosMatch =
    flat.match(/\b(\d{2}\.\d{2}\.\d{2})\s+([А-ЯЁA-Za-z][^\n]{3,140})/) ||
    sourceUrl.match(/(\d{2}\.\d{2}\.\d{2})/);
  const fgosCode = fgosMatch ? fgosMatch[1] : null;
  let specialityName = fgosMatch && fgosMatch[2]
    ? fgosMatch[2].replace(/\s+/g, ' ').trim()
    : '';
  // Отрезаем хвост типа "Профиль:" если попал на ту же строку
  specialityName = specialityName.split(/\s{2,}|Профиль:|Направленность:|УТВЕРЖДАЮ/i)[0].trim();

  const profileMatch = flat.match(/(?:Профиль|Направленность)\s*:\s*([^\n]+)/i);
  const profile = profileMatch ? profileMatch[1].replace(/\s+/g, ' ').trim() : '';

  const formMatch = flat.match(/Форма обучения\s*:\s*([^\n]+)/i);
  const formRaw = (formMatch ? formMatch[1] : '').toLowerCase();
  let formCode = 'о';
  if (/очно[\s-]?заоч/.test(formRaw)) formCode = 'оз';
  else if (/заоч/.test(formRaw)) formCode = 'з';
  else if (/очн/.test(formRaw)) formCode = 'о';

  let levelCode = 'б';
  if (fgosCode && /\.04\./.test(fgosCode)) levelCode = 'м';
  else if (fgosCode && /\.05\./.test(fgosCode)) levelCode = 'с';
  else if (fgosCode && /\.(01|02)\./.test(fgosCode)) levelCode = 'спо';
  else if (fgosCode && /\.03\./.test(fgosCode)) levelCode = 'б';
  else if (/магистр/i.test(flat)) levelCode = 'м';
  else if (/специалитет/i.test(flat)) levelCode = 'с';
  else if (/средн.*проф|спо|колледж/i.test(flat)) levelCode = 'спо';

  let branch = 'Ставрополь';
  if (/невинномыс/i.test(flat.slice(0, 1500))) branch = 'Невинномысск';
  else if (/пятигорс/i.test(flat.slice(0, 1500))) branch = 'Пятигорск';

  return { fgosCode, specialityName, profile, levelCode, formCode, branch, admissionYear: Number(year) };
}

function parseSemesters(val) {
  return String(val || '')
    .replace(/\s+/g, '')
    .split('')
    .map(Number)
    .filter(n => Number.isInteger(n) && n >= 1 && n <= 12);
}

function parseTablePages(pages) {
  const rowRe = /^\s*([+-])\s+((?:Б[123]|ФТД)\.[А-Яа-яA-Za-z0-9.()]+)\s*(.*)$/;
  const out = [];

  for (const page of pages) {
    const lines = page.split('\n');
    const hdrIdx = lines.findIndex(l => l.includes('Индекс') && l.includes('Наименование'));
    if (hdrIdx < 1) continue;
    const hdrPrev = lines[hdrIdx - 1];
    const hdr = lines[hdrIdx];

    const cIndex = hdr.indexOf('Индекс');
    const cName = hdr.indexOf('Наименование');
    const cEkz = hdrPrev.indexOf('Экза');
    const cZachet = hdr.indexOf('Зачет');
    const cZso = hdrPrev.indexOf('Зачет с');
    const cExp = hdrPrev.indexOf('Экспер');
    if ([cIndex, cName, cEkz, cZachet, cZso, cExp].some(x => x < 0)) continue;

    // После "Зачет с оц." может идти КП, КР, Контр. или сразу Экспертное
    const afterZsoCandidates = [hdr.indexOf('КП'), hdr.indexOf('КР'), hdr.indexOf('Контр'), cExp].filter(x => x > cZso);
    const cAfterZso = afterZsoCandidates.length ? Math.min(...afterZsoCandidates) : cExp;

    const nameEnd = cEkz - 1;
    const bEkzZ = Math.floor((cEkz + 2 + cZachet + 2) / 2);
    const bZZso = Math.floor((cZachet + 2 + cZso + 3) / 2);
    const bZsoEnd = Math.floor((cZso + 3 + cAfterZso + 1) / 2);

    const isWrap = l => {
      if (!l || !l.trim() || rowRe.test(l)) return false;
      if (/^\s*(Блок|Обязательная|Часть|Элективные|Дисциплины|Государственная|Учебная|Производственная|Итого|Квалификация|ФТД\.|[+-])/.test(l)) {
        return false;
      }
      const codePart = l.slice(cIndex, Math.max(cIndex, cName - 6)).trim();
      const numPart = l.slice(nameEnd, cExp + 6).trim();
      const namePart = l.slice(Math.max(0, cName - 18), nameEnd).trim();
      return !codePart && !numPart && Boolean(namePart);
    };

    for (let i = hdrIdx + 1; i < lines.length; i++) {
      const line = lines[i];
      const m = rowRe.exec(line);
      if (!m || m[1] !== '+') continue;
      const codeIndex = m[2];
      const codeEnd = line.indexOf(codeIndex) + codeIndex.length;

      const nameParts = [];
      if (isWrap(lines[i - 1])) nameParts.push(lines[i - 1].slice(Math.max(0, cName - 18), nameEnd).trim());
      const mainName = line.slice(codeEnd, nameEnd).trim();
      if (mainName) nameParts.push(mainName);
      if (i + 1 < lines.length && isWrap(lines[i + 1])) nameParts.push(lines[i + 1].slice(Math.max(0, cName - 18), nameEnd).trim());

      const name = nameParts.join(' ').replace(/\s+/g, ' ').trim();
      if (!name) continue;

      const col = (a, b) => (line.length > a ? line.slice(a, Math.min(b, line.length)).trim() : '');
      const ekz = parseSemesters(col(nameEnd, bEkzZ));
      const zach = parseSemesters(col(bEkzZ, bZZso));
      const zso = parseSemesters(col(bZZso, bZsoEnd));

      for (const s of ekz) out.push({ semester: s, codeIndex, name, controlType: 'Экзамен' });
      for (const s of zso) out.push({ semester: s, codeIndex, name, controlType: 'Зачёт с оценкой' });
      for (const s of zach) out.push({ semester: s, codeIndex, name, controlType: 'Зачёт' });
    }
  }

  // Пропускаем строки-обёртки модулей, у которых есть дочерние элементы (например, Б1.В.21 при наличии Б1.В.21.01)
  const allCodes = new Set(out.map(x => x.codeIndex));
  return out.filter(item => {
    const prefix = `${item.codeIndex}.`;
    return !Array.from(allCodes).some(c => c.startsWith(prefix));
  });
}

// SQLite statements
const getExistingByUrl = db.prepare('SELECT id FROM curricula WHERE source_url = ?');
const upsertCurriculum = db.prepare(`
  INSERT INTO curricula (
    fgos_code, speciality_name, profile, level_code, form_code, admission_year, branch, source_url
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(fgos_code, profile, level_code, form_code, admission_year, branch) DO UPDATE SET
    speciality_name = excluded.speciality_name,
    source_url = COALESCE(excluded.source_url, curricula.source_url)
`);
const getCurriculum = db.prepare(`
  SELECT id FROM curricula
  WHERE fgos_code = ? AND profile = ? AND level_code = ? AND form_code IS ? AND admission_year = ? AND branch = ?
`);
const upsertDiscipline = db.prepare(`
  INSERT INTO disciplines (name, normalized_name) VALUES (?, ?)
  ON CONFLICT(normalized_name) DO UPDATE SET name = excluded.name
`);
const getDiscipline = db.prepare('SELECT id FROM disciplines WHERE normalized_name = ?');
const upsertLink = db.prepare(`
  INSERT INTO curriculum_disciplines (curriculum_id, discipline_id, semester, control_type, code_index)
  VALUES (?, ?, ?, ?, ?)
  ON CONFLICT(curriculum_id, discipline_id, semester) DO UPDATE SET
    control_type = COALESCE(excluded.control_type, curriculum_disciplines.control_type),
    code_index = COALESCE(excluded.code_index, curriculum_disciplines.code_index)
`);
const updateSpecFgos = db.prepare(`
  UPDATE specialities
  SET fgos_code = ?
  WHERE fgos_code IS NULL
    AND LOWER(TRIM(name)) = LOWER(TRIM(?))
    AND institute_id IN (SELECT id FROM institutes WHERE branch = ?)
`);

function saveCurriculum(meta, sourceUrl, disciplines) {
  db.exec('BEGIN');
  try {
    upsertCurriculum.run(
      meta.fgosCode,
      meta.specialityName,
      meta.profile,
      meta.levelCode,
      meta.formCode,
      meta.admissionYear,
      meta.branch,
      sourceUrl
    );
    updateSpecFgos.run(meta.fgosCode, meta.specialityName, meta.branch);
    const curId = getCurriculum.get(
      meta.fgosCode, meta.profile, meta.levelCode, meta.formCode, meta.admissionYear, meta.branch
    ).id;
    for (const d of disciplines) {
      const norm = normalizeName(d.name);
      upsertDiscipline.run(d.name, norm);
      const discId = getDiscipline.get(norm).id;
      upsertLink.run(curId, discId, d.semester, d.controlType, d.codeIndex);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

async function main() {
  let urls = await loadUpUrls();
  if (codePrefix) urls = urls.filter(u => u.includes(codePrefix));
  if (skipExisting) urls = urls.filter(u => !getExistingByUrl.get(`${BASE}${u}`));
  if (limit > 0) urls = urls.slice(0, limit);

  console.log(`Найдено УП (${year}) к обработке: ${urls.length}`);
  if (dryRun) {
    urls.slice(0, 30).forEach(u => console.log(' ', `${BASE}${u}`));
    if (urls.length > 30) console.log(`  ... и ещё ${urls.length - 30}`);
    return;
  }

  const stats = { ok: 0, skipped: 0, failed: 0, links: 0 };
  for (let i = 0; i < urls.length; i++) {
    const fullUrl = `${BASE}${urls[i]}`;
    const tmpFile = path.join(os.tmpdir(), `sv-up-${Date.now()}-${i}.pdf`);
    try {
      const res = await fetch(fullUrl);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      fs.writeFileSync(tmpFile, buf);

      const text = execFileSync('pdftotext', ['-layout', tmpFile, '-'], {
        encoding: 'utf8',
        maxBuffer: 25 * 1024 * 1024
      });
      const pages = text.split('\f');
      const meta = parseMetaFromPage1(pages.slice(0, 2).join('\n'), fullUrl);
      if (!meta.fgosCode || !meta.specialityName) {
        console.warn(`[skip] Не удалось определить ФГОС/направление: ${urls[i]}`);
        stats.skipped++;
        continue;
      }
      const disciplines = parseTablePages(pages);
      if (!disciplines.length) {
        console.warn(`[skip] Не найдена таблица дисциплин: ${urls[i]}`);
        stats.skipped++;
        continue;
      }
      saveCurriculum(meta, fullUrl, disciplines);
      stats.ok++;
      stats.links += disciplines.length;
      console.log(`[${i + 1}/${urls.length}] ${meta.fgosCode} (${meta.levelCode}/${meta.formCode}/${meta.branch}) — ${meta.specialityName}${meta.profile ? ' [' + meta.profile + ']' : ''}: ${disciplines.length} записей`);
    } catch (err) {
      stats.failed++;
      console.error(`[fail] ${urls[i]}: ${err.message}`);
    } finally {
      try { fs.unlinkSync(tmpFile); } catch {}
    }
    if (delayMs > 0 && i + 1 < urls.length) await sleep(delayMs);
  }

  console.log('\nИтог автосбора УП:', stats);
}

await main();
