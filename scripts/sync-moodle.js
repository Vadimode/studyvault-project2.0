import 'dotenv/config';
import { db } from '../src/db.js';
import { normalizeName } from '../src/academic.js';

/**
 * Синхронизация дисциплин и тем (секций) из СДО СКФУ (https://el.ncfu.ru, Moodle).
 *
 * НЕ вставляйте токен в код или в чат — храните его только в .env:
 *   MOODLE_BASE_URL=https://el.ncfu.ru
 *   MOODLE_API_TOKEN=ваш_токен
 *
 * Необходимые права (scopes) токена:
 *   - core_course:course:read
 *   - core_course:course:structure:read
 *   - core_course:course:content:read (опционально)
 *   - core_user:user:read:self (опционально, для проверки авторизации)
 *
 * Флаги запуска:
 *   --check     проверить авторизацию и показать первые курсы (без записи в БД)
 *   --dry-run   показать, какие курсы/секции будут импортированы (без записи в БД)
 */

const baseUrl = (process.env.MOODLE_BASE_URL || 'https://el.ncfu.ru').replace(/\/+$/, '');
const token = (process.env.MOODLE_API_TOKEN || '').trim();
const isDryRun = process.argv.includes('--dry-run');
const isCheckOnly = process.argv.includes('--check');

if (!token) {
  console.error('Не найден MOODLE_API_TOKEN в .env.');
  console.error(`Базовый адрес СДО по умолчанию: ${baseUrl}`);
  console.error('Добавьте в .env (не публикуйте токен и не присылайте его в чат):');
  console.error('  MOODLE_BASE_URL=https://el.ncfu.ru');
  console.error('  MOODLE_API_TOKEN=ваш_токен');
  process.exit(1);
}

async function fetchJson(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      Accept: 'application/json',
      ...(options.headers || {})
    }
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    // non-JSON response (e.g. HTML login page)
  }
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} ${new URL(url).pathname}: ${text.slice(0, 240)}`);
  }
  if (json && json.exception) {
    throw new Error(`Moodle exception ${json.errorcode || ''}: ${json.message || json.exception}`);
  }
  if (json === null) {
    throw new Error(`Не-JSON ответ от ${new URL(url).pathname}: ${text.slice(0, 160)}`);
  }
  return json;
}

// ---------- Mode 1: Moodle 5.x REST v2 (Bearer token + scopes) ----------
const v2Base = `${baseUrl}/r.php/api/rest/v2`;
async function v2Get(apiPath) {
  return fetchJson(`${v2Base}${apiPath}`, {
    headers: { Authorization: `Bearer ${token}` }
  });
}

async function tryV2() {
  // Проверяем живой OpenAPI-список el.ncfu.ru, чтобы не стучаться в отсутствующие роуты
  const openapi = await fetchJson(`${v2Base}/openapi.json`).catch(() => null);
  const paths = Object.keys(openapi?.paths || {});
  const hasCoursesRoute = paths.some(p => /\/courses(\/|$)/.test(p));

  const prefs = await v2Get('/user/current/preferences').catch(err => ({ _error: err.message }));
  if (!hasCoursesRoute) {
    const authOk = !prefs?._error;
    const msg = [
      `Moodle REST v2 на ${v2Base} доступен (OpenAPI 3.1, роутов: ${paths.length}).`,
      authOk
        ? 'Токен ВАЛИДЕН (GET /user/current/preferences -> 200 OK).'
        : `Проверка /user/current/preferences: ${prefs._error}`,
      'Однако в этой версии Moodle на el.ncfu.ru в REST v2 ещё НЕТ эндпоинтов /courses и /courses/{id}/sections (пока опубликованы только /user/{user}/preferences, /question/* и /admin/oauth2/*).'
    ].join('\n');
    const err = new Error(msg);
    err.isMissingCoursesRoute = true;
    err.authOk = authOk;
    throw err;
  }

  const rawCourses = await v2Get('/courses');
  const courses = Array.isArray(rawCourses) ? rawCourses : (rawCourses.courses || rawCourses.items || []);
  return {
    mode: 'rest-v2',
    user: null,
    courses,
    getSections: async courseId => {
      const data = await v2Get(`/courses/${encodeURIComponent(courseId)}/sections`);
      return Array.isArray(data) ? data : (data.sections || data.items || []);
    }
  };
}

// ---------- Mode 2: Classic Moodle Web Services (/webservice/rest/server.php) ----------
async function wsCall(wsfunction, params = {}) {
  const url = new URL(`${baseUrl}/webservice/rest/server.php`);
  url.searchParams.set('wstoken', token);
  url.searchParams.set('wsfunction', wsfunction);
  url.searchParams.set('moodlewsrestformat', 'json');
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, String(v));
  }
  return fetchJson(url.toString());
}

async function tryClassicWs() {
  const info = await wsCall('core_webservice_get_site_info');
  const userId = info.userid;
  const courses = await wsCall('core_enrol_get_users_courses', { userid: userId });
  return {
    mode: 'webservice-rest',
    user: { id: userId, fullname: info.fullname, username: info.username, sitename: info.sitename },
    courses: Array.isArray(courses) ? courses : [],
    getSections: async courseId => {
      const data = await wsCall('core_course_get_contents', { courseid: courseId });
      return Array.isArray(data) ? data : [];
    }
  };
}

function saveDisciplineAndTopics(courseName, sections) {
  const name = String(courseName || '').trim().replace(/\s+/g, ' ');
  if (!name) return { addedTopics: 0 };
  const norm = normalizeName(name);

  db.prepare(`
    INSERT INTO disciplines (name, normalized_name) VALUES (?, ?)
    ON CONFLICT(normalized_name) DO UPDATE SET name = excluded.name
  `).run(name, norm);

  const discipline = db.prepare('SELECT id FROM disciplines WHERE normalized_name = ?').get(norm);
  const findTopic = db.prepare(
    'SELECT id FROM topics WHERE discipline_id = ? AND curriculum_id IS NULL AND title = ?'
  );
  const insertTopic = db.prepare(
    'INSERT INTO topics (discipline_id, curriculum_id, semester, order_num, title) VALUES (?, NULL, NULL, ?, ?)'
  );

  let addedTopics = 0;
  sections.forEach((sec, idx) => {
    const title = String(sec.name || sec.title || '').trim();
    if (!title || /^(общее|общий раздел|general)$/i.test(title)) return;
    if (!findTopic.get(discipline.id, title)) {
      insertTopic.run(discipline.id, idx + 1, title);
      addedTopics++;
    }
  });
  return { addedTopics };
}

try {
  console.log(`Подключение к ${baseUrl} ...`);
  let client;
  try {
    client = await tryV2();
  } catch (errV2) {
    if (errV2.isMissingCoursesRoute) {
      console.log(errV2.message);
      process.exit(errV2.authOk ? 0 : 1);
    }
    console.warn(`REST v2 недоступен (${errV2.message}), пробую классический webservice/rest/server.php...`);
    client = await tryClassicWs();
  }

  console.log(`Режим API: ${client.mode}`);
  if (client.user) {
    console.log(`Пользователь: ${client.user.fullname || client.user.username || client.user.id}`);
  }
  console.log(`Найдено курсов: ${client.courses.length}`);

  if (isCheckOnly) {
    console.log(client.courses.slice(0, 15).map(c => ({
      id: c.id,
      fullname: c.fullname || c.name,
      shortname: c.shortname
    })));
    process.exit(0);
  }

  let totalTopics = 0;
  for (const course of client.courses) {
    const title = course.fullname || course.name || '';
    const sections = await client.getSections(course.id);
    if (isDryRun) {
      console.log(`[dry-run] ${title}: ${sections.length} секций`);
      continue;
    }
    const { addedTopics } = saveDisciplineAndTopics(title, sections);
    totalTopics += addedTopics;
    console.log(`Сохранено: ${title} (+${addedTopics} тем)`);
  }

  if (!isDryRun) {
    console.log(`Готово. Добавлено новых тем: ${totalTopics}`);
  }
} catch (err) {
  console.error('Ошибка синхронизации с el.ncfu.ru:', err.message);
  console.error(
    '\nЕсли эндпоинт на el.ncfu.ru нестандартный, посмотри в профиле/документации API пример URL (БЕЗ токена) ' +
    'и пришли его — поправлю за минуту.'
  );
  process.exit(1);
}
