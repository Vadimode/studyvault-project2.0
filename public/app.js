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
    { subject: "Программирование", q: "Что такое инкапсуляция?", a: "Сокрытие внутренней реализации объекта и доступ к данным только через публичный интерфейс." },
    { subject: "Программирование", q: "Оценка сложности быстрой сортировки в среднем", a: "O(n log n): на каждом уровне рекурсии выполняется O(n) работы, а глубина составляет log n." },
    { subject: "Матанализ", q: "Что означает непрерывность функции в точке?", a: "Предел функции в точке равен её значению в этой точке." },
    { subject: "Матанализ", q: "Признак сходимости Даламбера", a: "Ряд сходится, если предел отношения следующего члена к предыдущему меньше единицы." },
    { subject: "Базы данных", q: "Что такое 3-я нормальная форма?", a: "Нет транзитивных зависимостей: неключевые атрибуты зависят только от первичного ключа." },
    { subject: "Физика", q: "Второе начало термодинамики", a: "Энтропия изолированной системы не убывает; тепло самопроизвольно переходит от горячего к холодному." }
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
     4. КАТАЛОГ: ПОИСК, ФИЛЬТРЫ, СОРТИРОВКА
     ========================================================== */

  const catalogState = {
    query: "",
    semester: "all",
    subject: "all",
    type: "all",
    sort: "rating"
  };

  function renderCatalog() {
    const grid = $("#catalogGrid");
    const empty = $("#catalogEmpty");
    const count = $("#catalogCount");

    const q = catalogState.query.trim().toLowerCase();
    let list = MATERIALS.filter(function (m) {
      if (catalogState.semester !== "all" && String(m.semester) !== catalogState.semester) return false;
      if (catalogState.subject !== "all" && m.subject !== catalogState.subject) return false;
      if (catalogState.type !== "all" && m.type !== catalogState.type) return false;
      if (!q) return true;
      const haystack = [m.title, m.subject, m.type, m.desc].concat(m.tags).join(" ").toLowerCase();
      return haystack.indexOf(q) !== -1;
    });

    if (catalogState.sort === "rating") {
      list.sort(function (a, b) { return b.rating - a.rating; });
    } else if (catalogState.sort === "new") {
      list.sort(function (a, b) { return b.added.localeCompare(a.added); });
    } else if (catalogState.sort === "downloads") {
      list.sort(function (a, b) { return b.downloads - a.downloads; });
    }

    grid.innerHTML = list.map(function (m) {
      return (
        '<article class="mcard" data-id="' + m.id + '">' +
          '<div class="mcard__top">' +
            '<span class="mcard__subject">' + escapeHtml(m.subject) + "</span>" +
            '<span class="mcard__type">' + escapeHtml(m.type) + " · " + m.semester + " семестр</span>" +
          "</div>" +
          "<h3>" + escapeHtml(m.title) + "</h3>" +
          '<div class="mcard__tags">' +
            m.tags.map(function (t) { return '<span class="mcard__tag">#' + escapeHtml(t) + "</span>"; }).join("") +
          "</div>" +
          '<p class="mcard__desc">' + escapeHtml(m.desc) + "</p>" +
          '<div class="mcard__foot">' +
            '<div class="mcard__stats">' +
              "<span>★ " + m.rating.toFixed(1) + "</span>" +
              "<span>↓ " + m.downloads + "</span>" +
              "<span>" + m.pages + " стр. · " + escapeHtml(m.format) + "</span>" +
            "</div>" +
            '<button class="mcard__go" type="button" data-open="' + m.id + '">Открыть</button>' +
          "</div>" +
        "</article>"
      );
    }).join("");

    empty.hidden = list.length !== 0;
    count.textContent = "Найдено материалов: " + list.length + " из " + MATERIALS.length;
  }

  function initCatalog() {
    const search = $("#catalogSearch");
    const sort = $("#catalogSort");

    let debounce = null;
    search.addEventListener("input", function () {
      clearTimeout(debounce);
      debounce = setTimeout(function () {
        catalogState.query = search.value;
        renderCatalog();
      }, 140);
    });

    sort.addEventListener("change", function () {
      catalogState.sort = sort.value;
      renderCatalog();
    });

    const groups = [
      { el: "#filterSemester", key: "semester" },
      { el: "#filterSubject",  key: "subject" },
      { el: "#filterType",     key: "type" }
    ];
    groups.forEach(function (group) {
      const host = $(group.el);
      host.addEventListener("click", function (e) {
        const btn = e.target.closest(".fchip");
        if (!btn) return;
        $$(".fchip", host).forEach(function (b) { b.classList.remove("is-active"); });
        btn.classList.add("is-active");
        catalogState[group.key] = btn.getAttribute("data-value");
        renderCatalog();
      });
    });

    $("#resetFilters").addEventListener("click", function () {
      catalogState.query = "";
      catalogState.semester = "all";
      catalogState.subject = "all";
      catalogState.type = "all";
      search.value = "";
      groups.forEach(function (group) {
        $$(".fchip", $(group.el)).forEach(function (b, i) {
          b.classList.toggle("is-active", i === 0);
        });
      });
      renderCatalog();
      toast("Фильтры сброшены", "info");
    });

    $("#catalogGrid").addEventListener("click", function (e) {
      const btn = e.target.closest("[data-open]");
      if (!btn) return;
      const id = Number(btn.getAttribute("data-open"));
      const item = MATERIALS.find(function (m) { return m.id === id; });
      if (item) {
        toast("«" + item.title + "» — превью материала", "ok");
      }
    });

    renderCatalog();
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

    let chosenFile = null;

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
        const payload = new FormData();
        payload.append("title", title.value.trim());
        payload.append("subject", subject.value);
        payload.append("semester", semester.value);
        payload.append("tags", $("#upTags").value);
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
     6. ТРЕКЕР ПОДГОТОВКИ К СЕССИИ
     ========================================================== */

  function initTracker() {
    const select = $("#trackerSubject");
    const list = $("#trackerList");
    const ring = $("#ring");
    const ringValue = $("#ringValue");
    const countEl = $("#trackedCount");

    function currentSubject() { return select.value; }
    function progressKey() { return "progress:" + currentSubject(); }

    function render() {
      const subject = currentSubject();
      const tickets = TICKETS[subject] || [];
      const done = store.get(progressKey(), []);

      list.innerHTML = tickets.map(function (t, i) {
        const isDone = done.indexOf(t.id) !== -1;
        return (
          '<div class="ticket' + (isDone ? " is-done" : "") + '" data-ticket="' + t.id + '" ' +
               'role="checkbox" aria-checked="' + isDone + '" tabindex="0">' +
            '<span class="ticket__box">✓</span>' +
            '<span class="ticket__num">' + (i + 1) + "</span>" +
            '<span class="ticket__text">' + escapeHtml(t.text) + "</span>" +
            '<span class="ticket__topic">' + escapeHtml(t.topic) + "</span>" +
          "</div>"
        );
      }).join("");

      updateProgress();
    }

    function updateProgress() {
      const subject = currentSubject();
      const total = (TICKETS[subject] || []).length;
      const done = store.get(progressKey(), []).length;
      const percent = total ? Math.round((done / total) * 100) : 0;

      ring.style.setProperty("--p", percent);
      ringValue.textContent = percent + "%";
      countEl.textContent = done + " из " + total + " билетов";
      $("#mockProgress").textContent = percent + "%";
    }

    function toggle(ticketId) {
      const done = store.get(progressKey(), []);
      const idx = done.indexOf(ticketId);
      if (idx === -1) done.push(ticketId);
      else done.splice(idx, 1);
      store.set(progressKey(), done);

      const node = list.querySelector('[data-ticket="' + ticketId + '"]');
      if (node) {
        const isDone = done.indexOf(ticketId) !== -1;
        node.classList.toggle("is-done", isDone);
        node.setAttribute("aria-checked", String(isDone));
      }
      updateProgress();
      document.dispatchEvent(new CustomEvent("studyvault:progress"));

      const total = (TICKETS[currentSubject()] || []).length;
      if (done.length === total) toast("Все билеты отмечены — вы готовы к экзамену!", "ok");
    }

    list.addEventListener("click", function (e) {
      const ticket = e.target.closest("[data-ticket]");
      if (ticket) toggle(ticket.getAttribute("data-ticket"));
    });
    list.addEventListener("keydown", function (e) {
      if (e.key !== "Enter" && e.key !== " ") return;
      const ticket = e.target.closest("[data-ticket]");
      if (ticket) { e.preventDefault(); toggle(ticket.getAttribute("data-ticket")); }
    });

    select.addEventListener("change", render);

    $("#trackerReset").addEventListener("click", function () {
      store.set(progressKey(), []);
      render();
      toast("Прогресс по дисциплине «" + currentSubject() + "» сброшен", "info");
    });

    render();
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

    let index = 0;
    let known = 0;

    function load() {
      const item = QUIZ[index];
      card.classList.remove("is-flipped");
      tag.textContent = item.subject;
      question.textContent = item.q;
      answer.textContent = item.a;
      counter.textContent = (index + 1) + " / " + QUIZ.length;
      bar.style.width = ((index) / QUIZ.length * 100) + "%";
    }

    function next(wasKnown) {
      if (wasKnown) known++;
      index++;
      if (index >= QUIZ.length) {
        bar.style.width = "100%";
        controls.hidden = true;
        card.hidden = true;
        scoreEl.textContent = known + " / " + QUIZ.length;
        doneText.textContent = known === QUIZ.length
          ? "Отличный результат — все понятия вспомнили без подсказок."
          : "Повторите темы, где не удалось вспомнить ответ, и пройдите квиз заново.";
        donePanel.hidden = false;
        toast("Квиз завершён: " + known + " из " + QUIZ.length, known === QUIZ.length ? "ok" : "info");

        // запоминаем лучший результат для личного кабинета
        const best = store.get("quizBest", null);
        if (best === null || known > best) store.set("quizBest", known);
        document.dispatchEvent(new CustomEvent("studyvault:progress"));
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

    $("#quizRestart").addEventListener("click", function () {
      index = 0;
      known = 0;
      donePanel.hidden = true;
      card.hidden = false;
      controls.hidden = false;
      load();
    });

    load();
  }

  /* ==========================================================
     8. ВХОД И ЛИЧНЫЙ КАБИНЕТ
     ========================================================== */

  function initAuth() {
    const modal = $("#authModal"), note = $("#authNote"), openBtn = $("#openAuth");
    const chip = $("#userChip"), account = $("#account");
    let currentUser = null;
    function paint() {
      const logged = !!currentUser;
      openBtn.hidden = logged; chip.hidden = !logged; account.hidden = !logged;
      if (!logged) return;
      const email = currentUser.email;
      const initial = email.trim().charAt(0).toUpperCase();
      $("#userEmail").textContent = email; $("#userAvatar").textContent = initial;
      $("#accountEmail").textContent = email; $("#accountAvatar").textContent = initial;
      renderAccountStats();
    }
    function renderAccountStats() {
      let totalDone = 0, totalTickets = 0, subjectsInWork = 0;
      Object.keys(TICKETS).forEach(function(subject) {
        const all=TICKETS[subject], done=store.get("progress:"+subject,[]);
        totalTickets+=all.length; totalDone+=done.length; if(done.length>0) subjectsInWork++;
      });
      const percent=totalTickets?Math.round(totalDone/totalTickets*100):0;
      const bestQuiz=store.get("quizBest",null);
      $("#statTickets").textContent=String(totalDone); $("#statPercent").textContent=percent+"%";
      $("#statSubjects").textContent=String(subjectsInWork); $("#statQuiz").textContent=bestQuiz===null?"—":bestQuiz+" / "+QUIZ.length;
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
    function open(){note.classList.remove('is-ok');note.textContent='';modal.hidden=false;$("#authEmail").focus();}
    function close(){modal.hidden=true;note.textContent='';}
    openBtn.addEventListener('click',open);
    modal.addEventListener('click',e=>{if(e.target.hasAttribute('data-close'))close();});
    document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!modal.hidden)close();});
    $("#authForm").addEventListener('submit',async function(e){
      e.preventDefault(); note.classList.remove('is-ok'); note.textContent='Проверяем данные…';
      const email=$("#authEmail").value.trim(), password=$("#authPassword").value;
      const mode=$("#authMode").value;
      try {
        const response=await fetch('/api/auth/'+(mode==='register'?'register':'login'),{
          method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password})
        });
        const data=await response.json(); if(!response.ok) throw new Error(data.error||'Не удалось выполнить вход');
        currentUser=data.user; paint(); close(); toast(mode==='register'?'Аккаунт создан':'Вы вошли в StudyVault','ok');
        setTimeout(()=>{if(account){account.scrollIntoView({behavior:'smooth',block:'center'});account.classList.add('is-visible');}},120);
      } catch(err){note.textContent=err.message;}
    });
    $("#logoutBtn").addEventListener('click',logout); $("#accountLogout").addEventListener('click',logout);
    document.addEventListener('studyvault:progress',()=>{if(!account.hidden)renderAccountStats();});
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