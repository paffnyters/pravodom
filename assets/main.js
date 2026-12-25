/* ============================================================
   ПРАВОДОМ.РФ — main.js
   Ванильный JS без зависимостей.

   СОСТАВ:
   1. Конфиг формы (endpoint / CRM / CAPTCHA) — TODO-заглушки
   2. Шапка (тень при скролле) и мобильное меню
   3. Модальное окно заявки (единая форма для всех кнопок)
   4. Форма: маска телефона, валидация, honeypot,
      кнопка «Отправить заявку» активна ТОЛЬКО после галочки
   5. Отправка: демо-режим (backend не подключён) + TODO для CRM
   6. Плавное появление секций (IntersectionObserver)
   ============================================================ */
(function () {
  'use strict';

  /* ------------------------------------------------------------
   * 1. КОНФИГ ФОРМЫ
   * ------------------------------------------------------------
   * Endpoint Cloudflare Worker, который принимает заявки и пишет
   * их в Supabase (таблица crm_cases, воронка «Клиенты»).
   *
   * Worker URL: тот же домен + /api/lead (через Cloudflare Pages
   * Functions или Cloudflare Worker на отдельном поддомене).
   *
   * Защита от спама/DDoS:
   *   - Cloudflare Turnstile (CAPTCHA без боли для пользователя)
   *   - Honeypot поле website (скрытое)
   *   - Server-side rate limit (см. Worker)
   *   - Cloudflare Bot Fight Mode + WAF на уровне всего сайта
   *
   * Чтобы включить:
   *   1. Задеплоить Worker (см. /worker/lead-worker.ts в ZIP)
   *   2. В Cloudflare создать Turnstile widget — sitekey вставить
   *      в HTML (data-sitekey) и в Worker secrets (TURNSTILE_SECRET)
   *   3. В Supabase создать service role key и сохранить в Worker
   *      secrets как SUPABASE_SERVICE_ROLE_KEY
   * ---------------------------------------------------------- */
  var FORM_CONFIG = {
    endpoint: 'https://pravodom-lead.paffnyters.workers.dev/lead',  // Cloudflare Worker
    turnstileSiteKey: '',           // подставится автоматически из DOM
    demoSuccess: false             // не показывать фейковый успех
  };

  /* Точка интеграции CRM: POST на Cloudflare Worker. */
  function sendToBackend(payload) {
    return fetch(FORM_CONFIG.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    });
  }

  /* ------------------------------------------------------------
   * 2. ШАПКА И МОБИЛЬНОЕ МЕНЮ
   * ---------------------------------------------------------- */
  var header = document.querySelector('.header');
  var navToggle = document.querySelector('.nav-toggle');

  function onScroll() {
    if (!header) return;
    header.classList.toggle('is-scrolled', window.scrollY > 8);
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  if (navToggle) {
    navToggle.addEventListener('click', function () {
      var open = document.body.classList.toggle('nav-open');
      navToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      navToggle.setAttribute('aria-label', open ? 'Закрыть меню' : 'Открыть меню');
    });
    // Клик по ссылке в мобильном меню закрывает его
    document.querySelectorAll('.mobile-menu a').forEach(function (a) {
      a.addEventListener('click', function () {
        document.body.classList.remove('nav-open');
        navToggle.setAttribute('aria-expanded', 'false');
      });
    });
  }

  /* ------------------------------------------------------------
   * 2.1. TURNSTILE: полностью убрать виджет, если sitekey не вставлен
   * ----------------------------------------------------------
   * Если в HTML осталась заглушка REPLACE_WITH_TURNSTILE_SITEKEY
   * или data-sitekey пустой — Cloudflare Turnstile выдаёт ошибку
   * 400020 и спамит в консоль. Полностью удаляем div из DOM,
   * чтобы скрипт Turnstile api.js его не нашёл и не пытался рендерить.
   * Когда sitekey будет вставлен — виджет автоматически появится. */
  document.querySelectorAll('.cf-turnstile').forEach(function (w) {
    var sk = w.getAttribute('data-sitekey') || '';
    if (!sk || sk === 'REPLACE_WITH_TURNSTILE_SITEKEY') {
      w.remove();  // полностью убрать из DOM
    }
  });

  /* ------------------------------------------------------------
   * 2.2. ПОДСВЕТКА АКТИВНОЙ СТРАНИЦЫ В НАВИГАЦИИ
   * ----------------------------------------------------------
   * На всех страницах одинаковый набор кнопок в шапке.
   * Скрипт сравнивает URL текущей страницы с href каждой ссылки
   * и добавляет класс .nav__link--active к совпадающей. */
  (function highlightActiveNav() {
    var currentPath = window.location.pathname.replace(/\/index\.html$/, '/');
    if (!currentPath.endsWith('/')) currentPath = currentPath + '/';
    if (currentPath === '//') currentPath = '/';
    document.querySelectorAll('.nav__link, .mobile-menu a').forEach(function (link) {
      var href = link.getAttribute('href');
      if (!href || href.startsWith('#') || href.startsWith('tel:') || href.startsWith('mailto:')) return;
      try {
        var linkPath = new URL(link.href, window.location.origin).pathname.replace(/\/index\.html$/, '/');
        if (!linkPath.endsWith('/')) linkPath = linkPath + '/';
        var isHome = (linkPath === '/' && currentPath === '/');
        var isSection = (linkPath !== '/' && currentPath.indexOf(linkPath.replace(/\/$/, '')) === 0);
        if (isHome || isSection) {
          link.classList.add('nav__link--active');
          link.setAttribute('aria-current', 'page');
        }
      } catch (e) { /* ignore */ }
    });
  })();

  /* ------------------------------------------------------------
   * 2.3. КАЛЬкулятор стоимости судебных приказов (на /dolgi/)
   * ---------------------------------------------------------- */
  (function initCalc() {
    var calcEl = document.getElementById('dolgi-calc');
    if (!calcEl) return;

    var input = document.getElementById('calc-count');
    var minusBtn = document.getElementById('calc-minus');
    var plusBtn = document.getElementById('calc-plus');
    var totalEl = document.getElementById('calc-total');
    var perUnitEl = document.getElementById('calc-per-unit');
    var discountBlock = document.getElementById('calc-discount-block');
    var discountPercentEl = document.getElementById('calc-discount-percent');
    var savedEl = document.getElementById('calc-saved');

    // Ценовые пороги
    var BASE_PRICE = 2000;
    var TIERS = [
      { min: 100, price: 1000 },  // от 100 → 1000 ₽
      { min: 10,  price: 1500 },  // от 10  → 1500 ₽
      { min: 1,   price: 2000 },  // базовая цена
    ];

    function fmtMoney(n) {
      return new Intl.NumberFormat('ru-RU').format(Math.round(n)) + ' ₽';
    }

    function getTierPrice(count) {
      for (var i = 0; i < TIERS.length; i++) {
        if (count >= TIERS[i].min) return TIERS[i].price;
      }
      return BASE_PRICE;
    }

    function calc() {
      var count = parseInt(input.value, 10);
      if (isNaN(count) || count < 1) count = 1;
      if (count > 9999) count = 9999;
      input.value = count;

      var price = getTierPrice(count);
      var total = price * count;
      var baseTotal = BASE_PRICE * count;
      var saved = baseTotal - total;
      var discountPercent = Math.round((1 - total / baseTotal) * 100);

      totalEl.textContent = fmtMoney(total);
      perUnitEl.textContent = fmtMoney(price);

      if (saved > 0) {
        discountBlock.hidden = false;
        discountPercentEl.textContent = discountPercent + '%';
        savedEl.textContent = fmtMoney(saved);
      } else {
        discountBlock.hidden = true;
      }
    }

    // Привязка событий
    input.addEventListener('input', calc);
    input.addEventListener('change', calc);
    minusBtn.addEventListener('click', function () {
      var v = parseInt(input.value, 10);
      if (isNaN(v)) v = 1;
      if (v > 1) input.value = v - 1;
      calc();
    });
    plusBtn.addEventListener('click', function () {
      var v = parseInt(input.value, 10);
      if (isNaN(v)) v = 0;
      input.value = v + 1;
      calc();
    });

    // Начальный расчёт
    calc();
  })();

  /* ------------------------------------------------------------
   * 3. МОДАЛЬНОЕ ОКНО ЗАЯВКИ
   * ---------------------------------------------------------- */
  var modal = document.getElementById('zayavka');
  var lastFocused = null;

  function openModal(trigger) {
    if (!modal) return;
    lastFocused = trigger || document.activeElement;
    modal.hidden = false;
    // Двойной rAF, чтобы transition отработал после снятия hidden
    requestAnimationFrame(function () {
      requestAnimationFrame(function () { modal.classList.add('open'); });
    });
    document.body.style.overflow = 'hidden';
    var first = modal.querySelector('input[name="name"]');
    if (first) setTimeout(function () { first.focus(); }, 220);

    // Источник заявки (метка для будущей CRM)
    if (trigger && trigger.getAttribute('data-modal-source')) {
      var src = modal.querySelector('input[name="source"]');
      if (src) src.value = trigger.getAttribute('data-modal-source');
    }
  }

  function closeModal() {
    if (!modal) return;
    modal.classList.remove('open');
    document.body.style.overflow = '';
    setTimeout(function () { modal.hidden = true; }, 260);
    if (lastFocused && typeof lastFocused.focus === 'function') lastFocused.focus();
  }

  document.querySelectorAll('[data-modal-open]').forEach(function (btn) {
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      document.body.classList.remove('nav-open');
      openModal(btn);
    });
  });
  if (modal) {
    modal.addEventListener('click', function (e) {
      if (e.target === modal) closeModal(); // клик по затемнению
    });
    modal.querySelectorAll('[data-modal-close]').forEach(function (b) {
      b.addEventListener('click', closeModal);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !modal.hidden) closeModal();
    });
  }

  /* ------------------------------------------------------------
   * 4. ФОРМА ЗАЯВКИ
   * ---------------------------------------------------------- */
  var form = document.getElementById('lead-form');
  if (!form) return;

  var nameInput = form.querySelector('input[name="name"]');
  var phoneInput = form.querySelector('input[name="phone"]');
  var emailInput = form.querySelector('input[name="email"]');
  var serviceSelect = form.querySelector('select[name="service_type"]');
  var commentInput = form.querySelector('textarea[name="comment"]');
  var consent = form.querySelector('input[name="consent"]');
  var honeypot = form.querySelector('input[name="website"]');
  var submitBtn = form.querySelector('button[type="submit"]');
  var formWrap = document.querySelector('[data-form-wrap]');
  var successPane = document.querySelector('[data-success]');
  var turnstileWidget = form.querySelector('.cf-turnstile');

  // Скрытое поле-метка источника (для CRM)
  var sourceInput = document.createElement('input');
  sourceInput.type = 'hidden';
  sourceInput.name = 'source';
  sourceInput.value = '';
  form.appendChild(sourceInput);

  /* 4.1. ГЛАВНОЕ ТРЕБОВАНИЕ:
     кнопка «Отправить заявку» неактивна и серая, пока НЕ стоит галочка
     согласия. Атрибут disabled уже стоит в HTML — включаем только по чекбоксу. */
  function syncConsent() {
    submitBtn.disabled = !consent.checked;
  }
  consent.addEventListener('change', syncConsent);
  syncConsent();

  /* 4.2. Лёгкая маска телефона +7 (XXX) XXX-XX-XX */
  function formatPhone(raw) {
    var d = raw.replace(/\D/g, '');
    if (d.startsWith('8')) d = '7' + d.slice(1);
    if (d.startsWith('9') || (d.length && d[0] !== '7' && d.length <= 10)) d = '7' + d;
    if (!d.startsWith('7')) d = '7' + d;
    d = d.slice(0, 11);
    var out = '+7';
    if (d.length > 1) out += ' (' + d.slice(1, 4);
    if (d.length >= 4) out += ') ' + d.slice(4, 7);
    if (d.length >= 7) out += '-' + d.slice(7, 9);
    if (d.length >= 9) out += '-' + d.slice(9, 11);
    return out;
  }
  phoneInput.addEventListener('input', function () {
    var before = phoneInput.value;
    var digits = before.replace(/\D/g, '');
    if (!digits.length) { phoneInput.value = ''; setError(phoneInput, false); return; }
    phoneInput.value = formatPhone(before);
    setError(phoneInput, false);
  });

  function setError(input, hasError) {
    var field = input.closest('.field');
    if (field) field.classList.toggle('field--error', hasError);
  }
  [nameInput, phoneInput, emailInput].forEach(function (inp) {
    inp.addEventListener('input', function () { setError(inp, false); });
  });
  if (serviceSelect) {
    serviceSelect.addEventListener('change', function () { setError(serviceSelect, false); });
  }

  /* 4.3. Валидация (клиентская; серверную см. в Worker) */
  function validate() {
    var ok = true;
    if (nameInput.value.trim().length < 2) { setError(nameInput, true); ok = false; }
    var digits = phoneInput.value.replace(/\D/g, '');
    if (digits.length < 11) { setError(phoneInput, true); ok = false; }
    var email = emailInput.value.trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { setError(emailInput, true); ok = false; }
    if (serviceSelect && !serviceSelect.value) { setError(serviceSelect, true); ok = false; }
    return ok;
  }

  /* 4.4. Получение токена Turnstile (если виджет активен) */
  function isTurnstileActive() {
    if (!turnstileWidget) return false;
    var sk = turnstileWidget.getAttribute('data-sitekey') || '';
    // Если sitekey не вставлен (заглушка) — виджет не активен, пропускаем
    if (!sk || sk === 'REPLACE_WITH_TURNSTILE_SITEKEY') return false;
    return true;
  }
  function getTurnstileToken() {
    if (!isTurnstileActive() || typeof window.turnstile === 'undefined') return '';
    var wId = turnstileWidget.querySelector('[name="cf-turnstile-response"]') ||
              turnstileWidget.querySelector('input[type="hidden"]');
    if (wId) return wId.value || '';
    // Запасной вариант: глобальный API Turnstile
    try {
      var widgetId = turnstileWidget.dataset.widgetId;
      if (widgetId && window.turnstile.getResponse) return window.turnstile.getResponse(widgetId) || '';
    } catch (e) {}
    return '';
  }

  /* 4.5. Отправка */
  form.addEventListener('submit', function (e) {
    e.preventDefault();

    // Антиспам: honeypot. Боты заполняют скрытое поле — молча «принимаем».
    if (honeypot && honeypot.value.trim() !== '') {
      console.warn('[Праводом] Honeypot заполнен — заявка отклонена (бот).');
      closeModal();
      return;
    }
    // Страховка: без согласия отправка невозможна
    if (!consent.checked || submitBtn.disabled) return;
    if (!validate()) {
      var errField = form.querySelector('.field--error input, .field--error select');
      if (errField) errField.focus();
      return;
    }

    var turnstileToken = getTurnstileToken();
    // Если виджет активен (sitekey вставлен) и токена нет — ждём
    if (isTurnstileActive() && !turnstileToken) {
      submitBtn.textContent = 'Подождите проверку…';
      setTimeout(function () {
        var t = getTurnstileToken();
        if (t) { submitBtn.textContent = 'Отправляем…'; submitForm(t); }
        else {
          submitBtn.textContent = 'Подтвердите проверку';
          setTimeout(function () {
            submitBtn.textContent = 'Отправить заявку';
            syncConsent();
          }, 2000);
        }
      }, 800);
      return;
    }
    // Виджет не активен (sitekey заглушка) — отправляем без токена
    submitForm(turnstileToken);
  });

  function submitForm(turnstileToken) {
    // Определяем source_page по URL: /zalyv/ → 'site_zalyv' и т.д.
    var pageUrl = window.location.pathname;
    var sourcePage = 'site_main';
    if (pageUrl.indexOf('/zalyv') === 0) sourcePage = 'site_zalyv';
    else if (pageUrl.indexOf('/dtp') === 0) sourcePage = 'site_dtp';
    else if (pageUrl.indexOf('/zhilishchnye-spory') === 0) sourcePage = 'site_zhilishchnye_spory';
    else if (pageUrl.indexOf('/dolgi') === 0) sourcePage = 'site_dolgi';
    else if (pageUrl.indexOf('/privacy') === 0) sourcePage = 'site_privacy';

    var serviceValue = serviceSelect ? serviceSelect.value : 'other';
    var title = nameInput.value.trim() + ' — ' + (
      { 'dolgi':'Взыскание для УК','zalyv':'Залив','dtp':'ДТП',
        'zhilishchnye-spory':'Жилищные споры','other':'Общее' }[serviceValue] || 'Общее'
    );

    var payload = {
      name: nameInput.value.trim(),
      phone: phoneInput.value.trim(),
      email: emailInput.value.trim(),
      service_type: serviceValue,
      comment: commentInput ? commentInput.value.trim() : '',
      consent: true,
      source: sourcePage,                 // метка источника для CRM
      sourcePage: sourcePage,             // дублирующее поле для бэка
      pageUrl: window.location.href,
      submittedAt: new Date().toISOString(),
      website: honeypot ? honeypot.value : '',       // honeypot
      turnstileToken: turnstileToken,                // Cloudflare Turnstile
      // title для crm_cases — соберём на бэке, но продублируем:
      caseTitle: title
    };

    submitBtn.disabled = true;
    submitBtn.textContent = 'Отправляем…';

    sendToBackend(payload)
      .then(function (data) {
        if (data && data.ok === false) {
          throw new Error(data.error || 'Сервер отклонил заявку');
        }
        showSuccess();
      })
      .catch(function (err) {
        console.error('[Праводом] Ошибка отправки:', err);
        submitBtn.textContent = 'Ошибка. Попробуйте ещё раз';
        // Сброс Turnstile для повторной попытки
        if (turnstileWidget && window.turnstile && turnstileWidget.dataset.widgetId) {
          try { window.turnstile.reset(turnstileWidget.dataset.widgetId); } catch (e) {}
        }
        setTimeout(function () {
          submitBtn.textContent = 'Отправить заявку';
          syncConsent();
        }, 2200);
      });
  }

  function showSuccess() {
    if (formWrap && successPane) {
      formWrap.hidden = true;
      successPane.hidden = false;
      successPane.classList.add('show');
    }
    // Yandex.Metrika: цель «Заявка отправлена»
    if (typeof window.ym === 'function') {
      try {
        window.ym(112861594, 'reachGoal', 'lead_submitted');
        console.info('[Праводом] Yandex.Metrika: цель lead_submitted отправлена');
      } catch (e) { console.warn('[Праводом] Yandex.Metrika error:', e); }
    }
    // Google Analytics 4: событие отправки заявки
    if (typeof window.gtag === 'function') {
      try {
        window.gtag('event', 'lead_submitted', {
          'event_category': 'engagement',
          'event_label': 'Форма заявки',
          'value': 1
        });
        console.info('[Праводом] Google Analytics: событие lead_submitted отправлено');
      } catch (e) { console.warn('[Праводом] GA error:', e); }
    }
    form.reset();
    submitBtn.textContent = 'Отправить заявку';
    syncConsent();
  }

  // При повторном открытии модалки — снова показать форму
  document.querySelectorAll('[data-modal-open]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      if (formWrap && successPane && successPane.classList.contains('show')) {
        successPane.classList.remove('show');
        successPane.hidden = true;
        formWrap.hidden = false;
      }
    });
  });

  /* ------------------------------------------------------------
   * 5. ПЛАВНОЕ ПОЯВЛЕНИЕ СЕКЦИЙ
   * ---------------------------------------------------------- */
  var reveals = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          en.target.classList.add('in-view');
          io.unobserve(en.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    reveals.forEach(function (el) { io.observe(el); });
  } else {
    reveals.forEach(function (el) { el.classList.add('in-view'); });
  }

  /* ------------------------------------------------------------
   * 6. ПРАЗДНИЧНЫЙ ТЁПЛЫЙ РЕЖИМ: 25 декабря — 7 января, каждый год
   * ------------------------------------------------------------
   * По системной дате посетителя на body вешается класс holiday:
   * main.js украшает лого + надпись «праводом.рф» гирляндой
   * (SVG-дуга с мерцающими огоньками, в шапке и в футере) и
   * запускает маленький ненавязчивый фейерверк над надписью
   * (canvas). Сама надпись и лого остаются обычными.
   * Вне диапазона сайт выглядит обычно.
   * Отладка: ?ny=1 — включить принудительно, ?ny=0 — выключить.
   * ---------------------------------------------------------- */
  (function initHoliday() {
    if (!document.body) return;
    var off = location.search.indexOf('ny=0') > -1;
    if (off) {
      document.body.classList.remove('holiday');
      return;
    }
    var force = location.search.indexOf('ny=1') > -1;
    if (!force) {
      var d = new Date();
      var m = d.getMonth();   // 11 = декабрь, 0 = январь
      var day = d.getDate();
      var isHoliday = (m === 11 && day >= 25) || (m === 0 && day <= 7);
      if (!isHoliday) return;
    }
    document.body.classList.add('holiday');
  })();

  /* ------------------------------------------------------------
   * 7. ГИРЛЯНДА под буквами надписи (только в holiday-режиме)
   * ------------------------------------------------------------
   * Гирлянда висит ПОД буквами надписи .brand__name («праводом.рф»):
   * верёвка привязана к верхним уголкам крайних букв («п» и «ф»),
   * двумя короткими верёвочками — к нижней части букв в середине,
   * и провисает под строкой, ниже базовой линии. Огоньки на коротких
   * ножках свисают с проволоки ПОД надписью. В шапке и в футере.
   * Геометрия: viewBox 0 0 220 60 при блоке 1.98em (style.css) —
   * строчные буквы занимают зону y≈20..37 (базовая линия 37);
   * верёвка: края y=21 (верх букв) → проволока провисает до y≈46
   * ПОД строкой; лампочки на ножках свисают до y≈44..51.
   * ---------------------------------------------------------- */
  (function initGarland() {
    if (!document.body || !document.body.classList.contains('holiday')) return;
    var SVG_NS = 'http://www.w3.org/2000/svg';
    /* верёвка: привязана к буквам (концы к верху крайних букв,
       середина — к низу букв), провисает ПОД строкой */
    var WIRE = 'M12 21 L10 34 M208 21 L210 34 M68 36 L68 44 M152 36 L152 45'
             + ' M10 34 Q 57 50 110 44 Q 163 50 210 34';
    /* [x, y на проволоке, длина ножки] — ножка вниз, лампа ПОД строкой */
    var BULBS = [
      [30, 40.4, 5], [55, 44.4, 5], [83, 45.6, 5], [110, 44, 5],
      [137, 45.6, 5], [163, 44.4, 5], [190, 39.6, 5]
    ];
    var COLORS = ['#E8B84B', '#E05252', '#4CAF7D', '#5B9BD5', '#D97BA8', '#E8B84B', '#5B9BD5'];

    document.querySelectorAll('.brand__name').forEach(function (name) {
      if (name.querySelector('.holiday-garland')) return;
      var svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('class', 'holiday-garland');
      svg.setAttribute('viewBox', '0 0 220 60');
      svg.setAttribute('aria-hidden', 'true');

      var wire = document.createElementNS(SVG_NS, 'path');
      wire.setAttribute('d', WIRE);
      wire.setAttribute('class', 'wire');
      svg.appendChild(wire);

      BULBS.forEach(function (pos, i) {
        var stem = document.createElementNS(SVG_NS, 'line');
        stem.setAttribute('x1', pos[0]);
        stem.setAttribute('y1', pos[1]);
        stem.setAttribute('x2', pos[0]);
        stem.setAttribute('y2', pos[1] + pos[2] - 3);
        stem.setAttribute('class', 'stem');
        svg.appendChild(stem);

        var cy = pos[1] + pos[2];
        var halo = document.createElementNS(SVG_NS, 'circle');
        halo.setAttribute('cx', pos[0]);
        halo.setAttribute('cy', cy);
        halo.setAttribute('r', '6.5');
        halo.setAttribute('fill', COLORS[i]);
        halo.setAttribute('class', 'halo');
        svg.appendChild(halo);

        var bulb = document.createElementNS(SVG_NS, 'circle');
        bulb.setAttribute('cx', pos[0]);
        bulb.setAttribute('cy', cy);
        bulb.setAttribute('r', '4.2');
        bulb.setAttribute('fill', COLORS[i]);
        bulb.setAttribute('class', 'bulb');
        bulb.style.animationDelay = (-i * 0.42) + 's';
        svg.appendChild(bulb);
      });

      name.appendChild(svg);
    });
  })();

  /* ------------------------------------------------------------
   * 8. МАЛЕНЬКИЙ ФЕЙЕРВЕРК над надписью (только в holiday-режиме)
   * ------------------------------------------------------------
   * Крошечный canvas над лого/надписью в шапке: раз в 2.5–4.2с
   * мягкий залп из 10–15 «искр» — разлетаются, гаснут. Ничего не
   * перекрывает (pointer-events:none), не отвлекает. Пауза при
   * скрытой вкладке; prefers-reduced-motion — не запускается.
   * ---------------------------------------------------------- */
  (function initFireworks() {
    if (!document.body || !document.body.classList.contains('holiday')) return;
    var reduce = false;
    try {
      reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch (e) {}
    if (reduce) return;

    var brand = document.querySelector('header .brand');
    if (!brand || brand.querySelector('.holiday-fireworks')) return;

    var W = 190, H = 34;              /* логические координаты */
    var cv = document.createElement('canvas');
    cv.className = 'holiday-fireworks';
    cv.width = W * 2; cv.height = H * 2;   /* x2 — чёткость на retina */
    cv.setAttribute('aria-hidden', 'true');
    brand.appendChild(cv);

    var ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(2, 0, 0, 2, 0, 0);

    var COLORS = ['#F2C14E', '#E86060', '#5FBF8A', '#6FAEE8', '#F7E7C3'];
    var parts = [];
    var nextIn = 700;                 /* первый залп — почти сразу */
    var raf = 0, running = true;
    var last = performance.now();

    function burst() {
      var cx = 60 + Math.random() * 110;   /* ближе к надписи */
      var cy = 7 + Math.random() * 9;
      var col = COLORS[(Math.random() * COLORS.length) | 0];
      var n = 10 + ((Math.random() * 6) | 0);
      for (var i = 0; i < n; i++) {
        var a = Math.random() * Math.PI * 2;
        var sp = 0.22 + Math.random() * 0.5;
        parts.push({
          x: cx, y: cy,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp - 0.12,
          life: 38 + Math.random() * 24,
          age: 0,
          c: col,
          r: 1.15 + Math.random() * 1.15
        });
      }
      /* короткая вспышка в центре залапа — делает момент читаемым */
      parts.push({ x: cx, y: cy, vx: 0, vy: 0, life: 10, age: 0, c: '#FFF3D6', r: 2.7, flash: true });
    }

    function frame(now) {
      if (!running) return;
      raf = requestAnimationFrame(frame);
      var rawDt = Math.min(40, now - last);
      last = now;
      var dt = rawDt / 16.7;
      nextIn -= rawDt;
      if (nextIn <= 0) {
        burst();
        nextIn = 1600 + Math.random() * 2000;
      }
      ctx.clearRect(0, 0, W, H);
      for (var i = parts.length - 1; i >= 0; i--) {
        var pt = parts[i];
        pt.age += dt;   /* age и life — в кадрах при 60fps: раньше
                           age рос в мс (dt*16.7) и life 38-62 «съедался»
                           за ~3 кадра — фейерверк был почти невидим */
        if (pt.age > pt.life) { parts.splice(i, 1); continue; }
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vy += 0.012 * dt;
        var k = 1 - pt.age / pt.life;
        if (pt.flash) {
          ctx.globalAlpha = k * 0.95;
          ctx.fillStyle = pt.c;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pt.r * k, 0, 6.2832);
          ctx.fill();
          continue;
        }
        ctx.globalAlpha = k * 0.95;
        ctx.fillStyle = pt.c;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.r * (0.55 + 0.45 * k), 0, 6.2832);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        running = false;
        cancelAnimationFrame(raf);
      } else if (!running) {
        running = true;
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }
    });

    raf = requestAnimationFrame(frame);
  })();

  /* ------------------------------------------------------------
   * 9. LIQUID GLASS — «жидкое стекло» (приём уровня 60fps.design)
   * ------------------------------------------------------------
   * Блик, следующий за курсором: на .card/.guide пишем
   * CSS-переменные --mx/--my (проценты), CSS рисует радиальный
   * спекуляр через ::after. rAF-throttle, только мышь
   * (hover:hover + pointer:fine), reduced-motion — выходим.
   * SVG-дисторшн в backdrop-filter не применяется: Chromium
   * размывает им сам контент, а не фон под ним.
   * Отключение: ?glass=0 → html.no-glass (CSS-переопределение).
   * ---------------------------------------------------------- */
  (function initLiquidGlass() {
    if (!document.body) return;
    if (location.search.indexOf('glass=0') > -1) {
      document.documentElement.classList.add('no-glass');
      return;
    }

    /* --- блик за курсором --- */
    var reduce = false;
    try {
      reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch (e) {}
    var fineMouse = false;
    try {
      fineMouse = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    } catch (e) {}
    if (!reduce && fineMouse) {
      var targets = '.card, .guide';
      var cur = null, px = 0, py = 0, ticking = false;
      function applyLight() {
        ticking = false;
        if (!cur || !cur.isConnected) return;
        var r = cur.getBoundingClientRect();
        if (!r.width || !r.height) return;
        cur.style.setProperty('--mx', (((px - r.left) / r.width) * 100).toFixed(1) + '%');
        cur.style.setProperty('--my', (((py - r.top) / r.height) * 100).toFixed(1) + '%');
      }
      document.addEventListener('pointermove', function (e) {
        px = e.clientX;
        py = e.clientY;
        var t = e.target;
        cur = t && t.closest ? t.closest(targets) : null;
        if (cur && !ticking) {
          ticking = true;
          requestAnimationFrame(applyLight);
        }
      }, { passive: true });
    }
  })();
})();
