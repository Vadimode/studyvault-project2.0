/* ============================================================
   StudyVault — интерактивный прототип MVP
   Чистый JS, без зависимостей. Данные — демонстрационные,
   прогресс сохраняется в localStorage браузера.
   ============================================================ */
(function () {
  "use strict";

  /* ==========================================================
     1. ДАННЫЕ
     ========================================================== */

  const MATERIALS = [
    {
      id: 1,
      title: "Лекции по C++ · 1 семестр",
      subject: "Программирование",
      semester: 1,
      type: "Конспект",
      tags: ["cpp", "лекции", "экзамен"],
      desc: "Полный курс лекций: типы данных, указатели, ООП, STL и разбор типовых задач.",
      pages: 142,
      format: "PDF",
      rating: 4.8,
      downloads: 312,
      added: "2026-09-14"
    },
    {
      id: 2,
      title: "Ответы на билеты · Коллоквиум по матанализу",
      subject: "Матанализ",
      semester: 1,
      type: "Билеты",
      tags: ["пределы", "производные", "билеты"],
      desc: "Разбор всех билетов с формулировками теорем и краткими доказательствами.",
      pages: 48,
      format: "DOCX",
      rating: 4.9,
      downloads: 428,
      added: "2026-10-02"
    },
    {
      id: 3,
      title: "Шпаргалка: формулы и выводы по физике",
      subject: "Физика",
      semester: 2,
      type: "Шпаргалка",
      tags: ["механика", "формулы", "шпаргалка"],
      desc: "Сжатая выжимка по кинематике, динамике и термодинамике — всё для быстрого повторения.",
      pages: 22,
      format: "PDF",
      rating: 4.6,
      downloads: 275,
      added: "2026-09-28"
    },
    {
      id: 4,
      title: "SQL и нормализация · практикум",
      subject: "Базы данных",
      semester: 3,
      type: "Методичка",
      tags: ["sql", "нормализация", "практика"],
      desc: "Практические задания по SELECT, JOIN, индексам и приведение схем к 3НФ.",
      pages: 64,
      format: "PDF",
      rating: 4.7,
      downloads: 190,
      added: "2026-10-11"
    },
    {
      id: 5,
      title: "Конспект: дискретная математика",
      subject: "Программирование",
      semester: 2,
      type: "Конспект",
      tags: ["графы", "множества", "логика"],
      desc: "Множества, отношения, графы, булева логика и комбинаторика с примерами решений.",
      pages: 96,
      format: "PDF",
      rating: 4.5,
      downloads: 158,
      added: "2026-09-19"
    },
    {
      id: 6,
      title: "Билеты к экзамену · Программирование",
      subject: "Программирование",
      semester: 1,
      type: "Билеты",
      tags: ["билеты", "экзамен", "теория"],
      desc: "Все экзаменационные вопросы с развёрнутыми ответами и примерами кода.",
      pages: 58,
      format: "PDF",
      rating: 4.9,
      downloads: 501,
      added: "2026-10-05"
    },
    {
      id: 7,
      title: "Краткий курс: интегралы и ряды",
      subject: "Матанализ",
      semester: 2,
      type: "Конспект",
      tags: ["интегралы", "ряды", "конспект"],
      desc: "Методы интегрирования, признаки сходимости рядов и разбор сложных примеров.",
      pages: 74,
      format: "PDF",
      rating: 4.4,
      downloads: 143,
      added: "2026-10-08"
    },
    {
      id: 8,
      title: "Методичка по курсовой работе",
      subject: "Базы данных",
      semester: 4,
      type: "Методичка",
      tags: ["курсовая", "оформление", "ГОСТ"],
      desc: "Требования к структуре, оформлению по ГОСТ и список типовых ошибок.",
      pages: 36,
      format: "DOCX",
      rating: 4.3,
      downloads: 121,
      added: "2026-09-22"
    },
    {
      id: 9,
      title: "Оптика и волны · конспект лекций",
      subject: "Физика",
      semester: 3,
      type: "Конспект",
      tags: ["оптика", "волны", "лекции"],
      desc: "Интерференция, дифракция, поляризация и волновая оптика в схемах и формулах.",
      pages: 88,
      format: "PDF",
      rating: 4.6,
      downloads: 167,
      added: "2026-10-14"
    },
    {
      id: 10,
      title: "Шпаргалка по SQL-запросам",
      subject: "Базы данных",
      semester: 3,
      type: "Шпаргалка",
      tags: ["sql", "join", "group by"],
      desc: "Одностраничник с синтаксисом основных запросов и типовыми конструкциями.",
      pages: 6,
      format: "PDF",
      rating: 4.8,
      downloads: 349,
      added: "2026-10-01"
    },
    {
      id: 11,
      title: "Ответы на билеты по физике",
      subject: "Физика",
      semester: 2,
      type: "Билеты",
      tags: ["билеты", "экзамен", "механика"],
      desc: "Полный набор ответов к экзамену с графиками и выводами формул.",
      pages: 52,
      format: "PDF",
      rating: 4.7,
      downloads: 388,
      added: "2026-10-09"
    },
    {
      id: 12,
      title: "Конспект: алгоритмы и структуры данных",
      subject: "Программирование",
      semester: 3,
      type: "Конспект",
      tags: ["алгоритмы", "сортировки", "деревья"],
      desc: "Сортировки, деревья поиска, графовые алгоритмы и оценка сложности O(n).",
      pages: 118,
      format: "PDF",
      rating: 4.9,
      downloads: 296,
      added: "2026-10-13"
    }
  ];

  const TICKETS = {
    "Программирование": [
      { id: "p1", text: "Понятие указателя, арифметика указателей", topic: "Теория" },
      { id: "p2", text: "Инкапсуляция, наследование, полиморфизм", topic: "ООП" },
      { id: "p3", text: "Шаблоны и контейнеры STL", topic: "STL" },
      { id: "p4", text: "Управление памятью: new / delete, RAII", topic: "Память" },
      { id: "p5", text: "Оценка сложности алгоритмов, O(n)", topic: "Алгоритмы" },
      { id: "p6", text: "Сортировки: быстрая и слиянием", topic: "Алгоритмы" },
      { id: "p7", text: "Деревья поиска и бинарные деревья", topic: "Структуры" },
      { id: "p8", text: "Хеш-таблицы и разрешение коллизий", topic: "Структуры" },
      { id: "p9", text: "Работа со строками и кодировки", topic: "Строки" },
      { id: "p10", text: "Исключения и обработка ошибок", topic: "Теория" },
      { id: "p11", text: "Компиляция, линковка, заголовочные файлы", topic: "Сборка" },
      { id: "p12", text: "Потоки и модель памяти", topic: "Системы" }
    ],
    "Матанализ": [
      { id: "m1", text: "Предел последовательности и функции", topic: "Пределы" },
      { id: "m2", text: "Непрерывность и точки разрыва", topic: "Пределы" },
      { id: "m3", text: "Производная и её геометрический смысл", topic: "Производные" },
      { id: "m4", text: "Правила дифференцирования", topic: "Производные" },
      { id: "m5", text: "Исследование функции и построение графика", topic: "Графики" },
      { id: "m6", text: "Интеграл Римана, методы интегрирования", topic: "Интегралы" },
      { id: "m7", text: "Числовые ряды и признаки сходимости", topic: "Ряды" },
      { id: "m8", text: "Формула Тейлора и разложения", topic: "Ряды" },
      { id: "m9", text: "Функции нескольких переменных", topic: "ФНП" },
      { id: "m10", text: "Частные производные и экстремумы", topic: "ФНП" },
      { id: "m11", text: "Кратные интегралы", topic: "Интегралы" },
      { id: "m12", text: "Дифференциальные уравнения первого порядка", topic: "ДУ" }
    ],
    "Физика": [
      { id: "f1", text: "Кинематика: скорость и ускорение", topic: "Механика" },
      { id: "f2", text: "Законы Ньютона и силы в природе", topic: "Механика" },
      { id: "f3", text: "Законы сохранения энергии и импульса", topic: "Механика" },
      { id: "f4", text: "Момент инерции и вращательное движение", topic: "Механика" },
      { id: "f5", text: "Основы МКТ и уравнение состояния газа", topic: "МКТ" },
      { id: "f6", text: "Первое и второе начала термодинамики", topic: "Термодинамика" },
      { id: "f7", text: "Электростатика: закон Кулона, поле", topic: "Электричество" },
      { id: "f8", text: "Законы постоянного тока, закон Ома", topic: "Электричество" },
      { id: "f9", text: "Магнитное поле и сила Ампера", topic: "Магнетизм" },
      { id: "f10", text: "Интерференция и дифракция света", topic: "Оптика" },
      { id: "f11", text: "Поляризация и дисперсия света", topic: "Оптика" },
      { id: "f12", text: "Кванты, фотоэффект, модель атома", topic: "Кванты" }
    ],
    "Базы данных": [
      { id: "d1", text: "Модели данных и реляционная модель", topic: "Теория" },
      { id: "d2", text: "Ключи: первичный, внешний, составной", topic: "Схема" },
      { id: "d3", text: "Нормальные формы: 1НФ–3НФ и НФБК", topic: "Нормализация" },
      { id: "d4", text: "Операторы SELECT и фильтрация WHERE", topic: "SQL" },
      { id: "d5", text: "Соединения INNER / LEFT / RIGHT JOIN", topic: "SQL" },
      { id: "d6", text: "Группировка и агрегатные функции", topic: "SQL" },
      { id: "d7", text: "Индексы и оптимизация запросов", topic: "Производительность" },
      { id: "d8", text: "Транзакции и свойства ACID", topic: "Транзакции" },
      { id: "d9", text: "Уровни изоляции и блокировки", topic: "Транзакции" },
      { id: "d10", text: "Представления и хранимые процедуры", topic: "Объекты БД" },
      { id: "d11", text: "Триггеры и целостность данных", topic: "Объекты БД" },
      { id: "d12", text: "Резервное копирование и восстановление", topic: "Администрирование" }
    ]
  };

  const QUIZ = [
    { subject: "Алгебра", q: "Когда квадратная матрица имеет обратную?", a: "Тогда и только тогда, когда её определитель не равен нулю (матрица невырожденная)." },
    { subject: "Алгебра", q: "Что такое ранг матрицы?", a: "Наибольший порядок отличного от нуля минора матрицы (равен числу линейно независимых строк или столбцов)." },
    { subject: "Матанализ", q: "Что означает непрерывность функции в точке?", a: "Предел функции в точке равен её значению в этой точке." },
    { subject: "Матанализ", q: "Признак сходимости Даламбера", a: "Ряд с положительными членами сходится, если предел отношения следующего члена к предыдущему меньше 1." },
    { subject: "Программирование (C++)", q: "Что такое инкапсуляция?", a: "Сокрытие внутренней реализации объекта и доступ к данным только через публичный интерфейс." },
    { subject: "Программирование (C++)", q: "Чем отличается указатель от ссылки в C++?", a: "Указатель может быть nullptr и переназначаться; ссылка обязательна при инициализации и всегда указывает на один объект." },
    { subject: "Frontend", q: "Из чего состоит CSS Box Model?", a: "Из области содержимого (content), внутренних отступов (padding), рамки (border) и внешних отступов (margin)." },
    { subject: "Frontend", q: "Чем отличается event.target от event.currentTarget?", a: "target — элемент, на котором произошло событие; currentTarget — элемент, на котором висит обработчик." },
    { subject: "Алгоритмы", q: "Оценка сложности быстрой сортировки в среднем", a: "O(n log n): на каждом уровне рекурсии выполняется O(n) работы, а средняя глубина составляет log n." },
    { subject: "Базы данных", q: "Что такое 3-я нормальная форма (3НФ)?", a: "Таблица в 2НФ, и в ней нет транзитивных зависимостей: неключевые атрибуты зависят только от ключа." },
    { subject: "DevOps", q: "Чем отличается git merge от git rebase?", a: "merge сохраняет историю веток и создаёт коммит слияния; rebase переносит коммиты поверх целевой ветки линейно." },
    { subject: "DevOps", q: "Зачем нужны контейнеры (Docker)?", a: "Чтобы упаковать приложение вместе с его зависимостями и гарантировать одинаковый запуск в любой среде." }
  ];

  /* ==========================================================
     2. УТИЛИТЫ
     ========================================================== */

  const $  = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.prototype.slice.call((root || document).querySelectorAll(sel));

  const store = {
    get: function (key, fallback) {
      try {
        const raw = localStorage.getItem("studyvault:" + key);
        return raw === null ? fallback : JSON.parse(raw);
      } catch (e) {
        return fallback;
      }
    },
    set: function (key, value) {
      try {
        localStorage.setItem("studyvault:" + key, JSON.stringify(value));
      } catch (e) { /* приватный режим — просто не сохраняем */ }
    }
  };

  const escapeHtml = function (str) {
    return String(str).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  };

  const renderMath = function (el) {
    if (!el || typeof window.renderMathInElement !== "function") return;
    try {
      window.renderMathInElement(el, {
        delimiters: [
          { left: "$$", right: "$$", display: true },
          { left: "$", right: "$", display: false }
        ],
        throwOnError: false,
        strict: "ignore"
      });
    } catch (e) { /* graceful fallback to raw text */ }
  };

  /* ---------- toast-уведомления ---------- */
  const toast = (function () {
    const host = $("#toasts");
    const ICONS = { ok: "✓", info: "i", err: "!" };
    return function (message, kind) {
      kind = kind || "info";
      const el = document.createElement("div");
      el.className = "toast toast--" + kind;
      el.innerHTML =
        '<span class="toast__icon">' + (ICONS[kind] || ICONS.info) + "</span>" +
        "<span>" + escapeHtml(message) + "</span>";
      host.appendChild(el);
      setTimeout(function () {
        el.classList.add("is-out");
        setTimeout(function () { el.remove(); }, 300);
      }, 3200);
    };
  })();

  /* ---------- состояние пользователя и выбор группы ---------- */
  let appUser = null;

  function formatGroupMeta(g) {
    const parts = [g.speciality_name, g.level, g.enrollment_year + " г."];
    if (g.branch && g.branch !== "Ставрополь") parts.push(g.branch);
    return parts.filter(Boolean).join(" · ");
  }

  function attachGroupPicker(input, resultsEl, onSelect, clearBtn, onClear) {
    if (!input || !resultsEl) return;
    let timer = null;
    let activeIdx = -1;
    let currentGroups = [];

    function syncClearBtn() {
      if (clearBtn) clearBtn.hidden = !input.value.trim();
    }

    function hide() {
      resultsEl.hidden = true;
      activeIdx = -1;
    }

    function highlight(nextIdx) {
      const items = $$(".group-results__item", resultsEl);
      if (!items.length) { activeIdx = -1; return; }
      activeIdx = (nextIdx + items.length) % items.length;
      items.forEach(function (el, idx) {
        const active = idx === activeIdx;
        el.classList.toggle("is-active", active);
        if (active) el.scrollIntoView({ block: "nearest" });
      });
    }

    function pick(g) {
      if (!g) return;
      hide();
      syncClearBtn();
      onSelect(g);
    }

    async function search() {
      const q = input.value.trim();
      syncClearBtn();
      if (!q) { hide(); return; }
      try {
        const res = await fetch("/api/groups?limit=15&q=" + encodeURIComponent(q));
        if (!res.ok) return;
        const data = await res.json();
        currentGroups = data.groups || [];
        activeIdx = -1;
        if (!currentGroups.length) {
          resultsEl.innerHTML = '<div class="group-results__empty">Группы не найдены. Попробуйте код (ПИЖ-26) или кнопку «По институту».</div>';
          resultsEl.hidden = false;
          return;
        }
        resultsEl.innerHTML = currentGroups.map(function (g, idx) {
          return (
            '<button type="button" class="group-results__item" data-group-idx="' + idx + '">' +
              '<span class="group-results__code">' + escapeHtml(g.raw_code) + "</span>" +
              '<span class="group-results__meta">' + escapeHtml(formatGroupMeta(g)) + "</span>" +
            "</button>"
          );
        }).join("");
        resultsEl.hidden = false;
      } catch (e) { /* ignore transient errors */ }
    }

    input.addEventListener("input", function () {
      syncClearBtn();
      clearTimeout(timer);
      timer = setTimeout(search, 140);
    });
    input.addEventListener("focus", function () {
      if (input.value.trim()) search();
    });
    input.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        hide();
        return;
      }
      if (resultsEl.hidden || !currentGroups.length) return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        highlight(activeIdx + 1);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        highlight(activeIdx <= 0 ? currentGroups.length - 1 : activeIdx - 1);
      } else if (e.key === "Enter") {
        e.preventDefault();
        pick(currentGroups[activeIdx >= 0 ? activeIdx : 0]);
      }
    });
    resultsEl.addEventListener("click", function (e) {
      const btn = e.target.closest("[data-group-idx]");
      if (!btn) return;
      pick(currentGroups[Number(btn.getAttribute("data-group-idx"))]);
    });
    if (clearBtn) {
      clearBtn.addEventListener("click", function () {
        input.value = "";
        currentGroups = [];
        hide();
        syncClearBtn();
        input.focus();
        if (onClear) onClear();
      });
    }
    document.addEventListener("click", function (e) {
      if (!input.contains(e.target) && !resultsEl.contains(e.target)) hide();
    });
    syncClearBtn();
  }

  /* ---------- каскадная модалка «Выбор группы по институту» ---------- */
  let structureCacheData = null;
  let cascadeCallback = null;

  async function ensureStructure() {
    if (structureCacheData) return structureCacheData;
    const res = await fetch("/api/structure");
    if (!res.ok) throw new Error("Не удалось загрузить структуру вуза");
    const data = await res.json();
    structureCacheData = data.institutes || [];
    return structureCacheData;
  }

  function initGroupCascadeModal() {
    const modal = $("#groupCascadeModal");
    if (!modal) return;
    const instSel = $("#cascadeInst");
    const specSel = $("#cascadeSpec");
    const lvlSel = $("#cascadeLevel");
    const grpSel = $("#cascadeGroup");
    const submitBtn = $("#cascadeSubmit");
    const form = $("#groupCascadeForm");

    let currentInst = null;
    let currentSpec = null;
    let currentLvl = null;

    function resetSelect(sel, placeholder, disabled) {
      sel.innerHTML = '<option value="">' + escapeHtml(placeholder) + "</option>";
      sel.disabled = !!disabled;
    }

    function fillInsts(insts) {
      instSel.innerHTML = '<option value="">Выберите институт или филиал…</option>' +
        insts.map(function (inst, idx) {
          return '<option value="' + idx + '">' + escapeHtml(inst.name) + "</option>";
        }).join("");
      instSel.disabled = false;
    }

    instSel.addEventListener("change", function () {
      currentSpec = null;
      currentLvl = null;
      submitBtn.disabled = true;
      resetSelect(lvlSel, "Сначала выберите направление", true);
      resetSelect(grpSel, "Сначала выберите уровень", true);
      if (instSel.value === "" || !structureCacheData) {
        currentInst = null;
        resetSelect(specSel, "Сначала выберите институт", true);
        return;
      }
      currentInst = structureCacheData[Number(instSel.value)];
      specSel.innerHTML = '<option value="">Выберите направление…</option>' +
        currentInst.specialities.map(function (sp, idx) {
          return '<option value="' + idx + '">' + escapeHtml(sp.name) + (sp.fgosCode ? " (" + escapeHtml(sp.fgosCode) + ")" : "") + "</option>";
        }).join("");
      specSel.disabled = false;
    });

    specSel.addEventListener("change", function () {
      currentLvl = null;
      submitBtn.disabled = true;
      resetSelect(grpSel, "Сначала выберите уровень", true);
      if (specSel.value === "" || !currentInst) {
        currentSpec = null;
        resetSelect(lvlSel, "Сначала выберите направление", true);
        return;
      }
      currentSpec = currentInst.specialities[Number(specSel.value)];
      lvlSel.innerHTML = '<option value="">Выберите уровень…</option>' +
        currentSpec.levels.map(function (lv, idx) {
          return '<option value="' + idx + '">' + escapeHtml(lv.level) + "</option>";
        }).join("");
      lvlSel.disabled = false;
    });

    lvlSel.addEventListener("change", function () {
      submitBtn.disabled = true;
      if (lvlSel.value === "" || !currentSpec) {
        currentLvl = null;
        resetSelect(grpSel, "Сначала выберите уровень", true);
        return;
      }
      currentLvl = currentSpec.levels[Number(lvlSel.value)];
      grpSel.innerHTML = '<option value="">Выберите группу…</option>' +
        currentLvl.groups.map(function (g, idx) {
          return '<option value="' + idx + '">' + escapeHtml(g.raw) + " (" + g.enrollmentYear + " г.)</option>";
        }).join("");
      grpSel.disabled = false;
    });

    grpSel.addEventListener("change", function () {
      submitBtn.disabled = grpSel.value === "";
    });

    function close() {
      modal.hidden = true;
      cascadeCallback = null;
    }

    modal.addEventListener("click", function (e) {
      if (e.target.hasAttribute("data-close")) close();
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !modal.hidden) close();
    });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!currentInst || !currentSpec || !currentLvl || grpSel.value === "") return;
      const g = currentLvl.groups[Number(grpSel.value)];
      const normalized = {
        id: g.id,
        raw_code: g.raw,
        level: currentLvl.level,
        level_code: currentLvl.levelCode,
        enrollment_year: g.enrollmentYear,
        speciality_id: currentSpec.id,
        speciality_name: currentSpec.name,
        institute_id: currentInst.id,
        institute_name: currentInst.name,
        branch: currentInst.branch,
        current_semester: g.currentSemester
      };
      const cb = cascadeCallback;
      close();
      if (cb) cb(normalized);
    });

    window.__openGroupCascade = async function (onSelect) {
      cascadeCallback = onSelect;
      modal.hidden = false;
      try {
        const insts = await ensureStructure();
        if (instSel.options.length <= 1) fillInsts(insts);
        instSel.focus();
      } catch (err) {
        toast(err.message, "err");
        close();
      }
    };
  }

  function openGroupCascade(onSelect) {
    if (window.__openGroupCascade) window.__openGroupCascade(onSelect);
  }

  function parseTags(raw) {
    if (Array.isArray(raw)) return raw;
    try {
      const parsed = JSON.parse(raw || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function scopeBadgeHtml(m) {
    if (m.scope === "group" && m.group_code) {
      return '<span class="mcard__scope is-group">' + escapeHtml(m.group_code) + "</span>";
    }
    if (m.scope === "speciality" && m.speciality_name) {
      const lvl = m.level_code ? " · " + escapeHtml(m.level_code) : "";
      return '<span class="mcard__scope is-speciality">' + escapeHtml(m.speciality_name) + lvl + "</span>";
    }
    return '<span class="mcard__scope is-subject">Общий по дисциплине</span>';
  }

  /* ==========================================================
     3. НАВИГАЦИЯ И АНИМАЦИИ ПОЯВЛЕНИЯ
     ========================================================== */

  function initNav() {
    const nav = $("#nav");
    const burger = $("#burger");
    const menu = $("#mobileMenu");

    const onScroll = function () {
      nav.classList.toggle("is-scrolled", window.scrollY > 12);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    burger.addEventListener("click", function () {
      const open = burger.getAttribute("aria-expanded") === "true";
      burger.setAttribute("aria-expanded", String(!open));
      menu.hidden = open;
    });

    menu.addEventListener("click", function (e) {
      if (e.target.tagName === "A") {
        burger.setAttribute("aria-expanded", "false");
        menu.hidden = true;
      }
    });
  }

  function initReveal() {
    const items = $$(".reveal");
    if (!("IntersectionObserver" in window)) {
      items.forEach(function (el) { el.classList.add("is-visible"); });
      return;
    }
    const io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          const el = entry.target;
          const siblings = Array.prototype.slice.call(el.parentNode.children).indexOf(el);
          el.style.transitionDelay = Math.min(siblings, 5) * 70 + "ms";
          el.classList.add("is-visible");
          io.unobserve(el);
        }
      });
    }, { threshold: 0.14, rootMargin: "0px 0px -60px 0px" });
    items.forEach(function (el) { io.observe(el); });
  }

  function initCounters() {
    const stats = $("#heroStats");
    if (!stats) return;
    const animate = function (node) {
      const target = parseInt(node.getAttribute("data-count"), 10) || 0;
      const duration = 1200;
      const start = performance.now();
      const step = function (now) {
        const p = Math.min((now - start) / duration, 1);
        const eased = 1 - Math.pow(1 - p, 3);
        node.textContent = Math.round(target * eased);
        if (p < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    };

    const nums = $$("dt[data-count]", stats);
    if (!("IntersectionObserver" in window)) {
      nums.forEach(animate);
      return;
    }
    const io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          animate(entry.target);
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.5 });
    nums.forEach(function (n) { io.observe(n); });
  }

  /* ==========================================================
     4. КАТАЛОГ: РЕАЛЬНЫЙ API, КОНТЕКСТ ГРУППЫ, ФИЛЬТРЫ
     ========================================================== */

  const catalogState = {
    query: "",
    scope: "all",
    semester: "all",
    groupId: null,
    groupCode: "",
    sort: "new",
    items: []
  };

  function renderCatalogCards(list, isFallback) {
    const grid = $("#catalogGrid");
    const empty = $("#catalogEmpty");
    const count = $("#catalogCount");

    if (catalogState.sort === "new") {
      list.sort(function (a, b) { return String(b.created_at || "").localeCompare(String(a.created_at || "")); });
    } else if (catalogState.sort === "rating") {
      list.sort(function (a, b) { return (b.rating || 0) - (a.rating || 0); });
    } else if (catalogState.sort === "downloads") {
      list.sort(function (a, b) { return (b.downloads || 0) - (a.downloads || 0); });
    }

    grid.innerHTML = list.map(function (m) {
      const tags = parseTags(m.tags);
      const isApi = !!m._api;
      const openBtn = isApi
        ? '<a class="mcard__go" href="/api/materials/' + m.id + '/file">Скачать</a>'
        : '<button class="mcard__go" type="button" data-open="' + m.id + '">Превью</button>';
      const topicLine = m.topic_title
        ? '<p class="mcard__topic">Тема: ' + escapeHtml(m.topic_title) + "</p>"
        : "";
      const metaLeft = isApi
        ? '<span>' + escapeHtml(m.original_name || "Файл") + "</span>"
        : '<span>★ ' + Number(m.rating || 0).toFixed(1) + "</span><span>↓ " + (m.downloads || 0) + "</span>";
      const desc = isApi
        ? (m.author ? "Автор: " + m.author : "Одобренный материал платформы")
        : (m.desc || "");

      return (
        '<article class="mcard" data-id="' + m.id + '">' +
          '<div class="mcard__top">' +
            '<span class="mcard__subject">' + escapeHtml(m.discipline_name || m.subject) + "</span>" +
            '<span class="mcard__type">' + m.semester + " семестр</span>" +
          "</div>" +
          '<div class="mcard__tags" style="margin-bottom:8px">' + scopeBadgeHtml(m) + "</div>" +
          "<h3>" + escapeHtml(m.title) + "</h3>" +
          topicLine +
          (tags.length ? '<div class="mcard__tags">' + tags.map(function (t) { return '<span class="mcard__tag">#' + escapeHtml(t) + "</span>"; }).join("") + "</div>" : "") +
          (desc ? '<p class="mcard__desc">' + escapeHtml(desc) + "</p>" : "") +
          '<div class="mcard__foot">' +
            '<div class="mcard__stats">' + metaLeft + "</div>" +
            openBtn +
          "</div>" +
        "</article>"
      );
    }).join("");

    empty.hidden = list.length !== 0;
    const suffix = isFallback ? " (демо — загрузите первый реальный конспект)" : "";
    const gNote = catalogState.groupCode ? " · группа " + catalogState.groupCode : "";
    count.textContent = "Найдено материалов: " + list.length + gNote + suffix;
  }

  async function loadCatalog() {
    const params = new URLSearchParams();
    if (catalogState.query.trim()) params.set("q", catalogState.query.trim());
    if (catalogState.semester !== "all") params.set("semester", catalogState.semester);

    if (catalogState.scope === "mine" && appUser && appUser.group_id) {
      params.set("for_group_id", String(appUser.group_id));
    } else if (["group", "speciality", "subject"].includes(catalogState.scope)) {
      params.set("scope", catalogState.scope);
    }
    if (catalogState.groupId) {
      params.set("group_id", String(catalogState.groupId));
    }

    try {
      const res = await fetch("/api/materials?" + params.toString(), { credentials: "same-origin" });
      if (!res.ok) throw new Error("API error");
      const data = await res.json();
      const rows = (data.materials || []).map(function (m) {
        return Object.assign({}, m, { _api: true });
      });
      if (rows.length > 0 || params.toString().length > 0) {
        renderCatalogCards(rows, false);
        return;
      }
      // Если в БД пока 0 одобренных материалов и фильтры пустые — показываем демо-карточки
      const demo = MATERIALS.map(function (m) {
        return Object.assign({}, m, { _api: false, scope: "subject", created_at: m.added });
      });
      renderCatalogCards(demo, true);
    } catch (e) {
      const q = catalogState.query.trim().toLowerCase();
      const demo = MATERIALS.filter(function (m) {
        if (catalogState.semester !== "all" && String(m.semester) !== catalogState.semester) return false;
        if (!q) return true;
        return [m.title, m.subject, m.desc].concat(m.tags).join(" ").toLowerCase().indexOf(q) !== -1;
      }).map(function (m) {
        return Object.assign({}, m, { _api: false, scope: "subject", created_at: m.added });
      });
      renderCatalogCards(demo, true);
    }
  }

  function initCatalog() {
    const search = $("#catalogSearch");
    const sort = $("#catalogSort");
    const groupInput = $("#filterGroupSearch");
    const groupResults = $("#filterGroupResults");
    const mineBtn = $("#filterScopeMine");

    let debounce = null;
    search.addEventListener("input", function () {
      clearTimeout(debounce);
      debounce = setTimeout(function () {
        catalogState.query = search.value;
        loadCatalog();
      }, 160);
    });

    sort.addEventListener("change", function () {
      catalogState.sort = sort.value;
      loadCatalog();
    });

    const groups = [
      { el: "#filterScope",    key: "scope" },
      { el: "#filterSemester", key: "semester" }
    ];
    groups.forEach(function (group) {
      const host = $(group.el);
      if (!host) return;
      host.addEventListener("click", function (e) {
        const btn = e.target.closest(".fchip");
        if (!btn) return;
        $$(".fchip", host).forEach(function (b) { b.classList.remove("is-active"); });
        btn.classList.add("is-active");
        catalogState[group.key] = btn.getAttribute("data-value");
        loadCatalog();
      });
    });

    const groupClearBtn = $("#filterGroupInputClear");
    const groupCascadeBtn = $("#filterGroupCascade");
    function applyFilterGroup(g) {
      catalogState.groupId = g ? g.id : null;
      catalogState.groupCode = g ? g.raw_code : "";
      if (groupInput) groupInput.value = g ? g.raw_code : "";
      if (groupClearBtn) groupClearBtn.hidden = !g;
      loadCatalog();
    }
    attachGroupPicker(groupInput, groupResults, applyFilterGroup, groupClearBtn, function () { applyFilterGroup(null); });
    if (groupCascadeBtn) groupCascadeBtn.addEventListener("click", function () { openGroupCascade(applyFilterGroup); });
    if (groupInput) {
      groupInput.addEventListener("input", function () {
        if (!groupInput.value.trim() && catalogState.groupId) applyFilterGroup(null);
      });
    }

    $("#resetFilters").addEventListener("click", function () {
      catalogState.query = "";
      catalogState.scope = "all";
      catalogState.semester = "all";
      catalogState.groupId = null;
      catalogState.groupCode = "";
      search.value = "";
      if (groupInput) groupInput.value = "";
      if (groupClearBtn) groupClearBtn.hidden = true;
      groups.forEach(function (group) {
        $$(".fchip", $(group.el)).forEach(function (b, i) {
          b.classList.toggle("is-active", i === 0);
        });
      });
      loadCatalog();
      toast("Фильтры сброшены", "info");
    });

    $("#catalogGrid").addEventListener("click", function (e) {
      const btn = e.target.closest("[data-open]");
      if (!btn) return;
      const id = Number(btn.getAttribute("data-open"));
      const item = MATERIALS.find(function (m) { return m.id === id; });
      if (item) {
        toast("«" + item.title + "» — демо-карточка. Загрузите свой файл, чтобы скачать реальный конспект.", "info");
      }
    });

    document.addEventListener("studyvault:user", function () {
      const hasGroup = !!(appUser && appUser.group_id);
      if (mineBtn) mineBtn.hidden = !hasGroup;
      if (!hasGroup && catalogState.scope === "mine") {
        catalogState.scope = "all";
        const first = $("#filterScope .fchip");
        if (first) {
          $$("#filterScope .fchip").forEach(function (b) { b.classList.remove("is-active"); });
          first.classList.add("is-active");
        }
      }
      loadCatalog();
    });

    loadCatalog();
  }

  /* ==========================================================
     5. ЗАГРУЗКА МАТЕРИАЛА (drag & drop + валидация)
     ========================================================== */

  function initUpload() {
    const form = $("#uploadForm");
    const drop = $("#drop");
    const fileInput = $("#upFile");
    const dropText = $("#dropText");
    const note = $("#uploadNote");
    const success = $("#uploadSuccess");
    const successText = $("#uploadSuccessText");
    const scopeEl = $("#upScope");
    const groupWrap = $("#upGroupWrap");
    const groupSearch = $("#upGroupSearch");
    const groupResults = $("#upGroupResults");
    const groupHint = $("#upGroupHint");
    const semesterEl = $("#upSemester");
    const subjectEl = $("#upSubject");
    const subjectList = $("#upSubjectList");
    const topicWrap = $("#upTopicWrap");
    const topicEl = $("#upTopic");

    let chosenFile = null;
    let selectedGroup = null;
    let curriculumDisciplines = [];

    function syncScopeUi() {
      const scope = scopeEl.value;
      groupWrap.hidden = scope === "subject";
      if (scope === "subject") {
        topicWrap.hidden = true;
      } else {
        loadUploadCurriculum();
      }
    }

    function applySelectedGroup(g) {
      selectedGroup = g;
      if (!g) {
        groupHint.textContent = "Не выбрана";
        return;
      }
      groupSearch.value = g.raw_code;
      groupHint.textContent = formatGroupMeta(g);
      if (!semesterEl.value && g.current_semester) {
        semesterEl.value = String(Math.min(8, Math.max(1, g.current_semester)));
      }
      loadUploadCurriculum();
    }

    async function loadUploadCurriculum() {
      if (!selectedGroup) {
        curriculumDisciplines = [];
        topicWrap.hidden = true;
        return;
      }
      const sem = semesterEl.value ? "?semester=" + encodeURIComponent(semesterEl.value) : "";
      try {
        const res = await fetch("/api/groups/" + selectedGroup.id + "/curriculum" + sem);
        if (!res.ok) return;
        const data = await res.json();
        curriculumDisciplines = data.disciplines || [];
        if (subjectList && curriculumDisciplines.length) {
          subjectList.innerHTML = curriculumDisciplines.map(function (d) {
            return '<option value="' + escapeHtml(d.name) + '">';
          }).join("");
        }
        syncTopics();
      } catch (e) { /* ignore */ }
    }

    function syncTopics() {
      const name = subjectEl.value.trim().toLowerCase();
      const match = curriculumDisciplines.find(function (d) {
        return d.name.trim().toLowerCase() === name;
      });
      if (!match || !match.topics || !match.topics.length) {
        topicWrap.hidden = true;
        topicEl.innerHTML = '<option value="">Без привязки к теме</option>';
        return;
      }
      topicEl.innerHTML = '<option value="">Без привязки к теме</option>' +
        match.topics.map(function (t) {
          return '<option value="' + t.id + '">' + escapeHtml(t.title) + "</option>";
        }).join("");
      topicWrap.hidden = false;
    }

    scopeEl.addEventListener("change", syncScopeUi);
    semesterEl.addEventListener("change", loadUploadCurriculum);
    subjectEl.addEventListener("input", syncTopics);
    subjectEl.addEventListener("change", syncTopics);
    const upGroupInputClear = $("#upGroupInputClear");
    const upGroupCascadeBtn = $("#upGroupCascade");
    attachGroupPicker(groupSearch, groupResults, function (g) {
      applySelectedGroup(g);
      if (upGroupInputClear) upGroupInputClear.hidden = false;
    }, upGroupInputClear, function () {
      applySelectedGroup(null);
    });
    if (upGroupCascadeBtn) upGroupCascadeBtn.addEventListener("click", function () {
      openGroupCascade(function (g) {
        applySelectedGroup(g);
        if (upGroupInputClear) upGroupInputClear.hidden = false;
      });
    });

    document.addEventListener("studyvault:user", function () {
      if (appUser && appUser.group && !selectedGroup) {
        scopeEl.value = "group";
        applySelectedGroup(appUser.group);
        syncScopeUi();
      }
    });
    syncScopeUi();

    function setFile(file) {
      if (!file) return;
      if (file.size > 25 * 1024 * 1024) {
        toast("Файл больше 25 МБ", "err");
        return;
      }
      chosenFile = file;
      dropText.textContent = file.name;
      drop.classList.add("is-filled");
      drop.querySelector("span").textContent =
        (file.size / 1024 / 1024).toFixed(2) + " МБ · нажмите, чтобы заменить";
    }

    drop.addEventListener("click", function () { fileInput.click(); });
    drop.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fileInput.click(); }
    });
    fileInput.addEventListener("change", function () { setFile(fileInput.files[0]); });

    ["dragenter", "dragover"].forEach(function (evt) {
      drop.addEventListener(evt, function (e) {
        e.preventDefault();
        drop.classList.add("is-over");
      });
    });
    ["dragleave", "drop"].forEach(function (evt) {
      drop.addEventListener(evt, function (e) {
        e.preventDefault();
        drop.classList.remove("is-over");
      });
    });
    drop.addEventListener("drop", function (e) {
      if (e.dataTransfer && e.dataTransfer.files.length) setFile(e.dataTransfer.files[0]);
    });

    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      note.classList.remove("is-ok");
      note.textContent = "";

      const title = $("#upTitle");
      const subject = $("#upSubject");
      const semester = $("#upSemester");
      const rules = $("#upRules");

      const required = [title, subject, semester];
      let invalid = false;
      required.forEach(function (el) {
        const bad = !el.value.trim();
        el.classList.toggle("is-invalid", bad);
        if (bad) invalid = true;
      });
      rules.classList.toggle("is-invalid", !rules.checked);

      if (invalid) {
        note.textContent = "Заполните название, дисциплину и семестр.";
        return;
      }
      if (!rules.checked) {
        note.textContent = "Подтвердите, что материал не нарушает авторские права.";
        return;
      }
      if (!chosenFile) {
        note.textContent = "Прикрепите файл материала.";
        return;
      }

      const submitBtn = form.querySelector('button[type="submit"]');
      const label = submitBtn.textContent;
      submitBtn.disabled = true;
      submitBtn.textContent = "Отправляем…";

      try {
        const scope = scopeEl.value;
        if (scope !== "subject" && !selectedGroup) {
          throw new Error("Выберите учебную группу для привязки материала");
        }
        const payload = new FormData();
        payload.append("title", title.value.trim());
        payload.append("subject", subject.value.trim());
        payload.append("semester", semester.value);
        payload.append("tags", $("#upTags").value);
        payload.append("scope", scope);
        if (scope === "group" && selectedGroup) {
          payload.append("group_id", String(selectedGroup.id));
        } else if (scope === "speciality" && selectedGroup) {
          payload.append("speciality_id", String(selectedGroup.speciality_id));
          payload.append("level_code", selectedGroup.level_code || "");
          payload.append("enrollment_year", String(selectedGroup.enrollment_year || ""));
        }
        const matchedDisc = curriculumDisciplines.find(function (d) {
          return d.name.trim().toLowerCase() === subject.value.trim().toLowerCase();
        });
        if (matchedDisc) payload.append("discipline_id", String(matchedDisc.id));
        if (topicEl && topicEl.value) payload.append("topic_id", topicEl.value);
        payload.append("file", chosenFile);
        const response = await fetch("/api/materials", { method: "POST", credentials: "same-origin", body: payload });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Не удалось загрузить материал");
        successText.textContent = "«" + title.value.trim() + "» отправлен на модерацию. После проверки материал появится в каталоге.";
        form.hidden = true; success.hidden = false;
        toast("Материал отправлен на модерацию", "ok");
      } catch (error) {
        note.textContent = error.message;
        toast(error.message, "err");
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = label;
      }
    });

    $("#uploadAgain").addEventListener("click", function () {
      form.reset();
      form.hidden = false;
      success.hidden = true;
      chosenFile = null;
      drop.classList.remove("is-filled");
      dropText.textContent = "Перетащите файл сюда";
      drop.querySelector("span").textContent = "или нажмите, чтобы выбрать · до 25 МБ";
      $$(".is-invalid", form).forEach(function (el) { el.classList.remove("is-invalid"); });
    });
  }

  /* ==========================================================
     6. ТРЕКЕР ПОДГОТОВКИ К СЕССИИ (БД для аккаунта / localStorage для гостей)
     ========================================================== */

  function initTracker() {
    const select = $("#trackerSubject");
    const list = $("#trackerList");
    const ring = $("#ring");
    const ringValue = $("#ringValue");
    const countEl = $("#trackedCount");
    const modeNote = $("#trackerModeNote");
    const repeatOnlyBtn = $("#trackerRepeatOnly");

    const MATAN_COLLOQUIUM = Array.isArray(window.STUDYVAULT_MATAN_COLLOQUIUM)
      ? window.STUDYVAULT_MATAN_COLLOQUIUM
      : [];
    const COLLOQUIUM_KEY = "matan_colloquium";

    let dbMode = false;
    let dbDisciplines = []; // [{ id, name, semester, control_type, topics: [{ id, title, status }] }]
    let repeatOnly = false;
    const openAnswers = new Set();

    function currentSubject() { return select.value; }
    function isColloquiumSelected() { return currentSubject() === COLLOQUIUM_KEY; }
    function progressKey() { return "progress:" + currentSubject(); }
    function currentDbDisc() {
      return dbDisciplines.find(function (d) { return String(d.id) === select.value; }) || null;
    }

    function setRing(done, total, repeat) {
      const percent = total ? Math.round((done / total) * 100) : 0;
      ring.style.setProperty("--p", percent);
      ringValue.textContent = percent + "%";
      const unit = isColloquiumSelected() ? "вопросов" : dbMode ? "тем" : "билетов";
      const extra = repeat > 0 ? " · повторить: " + repeat : "";
      countEl.textContent = done + " из " + total + " " + unit + extra;
      $("#mockProgress").textContent = percent + "%";
    }

    function renderColloquium() {
      const done = store.get(progressKey(), []);
      const repeatList = store.get("repeat:" + COLLOQUIUM_KEY, []);
      const visible = repeatOnly
        ? MATAN_COLLOQUIUM.filter(function (q) { return repeatList.indexOf(q.id) !== -1; })
        : MATAN_COLLOQUIUM;

      list.innerHTML = visible.length ? visible.map(function (q) {
        const isDone = done.indexOf(q.id) !== -1;
        const isRepeat = repeatList.indexOf(q.id) !== -1;
        const isOpen = openAnswers.has(q.id);
        const sectionShort = q.section === "basics" ? "Основы" : "Дифф. исчисление";
        return (
          '<div class="ticket ticket--with-answer' + (isDone ? " is-done" : "") + (isRepeat ? " is-repeat" : "") + '" data-ticket="' + q.id + '">' +
            '<span class="ticket__box" data-act="done" role="button" tabindex="0" title="Выучено">✓</span>' +
            '<span class="ticket__num">' + q.num + "</span>" +
            '<span class="ticket__text">' + escapeHtml(q.q) + "</span>" +
            '<span class="ticket__actions">' +
              '<button type="button" class="tstatus-btn tstatus-btn--ans' + (isOpen ? " is-active" : "") + '" data-act="answer">' + (isOpen ? "Скрыть" : "Ответ") + "</button>" +
              '<button type="button" class="tstatus-btn is-repeat' + (isRepeat ? " is-active" : "") + '" data-act="repeat">' + (isRepeat ? "На повторе" : "Повторить") + "</button>" +
              '<span class="ticket__topic">' + escapeHtml(sectionShort) + "</span>" +
            "</span>" +
            '<div class="ticket__answer"' + (isOpen ? "" : " hidden") + ">" + escapeHtml(q.a) + "</div>" +
          "</div>"
        );
      }).join("") : '<p class="empty" style="padding:18px 0">Нет вопросов со статусом «Повторить».</p>';

      $$(".ticket__answer:not([hidden])", list).forEach(renderMath);
      setRing(done.length, MATAN_COLLOQUIUM.length, repeatList.length);
    }

    function renderDemo() {
      const subject = currentSubject();
      const tickets = TICKETS[subject] || [];
      const done = store.get(progressKey(), []);
      const repeatList = store.get("repeat:" + subject, []);

      const visible = repeatOnly
        ? tickets.filter(function (t) { return repeatList.indexOf(t.id) !== -1; })
        : tickets;

      list.innerHTML = visible.length ? visible.map(function (t, i) {
        const isDone = done.indexOf(t.id) !== -1;
        const isRepeat = repeatList.indexOf(t.id) !== -1;
        return (
          '<div class="ticket' + (isDone ? " is-done" : "") + (isRepeat ? " is-repeat" : "") + '" data-ticket="' + t.id + '">' +
            '<span class="ticket__box" data-act="done" role="button" tabindex="0" title="Выучено">✓</span>' +
            '<span class="ticket__num">' + (i + 1) + "</span>" +
            '<span class="ticket__text">' + escapeHtml(t.text) + "</span>" +
            '<span class="ticket__actions">' +
              '<button type="button" class="tstatus-btn is-repeat' + (isRepeat ? " is-active" : "") + '" data-act="repeat">Повторить</button>' +
              '<span class="ticket__topic">' + escapeHtml(t.topic) + "</span>" +
            "</span>" +
          "</div>"
        );
      }).join("") : '<p class="empty" style="padding:18px 0">Нет отмеченных билетов для повторения.</p>';

      setRing(done.length, tickets.length, repeatList.length);
    }

    function renderDb() {
      const disc = currentDbDisc();
      if (!disc) {
        list.innerHTML = '<p class="empty">Выберите дисциплину с темами.</p>';
        setRing(0, 0, 0);
        return;
      }
      const topics = disc.topics || [];
      const doneCount = topics.filter(function (t) { return t.status === "done"; }).length;
      const repeatCount = topics.filter(function (t) { return t.status === "repeat"; }).length;
      const visible = repeatOnly
        ? topics.filter(function (t) { return t.status === "repeat"; })
        : topics;

      list.innerHTML = visible.length ? visible.map(function (t, i) {
        const isDone = t.status === "done";
        const isRepeat = t.status === "repeat";
        return (
          '<div class="ticket' + (isDone ? " is-done" : "") + (isRepeat ? " is-repeat" : "") + '" data-topic-id="' + t.id + '">' +
            '<span class="ticket__box" data-act="done" role="button" tabindex="0" title="Выучено">✓</span>' +
            '<span class="ticket__num">' + (i + 1) + "</span>" +
            '<span class="ticket__text">' + escapeHtml(t.title) + "</span>" +
            '<span class="ticket__actions">' +
              '<button type="button" class="tstatus-btn is-repeat' + (isRepeat ? " is-active" : "") + '" data-act="repeat">' + (isRepeat ? "На повторе" : "Повторить") + "</button>" +
            "</span>" +
          "</div>"
        );
      }).join("") : '<p class="empty" style="padding:18px 0">Нет тем со статусом «Повторить».</p>';

      setRing(doneCount, topics.length, repeatCount);
    }

    function render() {
      if (isColloquiumSelected()) renderColloquium();
      else if (dbMode) renderDb();
      else renderDemo();
    }

    function colloquiumOptionHtml() {
      if (!MATAN_COLLOQUIUM.length) return "";
      return '<option value="' + COLLOQUIUM_KEY + '">Матанализ · Коллоквиум (' + MATAN_COLLOQUIUM.length + " вопросов + ответы)</option>";
    }

    function syncSelectOptionsToDemo() {
      const prev = select.value;
      select.innerHTML = colloquiumOptionHtml() + Object.keys(TICKETS).map(function (s) {
        return '<option value="' + escapeHtml(s) + '">' + escapeHtml(s) + "</option>";
      }).join("");
      if (prev === COLLOQUIUM_KEY && MATAN_COLLOQUIUM.length) select.value = COLLOQUIUM_KEY;
      else if (TICKETS[prev]) select.value = prev;
    }

    async function loadFromUser() {
      if (!appUser || !appUser.group_id) {
        dbMode = false;
        dbDisciplines = [];
        syncSelectOptionsToDemo();
        if (modeNote) {
          modeNote.textContent = "Войдите и выберите группу, чтобы сохранять прогресс по реальным темам в аккаунте.";
          modeNote.classList.remove("is-live");
        }
        render();
        return;
      }

      try {
        const res = await fetch("/api/groups/" + appUser.group_id + "/curriculum", { credentials: "same-origin" });
        if (!res.ok) throw new Error("curriculum error");
        const data = await res.json();
        const withTopics = (data.disciplines || []).filter(function (d) {
          return Array.isArray(d.topics) && d.topics.length > 0;
        });

        if (!withTopics.length) {
          dbMode = false;
          dbDisciplines = [];
          syncSelectOptionsToDemo();
          if (modeNote) {
            modeNote.textContent = "Для группы " + appUser.group.raw_code + " темы из РПД ещё не загружены — показан демо-трекер.";
            modeNote.classList.remove("is-live");
          }
          render();
          return;
        }

        dbMode = true;
        dbDisciplines = withTopics;
        const prev = select.value;
        const extraGroup = MATAN_COLLOQUIUM.length
          ? '<optgroup label="Подготовка к коллоквиуму">' + colloquiumOptionHtml() + "</optgroup>"
          : "";
        select.innerHTML =
          '<optgroup label="Мои дисциплины (РПД)">' +
          withTopics.map(function (d) {
            return '<option value="' + d.id + '">' + escapeHtml(d.name) + " (" + d.semester + " сем. · " + d.topics.length + " тем)</option>";
          }).join("") +
          "</optgroup>" + extraGroup;
        if (prev === COLLOQUIUM_KEY && MATAN_COLLOQUIUM.length) select.value = COLLOQUIUM_KEY;
        else if (withTopics.some(function (d) { return String(d.id) === prev; })) select.value = prev;

        if (modeNote) {
          modeNote.textContent = "Синхронизация с аккаунтом · " + appUser.group.raw_code + " (" + withTopics.length + " дисциплин с реальными темами).";
          modeNote.classList.add("is-live");
        }
        render();
        document.dispatchEvent(new CustomEvent("studyvault:progress", { detail: { dbDisciplines: dbDisciplines } }));
      } catch (e) {
        dbMode = false;
        syncSelectOptionsToDemo();
        render();
      }
    }

    async function setTopicStatus(topicId, nextStatus) {
      const disc = currentDbDisc();
      if (!disc) return;
      const topic = disc.topics.find(function (t) { return t.id === topicId; });
      if (!topic) return;
      const prev = topic.status;
      topic.status = nextStatus;
      render();

      try {
        const res = await fetch("/api/progress", {
          method: "PUT",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ entity_type: "topic", entity_id: topicId, status: nextStatus })
        });
        if (!res.ok) throw new Error("Не удалось сохранить статус");
        document.dispatchEvent(new CustomEvent("studyvault:progress", { detail: { dbDisciplines: dbDisciplines } }));
        if (nextStatus === "done" && disc.topics.every(function (t) { return t.status === "done"; })) {
          toast("Все темы дисциплины выучены!", "ok");
        }
      } catch (err) {
        topic.status = prev;
        render();
        toast(err.message, "err");
      }
    }

    function toggleDemo(ticketId, act) {
      const subject = currentSubject();
      const done = store.get(progressKey(), []);
      const repeatList = store.get("repeat:" + subject, []);
      if (act === "repeat") {
        const ri = repeatList.indexOf(ticketId);
        if (ri === -1) {
          repeatList.push(ticketId);
          const di = done.indexOf(ticketId);
          if (di !== -1) done.splice(di, 1);
        } else {
          repeatList.splice(ri, 1);
        }
      } else {
        const di = done.indexOf(ticketId);
        if (di === -1) {
          done.push(ticketId);
          const ri = repeatList.indexOf(ticketId);
          if (ri !== -1) repeatList.splice(ri, 1);
        } else {
          done.splice(di, 1);
        }
      }
      store.set(progressKey(), done);
      store.set("repeat:" + subject, repeatList);
      render();
      document.dispatchEvent(new CustomEvent("studyvault:progress"));
      const total = subject === COLLOQUIUM_KEY ? MATAN_COLLOQUIUM.length : (TICKETS[subject] || []).length;
      if (act !== "repeat" && done.length === total) toast("Все вопросы отмечены — вы готовы к коллоквиуму!", "ok");
    }

    list.addEventListener("click", function (e) {
      if (e.target.closest(".ticket__answer")) return;
      const ticket = e.target.closest(".ticket");
      if (!ticket) return;
      const actEl = e.target.closest("[data-act]");
      const act = actEl ? actEl.getAttribute("data-act") : "done";

      if (isColloquiumSelected()) {
        const qid = ticket.getAttribute("data-ticket");
        if (act === "answer") {
          if (openAnswers.has(qid)) openAnswers.delete(qid);
          else openAnswers.add(qid);
          renderColloquium();
          return;
        }
        toggleDemo(qid, act);
        return;
      }

      if (dbMode) {
        const topicId = Number(ticket.getAttribute("data-topic-id"));
        const disc = currentDbDisc();
        const topic = disc && disc.topics.find(function (t) { return t.id === topicId; });
        if (!topic) return;
        const nextStatus = act === "repeat"
          ? (topic.status === "repeat" ? "todo" : "repeat")
          : (topic.status === "done" ? "todo" : "done");
        setTopicStatus(topicId, nextStatus);
      } else {
        toggleDemo(ticket.getAttribute("data-ticket"), act);
      }
    });

    select.addEventListener("change", render);

    if (repeatOnlyBtn) {
      repeatOnlyBtn.addEventListener("click", function () {
        repeatOnly = !repeatOnly;
        repeatOnlyBtn.classList.toggle("is-active", repeatOnly);
        repeatOnlyBtn.setAttribute("aria-pressed", String(repeatOnly));
        render();
      });
    }

    $("#trackerReset").addEventListener("click", async function () {
      if (dbMode && !isColloquiumSelected()) {
        const disc = currentDbDisc();
        if (!disc) return;
        try {
          const res = await fetch("/api/progress/discipline/" + disc.id, {
            method: "DELETE",
            credentials: "same-origin"
          });
          if (!res.ok) throw new Error("Не удалось сбросить прогресс");
          disc.topics.forEach(function (t) { t.status = "todo"; });
          render();
          document.dispatchEvent(new CustomEvent("studyvault:progress", { detail: { dbDisciplines: dbDisciplines } }));
          toast("Прогресс по «" + disc.name + "» сброшен", "info");
        } catch (err) {
          toast(err.message, "err");
        }
        return;
      }
      store.set(progressKey(), []);
      store.set("repeat:" + currentSubject(), []);
      render();
      toast("Прогресс по дисциплине «" + currentSubject() + "» сброшен", "info");
    });

    document.addEventListener("studyvault:user", loadFromUser);
    loadFromUser();
  }

  /* ==========================================================
     7. КВИЗ: КАРТОЧКИ «ВОПРОС — ОТВЕТ»
     ========================================================== */

  function initQuiz() {
    const card = $("#flashcard");
    const tag = $("#quizTag");
    const question = $("#quizQuestion");
    const answer = $("#quizAnswer");
    const bar = $("#quizBar");
    const counter = $("#quizCounter");
    const donePanel = $("#quizDone");
    const scoreEl = $("#quizScore");
    const doneText = $("#quizDoneText");
    const controls = $(".quiz__controls");
    const deckSel = $("#quizDeck");
    const shuffleBtn = $("#quizShuffle");
    const prevBtn = $("#quizPrev");
    const retryMissedBtn = $("#quizRetryMissed");

    const MATAN = Array.isArray(window.STUDYVAULT_MATAN_COLLOQUIUM)
      ? window.STUDYVAULT_MATAN_COLLOQUIUM
      : [];

    function getDeckItems(key) {
      if (key === "matan_all" && MATAN.length) return MATAN.slice();
      if (key === "matan_basics" && MATAN.length) return MATAN.filter(function (q) { return q.section === "basics"; });
      if (key === "matan_diff" && MATAN.length) return MATAN.filter(function (q) { return q.section === "diff"; });
      return QUIZ.slice();
    }

    function shuffleArr(arr) {
      const copy = arr.slice();
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = copy[i]; copy[i] = copy[j]; copy[j] = tmp;
      }
      return copy;
    }

    let deckKey = deckSel ? deckSel.value : (MATAN.length ? "matan_all" : "overview");
    let activeItems = getDeckItems(deckKey);
    let index = 0;
    let known = 0;
    let history = [];
    let missed = [];

    function showBoard() {
      donePanel.hidden = true;
      card.hidden = false;
      controls.hidden = false;
    }

    function load() {
      if (!activeItems.length) return;
      const item = activeItems[index];
      card.classList.remove("is-flipped");
      tag.textContent = item.num ? (item.subject + " · №" + item.num) : item.subject;
      question.textContent = item.q;
      answer.textContent = item.a;
      renderMath(answer);
      counter.textContent = (index + 1) + " / " + activeItems.length;
      bar.style.width = ((index) / activeItems.length * 100) + "%";
      if (prevBtn) prevBtn.disabled = index === 0;
    }

    function startDeck(items, msg) {
      activeItems = items.slice();
      index = 0;
      known = 0;
      history = [];
      missed = [];
      showBoard();
      load();
      if (msg) toast(msg, "info");
    }

    function next(wasKnown) {
      const cur = activeItems[index];
      history.push({ wasKnown: wasKnown, item: cur });
      if (wasKnown) known++;
      else missed.push(cur);
      index++;
      if (index >= activeItems.length) {
        bar.style.width = "100%";
        controls.hidden = true;
        card.hidden = true;
        if (prevBtn) prevBtn.disabled = true;
        scoreEl.textContent = known + " / " + activeItems.length;
        doneText.textContent = known === activeItems.length
          ? "Отличный результат — все вопросы вспомнили без подсказок!"
          : "Осталось подтянуть: " + missed.length + ". Можно пройти только сложные вопросы или начать заново.";
        if (retryMissedBtn) {
          retryMissedBtn.hidden = missed.length === 0;
          retryMissedBtn.textContent = "Повторить сложные (" + missed.length + ")";
        }
        donePanel.hidden = false;
        toast("Самопроверка завершена: " + known + " из " + activeItems.length, known === activeItems.length ? "ok" : "info");

        if (deckKey === "overview") {
          const best = store.get("quizBest", null);
          if (best === null || known > best) store.set("quizBest", known);
          document.dispatchEvent(new CustomEvent("studyvault:progress"));
        }
        return;
      }
      load();
    }

    card.addEventListener("click", function () { card.classList.toggle("is-flipped"); });
    card.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); card.classList.toggle("is-flipped"); }
    });

    $("#quizKnow").addEventListener("click", function () { next(true); });
    $("#quizAgain").addEventListener("click", function () { next(false); });

    if (prevBtn) {
      prevBtn.addEventListener("click", function () {
        if (index <= 0 || !history.length) return;
        const last = history.pop();
        index--;
        if (last.wasKnown) known--;
        else missed.pop();
        showBoard();
        load();
      });
    }

    if (deckSel) {
      deckSel.addEventListener("change", function () {
        deckKey = deckSel.value;
        startDeck(getDeckItems(deckKey));
      });
    }

    if (shuffleBtn) {
      shuffleBtn.addEventListener("click", function () {
        startDeck(shuffleArr(activeItems), "Вопросы перемешаны");
      });
    }

    if (retryMissedBtn) {
      retryMissedBtn.addEventListener("click", function () {
        if (!missed.length) return;
        startDeck(missed.slice(), "Повтор сложных вопросов: " + missed.length);
      });
    }

    $("#quizRestart").addEventListener("click", function () {
      startDeck(getDeckItems(deckKey));
    });

    load();
  }

  /* ==========================================================
     8. ВХОД И ЛИЧНЫЙ КАБИНЕТ
     ========================================================== */

  function initAuth() {
    const modal = $("#authModal"), note = $("#authNote"), openBtn = $("#openAuth");
    const mobileOpenAuth = $("#mobileOpenAuth");
    const chip = $("#userChip"), account = $("#account");
    const groupLabel = $("#profileGroupLabel"), groupClear = $("#profileGroupClear");
    const groupSearch = $("#profileGroupSearch"), groupResults = $("#profileGroupResults");
    const sessionPanel = $("#mySessionPanel"), sessionTitle = $("#mySessionTitle");
    const sessionSem = $("#mySessionSemester"), sessionGrid = $("#mySessionGrid"), sessionEmpty = $("#mySessionEmpty");
    const tgLinkStatus = $("#tgLinkStatus"), tgLinkGenBtn = $("#tgLinkGenBtn"), tgUnlinkBtn = $("#tgUnlinkBtn");
    const tgLinkBox = $("#tgLinkBox"), tgLinkCode = $("#tgLinkCode"), tgLinkCopyBtn = $("#tgLinkCopyBtn");
    const tgLinkOpenBot = $("#tgLinkOpenBot"), tgLinkHint = $("#tgLinkHint");
    const cpForm = $("#changePasswordForm"), cpCurrent = $("#cpCurrent"), cpNew = $("#cpNew"), cpNote = $("#cpNote");
    const authMode = $("#authMode"), authTitle = $("#authTitle"), authSubmitBtn = $("#authSubmitBtn");
    const authEmailWrap = $("#authEmailWrap"), authEmail = $("#authEmail");
    const authPasswordWrap = $("#authPasswordWrap"), authPassword = $("#authPassword"), authPasswordLabel = $("#authPasswordLabel");
    const authResetTokenWrap = $("#authResetTokenWrap"), authResetToken = $("#authResetToken");
    const authConsentWrap = $("#authConsentWrap"), authConsent = $("#authConsent");
    let currentUser = null;
    let lastLinkCode = "";

    function notifyUser() {
      appUser = currentUser;
      document.dispatchEvent(new CustomEvent("studyvault:user"));
    }

    async function loadSessionPanel(semesterOverride) {
      if (!currentUser || !currentUser.group_id) {
        sessionPanel.hidden = true;
        return;
      }
      const sem = semesterOverride || (currentUser.group && currentUser.group.current_semester) || 1;
      sessionSem.value = String(Math.min(8, Math.max(1, Number(sem))));
      try {
        const res = await fetch("/api/groups/" + currentUser.group_id + "/curriculum?semester=" + encodeURIComponent(sessionSem.value));
        if (!res.ok) return;
        const data = await res.json();
        sessionPanel.hidden = false;
        const profileNote = data.curriculum && data.curriculum.profile ? " · " + data.curriculum.profile : "";
        sessionTitle.textContent = currentUser.group.raw_code + " — " + sessionSem.value + " семестр" + profileNote;
        const list = data.disciplines || [];
        if (!list.length) {
          sessionGrid.innerHTML = "";
          sessionEmpty.hidden = false;
          return;
        }
        sessionEmpty.hidden = true;
        sessionGrid.innerHTML = list.map(function (d) {
          const isExam = /экзамен/i.test(d.control_type || "");
          return (
            '<div class="session-card">' +
              '<div class="session-card__top">' +
                '<span>' + escapeHtml(d.code_index || "—") + "</span>" +
                '<span class="session-card__ctrl' + (isExam ? " is-exam" : "") + '">' + escapeHtml(d.control_type || "—") + "</span>" +
              "</div>" +
              '<div class="session-card__name">' + escapeHtml(d.name) + "</div>" +
              '<div class="session-card__foot">' +
                "<span>Тем: " + (d.topics ? d.topics.length : 0) + "</span>" +
                "<span>Материалов: " + (d.materials_count || 0) + "</span>" +
              "</div>" +
            "</div>"
          );
        }).join("");
      } catch (e) { /* ignore */ }
    }

    function paint() {
      const logged = !!currentUser;
      const isStaff = logged && (currentUser.role === "admin" || currentUser.role === "moderator");
      const adminLink = $("#adminLink");
      const accountAdminLink = $("#accountAdminLink");
      if (adminLink) adminLink.hidden = !isStaff;
      if (accountAdminLink) accountAdminLink.hidden = !isStaff;
      openBtn.hidden = logged; if (mobileOpenAuth) mobileOpenAuth.hidden = logged; chip.hidden = !logged; account.hidden = !logged;
      if (!logged) {
        sessionPanel.hidden = true;
        if (tgLinkBox) tgLinkBox.hidden = true;
        lastLinkCode = "";
        notifyUser();
        return;
      }
      const email = currentUser.email;
      const initial = email.trim().charAt(0).toUpperCase();
      $("#userEmail").textContent = email; $("#userAvatar").textContent = initial;
      $("#accountEmail").textContent = email; $("#accountAvatar").textContent = initial;
      if (tgLinkStatus && tgLinkGenBtn && tgUnlinkBtn) {
        if (currentUser.telegram_linked) {
          tgLinkStatus.textContent = "Привязан (ID " + currentUser.telegram_id + ") — прогресс и группа синхронизируются с ботом";
          tgLinkGenBtn.textContent = "Перепривязать";
          tgUnlinkBtn.hidden = false;
        } else {
          tgLinkStatus.textContent = "Не привязан — привяжите бота, чтобы прогресс по темам и группа синхронизировались автоматически";
          tgLinkGenBtn.textContent = "Получить код привязки";
          tgUnlinkBtn.hidden = true;
        }
      }
      if (currentUser.group) {
        groupLabel.textContent = currentUser.group.raw_code + " — " + formatGroupMeta(currentUser.group);
        groupClear.hidden = false;
        groupSearch.value = "";
        loadSessionPanel();
      } else {
        groupLabel.textContent = "Не выбрана — укажите группу, чтобы видеть дисциплины семестра и материалы потока";
        groupClear.hidden = true;
        sessionPanel.hidden = true;
      }
      renderAccountStats();
      notifyUser();
    }

    async function saveGroup(groupId) {
      try {
        const res = await fetch("/api/auth/me", {
          method: "PATCH",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ group_id: groupId })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Не удалось сохранить группу");
        currentUser = data.user;
        paint();
        toast(groupId ? "Группа " + currentUser.group.raw_code + " сохранена" : "Группа сброшена", "ok");
      } catch (err) {
        toast(err.message, "err");
      }
    }

    const profileGroupInputClear = $("#profileGroupInputClear");
    const profileGroupCascadeBtn = $("#profileGroupCascade");
    attachGroupPicker(groupSearch, groupResults, function (g) { saveGroup(g.id); }, profileGroupInputClear, function () {});
    if (profileGroupCascadeBtn) profileGroupCascadeBtn.addEventListener("click", function () {
      openGroupCascade(function (g) { saveGroup(g.id); });
    });
    groupClear.addEventListener("click", function () { saveGroup(null); });
    sessionSem.addEventListener("change", function () { loadSessionPanel(sessionSem.value); });

    function renderAccountStats(dbDisciplines) {
      let totalDone = 0, totalItems = 0, subjectsInWork = 0;
      if (Array.isArray(dbDisciplines) && dbDisciplines.length) {
        dbDisciplines.forEach(function (d) {
          const topics = d.topics || [];
          const done = topics.filter(function (t) { return t.status === "done"; }).length;
          const active = topics.filter(function (t) { return t.status !== "todo"; }).length;
          totalItems += topics.length;
          totalDone += done;
          if (active > 0) subjectsInWork++;
        });
      } else {
        Object.keys(TICKETS).forEach(function (subject) {
          const all = TICKETS[subject], done = store.get("progress:" + subject, []);
          totalItems += all.length; totalDone += done.length; if (done.length > 0) subjectsInWork++;
        });
      }
      const percent = totalItems ? Math.round(totalDone / totalItems * 100) : 0;
      const bestQuiz = store.get("quizBest", null);
      $("#statTickets").textContent = String(totalDone); $("#statPercent").textContent = percent + "%";
      $("#statSubjects").textContent = String(subjectsInWork); $("#statQuiz").textContent = bestQuiz === null ? "—" : bestQuiz + " / " + QUIZ.length;
    }
    async function refreshSession(){
      try { const r=await fetch('/api/auth/me',{credentials:'same-origin'}); if(r.ok){const d=await r.json();currentUser=d.user;} }
      catch(e) { /* API недоступен при открытии файлов напрямую */ }
      paint();
    }
    async function logout(){
      try { await fetch('/api/auth/logout',{method:'POST',credentials:'same-origin'}); } catch(e){}
      currentUser=null; paint(); toast('Вы вышли из аккаунта','info');
    }
    function syncAuthModeUi() {
      const mode = authMode ? authMode.value : "login";
      const isForgot = mode === "forgot";
      const isReset = mode === "reset";
      const isRegister = mode === "register";
      if (authConsentWrap) authConsentWrap.hidden = !isRegister;
      if (authConsent) {
        authConsent.required = isRegister;
        if (!isRegister) authConsent.checked = false;
      }
      if (authEmailWrap) authEmailWrap.hidden = isReset;
      if (authEmail) authEmail.required = !isReset;
      if (authResetTokenWrap) authResetTokenWrap.hidden = !isReset;
      if (authResetToken) authResetToken.required = isReset;
      if (authPasswordWrap) authPasswordWrap.hidden = isForgot;
      if (authPassword) {
        authPassword.required = !isForgot;
        authPassword.autocomplete = mode === "login" ? "current-password" : "new-password";
      }
      if (authPasswordLabel) authPasswordLabel.textContent = isReset ? "Новый пароль" : "Пароль";
      if (authTitle) {
        authTitle.textContent = mode === "register"
          ? "Регистрация в StudyVault"
          : isForgot ? "Сброс пароля" : isReset ? "Новый пароль" : "Вход в StudyVault";
      }
      if (authSubmitBtn) {
        authSubmitBtn.textContent = mode === "register"
          ? "Создать аккаунт"
          : isForgot ? "Отправить код сброса" : isReset ? "Сохранить новый пароль" : "Продолжить";
      }
      note.classList.remove("is-ok");
      note.textContent = "";
    }

    function open(){
      if (authMode && authMode.value === "reset") authMode.value = "login";
      syncAuthModeUi();
      modal.hidden=false;
      if (!authEmailWrap.hidden) authEmail.focus();
      else if (authResetToken) authResetToken.focus();
    }
    function close(){modal.hidden=true;note.textContent='';}
    openBtn.addEventListener('click',open);
    if (mobileOpenAuth) {
      mobileOpenAuth.addEventListener('click', function () {
        const menu = $("#mobileMenu"), burger = $("#burger");
        if (menu) menu.hidden = true;
        if (burger) burger.setAttribute("aria-expanded", "false");
        open();
      });
    }
    if (authMode) authMode.addEventListener('change', syncAuthModeUi);
    modal.addEventListener('click',e=>{if(e.target.hasAttribute('data-close'))close();});
    document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!modal.hidden)close();});

    if (tgLinkGenBtn) {
      tgLinkGenBtn.addEventListener('click', async function () {
        tgLinkGenBtn.disabled = true;
        try {
          const res = await fetch('/api/auth/telegram/link-code', { method: 'POST', credentials: 'same-origin' });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Не удалось получить код привязки');
          lastLinkCode = data.code;
          if (tgLinkCode) tgLinkCode.textContent = data.code;
          if (tgLinkOpenBot && data.deep_link) tgLinkOpenBot.href = data.deep_link;
          if (tgLinkHint) tgLinkHint.textContent = 'Или отправьте @' + (data.bot_username || 'TheStudyVault_Bot') + ' команду: /linkacc ' + data.code;
          if (tgLinkBox) tgLinkBox.hidden = false;
          toast('Код привязки сгенерирован (действует 10 минут)', 'ok');
        } catch (err) {
          toast(err.message, 'err');
        } finally {
          tgLinkGenBtn.disabled = false;
        }
      });
    }

    if (tgLinkCopyBtn) {
      tgLinkCopyBtn.addEventListener('click', async function () {
        if (!lastLinkCode) return;
        try {
          await navigator.clipboard.writeText('/linkacc ' + lastLinkCode);
          toast('Команда /linkacc скопирована', 'ok');
        } catch (e) {
          toast('Скопируйте код вручную: ' + lastLinkCode, 'info');
        }
      });
    }

    if (tgUnlinkBtn) {
      tgUnlinkBtn.addEventListener('click', async function () {
        try {
          const res = await fetch('/api/auth/telegram/link', { method: 'DELETE', credentials: 'same-origin' });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Не удалось отвязать Telegram');
          currentUser = data.user;
          if (tgLinkBox) tgLinkBox.hidden = true;
          lastLinkCode = '';
          paint();
          toast('Telegram отвязан от аккаунта', 'info');
        } catch (err) {
          toast(err.message, 'err');
        }
      });
    }

    if (cpForm) {
      cpForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        cpNote.classList.remove('is-ok');
        cpNote.textContent = 'Сохраняем…';
        try {
          const res = await fetch('/api/auth/change-password', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ currentPassword: cpCurrent.value, newPassword: cpNew.value })
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Не удалось сменить пароль');
          cpForm.reset();
          cpNote.classList.add('is-ok');
          cpNote.textContent = 'Пароль успешно обновлён.';
          toast('Пароль изменён', 'ok');
        } catch (err) {
          cpNote.textContent = err.message;
          toast(err.message, 'err');
        }
      });
    }

    $("#authForm").addEventListener('submit',async function(e){
      e.preventDefault(); note.classList.remove('is-ok'); note.textContent='Проверяем данные…';
      const email=authEmail.value.trim(), password=authPassword.value;
      const mode=authMode.value;
      try {
        if (mode === 'forgot') {
          const response = await fetch('/api/auth/forgot-password', {
            method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email })
          });
          const data = await response.json();
          if (!response.ok) throw new Error(data.error || 'Не удалось запросить сброс пароля');
          note.classList.add('is-ok');
          note.textContent = data.message || 'Код сброса отправлен.';
          authMode.value = 'reset';
          syncAuthModeUi();
          note.classList.add('is-ok');
          note.textContent = data.deliveredViaTelegram
            ? 'Код сброса отправлен в привязанный Telegram. Введите его ниже.'
            : (data.message || 'Введите одноразовый код сброса.');
          if (authResetToken) authResetToken.focus();
          return;
        }
        if (mode === 'reset') {
          const response = await fetch('/api/auth/reset-password', {
            method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token: authResetToken.value.trim(), newPassword: password })
          });
          const data = await response.json();
          if (!response.ok) throw new Error(data.error || 'Не удалось сбросить пароль');
          authResetToken.value = '';
          authPassword.value = '';
          authMode.value = 'login';
          syncAuthModeUi();
          note.classList.add('is-ok');
          note.textContent = 'Пароль обновлён — теперь можно войти с новым паролем.';
          toast('Пароль успешно сброшен', 'ok');
          return;
        }
        if (mode === 'register' && authConsent && !authConsent.checked) {
          authConsent.classList.add('is-invalid');
          note.textContent = 'Необходимо дать отдельное согласие на обработку персональных данных.';
          return;
        }
        if (authConsent) authConsent.classList.remove('is-invalid');
        const payload = mode === 'register'
          ? { email, password, pdn_consent: Boolean(authConsent && authConsent.checked) }
          : { email, password };
        const response=await fetch('/api/auth/'+(mode==='register'?'register':'login'),{
          method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)
        });
        const data=await response.json(); if(!response.ok) throw new Error(data.error||'Не удалось выполнить вход');
        currentUser=data.user; paint(); close(); toast(mode==='register'?'Аккаунт создан':'Вы вошли в StudyVault','ok');
        setTimeout(()=>{if(account){account.scrollIntoView({behavior:'smooth',block:'center'});account.classList.add('is-visible');}},120);
      } catch(err){note.textContent=err.message;}
    });
    $("#logoutBtn").addEventListener('click',logout); $("#accountLogout").addEventListener('click',logout);
    document.addEventListener('studyvault:progress',(e)=>{if(!account.hidden)renderAccountStats(e.detail&&e.detail.dbDisciplines);});
    syncAuthModeUi();
    refreshSession();
  }

  /* ==========================================================
     9. СТАРТ
     ========================================================== */

  let booted = false;

  function boot() {
    // защита от повторной инициализации: DOMContentLoaded может прийти
    // дважды в тестовых окружениях или при повторной вставке скрипта
    if (booted) return;
    booted = true;

    initNav();
    initReveal();
    initCounters();
    initGroupCascadeModal();
    initCatalog();
    initUpload();
    initTracker();
    initQuiz();
    initAuth();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();