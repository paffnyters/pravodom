/* ============================================================
   ПЛАЗМА (вдохновлено 60fps.design: Liquid / Color)
   ------------------------------------------------------------
   Два независимых модуля:
   1. HERO-плазма — WebGL-шейдер в тёмной палитре сайта
      (#04141F → #082D45 → #3E8FCE), включается атрибутом
      data-plasma на .hero.
   2. ФОНОВАЯ плазма — живой белый фон страницы: почти белый
      «шёлк», едва заметное движение под контентом. В праздничном
      режиме (body.holiday) подмешиваются тёплые золотистые
      переливы. Работает на всех страницах, где подключён plasma.js.

   Принципы 60fps (для обоих модулей):
   1. Рендер в пониженном разрешении — апскейл даже добавляет
      плазме мягкости.
   2. Пауза, когда эффект вне вьюпорта и когда вкладка скрыта —
      ни одного «сожжённого» кадра впустую.
   3. prefers-reduced-motion — эффект не запускается вовсе.
   4. FPS-guard: если устройство тянет меньше ~20-22fps — эффект
      отключается сам, остаётся статичный фон. Деградации нет.
   5. Анимация от времени (performance.now), а не от счётчика
      кадров — скорость одинаковая на 30 и на 144 Гц.

   Включение hero: атрибут data-plasma на .hero.
   Выключение: убрать атрибут — сайт вернётся к прежнему виду.
   ============================================================ */

/* ============================================================
   CANVAS2D-ДВИЖОК ПЛАЗМЫ — универсальный fallback без WebGL.
   ------------------------------------------------------------
   Включается автоматически: если WebGL нет, контекст потерян
   или FPS-guard снял WebGL-версию; а также принудительно по
   ?gl=0. Рисует в низком разрешении (~150px по ширине) мягкие
   движущиеся радиальные градиенты — браузер апскейлит их в
   гладкую «плазму». Пауза при скрытой вкладке. fixed=true —
   фон страницы, fixed=false — hero.
   ============================================================ */
function pdPlasma2D(host, pal, fixed) {
  if (!host) return;
  var exist = fixed ? document.getElementById('bg-plasma2d')
                    : host.querySelector('.hero__plasma--2d');
  if (exist) return;

  var cv = document.createElement('canvas');
  cv.setAttribute('aria-hidden', 'true');
  if (fixed) { cv.id = 'bg-plasma2d'; }
  else { cv.className = 'hero__plasma hero__plasma--2d'; }
  host.insertBefore(cv, host.firstChild);

  var ctx = null;
  try { ctx = cv.getContext('2d'); } catch (e) { ctx = null; }
  if (!ctx) {
    if (cv.parentNode) cv.parentNode.removeChild(cv);
    if (fixed) document.documentElement.classList.add('plasma-static');
    return;
  }

  var W = 150, H = 90;
  function resize() {
    var w = fixed ? (window.innerWidth || 320) : (host.clientWidth || 320);
    var h = fixed ? (window.innerHeight || 240) : (host.clientHeight || 240);
    var ar = (w && h) ? (w / h) : 1.6;
    W = 150;
    H = Math.max(60, Math.round(W / ar));
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  }
  resize();

  var raf = 0, rT = 0, running = true;
  function frame(now) {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    var t = now * 0.001;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = pal.base;
    ctx.fillRect(0, 0, W, H);
    for (var i = 0; i < pal.blobs.length; i++) {
      var b = pal.blobs[i];
      var x = W * (0.5 + 0.44 * Math.sin(t * b.sx + b.px));
      var y = H * (0.5 + 0.44 * Math.cos(t * b.sy + b.py));
      var r = Math.max(W, H) * b.r;
      var g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, b.c0);
      g.addColorStop(1, b.c1);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
  }
  function start() {
    if (!raf && !document.hidden) {
      running = true;
      raf = requestAnimationFrame(frame);
    }
  }
  function stop() {
    running = false;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
  }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) stop(); else start();
  });
  window.addEventListener('resize', function () {
    clearTimeout(rT);
    rT = setTimeout(resize, 150);
  });
  raf = requestAnimationFrame(frame);
}

(function () {
  'use strict';

  var heroes = document.querySelectorAll('.hero[data-plasma]');
  if (!heroes.length) return;

  /* Мобильные/слабые устройства: reduce = "уменьшить движение" */
  var reduceMotion = false;
  try {
    reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch (e) {}
  if (reduceMotion) return;

  /* Палитра Canvas2D-hero: тёмная гамма сайта (fallback без WebGL) */
  var PAL_HERO = {
    base: '#04141F',
    blobs: [
      { c0: 'rgba(12,62,96,.88)',   c1: 'rgba(12,62,96,0)',   r: .62, sx: .16, sy: .13, px: 1.1, py: 2.3 },
      { c0: 'rgba(37,104,155,.55)', c1: 'rgba(37,104,155,0)', r: .52, sx: .12, sy: .18, px: 3.6, py: .4 },
      { c0: 'rgba(62,143,206,.34)', c1: 'rgba(62,143,206,0)', r: .44, sx: .20, sy: .15, px: 5.1, py: 4.2 },
      { c0: 'rgba(8,45,69,.75)',    c1: 'rgba(8,45,69,0)',    r: .58, sx: .10, sy: .11, px: 2.2, py: 5.5 }
    ]
  };

  var FRAG = [
    'precision mediump float;',
    'uniform vec2 uRes;',
    'uniform float uTime;',
    'void main(){',
    '  vec2 q = gl_FragCoord.xy / uRes;',
    '  /* нормализуем пропорции, чтобы узор не растягивался */',
    '  vec2 uv = q * vec2(uRes.x / uRes.y, 1.0);',
    '  float t = uTime * 0.10;',
    '  vec2 p = uv * 1.55;',
    '  float v = 0.0;',
    '  v += sin(p.x * 2.1 + t * 1.05);',
    '  v += sin(p.y * 2.6 - t * 0.85);',
    '  v += sin((p.x + p.y) * 1.7 + t * 0.55);',
    '  v += sin(length(p - vec2(0.85, 0.5)) * 3.1 - t * 1.35);',
    '  v *= 0.25;',
    '  /* палитра сайта: #04141F -> #082D45 -> #3E8FCE */',
    '  vec3 deep = vec3(0.016, 0.082, 0.122);',
    '  vec3 mid  = vec3(0.031, 0.176, 0.271);',
    '  vec3 acc  = vec3(0.243, 0.561, 0.808);',
    '  vec3 col = mix(deep, mid, smoothstep(-0.75, 0.25, v));',
    '  col = mix(col, acc, smoothstep(0.25, 0.95, v) * 0.55);',
    '  /* текст слева — левую часть приглушаем */',
    '  col *= mix(0.62, 1.0, smoothstep(0.10, 0.85, q.x));',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'
  ].join('\n');

  var VERT = 'attribute vec2 aPos; void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }';

  function createPlasma(hero) {
    var canvas = document.createElement('canvas');
    canvas.className = 'hero__plasma';
    canvas.setAttribute('aria-hidden', 'true');
    var bg = hero.querySelector('.hero__bg');
    if (bg && bg.parentNode === hero) {
      hero.insertBefore(canvas, bg.nextSibling);
    } else {
      hero.insertBefore(canvas, hero.firstChild);
    }

    var gl = null;
    try {
      gl = canvas.getContext('webgl', { antialias: false, depth: false, stencil: false, alpha: true }) ||
           canvas.getContext('experimental-webgl', { antialias: false, alpha: true });
    } catch (e) { gl = null; }
    if (!gl) {
      if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
      pdPlasma2D(hero, PAL_HERO, false); /* нет WebGL — Canvas2D-hero */
      return;
    }

    /* Потеря контекста (слабый GPU, сворачивание, вкладки):
       alpha:false canvas композитится чёрным прямоугольником —
       тихо убираем его, остаётся градиент + фото hero. */
    canvas.addEventListener('webglcontextlost', function (e) {
      e.preventDefault();
      dead = true;
      stop();
      if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
      pdPlasma2D(hero, PAL_HERO, false); /* контекст потерян — Canvas2D */
    }, false);

    /* Компиляция шейдеров */
    function shader(type, src) {
      var s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader');
      return s;
    }

    var prog, uRes, uTime;
    try {
      prog = gl.createProgram();
      gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT));
      gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('link');
      gl.useProgram(prog);
      uRes = gl.getUniformLocation(prog, 'uRes');
      uTime = gl.getUniformLocation(prog, 'uTime');
      var buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      var aPos = gl.getAttribLocation(prog, 'aPos');
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
    } catch (e) {
      canvas.parentNode.removeChild(canvas);
      return;
    }

    /* Размер: 42% ширины, не больше 900px — апскейл добавляет
       мягкости и экономит GPU (тянутся и слабые/софтверные GPU) */
    var MAXW = 900, SCALE = 0.42;
    function resize() {
      var w = hero.clientWidth || 320;
      var h = hero.clientHeight || 240;
      var s = Math.min(SCALE, MAXW / w);
      var cw = Math.max(2, Math.round(w * s));
      var ch = Math.max(2, Math.round(h * s));
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
        gl.viewport(0, 0, cw, ch);
      }
    }
    resize();

    var raf = 0;
    var visible = true;
    var t0 = performance.now();

    /* FPS-guard: НЕ меряем первые ~1.2с (прогрузка/раскладка портят
       замер — из-за этого плазма исчезала на медленных/софтверных
       GPU), затем окно 110 кадров; при <15fps один раз снижаем
       разрешение, при повторном — тихо снимаем эффект. */
    var KILL_FPS = 15;
    var frames = 0, acc = 0, last = performance.now(), dead = false;
    var warmed = false, downgraded = false;
    function measure(now) {
      frames++;
      acc += now - last;
      last = now;
      if (!warmed) {
        if (now - t0 < 1200) { frames = 0; acc = 0; return true; }
        warmed = true; frames = 0; acc = 0; return true;
      }
      if (frames >= 110) {
        var fps = 1000 / (acc / frames);
        frames = 0; acc = 0;
        if (fps < KILL_FPS) {
          if (!downgraded) {
            downgraded = true;
            SCALE *= 0.72;          /* ниже разрешение — легче GPU */
            resize();
            return true;
          }
          dead = true;
          stop();
          if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
          pdPlasma2D(hero, PAL_HERO, false); /* GPU слаб — Canvas2D */
          return false;
        }
      }
      return true;
    }

    function frame(now) {
      if (dead) return;
      if (gl.isContextLost && gl.isContextLost()) { raf = 0; return; } /* ждём событие lost, но позволяем start() перезапустить */
      if (!measure(now)) return;
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, (now - t0) / 1000);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      raf = requestAnimationFrame(frame);
    }

    function start() {
      if (!raf && visible && !document.hidden && !dead) {
        last = performance.now();
        /* после паузы (скрытая вкладка) счётчик FPS — с чистого листа,
           иначе скачок времени в acc убивает рендер как «медленный» */
        frames = 0; acc = 0;
        raf = requestAnimationFrame(frame);
      }
    }
    function stop() {
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
    }

    /* 60fps-приём: рендерим только когда hero действительно виден */
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        visible = entries[0].isIntersecting;
        if (visible) start(); else stop();
      }, { threshold: 0 }).observe(hero);
    }
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) stop(); else start();
    });

    var rT = 0;
    window.addEventListener('resize', function () {
      clearTimeout(rT);
      rT = setTimeout(function () { resize(); }, 150);
    });

    start();
  }

  heroes.forEach(createPlasma);
})();

/* ============================================================
   ФОНОВАЯ ПЛАЗМА — живой фон страницы (приём 60fps.design:
   «Plasma Screen Background Fade Blur Transition», демо №20)
   ------------------------------------------------------------
   Фон — сразу фирменная синяя плазма, ВИДИМАЯ НАВЕРХУ (урок
   прошлых версий: белый «шёлк» наверху читался как «плазмы
   нет»). uniform uProg = 0.6 + 0.4·scrollY/вьюпорт: наверху
   плазма уже явно синяя, при скролле глубина нарастает до
   полной (#DAECF6 → #ADD3EC → #7DB4DC, прожилки #5298CB).
   Мягкость даёт апскейл низкого разрешения, переход плавный.

   Слои: canvas position:fixed, z-index 0 — под контентом
   (main/header/footer подняты в z-index 1 в style.css). Секции
   с подложками полупрозрачны, плазма просвечивает. Если WebGL
   нет/потерян/не тянет — включается Canvas2D-движок (pdPlasma2D)
   с той же гаммой: плазма видна ВЕЗДЕ, даже в превью-панелях
   без WebGL. ?gl=0 — принудительный Canvas2D.
   ============================================================ */
(function () {
  'use strict';

  if (document.getElementById('bg-plasma')) return;
  if (!document.body) return;

  var reduceMotion = false;
  try {
    reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch (e) {}
  if (reduceMotion) return;
  /* ?gl=0 — принудительная Canvas2D-плазма (отладка и QA fallback) */
  var force2D = location.search.indexOf('gl=0') > -1;

  /* Палитра Canvas2D-фона — та же гамма, что у шейдера */
  var PAL_BG = {
    base: '#E3EFF8',
    blobs: [
      { c0: 'rgba(150,196,231,.60)', c1: 'rgba(150,196,231,0)', r: .60, sx: .14, sy: .11, px: .7,  py: 2.1 },
      { c0: 'rgba(96,163,209,.44)',  c1: 'rgba(96,163,209,0)',  r: .50, sx: .11, sy: .16, px: 3.2, py: .9 },
      { c0: 'rgba(205,231,247,.62)', c1: 'rgba(205,231,247,0)', r: .55, sx: .17, sy: .13, px: 4.8, py: 3.3 },
      { c0: 'rgba(62,143,206,.30)',  c1: 'rgba(62,143,206,0)',  r: .42, sx: .19, sy: .15, px: 1.9, py: 5.7 },
      { c0: 'rgba(255,255,255,.55)', c1: 'rgba(255,255,255,0)', r: .50, sx: .13, sy: .12, px: 5.9, py: 1.5 }
    ]
  };

  var canvas = document.createElement('canvas');
  canvas.id = 'bg-plasma';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.insertBefore(canvas, document.body.firstChild);

  var gl = null;
  if (!force2D) {
    try {
      gl = canvas.getContext('webgl', { antialias: false, depth: false, stencil: false, alpha: true }) ||
           canvas.getContext('experimental-webgl', { antialias: false, alpha: true });
    } catch (e) { gl = null; }
  }
  if (!gl) {
    /* Нет WebGL (или ?gl=0): Canvas2D-плазма — фон живой и без WebGL */
    if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
    pdPlasma2D(document.body, PAL_BG, true);
    return;
  }

  /* Потеря контекста: alpha:false canvas стал бы чёрным
     прямоугольником поверх всего фона — тихо убираем его,
     страница остаётся на светлом body-фоне. */
  canvas.addEventListener('webglcontextlost', function (e) {
    e.preventDefault();
    dead = true;
    stop();
    if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
    pdPlasma2D(document.body, PAL_BG, true); /* контекст потерян — Canvas2D */
  }, false);

  var FRAG = [
    'precision mediump float;',
    'uniform vec2 uRes;',
    'uniform float uTime;',
    'uniform float uProg;',
    'void main(){',
    '  vec2 q = gl_FragCoord.xy / uRes;',
    '  /* нормализуем пропорции, чтобы узор не растягивался */',
    '  vec2 uv = q * vec2(uRes.x / uRes.y, 1.0);',
    '  float t = uTime * 0.06;',
    '  vec2 p = uv * 1.4;',
    '  float v = 0.0;',
    '  v += sin(p.x * 1.65 + t * 0.85);',
    '  v += sin(p.y * 2.05 - t * 0.62);',
    '  v += sin((p.x + p.y) * 1.25 + t * 0.45);',
    '  v += sin(length(p - vec2(1.1, 0.65)) * 2.5 - t * 0.7);',
    '  v *= 0.25;',
    '  /* приём 60fps №20: fade-переход белого шелка в синюю плазму */',
    '  float s = smoothstep(0.0, 1.0, uProg);',
    '  vec3 wBase = vec3(1.0);',
    '  vec3 wCool = vec3(0.925, 0.949, 0.965);',
    '  vec3 wDeep = vec3(0.870, 0.913, 0.937);',
    '  /* синяя фирменная плазма (#DAECF6 / #ADD3EC / #7DB4DC / #5298CB) */',
    '  vec3 bBase = vec3(0.855, 0.925, 0.969);',
    '  vec3 bCool = vec3(0.678, 0.827, 0.925);',
    '  vec3 bDeep = vec3(0.490, 0.706, 0.863);',
    '  vec3 bAcc  = vec3(0.322, 0.596, 0.796);',
    '  vec3 base = mix(wBase, bBase, s);',
    '  vec3 cool = mix(wCool, bCool, s);',
    '  vec3 deep = mix(wDeep, bDeep, s);',
    '  vec3 col = base;',
    '  col = mix(col, cool, smoothstep(-0.65, 0.9, v) * mix(0.62, 0.92, s));',
    '  col = mix(col, deep, smoothstep(0.38, 1.0, v) * mix(0.30, 0.60, s));',
    '  /* фирменные глубокие прожилки */',
    '  col = mix(col, bAcc, smoothstep(0.70, 1.0, v) * mix(0.12, 0.42, s));',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'
  ].join('\n');

  var VERT = 'attribute vec2 aPos; void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }';

  function shader(type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader');
    return s;
  }

  var prog, uRes, uTime, uProg;
  try {
    prog = gl.createProgram();
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('link');
    gl.useProgram(prog);
    uRes = gl.getUniformLocation(prog, 'uRes');
    uTime = gl.getUniformLocation(prog, 'uTime');
    uProg = gl.getUniformLocation(prog, 'uProg');
    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var aPos = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
  } catch (e) {
    if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
    return;
  }

  /* Доля прокрутки: 0 наверху, 1 после проматывания ~одного экрана.
     (Глубину синей фазы считаем из неё: 0.6 + 0.4·prog.) */
  function scrollProg() {
    var y = window.pageYOffset || document.documentElement.scrollTop || 0;
    var vh = window.innerHeight || 800;
    var p = y / (vh * 1.05);
    return p < 0 ? 0 : (p > 1 ? 1 : p);
  }
  /* Плазма видна сразу: наверху 0.6 синей фазы, скролл углубляет до 1 */
  var progCur = 0.6 + 0.4 * scrollProg();

  /* Рендер в пониженном разрешении: узор низкочастотный,
     апскейл даёт мягкость и экономит GPU (тянутся и
     слабые/софтверные GPU) */
  var MAXW = 640, SCALE = 0.30;
  function resize() {
    var w = window.innerWidth || 320;
    var h = window.innerHeight || 240;
    var s = Math.min(SCALE, MAXW / w);
    var cw = Math.max(2, Math.round(w * s));
    var ch = Math.max(2, Math.round(h * s));
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
      gl.viewport(0, 0, cw, ch);
    }
  }
  resize();

  var raf = 0;
  var t0 = performance.now();
  var frames = 0, acc = 0, last = performance.now(), dead = false;
  var warmed = false, downgraded = false;

  /* FPS-guard: НЕ меряем первые ~1.5с (прогрузка страницы портит
     замер — из-за этого плазма исчезала на медленных/софтверных
     GPU), затем окно 110 кадров; при <15fps один раз снижаем
     разрешение, при повторном — тихо снимаем canvas и включаем
     статичный шёлковый фон (html.plasma-static). */
  var KILL_FPS = 15;
  function measure(now) {
    frames++;
    acc += now - last;
    last = now;
    if (!warmed) {
      if (now - t0 < 1500) { frames = 0; acc = 0; return true; }
      warmed = true; frames = 0; acc = 0; return true;
    }
    if (frames >= 110) {
      var fps = 1000 / (acc / frames);
      frames = 0; acc = 0;
      if (fps < KILL_FPS) {
        if (!downgraded) {
          downgraded = true;
          SCALE *= 0.72;            /* ниже разрешение — легче GPU */
          resize();
          return true;
        }
        dead = true;
        stop();
        if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
        pdPlasma2D(document.body, PAL_BG, true); /* GPU слаб — Canvas2D */
        return false;
      }
    }
    return true;
  }

  function frame(now) {
    if (dead) return;
    if (gl.isContextLost && gl.isContextLost()) return; /* ждём событие lost */
    if (!measure(now)) return;
    /* плавное углубление синей плазмы по скроллу (0.6 -> 1.0) */
    var target = 0.6 + 0.4 * scrollProg();
    progCur += (target - progCur) * 0.08;
    if (Math.abs(target - progCur) < 0.001) progCur = target;
    gl.uniform1f(uProg, progCur);
    gl.uniform2f(uRes, canvas.width, canvas.height);
    gl.uniform1f(uTime, (now - t0) / 1000);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    raf = requestAnimationFrame(frame);
  }

  function start() {
    if (!raf && !document.hidden && !dead) {
      last = performance.now();
      frames = 0; acc = 0;
      raf = requestAnimationFrame(frame);
    }
  }
  function stop() {
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
  }

  /* Пауза, когда вкладка скрыта */
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) stop(); else start();
  });

  var rT = 0;
  window.addEventListener('resize', function () {
    clearTimeout(rT);
    rT = setTimeout(function () { resize(); }, 150);
  });

  start();
})();
