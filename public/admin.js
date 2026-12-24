const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));

async function api(url, options = {}) {
  const r = await fetch(url, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Ошибка запроса');
  return d;
}

function setMsg(text, ok = false) {
  const el = $('#message');
  el.textContent = text || '';
  el.classList.toggle('is-ok', ok);
}

const STATUS_LABEL = { pending: 'На модерации', approved: 'Одобрено', rejected: 'Отклонено' };
let me = null;
let allMaterials = [];
let matFilter = 'all';

function fmtBytes(b) {
  if (!b) return '0 КБ';
  if (b < 1024 * 1024) return (b / 1024).toFixed(1) + ' КБ';
  return (b / 1024 / 1024).toFixed(2) + ' МБ';
}

function pct(part, total) {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}

function barRow(label, val, max, mod = '') {
  const w = max > 0 ? Math.max(val > 0 ? 4 : 0, Math.round((val / max) * 100)) : 0;
  return `<div class="bar-row"><div class="bar-row__top"><span title="${esc(label)}">${esc(label)}</span><b>${val}</b></div><div class="bar-track"><div class="bar-fill ${mod}" style="width:${w}%"></div></div></div>`;
}

function renderStats(s) {
  const maxMat = Math.max(s.materials.total, 1);
  const maxGrp = Math.max(...(s.topGroups || []).map(g => g.members), 1);
  const maxInst = Math.max(...(s.topInstitutes || []).map(i => i.groups_count), 1);
  const maxDisc = Math.max(...(s.topDisciplines || []).map(d => d.materials_count), 1);

  $('#statsContent').innerHTML = `
    <article class="stats-card">
      <h3>👤 Аудитория</h3>
      <div class="stats-kv">
        <span>Пользователей сайта</span><b>${s.users.total}</b>
        <span>Новых за 7 дней</span><b>+${s.users.new7d}</b>
        <span>Выбрали группу (сайт)</span><b>${s.users.withGroup} (${pct(s.users.withGroup, s.users.total)}%)</b>
        <span>Заблокировано</span><b>${s.users.banned}</b>
        <span>Профилей в Telegram-боте</span><b>${s.users.tgProfiles}</b>
        <span>Выбрали группу (бот)</span><b>${s.users.tgWithGroup} (${pct(s.users.tgWithGroup, s.users.tgProfiles)}%)</b>
      </div>
    </article>

    <article class="stats-card">
      <h3>📚 Материалы по статусам</h3>
      ${barRow('Одобрено', s.materials.byStatus.approved, maxMat, 'bar-fill--ok')}
      ${barRow('На модерации', s.materials.byStatus.pending, maxMat, 'bar-fill--warn')}
      ${barRow('Отклонено', s.materials.byStatus.rejected, maxMat, 'bar-fill--bad')}
      <div class="stats-kv" style="margin-top:12px">
        <span>Скачиваний всего</span><b>${s.materials.totalDownloads}</b>
        <span>По группам</span><b>${s.materials.byScope.group}</b>
        <span>По направлениям</span><b>${s.materials.byScope.speciality}</b>
        <span>Общих по дисциплине</span><b>${s.materials.byScope.subject}</b>
      </div>
    </article>

    <article class="stats-card">
      <h3>🎯 Подготовка к сессии</h3>
      <div class="stats-kv">
        <span>Тем отмечено «Выучено»</span><b>${s.progress.done}</b>
        <span>Тем на «Повторить»</span><b>${s.progress.repeat}</b>
        <span>Тем «В процессе»</span><b>${s.progress.learning}</b>
        <span>Всего записей прогресса</span><b>${s.progress.total}</b>
      </div>
    </article>

    <article class="stats-card">
      <h3>🏛 Покрытие базы СКФУ</h3>
      <div class="stats-kv">
        <span>Групп (актуальных / всего)</span><b>${s.academic.activeGroups} / ${s.academic.totalGroups}</b>
        <span>Направлений с кодом ФГОС</span><b>${s.academic.specsWithFgos} / ${s.academic.totalSpecs}</b>
        <span>Учебных планов (2026)</span><b>${s.academic.totalCurricula}</b>
        <span>Дисциплин с темами РПД</span><b>${s.academic.discWithTopics} / ${s.academic.totalDisciplines}</b>
        <span>Дисциплин с материалами</span><b>${s.academic.discWithMaterials}</b>
        <span>Всего тем РПД</span><b>${s.academic.totalTopics}</b>
      </div>
    </article>

    <article class="stats-card">
      <h3>👥 Топ групп (сайт + бот)</h3>
      ${(s.topGroups || []).length
        ? s.topGroups.map(g => barRow(`${g.raw_code} · ${g.speciality_name}`, g.members, maxGrp)).join('')
        : '<p class="muted" style="margin:0;font-size:0.86rem">Пока никто не выбрал группу.</p>'}
    </article>

    <article class="stats-card">
      <h3>🏢 Топ институтов по числу групп</h3>
      ${(s.topInstitutes || []).map(i => barRow(i.name, i.groups_count, maxInst)).join('')}
    </article>

    <article class="stats-card">
      <h3>🔥 Топ материалов по скачиваниям</h3>
      ${(s.materials.top || []).length
        ? s.materials.top.map(m => `<div class="bar-row__top" style="margin-bottom:8px"><span>${esc(m.title)}</span><b>↓ ${m.downloads}</b></div>`).join('')
        : '<p class="muted" style="margin:0;font-size:0.86rem">Материалов пока нет.</p>'}
    </article>

    <article class="stats-card">
      <h3>💾 Хранилище</h3>
      ${(() => {
        const uPct = Number(s.storage.uploadsPercent || 0);
        const uMod = uPct >= 95 ? 'bar-fill--bad' : uPct >= 80 ? 'bar-fill--warn' : 'bar-fill--ok';
        const limitLabel = s.storage.uploadsLimitBytes ? fmtBytes(s.storage.uploadsLimitBytes) : '∞';
        return `<div class="bar-row">
          <div class="bar-row__top">
            <span>Лимит uploads/ ${s.storage.isUploadsNearLimit ? '⚠️' : ''}</span>
            <b>${fmtBytes(s.storage.uploadsBytes)} / ${limitLabel} (${uPct}%)</b>
          </div>
          <div class="bar-track"><div class="bar-fill ${uMod}" style="width:${Math.min(100, Math.max(uPct > 0 ? 3 : 0, uPct))}%"></div></div>
        </div>`;
      })()}
      <div class="stats-kv">
        <span>База данных SQLite</span><b>${fmtBytes(s.storage.dbBytes)}</b>
        <span>Папка uploads/</span><b>${fmtBytes(s.storage.uploadsBytes)}</b>
        <span>Файлов на диске</span><b>${s.storage.uploadsFiles}</b>
      </div>
      ${(s.topDisciplines || []).length
        ? `<div style="margin-top:14px"><strong style="font-size:0.85rem">Лидеры по материалам:</strong><div style="margin-top:8px">${s.topDisciplines.map(d => barRow(d.name, d.materials_count, maxDisc)).join('')}</div></div>`
        : ''}
    </article>
  `;
}

function scopeLabel(m) {
  if (m.scope === 'group' && m.group_code) return `<span class="mcard__scope is-group">${esc(m.group_code)}</span>`;
  if (m.scope === 'speciality' && m.speciality_name) return `<span class="mcard__scope is-speciality">${esc(m.speciality_name)}</span>`;
  return '<span class="mcard__scope is-subject">Общий</span>';
}

function renderMaterials() {
  const q = ($('#matSearch').value || '').trim().toLowerCase();
  const rows = allMaterials.filter(m => {
    if (matFilter !== 'all' && m.status !== matFilter) return false;
    if (!q) return true;
    return [m.title, m.subject, m.discipline_name, m.topic_title, m.group_code, m.speciality_name, m.author, m.original_name]
      .filter(Boolean).join(' ').toLowerCase().includes(q);
  });

  $('#matRows').innerHTML = rows.length ? rows.map(m => `
    <tr>
      <td>
        <strong>${esc(m.title)}</strong>
        <small><a class="file-link" href="/api/materials/${m.id}/file">${esc(m.original_name || 'Скачать файл')}</a></small>
      </td>
      <td>${scopeLabel(m)}${m.institute_name ? `<small>${esc(m.institute_name)}</small>` : ''}</td>
      <td>
        ${esc(m.discipline_name || m.subject)} · ${m.semester} сем.
        ${m.topic_title ? `<small>Тема: ${esc(m.topic_title)}</small>` : ''}
      </td>
      <td>${esc(m.author || '—')}<small>${esc(m.created_at || '')}</small></td>
      <td><span class="sbadge sbadge--${esc(m.status)}">${esc(STATUS_LABEL[m.status] || m.status)}</span></td>
      <td>
        <div class="admin-actions">
          <button class="btn btn--outline" data-act="preview" data-id="${m.id}">Предпросмотр</button>
          ${m.status !== 'approved' ? `<button class="btn btn--primary" data-act="status" data-id="${m.id}" data-status="approved">Одобрить</button>` : ''}
          ${m.status !== 'rejected' ? `<button class="btn btn--outline" data-act="status" data-id="${m.id}" data-status="rejected">Отклонить</button>` : ''}
          ${m.status !== 'pending' ? `<button class="btn btn--ghost" data-act="status" data-id="${m.id}" data-status="pending">В очередь</button>` : ''}
          <button class="btn btn--outline btn--danger" data-act="delete" data-id="${m.id}" data-title="${esc(m.title)}">Удалить</button>
        </div>
      </td>
    </tr>
  `).join('') : '<tr><td colspan="6" class="muted">Ничего не найдено</td></tr>';
}

async function load() {
  setMsg('');
  try {
    const meRes = await api('/api/auth/me');
    me = meRes.user;
    if (!['admin', 'moderator'].includes(me.role)) {
      throw new Error('Доступ разрешён только администратору или модератору');
    }
    $('#adminWho').textContent = `${me.email} (${me.role}) · управление платформой и модерация`;
    const isAdmin = me.role === 'admin';
    $('#tabUsers').hidden = !isAdmin;
    $('#tabAudit').hidden = !isAdmin;

    const [stats, items, detailed] = await Promise.all([
      api('/api/admin/overview'),
      api('/api/admin/materials'),
      api('/api/admin/stats')
    ]);

    $('#statUsers').textContent = stats.users;
    $('#statMaterials').textContent = stats.materials;
    $('#statPending').textContent = stats.pending;
    $('#statCurricula').textContent = stats.curricula;
    $('#statDisciplines').textContent = stats.disciplines;
    $('#statTopics').textContent = stats.topics;

    allMaterials = items.materials || [];
    renderMaterials();
    renderStats(detailed);

    if (isAdmin) {
      const [users, audit, tgStaff] = await Promise.all([
        api('/api/admin/users'),
        api('/api/admin/audit'),
        api('/api/admin/tg-staff')
      ]);
      $('#userRows').innerHTML = (users.users || []).map(u => `
        <tr>
          <td>${u.id}</td>
          <td>${esc(u.email)}</td>
          <td>${u.group_code ? `<span class="mcard__scope is-group">${esc(u.group_code)}</span>` : '<span class="muted">—</span>'}</td>
          <td>
            <select class="role-select" data-user-role="${u.id}" ${u.id === me.id ? 'disabled' : ''}>
              <option value="user" ${u.role === 'user' ? 'selected' : ''}>user</option>
              <option value="moderator" ${u.role === 'moderator' ? 'selected' : ''}>moderator</option>
              <option value="admin" ${u.role === 'admin' ? 'selected' : ''}>admin</option>
            </select>
          </td>
          <td>
            ${u.is_banned
              ? `<span class="sbadge sbadge--banned">Заблокирован</span> <button class="btn btn--ghost" data-ban="${u.id}" data-banned="0">Разбанить</button>`
              : `<span class="sbadge sbadge--approved">Активен</span> ${u.id !== me.id ? `<button class="btn btn--ghost btn--danger" data-ban="${u.id}" data-banned="1">Бан</button>` : ''}`}
          </td>
          <td><small>${esc(u.created_at)}</small></td>
        </tr>
      `).join('');

      $('#auditRows').innerHTML = (audit.logs || []).map(l => `
        <tr>
          <td>${l.id}</td>
          <td>${esc(l.actor)}</td>
          <td><strong>${esc(l.action)}</strong></td>
          <td><small>${esc(l.details || '—')}</small></td>
          <td><small>${esc(l.created_at)}</small></td>
        </tr>
      `).join('') || '<tr><td colspan="5">Журнал пуст</td></tr>';

      $('#tgStaffRows').innerHTML = (tgStaff.profiles || []).map(p => `
        <tr>
          <td><b>${esc(p.telegram_id)}</b></td>
          <td>${esc(p.first_name || '—')}${p.username ? `<small>@${esc(p.username)}</small>` : ''}</td>
          <td>${p.group_code ? `<span class="mcard__scope is-group">${esc(p.group_code)}</span>` : '<span class="muted">—</span>'}</td>
          <td>
            <select class="role-select" data-tg-role="${esc(p.telegram_id)}">
              <option value="user" ${p.role === 'user' ? 'selected' : ''}>user</option>
              <option value="moderator" ${p.role === 'moderator' ? 'selected' : ''}>moderator</option>
              <option value="admin" ${p.role === 'admin' ? 'selected' : ''}>admin</option>
            </select>
          </td>
          <td><small>${esc(p.updated_at || '')}</small></td>
        </tr>
      `).join('') || '<tr><td colspan="5" class="muted">Пока никто не писал боту</td></tr>';
    }
  } catch (e) {
    setMsg(e.message, false);
    if (/вход|сессия|недоступен/i.test(e.message)) {
      setTimeout(() => { location.href = '/'; }, 1200);
    }
  }
}

$$('.admin-tab').forEach(btn => {
  btn.addEventListener('click', () => {
    $$('.admin-tab').forEach(b => b.classList.remove('is-active'));
    btn.classList.add('is-active');
    const tab = btn.dataset.tab;
    $('#panelMaterials').hidden = tab !== 'materials';
    $('#panelStats').hidden = tab !== 'stats';
    $('#panelUsers').hidden = tab !== 'users';
    $('#panelAudit').hidden = tab !== 'audit';
  });
});

$('#matStatusFilter').addEventListener('click', e => {
  const btn = e.target.closest('[data-status]');
  if (!btn) return;
  $$('#matStatusFilter .fchip').forEach(b => b.classList.remove('is-active'));
  btn.classList.add('is-active');
  matFilter = btn.dataset.status;
  renderMaterials();
});
$('#matSearch').addEventListener('input', renderMaterials);

let previewId = null;

function closePreview() {
  $('#previewModal').hidden = true;
  $('#previewBody').innerHTML = '';
  previewId = null;
}

async function openPreview(id) {
  const m = allMaterials.find(x => x.id === Number(id));
  if (!m) return;
  previewId = m.id;
  $('#previewTitle').textContent = m.title;
  $('#previewMeta').textContent = `${m.discipline_name || m.subject} · ${m.semester} сем. · ${m.original_name || 'файл'}`;
  $('#previewDownload').href = `/api/materials/${m.id}/file`;
  $('#previewApprove').hidden = m.status === 'approved';
  $('#previewReject').hidden = m.status === 'rejected';

  const body = $('#previewBody');
  const ext = (m.original_name || m.file_name || '').split('.').pop().toLowerCase();
  const inlineUrl = `/api/materials/${m.id}/file?inline=1`;
  body.innerHTML = '<p class="muted">Загрузка предпросмотра…</p>';
  $('#previewModal').hidden = false;

  if (ext === 'pdf') {
    body.innerHTML = `<iframe src="${inlineUrl}" title="Предпросмотр PDF"></iframe>`;
  } else if (['png', 'jpg', 'jpeg'].includes(ext)) {
    body.innerHTML = `<img src="${inlineUrl}" alt="${esc(m.title)}">`;
  } else if (['txt', 'md'].includes(ext)) {
    try {
      const r = await fetch(inlineUrl, { credentials: 'same-origin' });
      if (!r.ok) throw new Error('Файл недоступен');
      const text = await r.text();
      const pre = document.createElement('pre');
      pre.textContent = text;
      body.innerHTML = '';
      body.appendChild(pre);
    } catch (err) {
      body.innerHTML = `<p class="muted">${esc(err.message)}</p>`;
    }
  } else {
    body.innerHTML = `<p class="muted" style="padding:20px;text-align:center">Встроенный предпросмотр для <b>.${esc(ext)}</b> в браузере не поддерживается.<br>Нажмите «↓ Скачать оригинал» ниже, чтобы проверить файл.</p>`;
  }
}

$('#previewModal').addEventListener('click', e => {
  if (e.target.hasAttribute('data-close-preview')) closePreview();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !$('#previewModal').hidden) closePreview();
});
$('#previewApprove').addEventListener('click', async () => {
  if (!previewId) return;
  try {
    await api('/api/admin/materials/' + previewId, { method: 'PATCH', body: JSON.stringify({ status: 'approved' }) });
    setMsg('Материал одобрен', true);
    closePreview();
    await load();
  } catch (err) { setMsg(err.message, false); }
});
$('#previewReject').addEventListener('click', async () => {
  if (!previewId) return;
  try {
    await api('/api/admin/materials/' + previewId, { method: 'PATCH', body: JSON.stringify({ status: 'rejected' }) });
    setMsg('Материал отклонён', true);
    closePreview();
    await load();
  } catch (err) { setMsg(err.message, false); }
});

$('#matRows').addEventListener('click', async e => {
  const btn = e.target.closest('button[data-act]');
  if (!btn) return;
  const id = btn.dataset.id;
  try {
    if (btn.dataset.act === 'preview') {
      await openPreview(id);
      return;
    } else if (btn.dataset.act === 'status') {
      await api('/api/admin/materials/' + id, {
        method: 'PATCH',
        body: JSON.stringify({ status: btn.dataset.status })
      });
      setMsg('Статус обновлён', true);
    } else if (btn.dataset.act === 'delete') {
      if (!confirm(`Удалить материал «${btn.dataset.title}» и его файл?`)) return;
      await api('/api/admin/materials/' + id, { method: 'DELETE' });
      setMsg('Материал удалён', true);
    }
    await load();
  } catch (err) { setMsg(err.message, false); }
});

$('#userRows').addEventListener('change', async e => {
  const sel = e.target.closest('select[data-user-role]');
  if (!sel) return;
  try {
    await api('/api/admin/users/' + sel.dataset.userRole, {
      method: 'PATCH',
      body: JSON.stringify({ role: sel.value })
    });
    setMsg('Роль обновлена', true);
    await load();
  } catch (err) { setMsg(err.message, false); }
});

$('#userRows').addEventListener('click', async e => {
  const btn = e.target.closest('button[data-ban]');
  if (!btn) return;
  try {
    await api('/api/admin/users/' + btn.dataset.ban, {
      method: 'PATCH',
      body: JSON.stringify({ is_banned: btn.dataset.banned === '1' })
    });
    setMsg('Статус пользователя обновлён', true);
    await load();
  } catch (err) { setMsg(err.message, false); }
});

$('#tgStaffRows').addEventListener('change', async e => {
  const sel = e.target.closest('select[data-tg-role]');
  if (!sel) return;
  try {
    await api('/api/admin/tg-staff/' + encodeURIComponent(sel.dataset.tgRole), {
      method: 'PATCH',
      body: JSON.stringify({ role: sel.value })
    });
    setMsg(`Роль в Telegram обновлена: ${sel.value}`, true);
    await load();
  } catch (err) { setMsg(err.message, false); }
});

$('#addTgModForm').addEventListener('submit', async e => {
  e.preventDefault();
  const tgId = ($('#addTgModInput').value || '').trim();
  if (!/^\d{3,20}$/.test(tgId)) return setMsg('Укажите числовой Telegram ID', false);
  try {
    await api('/api/admin/tg-staff/' + encodeURIComponent(tgId), {
      method: 'PATCH',
      body: JSON.stringify({ role: 'moderator' })
    });
    $('#addTgModInput').value = '';
    setMsg(`Telegram ID ${tgId} назначен модератором (без перезапуска)`, true);
    await load();
  } catch (err) { setMsg(err.message, false); }
});

$('#refreshBtn').onclick = load;
$('#logoutBtn').onclick = async () => {
  await api('/api/auth/logout', { method: 'POST' });
  location.href = '/';
};

load();
