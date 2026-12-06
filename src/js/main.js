/* Mohammed Shaheer — portfolio motion.
   GSAP + ScrollTrigger are bundled here. The Three.js scene (smoke + particles)
   lives in scene.js and is imported only after the page has loaded and gone idle,
   so it never competes with the first paint. */
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);
ScrollTrigger.config({ ignoreMobileResize: true });

const html = document.documentElement;
const root = document.querySelector('[data-root]');
const mq = (s) => window.matchMedia(s).matches;
const $ = (s, el = document) => Array.from(el.querySelectorAll(s));

// Motion is off for visitors who ask for reduced motion, or with ?motion=off in the URL.
const motion = !mq('(prefers-reduced-motion: reduce)') && !/[?&]motion=off\b/.test(location.search);
const fine = mq('(pointer: fine)');

/* Shared with the Three.js scene: scroll progress (p), section morph (m), pointer (mx, my). */
const state = { p: 0, m: 0, mx: 0, my: 0 };

/* ---------- Background scene (lazy) ---------- */
function loadScene() {
  const canvas = root && root.querySelector('[data-gl]');
  const conn = navigator.connection;
  if (!canvas || (conn && conn.saveData)) return;
  const smoke = parseFloat(root.dataset.smoke);
  import('./scene.js')
    .then(({ initScene }) => initScene({ canvas, state, motion, smoke: Number.isFinite(smoke) ? smoke : 0.6 }))
    .catch((e) => console.warn('Background scene unavailable:', e));
}

function whenIdle(fn) {
  const go = () => ('requestIdleCallback' in window ? window.requestIdleCallback(fn, { timeout: 1500 }) : setTimeout(fn, 200));
  if (document.readyState === 'complete') go();
  else window.addEventListener('load', go, { once: true });
}

/* ---------- Nav: highlight the section in view (also without motion) ---------- */
function navState() {
  $('.nav_link').forEach((link) => {
    const sec = document.querySelector(link.getAttribute('href'));
    if (!sec) return;
    ScrollTrigger.create({
      trigger: sec, start: 'top 50%', end: 'bottom 50%',
      onToggle: (self) => link.classList.toggle('is-active', self.isActive),
    });
  });
}

/* ---------- Intro ---------- */
function intro() {
  const tl = gsap.timeline({ defaults: { ease: 'expo.out' } });
  tl.fromTo('[data-hero-card]',
      { clipPath: 'inset(100% 0% 0% 0% round 28px)' },
      { clipPath: 'inset(0% 0% 0% 0% round 28px)', duration: 1.6, ease: 'expo.inOut', clearProps: 'clipPath' }, 0)
    .from('[data-hero-img]', { scale: 1.35, duration: 2.2 }, 0)
    .from('[data-intro-line]', { yPercent: 118, duration: 1.5, stagger: 0.1 }, 0.45)
    .from('[data-intro-fade]', { y: 30, autoAlpha: 0, duration: 1.2, stagger: 0.08 }, 0.7)
    .from('[data-nav]', { y: -30, autoAlpha: 0, duration: 1.2 }, 0.6);
  // The from-states are applied now, so the CSS guard can go.
  html.classList.remove('js-motion');

  gsap.fromTo('[data-cue]', { scaleX: 0, transformOrigin: '0% 50%' }, { scaleX: 1, duration: 1.4, ease: 'power2.inOut', repeat: -1, yoyo: true });
}

/* ---------- Velocity marquee + scene progress ---------- */
function marqueeAndProgress() {
  const track = document.querySelector('[data-marquee]');
  const loop = track ? gsap.to(track, { xPercent: -50, duration: 34, ease: 'none', repeat: -1 }) : null;
  const skewTo = track ? gsap.quickTo(track, 'skewX', { duration: 0.5, ease: 'power3' }) : null;

  let boost = 1, cur = 1;
  gsap.ticker.add(() => {
    boost += (1 - boost) * 0.04;
    cur += (boost - cur) * 0.12;
    if (loop) loop.timeScale(cur);
  });

  // Section index + how far through it: drives the particle formation in scene.js.
  const secs = ['#top', '#about', '#work', '#experience', '#stack', '#contact'].map((s) => document.querySelector(s)).filter(Boolean);
  const trs = secs.map((sec) => ScrollTrigger.create({ trigger: sec, start: 'top 50%', end: 'bottom 50%' }));
  const morph = () => {
    let m = 0;
    trs.forEach((tr, i) => {
      if (tr.progress > 0) m = i + (i < trs.length - 1 ? Math.min(1, Math.max(0, (tr.progress - 0.6) / 0.4)) : 0);
    });
    state.m = m;
  };

  ScrollTrigger.create({
    trigger: root, start: 'top top', end: 'bottom bottom',
    onRefresh: morph,
    onUpdate: (self) => {
      state.p = self.progress;
      morph();
      const v = self.getVelocity();
      boost = Math.max(boost, 1 + Math.min(Math.abs(v) / 350, 6));
      if (skewTo) skewTo(gsap.utils.clamp(-9, 9, v / -260));
    },
  });
}

/* ---------- Scroll reveals ---------- */
function reveals() {
  const mm = gsap.matchMedia();
  mm.add('(min-width: 901px)', () => {
    // Desktop-only hero parallax: on phones the hero pieces stack, so they stay put.
    const hs = () => ({ trigger: '[data-hero]', start: 'top top', end: 'bottom top', scrub: true });
    gsap.to('[data-hero-par]', { yPercent: 14, ease: 'none', scrollTrigger: hs() });
    gsap.to('[data-hero-side]', { y: -140, ease: 'none', scrollTrigger: hs() });
  });
  const hs = () => ({ trigger: '[data-hero]', start: 'top top', end: 'bottom top', scrub: true });
  gsap.to('[data-hero-name]', { xPercent: -10, ease: 'none', scrollTrigger: hs() });
  gsap.to('[data-hero-first]', { xPercent: 14, ease: 'none', scrollTrigger: hs() });

  $('[data-rise]').forEach((el) => gsap.from(el, { yPercent: 115, duration: 1.2, ease: 'expo.out', scrollTrigger: { trigger: el.parentElement, start: 'top 90%' } }));
  $('[data-fade]').forEach((el) => gsap.from(el, { y: 50, autoAlpha: 0, duration: 1.1, ease: 'power3.out', scrollTrigger: { trigger: el, start: 'top 90%' } }));
  $('[data-stagger]').forEach((g) => gsap.from(g.children, { y: 60, autoAlpha: 0, duration: 1, stagger: 0.09, ease: 'power3.out', scrollTrigger: { trigger: g, start: 'top 88%' } }));

  $('[data-card]').forEach((c) => gsap.fromTo(c,
    { clipPath: 'inset(14% 9% 14% 9% round 28px)', yPercent: 8 },
    { clipPath: 'inset(0% 0% 0% 0% round 28px)', yPercent: 0, ease: 'none', scrollTrigger: { trigger: c, start: 'top 100%', end: 'top 55%', scrub: 0.6 } }));

  $('[data-fill]').forEach((el) => gsap.fromTo(el,
    { backgroundSize: '0% 100%, 100% 100%' },
    { backgroundSize: '100% 100%, 100% 100%', ease: 'none', scrollTrigger: { trigger: el, start: 'top 82%', end: 'bottom 45%', scrub: true } }));

  $('[data-draw]').forEach((el) => gsap.fromTo(el,
    { scaleY: 0 },
    { scaleY: 1, ease: 'none', transformOrigin: '50% 0%', scrollTrigger: { trigger: el.parentElement, start: 'top 75%', end: 'bottom 75%', scrub: true } }));

  $('[data-count]').forEach((el) => {
    const end = parseFloat(el.getAttribute('data-count')) || 0;
    const o = { v: 0 };
    el.textContent = '0';
    gsap.to(o, { v: end, duration: 2, ease: 'power3.out', scrollTrigger: { trigger: el, start: 'top 92%' }, onUpdate: () => { el.textContent = String(Math.round(o.v)); } });
  });

  $('[data-big]').forEach((el, i) => gsap.fromTo(el,
    { xPercent: i % 2 ? -14 : 10 },
    { xPercent: i % 2 ? 2 : -6, ease: 'none', scrollTrigger: { trigger: el, start: 'top bottom', end: 'bottom top', scrub: true } }));
}

/* ---------- Pointer: cursor, magnetic buttons, card tilt ---------- */
function pointer() {
  window.addEventListener('pointermove', (e) => {
    state.mx = (e.clientX / window.innerWidth) * 2 - 1;
    state.my = (e.clientY / window.innerHeight) * 2 - 1;
  }, { passive: true });

  const cursor = document.querySelector('[data-cursor]');
  if (cursor) {
    const xTo = gsap.quickTo(cursor, 'x', { duration: 0.35, ease: 'power3' });
    const yTo = gsap.quickTo(cursor, 'y', { duration: 0.35, ease: 'power3' });
    let hot = null;
    window.addEventListener('pointermove', (e) => {
      xTo(e.clientX); yTo(e.clientY);
      const h = !!(e.target && e.target.closest && e.target.closest('a, button'));
      if (h !== hot) { hot = h; gsap.to(cursor, { autoAlpha: 1, scale: h ? 3.4 : 1, duration: 0.35, overwrite: 'auto' }); }
    }, { passive: true });
    document.addEventListener('pointerleave', () => { hot = null; gsap.to(cursor, { autoAlpha: 0, duration: 0.3 }); });
  }

  $('[data-magnet]').forEach((b) => {
    const xt = gsap.quickTo(b, 'x', { duration: 0.5, ease: 'power3' });
    const yt = gsap.quickTo(b, 'y', { duration: 0.5, ease: 'power3' });
    b.addEventListener('pointermove', (e) => {
      const r = b.getBoundingClientRect();
      xt((e.clientX - r.left - r.width / 2) * 0.3);
      yt((e.clientY - r.top - r.height / 2) * 0.4);
    });
    b.addEventListener('pointerleave', () => { xt(0); yt(0); });
  });

  $('[data-tilt]').forEach((c) => {
    gsap.set(c, { transformPerspective: 1400 });
    const rx = gsap.quickTo(c, 'rotationX', { duration: 0.6, ease: 'power3' });
    const ry = gsap.quickTo(c, 'rotationY', { duration: 0.6, ease: 'power3' });
    c.addEventListener('pointermove', (e) => {
      const r = c.getBoundingClientRect();
      ry(((e.clientX - r.left) / r.width - 0.5) * 5);
      rx(-((e.clientY - r.top) / r.height - 0.5) * 5);
    });
    c.addEventListener('pointerleave', () => { rx(0); ry(0); });
  });
}

/* ---------- Boot ---------- */
function boot() {
  if (!root) return;
  navState();
  if (motion) {
    intro();
    marqueeAndProgress();
    reveals();
    if (fine) pointer();
  } else {
    html.classList.remove('js-motion');
  }
  // Layout settles once the web font and images are in.
  const refresh = () => ScrollTrigger.refresh();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(refresh);
  window.addEventListener('load', refresh, { once: true });
  whenIdle(loadScene);
}

boot();
