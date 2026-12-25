/* ============================================================
   ПРАВОДОМ.РФ — scroll.js
   Parallax и scroll-анимации (ванильный JS, без зависимостей,
   CSP-совместимо: script-src 'self').

   СОСТАВ:
   1. Полоса прогресса чтения в фирменном градиенте
   2. Hero-параллакс: ПОСТОЯННЫЙ rAF-цикл с плавным замедлением
      (lerp) — эффект не может «застрять» после вкладок/bfcache,
      движение медленное и тягучее
   3. Вход hero-контента при загрузке (каскад)
   4. Каскад для карточек и шагов (--d — задержка перехода)
   5. Повторяемые reveal: анимация проигрывается каждый раз,
      когда блок снова попадает в экран
   6. Уважение prefers-reduced-motion: всё отключается (?anim=1 — force)
   ============================================================ */
(function () {
  'use strict';

  var docEl = document.documentElement;
  /* ?anim=1 — принудительно включить эффекты, даже если в системе
     включено «уменьшение движения» (для диагностики и QA) */
  var forceAnim = location.search.indexOf('anim=1') > -1;
  var reduced = !forceAnim && window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (forceAnim) document.documentElement.classList.add('anim-force');

  /* ------------------------------------------------------------
   * 1. ПОЛОСА ПРОГРЕССА СКРОЛЛА
   * ---------------------------------------------------------- */
  var progress = document.createElement('div');
  progress.className = 'scroll-progress';
  progress.setAttribute('aria-hidden', 'true');
  document.body.appendChild(progress);
  var progCur = 0;

  function progressTarget() {
    var h = docEl.scrollHeight - window.innerHeight;
    return h > 0 ? Math.min(window.scrollY / h, 1) : 0;
  }

  /* ------------------------------------------------------------
   * 2. HERO-ПАРАЛЛАКС — постоянный цикл с плавным замедлением.
   *    Слои: фото-фон .hero__bg + плазма .hero__plasma (на главной
   *    она перекрывает фото) едут с фактором BG_K, контент
   *    .hero__inner — с CONTENT_K и лёгким затуханием.
   *    Значения не прыгают мгновенно, а плавно догоняют цель
   *    (экспоненциальное сглаживание) — скорость медленная.
   * ---------------------------------------------------------- */
  var BG_K = 0.30;        /* фон отстаёт от скролла */
  var CONTENT_K = 0.16;   /* контент уезжает вверх быстрее */
  var FADE_MIN = 0.35;    /* до насколько тускнеет контент */
  var DAMP = 3.4;         /* скорость догоняния: меньше = медленнее */

  var layers = [];        /* {el, hero, k, cur} */
  var contentCur = 1;     /* текущая прозрачность контента */
  var heroInners = Array.prototype.slice.call(document.querySelectorAll('.hero .hero__inner'));
  var heroAway = heroInners.map(function () { return false; }); /* возврат в hero */
  var heroInner = heroInners[0] || null;

  document.querySelectorAll('.hero').forEach(function (hero) {
    var els = hero.querySelectorAll('.hero__bg, .hero__plasma');
    for (var i = 0; i < els.length; i++) {
      layers.push({ el: els[i], hero: hero, k: BG_K, cur: null });
    }
  });

  function applyFrame(dt) {
    /* экспоненциальное догоняние: a растёт с dt — не зависит от FPS */
    var a = 1 - Math.exp(-DAMP * dt / 1000);

    /* прогресс-бар */
    var pT = progressTarget();
    progCur += (pT - progCur) * Math.min(1, a * 2.2);
    progress.style.transform = 'scaleX(' + progCur.toFixed(4) + ')';

    if (reduced) return; /* reduced-motion: только прогресс-бар */

    /* слои фона */
    for (var i = 0; i < layers.length; i++) {
      var it = layers[i];
      var top = it.hero.getBoundingClientRect().top;
      var target = (it.hero.getBoundingClientRect().bottom > 0) ? top * -it.k : 0;
      if (it.cur === null) it.cur = target;
      it.cur += (target - it.cur) * a;
      it.el.style.transform = 'translate3d(0,' + it.cur.toFixed(1) + 'px,0) scale(1.14)';
    }

    /* Контент каждого hero двигается независимо: это важно для
       внутренних страниц и для возврата из BFCache. */
    for (var h = 0; h < heroInners.length; h++) {
      var inner = heroInners[h];
      var cTop = inner.parentElement.getBoundingClientRect().top;
      var tShift = cTop < 0 ? cTop * CONTENT_K : 0;
      var tOp = cTop < 0 ? Math.max(1 + cTop / 700, FADE_MIN) : 1;
      var key = 'fxShift';
      var curOpacity = parseFloat(inner.dataset.fxOpacity || '1');
      if (!isFinite(curOpacity)) curOpacity = 1;
      curOpacity += (tOp - curOpacity) * Math.min(1, a);
      var shift = parseFloat(inner.dataset[key] || '0') || 0;
      shift += (tShift - shift) * Math.min(1, a);
      inner.dataset[key] = shift.toFixed(1);
      inner.dataset.fxOpacity = curOpacity.toFixed(3);
      inner.style.transform = 'translate3d(0,' + shift.toFixed(1) + 'px,0)';
      inner.style.opacity = curOpacity.toFixed(3);
    }
    for (var r = 0; r < heroInners.length; r++) {
      var heroTop = heroInners[r].parentElement.getBoundingClientRect().top;
      if (heroTop > -60 && heroAway[r]) {
        heroAway[r] = false;
        replayHeroIntroFor(heroInners[r]);
      } else if (heroTop <= -60) {
        heroAway[r] = true;
      }
    }
  }

  /* повторный каскадный вход контента hero */
  function replayHeroIntroFor(inner) {
    if (!inner) return;
    var ch = inner.children;
    for (var i = 0; i < ch.length; i++) {
      if (ch[i].tagName !== 'META') ch[i].classList.remove('fx-enter');
    }
    void inner.offsetWidth;
    for (var j = 0; j < ch.length; j++) {
      if (ch[j].tagName !== 'META') ch[j].classList.add('fx-enter');
    }
  }
  function replayHeroIntro() {
    heroInners.forEach(replayHeroIntroFor);
  }

  /* ------------------------------------------------------------
   * ПОСТОЯННЫЙ ЦИКЛ: не привязан к событиям скролла, поэтому
   * не может «застрять» после вкладок, bfcache или пропущенных
   * событий. Пока вкладка скрыта — ничего не делаем.
   * ---------------------------------------------------------- */
  var last = performance.now();
  function loop(now) {
    requestAnimationFrame(loop);
    var dt = Math.min(64, now - last);
    last = now;
    if (!document.hidden) applyFrame(dt);
  }
  requestAnimationFrame(loop);
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) last = performance.now();
  });
  window.addEventListener('pageshow', function () {
    last = performance.now();
    /* Синхронизируем состояние после восстановления страницы из BFCache. */
    layers.forEach(function (it) { it.cur = null; });
    heroInners.forEach(function (inner) {
      inner.dataset.fxShift = '0';
      inner.dataset.fxOpacity = '1';
    });
  });

  /* ------------------------------------------------------------
   * 3. ВХОД HERO-КОНТЕНТА ПРИ ЗАГРУЗКЕ (каскад)
   * ---------------------------------------------------------- */
  if (!reduced && heroInners.length) {
    heroInners.forEach(function (inner) {
      var kids = inner.children;
      for (var k = 0; k < kids.length; k++) {
        if (kids[k].tagName !== 'META') {
          kids[k].classList.add('fx-enter');
          kids[k].style.setProperty('--fx-d', (0.08 + k * 0.09) + 's');
        }
      }
    });
  }

  /* ------------------------------------------------------------
   * 4. КАСКАД: карточки/шаги появляются по очереди
   * ---------------------------------------------------------- */
  function applyCascade(container) {
    var items = container.querySelectorAll(':scope > .reveal');
    for (var i = 0; i < items.length; i++) {
      items[i].style.setProperty('--d', (i * 0.09).toFixed(2) + 's');
    }
  }
  ['.cards', '.steps', '.workrow', '.process__steps', '.faq', '.ukband__grid'].forEach(function (sel) {
    document.querySelectorAll(sel).forEach(applyCascade);
  });

  /* ------------------------------------------------------------
   * 5. AUTO-REVEAL + ПОВТОРЯЕМОСТЬ: анимация проигрывается КАЖДЫЙ
   *    раз, когда блок снова въезжает в экран (как на alfabank.ru).
   * ---------------------------------------------------------- */
  if (!reduced && 'IntersectionObserver' in window) {
    var autoSelectors = [
      '.card:not(.reveal)', '.step:not(.reveal)', '.workstep:not(.reveal)',
      '.process__step:not(.reveal)', '.lawyer__card:not(.reveal)',
      '.ukband__grid > *:not(.reveal)', '.faq__item:not(.reveal)',
      '.article:not(.reveal)', '.price:not(.reveal)', '.price-card:not(.reveal)',
      '.sec-head:not(.reveal)', '.cta-box:not(.reveal)', '.section__cta:not(.reveal)',
      '.steps__list > li:not(.reveal)', '.checklist:not(.reveal)'
    ];
    document.querySelectorAll(autoSelectors.join(',')).forEach(function (el) {
      el.classList.add('reveal');
    });

    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          en.target.classList.add('in-view');
        } else {
          /* вышел из экрана — сброс, чтобы переиграть при возврате */
          en.target.classList.remove('in-view');
        }
      });
    }, { threshold: 0.1, rootMargin: '0px 0px -36px 0px' });
    document.querySelectorAll('.reveal').forEach(function (el) { io.observe(el); });
  } else {
    document.querySelectorAll('.reveal').forEach(function (el) { el.classList.add('in-view'); });
  }
})();
