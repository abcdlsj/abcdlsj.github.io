(function () {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ========================================================
     1. CIRCULAR VIEW-TRANSITION THEME TOGGLE
     ======================================================== */
  function toggleTheme(originEl) {
    const nextDark = !document.documentElement.classList.contains('dark');
    const apply = () => {
      document.documentElement.classList.toggle('dark', nextDark);
      try {
        localStorage.setItem('sj-theme', nextDark ? 'dark' : 'light');
      } catch (e) {}
      window.dispatchEvent(new Event('sj:theme-changed'));
    };

    if (typeof document.startViewTransition !== 'function' || reduced) {
      apply();
      return;
    }

    const rect = originEl ? originEl.getBoundingClientRect() : null;
    const x = rect ? rect.left + rect.width / 2 : window.innerWidth - 40;
    const y = rect ? rect.top + rect.height / 2 : 30;
    const endRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y)
    );

    const transition = document.startViewTransition(apply);
    transition.ready.then(() => {
      document.documentElement.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${endRadius}px at ${x}px ${y}px)`,
          ],
        },
        {
          duration: 540,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          pseudoElement: '::view-transition-new(root)',
        }
      );
    });
  }

  window.__sjToggleTheme = toggleTheme;

  /* ========================================================
     2. SUBTLE INTERACTIVE DOT-MATRIX AMBIENT CANVAS
     ======================================================== */
  function initDotCanvas() {
    if (
      document.body.classList.contains('post-page') ||
      document.body.classList.contains('about-page')
    ) {
      return;
    }
    const canvas = document.getElementById('dotCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let cw = 0;
    let ch = 0;
    let dpr = 1;
    let rafId = null;
    const cursor = { x: -9999, y: -9999, sx: -9999, sy: -9999, active: false };

    function draw(now, forceStatic) {
      ctx.clearRect(0, 0, cw, ch);
      const isDark = document.documentElement.classList.contains('dark');
      const rgb = isDark ? '255,255,255' : '15,15,15';
      const baseAlpha = isDark ? 0.045 : 0.052;
      const gap = 28;
      const radius = 128;

      if (cursor.active) {
        if (cursor.sx < -5000) {
          cursor.sx = cursor.x;
          cursor.sy = cursor.y;
        } else {
          cursor.sx += (cursor.x - cursor.sx) * 0.18;
          cursor.sy += (cursor.y - cursor.sy) * 0.18;
        }
      }

      const cx = cw / 2;
      const offsetX = (((cw % gap) + gap) / 2) % gap;
      const offsetY = (((ch % gap) + gap) / 2) % gap;

      for (let y = offsetY; y < ch * 0.75; y += gap) {
        const vFade = Math.max(0, 1 - Math.pow(y / (ch * 0.72), 1.65));
        if (vFade <= 0.01) continue;
        for (let x = offsetX; x < cw; x += gap) {
          const hFade = 1 - Math.pow(Math.abs(x - cx) / (cw * 0.65), 2.1) * 0.58;
          const edgeFade = vFade * hFade;
          if (edgeFade <= 0.01) continue;

          let px = x;
          let py = y;
          let r = 1.0;
          let alpha = baseAlpha * edgeFade;

          if (!reduced && cursor.active) {
            const dx = x - cursor.sx;
            const dy = y - cursor.sy;
            const dist = Math.hypot(dx, dy);
            if (dist < radius && dist > 0.001) {
              const t = 1 - dist / radius;
              const smooth = t * t * (3 - 2 * t);
              px += (dx / dist) * smooth * 3.5;
              py += (dy / dist) * smooth * 3.5;
              r += smooth * 0.55;
              alpha += smooth * 0.075;
            }
          }

          ctx.fillStyle = `rgba(${rgb},${Math.min(0.45, alpha).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(px, py, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      const settled =
        !cursor.active ||
        (Math.abs(cursor.x - cursor.sx) < 0.2 && Math.abs(cursor.y - cursor.sy) < 0.2);

      if (!forceStatic && !settled) {
        rafId = requestAnimationFrame(draw);
      } else {
        rafId = null;
      }
    }

    function kick() {
      if (rafId === null) rafId = requestAnimationFrame(draw);
    }

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      cw = window.innerWidth;
      ch = window.innerHeight;
      canvas.width = Math.round(cw * dpr);
      canvas.height = Math.round(ch * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw(performance.now(), true);
    }

    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('sj:theme-changed', () => draw(performance.now(), true));
    window.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      cursor.active = true;
      cursor.x = e.clientX;
      cursor.y = e.clientY;
      kick();
    });
    document.addEventListener('pointerleave', () => {
      cursor.active = false;
      cursor.sx = -9999;
      cursor.sy = -9999;
      kick();
    });
  }

  /* ========================================================
     3. MAGNETIC SHARED-LAYOUT SPRING NAV PILL
     ======================================================== */
  function initMagneticNav() {
    const strip = document.querySelector('.nav-links');
    const pill = document.getElementById('navSpringPill');
    if (!strip || !pill || reduced) return;

    const links = Array.from(strip.querySelectorAll('.nav-link'));
    const sp = {
      x: 0, vx: 0, tx: 0,
      y: 0, vy: 0, ty: 0,
      w: 0, vw: 0, tw: 0,
      h: 0, vh: 0, th: 0,
      op: 0, top: 0,
      seeded: false, raf: null, last: 0,
    };

    function step(now) {
      const dt = Math.min((now - (sp.last || now)) / 1000, 0.032) || 0.016;
      sp.last = now;
      const run = (v, vel, t) => {
        const nv = (vel + (t - v) * 480 * dt) * Math.exp(-34 * dt);
        return [v + nv * dt, nv];
      };
      [sp.x, sp.vx] = run(sp.x, sp.vx, sp.tx);
      [sp.y, sp.vy] = run(sp.y, sp.vy, sp.ty);
      [sp.w, sp.vw] = run(sp.w, sp.vw, sp.tw);
      [sp.h, sp.vh] = run(sp.h, sp.vh, sp.th);
      sp.op += (sp.top - sp.op) * Math.min(1, dt * 18);

      pill.style.transform = `translate3d(${sp.x.toFixed(2)}px, ${sp.y.toFixed(2)}px, 0)`;
      pill.style.width = `${sp.w.toFixed(2)}px`;
      pill.style.height = `${sp.h.toFixed(2)}px`;
      pill.style.opacity = sp.op.toFixed(3);

      const done =
        Math.abs(sp.x - sp.tx) < 0.15 &&
        Math.abs(sp.w - sp.tw) < 0.15 &&
        Math.abs(sp.op - sp.top) < 0.01;
      if (!done) {
        sp.raf = requestAnimationFrame(step);
      } else {
        sp.raf = null;
        if (sp.top === 0) sp.seeded = false;
      }
    }

    function kick() {
      if (!sp.raf) {
        sp.last = performance.now();
        sp.raf = requestAnimationFrame(step);
      }
    }

    links.forEach((el) => {
      el.addEventListener('mouseenter', () => {
        const rStrip = strip.getBoundingClientRect();
        const rEl = el.getBoundingClientRect();
        sp.tx = rEl.left - rStrip.left;
        sp.ty = rEl.top - rStrip.top;
        sp.tw = rEl.width;
        sp.th = rEl.height;
        sp.top = 1;
        if (!sp.seeded) {
          sp.x = sp.tx;
          sp.y = sp.ty;
          sp.w = sp.tw;
          sp.h = sp.th;
          sp.seeded = true;
        }
        kick();
      });
    });

    strip.addEventListener('mouseleave', () => {
      sp.top = 0;
      kick();
    });
  }

  /* ========================================================
     4. MAGNETIC SPRING HIGHLIGHT TRACK ON POST LIST
     ======================================================== */
  function initPostListTrack() {
    if (reduced) return;
    document.querySelectorAll('.post-list').forEach((list) => {
      const items = Array.from(list.querySelectorAll('.post-item'));
      if (!items.length) return;

      const track = document.createElement('div');
      track.className = 'post-list-track';
      track.setAttribute('aria-hidden', 'true');
      list.prepend(track);

      const sp = {
        y: 0, vy: 0, ty: 0,
        h: 64, vh: 0, th: 64,
        op: 0, top: 0,
        seeded: false, raf: null, last: 0,
      };

      function step(now) {
        const dt = Math.min((now - (sp.last || now)) / 1000, 0.032) || 0.016;
        sp.last = now;
        sp.vy = (sp.vy + (sp.ty - sp.y) * 460 * dt) * Math.exp(-34 * dt);
        sp.y += sp.vy * dt;
        sp.vh = (sp.vh + (sp.th - sp.h) * 460 * dt) * Math.exp(-34 * dt);
        sp.h += sp.vh * dt;
        sp.op += (sp.top - sp.op) * Math.min(1, dt * 18);

        track.style.transform = `translate3d(0, ${sp.y.toFixed(2)}px, 0)`;
        track.style.height = `${sp.h.toFixed(2)}px`;
        track.style.opacity = sp.op.toFixed(3);

        const done =
          Math.abs(sp.y - sp.ty) < 0.15 &&
          Math.abs(sp.h - sp.th) < 0.15 &&
          Math.abs(sp.op - sp.top) < 0.01;
        if (!done) {
          sp.raf = requestAnimationFrame(step);
        } else {
          sp.raf = null;
          if (sp.top === 0) sp.seeded = false;
        }
      }

      function kick() {
        if (!sp.raf) {
          sp.last = performance.now();
          sp.raf = requestAnimationFrame(step);
        }
      }

      items.forEach((row) => {
        row.addEventListener('mouseenter', () => {
          list.classList.add('has-hover');
          items.forEach((r) => r.classList.remove('is-hovered'));
          row.classList.add('is-hovered');
          sp.ty = row.offsetTop;
          sp.th = row.offsetHeight;
          sp.top = 1;
          if (!sp.seeded) {
            sp.y = sp.ty;
            sp.h = sp.th;
            sp.seeded = true;
          }
          kick();
        });
      });

      list.addEventListener('mouseleave', () => {
        list.classList.remove('has-hover');
        items.forEach((r) => r.classList.remove('is-hovered'));
        sp.top = 0;
        kick();
      });
    });
  }

  /* ========================================================
     5. BLUR-TO-SHARP ENTRANCE REVEAL
     ======================================================== */
  function initReveal() {
    const els = document.querySelectorAll('.reveal');
    if (!els.length) return;
    if (reduced) {
      els.forEach((el) => el.classList.add('is-visible'));
      return;
    }
    requestAnimationFrame(() => {
      els.forEach((el, idx) => {
        el.style.transitionDelay = `${Math.min(idx, 6) * 55}ms`;
        el.classList.add('is-visible');
      });
    });
  }

  function initActiveNav() {
    const path = window.location.pathname.replace(/\/+$/, '') || '/';
    document.querySelectorAll('.nav-links .nav-link').forEach((link) => {
      const href = link.getAttribute('href');
      if (!href || href.startsWith('http')) return;
      const normalized = href.replace(/\/+$/, '') || '/';
      const isMatch =
        path === normalized ||
        (normalized === '/posts' && (path.startsWith('/posts/') || path.startsWith('/tags/')));
      if (isMatch) {
        link.classList.add('is-active');
        link.setAttribute('aria-current', 'page');
      }
    });
  }

  /* ========================================================
     6. BOOT
     ======================================================== */
  function boot() {
    const themeBtn = document.getElementById('theme-toggle');
    if (themeBtn) {
      themeBtn.addEventListener('click', () => toggleTheme(themeBtn));
    }
    initActiveNav();
    initDotCanvas();
    initMagneticNav();
    initPostListTrack();
    initReveal();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
