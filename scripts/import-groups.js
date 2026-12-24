import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db } from '../src/db.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const inputArg = process.argv[2];
const jsonPath = inputArg
  ? path.resolve(process.cwd(), inputArg)
  : path.resolve(here, '../data/ncfu-groups.json');

if (!fs.existsSync(jsonPath)) {
  console.error(`Файл не найден: ${jsonPath}`);
  process.exit(1);
}

const data = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
if (!Array.isArray(data)) {
  console.error('Ожидался JSON-массив институтов');
  process.exit(1);
}

const upsertInst = db.prepare(`
  INSERT INTO institutes (name, branch, is_branch) VALUES (?, ?, ?)
  ON CONFLICT(name) DO UPDATE SET
    branch = excluded.branch,
    is_branch = excluded.is_branch
`);
const getInst = db.prepare('SELECT id FROM institutes WHERE name = ?');

const upsertSpec = db.prepare(`
  INSERT INTO specialities (institute_id, name) VALUES (?, ?)
  ON CONFLICT(institute_id, name) DO NOTHING
`);
const getSpec = db.prepare('SELECT id FROM specialities WHERE institute_id = ? AND name = ?');

const upsertGroup = db.prepare(`
  INSERT INTO groups (
    external_id, speciality_id, level, level_code, form_code,
    enrollment_year, group_number, suffix, raw_code
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(external_id) DO UPDATE SET
    speciality_id = excluded.speciality_id,
    level = excluded.level,
    level_code = excluded.level_code,
    form_code = excluded.form_code,
    enrollment_year = excluded.enrollment_year,
    group_number = excluded.group_number,
    suffix = excluded.suffix,
    raw_code = excluded.raw_code
`);

const counts = {
  institutes: 0,
  skippedInstitutes: 0,
  specialities: 0,
  skippedSpecialities: 0,
  groups: 0
};

db.exec('BEGIN');
try {
  for (const inst of data) {
    const validSpecs = (inst.specialities || []).filter(
      s => Array.isArray(s.levels) && s.levels.some(l => Array.isArray(l.groups) && l.groups.length > 0)
    );
    if (!validSpecs.length) {
      counts.skippedInstitutes++;
      continue;
    }

    const firstGroup = validSpecs
      .flatMap(s => s.levels)
      .flatMap(l => l.groups || [])[0];
    const branch = firstGroup?.branch || 'Ставрополь';
    const isBranch = /филиал/i.test(inst.institute) ? 1 : 0;

    upsertInst.run(inst.institute, branch, isBranch);
    const instId = getInst.get(inst.institute).id;
    counts.institutes++;

    for (const spec of inst.specialities || []) {
      const hasGroups = Array.isArray(spec.levels) && spec.levels.some(l => Array.isArray(l.groups) && l.groups.length > 0);
      if (!hasGroups) {
        counts.skippedSpecialities++;
        continue;
      }

      upsertSpec.run(instId, spec.name);
      const specId = getSpec.get(instId, spec.name).id;
      counts.specialities++;

      for (const lvl of spec.levels) {
        for (const g of lvl.groups || []) {
          upsertGroup.run(
            String(g.id),
            specId,
            lvl.level,
            g.levelCode,
            g.formCode ?? null,
            Number(g.enrollmentYear),
            g.groupNumber ?? null,
            g.suffix ?? null,
            g.raw
          );
          counts.groups++;
        }
      }
    }
  }

  db.exec('COMMIT');
  console.log('Импорт групп СКФУ завершён:', counts);
} catch (err) {
  db.exec('ROLLBACK');
  console.error('Ошибка импорта групп:', err);
  process.exit(1);
}
