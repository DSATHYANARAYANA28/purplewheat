import '@fontsource-variable/cormorant';
import '@fontsource-variable/jost';
import './style.css';
import Lenis from 'lenis';
import { setupOrder } from './order.js';

setupOrder();
const root = document.documentElement;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const chapters = [...document.querySelectorAll('.chapter')];
const copies = chapters.map((c) => c.querySelector('.copy'));
const links = [...document.querySelectorAll('.rail a')];
const after = document.querySelector('.after');

let lenis;
function setSmooth() {
  lenis?.destroy();
  lenis = reduced.matches ? null : new Lenis({ lerp: 0.09, anchors: true });
}
setSmooth();
reduced.addEventListener('change', setSmooth);

/** Scroll position as a chapter number: 2.4 = 40% of the way through chapter 2. */
let tops = [];
function measure() {
  tops = chapters.map((c) => c.offsetTop);
  tops.push(after.offsetTop);
}
function chapterAt(y) {
  let i = chapters.length - 1;
  while (i > 0 && y < tops[i]) i--;
  return i + Math.min(1, Math.max(0, (y - tops[i]) / (tops[i + 1] - tops[i])));
}

let shown = -1;
let tone = '';
let marked = -1;
function updatePage(s) {
  const y = scrollY;
  const i = Math.min(chapters.length - 1, Math.floor(s));
  const f = s - i;
  // words hold for the first half of a chapter, then clear the way for the camera
  let on = f < 0.5 ? i : f > 0.9 ? i + 1 : -1;
  if (i === chapters.length - 1) on = i;
  if (on !== shown) {
    copies.forEach((c, k) => c.classList.toggle('on', k === on));
    shown = on;
  }
  const near = Math.min(chapters.length - 1, f > 0.75 ? i + 1 : i);
  const t = y > tops.at(-1) - innerHeight * 0.4 ? 'after' : chapters[near].dataset.tone;
  if (t !== tone) root.dataset.tone = tone = t;
  if (near !== marked) {
    links.forEach((a, k) => (k === near ? a.setAttribute('aria-current', 'step') : a.removeAttribute('aria-current')));
    marked = near;
  }
}

async function start() {
  // each kernel of the loader's ear stands for a share of the real loading work
  const kernels = [...document.querySelectorAll('.ear i')];
  let filled = 0;
  const bar = (n) => {
    const goal = Math.round(n * kernels.length);
    for (let k = 0; filled < goal; k++, filled++) {
      kernels[filled].style.setProperty('--wait', `${k * 55}ms`);
      kernels[filled].classList.add('in');
    }
  };
  let world = null;
  try {
    bar(0.08);
    const code = import('./world.js');
    code.catch(() => {});
    // wake the graphics card while the code is still downloading, once the loader has been painted
    await new Promise((r) => { requestAnimationFrame(() => setTimeout(r)); setTimeout(r, 200); });
    const canvas = document.querySelector('#world');
    const context = canvas.getContext('webgl2', { alpha: true, depth: true, stencil: false, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
    const { createWorld } = await code;
    bar(0.16);
    world = await createWorld(canvas, { context, progress: (n) => bar(0.16 + n * 0.8) });
  } catch (e) {
    console.warn('3D scene unavailable, showing the static story.', e);
    root.classList.add('no-gl');
  }
  // unpack the large pack photo now, not in the middle of a scroll
  await Promise.race([document.querySelector('.pack__shot img').decode().catch(() => {}), new Promise((r) => setTimeout(r, 800))]);
  bar(1);
  // Draw the pack section once, invisibly, behind the loading screen, so its first real appearance doesn't cause a hitch.
  const rehearsal = document.createElement('div');
  rehearsal.className = 'rehearsal after';
  rehearsal.inert = true;
  rehearsal.setAttribute('aria-hidden', 'true');
  rehearsal.append(document.querySelector('.pack').cloneNode(true));
  rehearsal.querySelectorAll('[id]').forEach((e) => e.removeAttribute('id'));
  document.body.append(rehearsal);
  for (let k = 0; k < 3; k++) await new Promise((r) => { requestAnimationFrame(r); setTimeout(r, 120); });
  setTimeout(() => rehearsal.remove(), 250);
  await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1500))]);
  measure();
  addEventListener('resize', measure);
  new ResizeObserver(measure).observe(document.body);

  // The camera glides after the scroll position instead of copying it, so wheel notches and finger flicks both feel smooth.
  let s = chapterAt(scrollY), before = 0;
  const touch = matchMedia('(pointer: coarse)').matches;
  const frame = (time) => {
    lenis?.raf(time);
    const goal = chapterAt(scrollY);
    const dt = Math.min(0.1, (time - before) / 1000);
    before = time;
    s = reduced.matches ? goal : goal + (s - goal) * Math.exp(-dt * (touch ? 9 : 22));
    if (Math.abs(goal - s) < 0.0002) s = goal;
    updatePage(s);
    if (scrollY < tops.at(-1)) world?.render(s, time / 1000, reduced.matches);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  requestAnimationFrame(() => root.classList.add('ready'));
  // let the curtain open undisturbed, then fetch and prepare the later chapters
  setTimeout(() => world?.later(), 1100);
}
start();
