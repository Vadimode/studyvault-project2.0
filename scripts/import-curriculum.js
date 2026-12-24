import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db } from '../src/db.js';
import { normalizeName } from '../src/academic.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const inputArg = process.argv[2];

function collectJsonFiles(targetPath) {
  if (!fs.existsSync(targetPath)) return [];
  const stat = fs.statSync(targetPath);
  if (stat.isFile()) return [targetPath];
  return fs.readdirSync(targetPath)
    .filter(name => name.endsWith('.json'))
    .sort()
    .map(name => path.join(targetPath, name));
}

const target = inputArg
  ? path.resolve(process.cwd(), inputArg)
  : path.resolve(here, '../data/curricula');

const files = collectJsonFiles(target);
if (!files.length) {
  console.error(`JSON-файлы учебных планов не найдены: ${target}`);
  console.error('Использование: node scripts/import-curriculum.js [путь_к_файлу_или_папке]');
  process.exit(1);
}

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

const upsertCurriculumDisc = db.prepare(`
  INSERT INTO curriculum_disciplines (curriculum_id, discipline_id, semester, control_type, code_index)
  VALUES (?, ?, ?, ?, ?)
  ON CONFLICT(curriculum_id, discipline_id, semester) DO UPDATE SET
    control_type = COALESCE(excluded.control_type, curriculum_disciplines.control_type),
    code_index = COALESCE(excluded.code_index, curriculum_disciplines.code_index)
`);

const findTopic = db.prepare(`
  SELECT id FROM topics
  WHERE discipline_id = ? AND curriculum_id IS ? AND semester IS ? AND title = ?
`);
const insertTopic = db.prepare(`
  INSERT INTO topics (discipline_id, curriculum_id, semester, order_num, title)
  VALUES (?, ?, ?, ?, ?)
`);

const updateSpecialityFgos = db.prepare(`
  UPDATE specialities
  SET fgos_code = ?
  WHERE fgos_code IS NULL
    AND LOWER(TRIM(name)) = LOWER(TRIM(?))
    AND institute_id IN (SELECT id FROM institutes WHERE branch = ?)
`);

const totals = { files: 0, curricula: 0, disciplines: 0, links: 0, topics: 0 };

db.exec('BEGIN');
try {
  for (const file of files) {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    const items = Array.isArray(raw) ? raw : [raw];
    totals.files++;

    for (const c of items) {
      if (!c.fgosCode || !c.specialityName || !c.levelCode || !c.admissionYear) {
        throw new Error(`Неполная карточка УП в ${file}: нужны fgosCode, specialityName, levelCode, admissionYear`);
      }
      const profile = String(c.profile || '').trim();
      const formCode = c.formCode ?? null;
      const branch = String(c.branch || 'Ставрополь').trim();
      const admissionYear = Number(c.admissionYear);

      upsertCurriculum.run(
        String(c.fgosCode).trim(),
        String(c.specialityName).trim(),
        profile,
        String(c.levelCode).trim(),
        formCode,
        admissionYear,
        branch,
        c.sourceUrl || null
      );

      // Заполняем fgos_code у соответствующего направления (если ещё пусто)
      updateSpecialityFgos.run(String(c.fgosCode).trim(), String(c.specialityName).trim(), branch);

      const curRow = getCurriculum.get(
        String(c.fgosCode).trim(),
        profile,
        String(c.levelCode).trim(),
        formCode,
        admissionYear,
        branch
      );
      const curriculumId = curRow.id;
      totals.curricula++;

      for (const d of c.disciplines || []) {
        const name = String(d.name || '').trim().replace(/\s+/g, ' ');
        const semester = Number(d.semester);
        if (!name || !Number.isInteger(semester) || semester < 1) continue;

        const norm = normalizeName(name);
        upsertDiscipline.run(name, norm);
        const disciplineId = getDiscipline.get(norm).id;
        totals.disciplines++;

        upsertCurriculumDisc.run(
          curriculumId,
          disciplineId,
          semester,
          d.controlType ? String(d.controlType).trim() : null,
          d.codeIndex ? String(d.codeIndex).trim() : null
        );
        totals.links++;

        const topics = Array.isArray(d.topics) ? d.topics : [];
        topics.forEach((t, idx) => {
          const title = typeof t === 'string' ? t.trim() : String(t?.title || '').trim();
          if (!title) return;
          const existing = findTopic.get(disciplineId, curriculumId, semester, title);
          if (!existing) {
            insertTopic.run(disciplineId, curriculumId, semester, idx + 1, title);
            totals.topics++;
          }
        });
      }
    }
  }

  db.exec('COMMIT');
  console.log('Импорт учебных планов завершён:', totals);
} catch (err) {
  db.exec('ROLLBACK');
  console.error('Ошибка импорта учебных планов:', err);
  process.exit(1);
}
