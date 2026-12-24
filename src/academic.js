import { db } from './db.js';

export function normalizeName(str) {
  return String(str || '')
    .trim()
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/\s+/g, ' ');
}

/**
 * Текущий семестр по году набора:
 * сентябрь–январь -> нечётный семестр (1, 3, 5...)
 * февраль–август  -> чётный семестр (2, 4, 6...)
 */
export function getCurrentSemester(enrollmentYear, now = new Date()) {
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const academicYearDiff = month >= 9 ? year - enrollmentYear : year - enrollmentYear - 1;
  const half = month >= 9 || month === 1 ? 1 : 2;
  return Math.max(1, academicYearDiff * 2 + half);
}

export function getArchiveCutoffYear(now = new Date()) {
  return now.getFullYear() - 6;
}

const GROUP_SELECT = `
  SELECT
    g.id,
    g.external_id,
    g.raw_code,
    g.level,
    g.level_code,
    g.form_code,
    g.enrollment_year,
    g.group_number,
    g.suffix,
    s.id AS speciality_id,
    s.name AS speciality_name,
    s.fgos_code,
    i.id AS institute_id,
    i.name AS institute_name,
    i.branch,
    i.is_branch
  FROM groups g
  JOIN specialities s ON s.id = g.speciality_id
  JOIN institutes i ON i.id = s.institute_id
`;

export function getGroupById(idOrCode) {
  if (idOrCode === null || idOrCode === undefined || idOrCode === '') return null;
  const raw = String(idOrCode).trim();
  let row = null;
  if (/^\d+$/.test(raw)) {
    row = db.prepare(`${GROUP_SELECT} WHERE g.id = ?`).get(Number(raw))
       || db.prepare(`${GROUP_SELECT} WHERE g.external_id = ?`).get(raw);
  }
  if (!row) {
    row = db.prepare(`${GROUP_SELECT} WHERE g.raw_code = ?`).get(raw);
  }
  if (!row) return null;
  return { ...row, current_semester: getCurrentSemester(row.enrollment_year) };
}

export function normalizeCompact(str) {
  return normalizeName(str).replace(/[\s\-_/.,()]+/g, '');
}

export function tokenizeQuery(str) {
  return normalizeName(str)
    .split(/[\s\-_/.,]+/)
    .map(t => t.trim())
    .filter(Boolean);
}

export function getAllGroups() {
  return db.prepare(`${GROUP_SELECT} ORDER BY i.is_branch, i.name, s.name, g.level_code, g.enrollment_year DESC, g.group_number, g.raw_code`)
    .all()
    .map(row => {
      const rawNorm = normalizeName(row.raw_code);
      const rawCompact = normalizeCompact(row.raw_code);
      const searchText = normalizeName(`${row.raw_code} ${row.speciality_name} ${row.institute_name} ${row.branch} ${row.fgos_code || ''}`);
      return {
        ...row,
        current_semester: getCurrentSemester(row.enrollment_year),
        _rawNorm: rawNorm,
        _rawCompact: rawCompact,
        _search: searchText,
        _compact: normalizeCompact(searchText)
      };
    });
}

export function scoreGroupMatch(g, rawQuery) {
  const qNorm = normalizeName(rawQuery);
  if (!qNorm) return 0;
  const qCompact = normalizeCompact(rawQuery);
  const tokens = tokenizeQuery(rawQuery);

  const allInSearch = tokens.length > 0 && tokens.every(t => g._search.includes(t));
  const compactHit = qCompact.length > 0 && g._compact.includes(qCompact);
  if (!allInSearch && !compactHit) return -1;

  if (g._rawNorm === qNorm || (qCompact && g._rawCompact === qCompact)) return 0;
  if (g._rawNorm.startsWith(qNorm) || (qCompact && g._rawCompact.startsWith(qCompact))) return 1;
  if (tokens.length > 0 && tokens.every(t => g._rawNorm.includes(t))) return 2;
  if (qCompact && g._rawCompact.includes(qCompact)) return 3;
  return 4;
}

export function buildStructureTree({ includeArchive = false } = {}) {
  const cutoff = getArchiveCutoffYear();
  const rows = db.prepare(`
    ${GROUP_SELECT}
    ${includeArchive ? '' : 'WHERE g.enrollment_year >= ?'}
    ORDER BY i.is_branch, i.name, s.name, g.level_code, g.enrollment_year DESC, g.group_number, g.raw_code
  `).all(...(includeArchive ? [] : [cutoff]));

  const instMap = new Map();
  for (const r of rows) {
    if (!instMap.has(r.institute_id)) {
      instMap.set(r.institute_id, {
        id: r.institute_id,
        name: r.institute_name,
        branch: r.branch,
        isBranch: Boolean(r.is_branch),
        specialities: new Map()
      });
    }
    const inst = instMap.get(r.institute_id);

    if (!inst.specialities.has(r.speciality_id)) {
      inst.specialities.set(r.speciality_id, {
        id: r.speciality_id,
        name: r.speciality_name,
        fgosCode: r.fgos_code || null,
        levels: new Map()
      });
    }
    const spec = inst.specialities.get(r.speciality_id);

    const lvlKey = `${r.level_code}:${r.level}`;
    if (!spec.levels.has(lvlKey)) {
      spec.levels.set(lvlKey, {
        level: r.level,
        levelCode: r.level_code,
        groups: []
      });
    }
    spec.levels.get(lvlKey).groups.push({
      id: r.id,
      externalId: r.external_id,
      raw: r.raw_code,
      formCode: r.form_code,
      enrollmentYear: r.enrollment_year,
      groupNumber: r.group_number,
      suffix: r.suffix,
      currentSemester: getCurrentSemester(r.enrollment_year)
    });
  }

  return Array.from(instMap.values()).map(inst => ({
    ...inst,
    specialities: Array.from(inst.specialities.values()).map(spec => ({
      ...spec,
      levels: Array.from(spec.levels.values())
    }))
  }));
}

/**
 * Поиск учебного плана для группы с мягким fallback:
 * 1) точное совпадение (fgos_code или name) + level + form + branch + year
 * 2) ближайший предыдущий admission_year <= enrollment_year
 * 3) fallback на очную форму / любую форму
 */
export function findCurriculumForGroup(group) {
  if (!group) return null;
  const specNameNorm = normalizeName(group.speciality_name);

  const candidates = db.prepare(`
    SELECT * FROM curricula
    WHERE level_code = ?
      AND (
        (? IS NOT NULL AND fgos_code = ?)
        OR LOWER(TRIM(speciality_name)) = LOWER(TRIM(?))
      )
    ORDER BY admission_year DESC
  `).all(group.level_code, group.fgos_code || null, group.fgos_code || null, group.speciality_name);

  const exactCandidates = candidates.length
    ? candidates
    : db.prepare('SELECT * FROM curricula WHERE level_code = ? ORDER BY admission_year DESC')
        .all(group.level_code)
        .filter(c => normalizeName(c.speciality_name) === specNameNorm);

  if (!exactCandidates.length) return null;

  const score = c => {
    let s = 0;
    if (c.branch === group.branch) s += 100;
    if (c.form_code === group.form_code) s += 50;
    else if (c.form_code === 'о') s += 10;
    if (c.admission_year === group.enrollment_year) s += 40;
    else if (c.admission_year <= group.enrollment_year) s += 20;
    return s;
  };

  return [...exactCandidates].sort((a, b) => score(b) - score(a) || b.admission_year - a.admission_year)[0];
}
