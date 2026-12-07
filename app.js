import { STRINGS } from './i18n.js';
import { ENGINES, EngineError, promptFor, normaliseImage } from './engines.js';
import { listWorks, saveWork, deleteWork } from './store.js';

const $ = (sel) => document.querySelector(sel);
const ROMAN = ['I', 'II', 'III', 'IV'];
const DEMO = new URLSearchParams(location.search).has('demo');

const ls = {
  get: (k, d = null) => { try { return localStorage.getItem(`modelage:${k}`) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(`modelage:${k}`, v); } catch {} },
};

const state = {
  lang: ls.get('lang', 'fr') === 'en' ? 'en' : 'fr',
  provider: ls.get('provider', 'openai'),
  quality: ls.get('quality', 'medium'),
  mode: 'text',
  ref: null,          // reference image data URL
  work: null,         // { id, created, subject, note, material, ref, urls[4] }
  status: ['idle', 'idle', 'idle', 'idle'], // per stage 1..4: idle | working | queued | done | failed
  busy: false,
  abort: null,
};
if (!ENGINES[state.provider] || state.provider === 'demo') state.provider = 'openai';

const t = () => STRINGS[state.lang];
const engineId = () => (DEMO ? 'demo' : state.provider);
const keyFor = (p) => ls.get(`key-${p}`, '');

// ---------- language ----------

function applyLang() {
  const s = t();
  document.documentElement.lang = state.lang;
  for (const el of document.querySelectorAll('[data-i18n]')) {
    const v = s[el.dataset.i18n];
    if (typeof v === 'string') el.textContent = v;
  }
  for (const el of document.querySelectorAll('[data-i18n-html]')) el.innerHTML = s[el.dataset.i18nHtml];
  for (const el of document.querySelectorAll('[data-i18n-placeholder]')) el.placeholder = s[el.dataset.i18nPlaceholder];
  for (const el of document.querySelectorAll('[data-i18n-label]')) {
    el.setAttribute('aria-label', s[el.dataset.i18nLabel]);
    el.title = s[el.dataset.i18nLabel];
  }
  for (const b of document.querySelectorAll('.lang-switch button')) b.setAttribute('aria-pressed', String(b.dataset.lang === state.lang));
  document.title = state.lang === 'fr' ? "Modelage — de la motte d'argile à l'œuvre" : 'Modelage — from lump of clay to finished work';
  $('#about-body').innerHTML = s.aboutHtml;
  $('#ideas').replaceChildren(...s.ideas.map((idea) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'idea';
    b.textContent = idea;
    b.addEventListener('click', () => { $('#prompt').value = idea; $('#prompt').focus(); });
    return b;
  }));
  renderProvider();
  renderPlates();
  renderWorks();
  if (state.lastStatus) setStatus(...state.lastStatus);
  if ($('#lightbox').open) showLightbox(lb.index);
}

for (const b of document.querySelectorAll('.lang-switch button')) {
  b.addEventListener('click', () => {
    state.lang = b.dataset.lang;
    ls.set('lang', state.lang);
    applyLang();
  });
}

// ---------- status line ----------

function setStatus(key, arg, tone = '') {
  state.lastStatus = key ? [key, arg, tone] : null;
  const el = $('#status');
  const v = key ? t()[key] : '';
  el.textContent = typeof v === 'function' ? v(arg) : v ?? '';
  el.dataset.tone = tone;
}

// ---------- composer ----------

function setMode(mode) {
  state.mode = mode;
  $('#tab-text').setAttribute('aria-selected', String(mode === 'text'));
  $('#tab-image').setAttribute('aria-selected', String(mode === 'image'));
  $('#pane-text').hidden = mode !== 'text';
  $('#pane-image').hidden = mode !== 'image';
}
$('#tab-text').addEventListener('click', () => setMode('text'));
$('#tab-image').addEventListener('click', () => setMode('image'));
document.querySelector('.tabs').addEventListener('keydown', (e) => {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  const next = state.mode === 'text' ? 'image' : 'text';
  setMode(next);
  $(`#tab-${next}`).focus();
});

async function setRef(blob) {
  if (!blob) return;
  try {
    state.ref = await normaliseImage(blob);
  } catch {
    return;
  }
  $('#ref-img').src = state.ref;
  $('#drop-empty').hidden = true;
  $('#drop-preview').hidden = false;
  setMode('image');
  setStatus(null);
}
function clearRef() {
  state.ref = null;
  $('#ref-img').removeAttribute('src');
  $('#drop-empty').hidden = false;
  $('#drop-preview').hidden = true;
  $('#file').value = '';
}

const drop = $('#drop');
drop.addEventListener('click', (e) => {
  if (e.target.closest('button') || state.ref) return;
  $('#file').click();
});
drop.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && !state.ref && e.target === drop) { e.preventDefault(); $('#file').click(); }
});
$('#file').addEventListener('change', (e) => setRef(e.target.files[0]));
$('#clear-ref').addEventListener('click', clearRef);
for (const type of ['dragenter', 'dragover']) drop.addEventListener(type, (e) => { e.preventDefault(); drop.classList.add('over'); });
for (const type of ['dragleave', 'drop']) drop.addEventListener(type, () => drop.classList.remove('over'));
drop.addEventListener('drop', (e) => {
  e.preventDefault();
  const file = [...e.dataTransfer.files].find((f) => f.type.startsWith('image/'));
  if (file) setRef(file);
});
document.addEventListener('paste', (e) => {
  const item = [...(e.clipboardData?.items ?? [])].find((i) => i.type.startsWith('image/'));
  if (!item) return;
  e.preventDefault();
  setRef(item.getAsFile());
});
$('#paste-btn').addEventListener('click', async (e) => {
  e.stopPropagation();
  try {
    for (const item of await navigator.clipboard.read()) {
      const type = item.types.find((ty) => ty.startsWith('image/'));
      if (type) return setRef(await item.getType(type));
    }
    setStatus('noClipboardImage', null, 'warn');
  } catch {
    setStatus('clipboardDenied', null, 'warn');
  }
});

$('#prompt').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('#composer').requestSubmit(); }
});

// ---------- plates ----------

function renderPlates() {
  const s = t();
  const list = $('#plates');
  if (!list.children.length) {
    for (let i = 0; i < 4; i++) {
      const li = $('#plate-tpl').content.firstElementChild.cloneNode(true);
      li.style.setProperty('--pig', `var(--p${i + 1})`);
      li.querySelector('.plate-frame').addEventListener('click', () => openLightbox(i));
      li.querySelector('.retry').addEventListener('click', () => retry(i + 1));
      list.append(li);
    }
  }
  [...list.children].forEach((li, i) => {
    const st = state.status[i];
    const url = state.work?.urls[i];
    li.dataset.status = st;
    li.querySelector('.plate-num').textContent = ROMAN[i];
    li.querySelector('.plate-title').textContent = s.stages[i].title;
    li.querySelector('.plate-desc').textContent = s.stages[i].desc;
    li.querySelector('.plate-state').textContent = { idle: '', working: s.working, queued: s.queued, failed: s.failed, done: '' }[st];
    const img = li.querySelector('img');
    if (url && st === 'done') {
      if (img.getAttribute('src') !== url) img.src = url;
      img.alt = s.stages[i].title;
    } else {
      img.removeAttribute('src');
      img.alt = '';
    }
    const frame = li.querySelector('.plate-frame');
    frame.disabled = st !== 'done';
    frame.setAttribute('aria-label', `${ROMAN[i]}. ${s.stages[i].title}`);
    const retryBtn = li.querySelector('.retry');
    retryBtn.hidden = st !== 'failed' || state.busy;
    retryBtn.textContent = s.retry;
  });
  const anyDone = state.status.some((x) => x === 'done');
  $('#pdf').hidden = !anyDone;
  $('#play').hidden = state.status.filter((x) => x === 'done').length < 2;
  $('#composer').classList.toggle('busy', state.busy);
  $('#sculpt').disabled = state.busy;
  $('.sculpt-btn .sculpt-label').textContent = state.busy ? t().sculpting : t().sculpt;
}

function setStage(n, status, url) {
  state.status[n - 1] = status;
  if (url !== undefined) state.work.urls[n - 1] = url;
  renderPlates();
}

// ---------- sculpting ----------

function errorText(err) {
  const s = t();
  if (err instanceof EngineError && s.errors[err.kind]) return s.errors[err.kind];
  return err?.message ?? String(err);
}

async function runStage(n, signal) {
  const w = state.work;
  const engine = ENGINES[engineId()];
  const subject = [w.subject, w.note].filter(Boolean).join('. ');
  const prompt = promptFor(n, { subject, material: w.material, fromImage: !!w.ref });
  const image = n === 4 ? w.ref : w.urls[3];
  return engine.run({ key: keyFor(state.provider), prompt, image, quality: state.quality, stage: n, signal });
}

async function generate(stages) {
  state.busy = true;
  state.abort = new AbortController();
  const { signal } = state.abort;
  try {
    if (stages.includes(4)) {
      for (const n of [1, 2, 3]) setStage(n, 'queued', null);
      setStage(4, 'working', null);
      setStatus('statusFinal');
      try {
        setStage(4, 'done', await runStage(4, signal));
      } catch (err) {
        if (err.name === 'AbortError') return;
        console.error(err);
        state.status = ['failed', 'failed', 'failed', 'failed'];
        renderPlates();
        setStatus('statusFailed', errorText(err), 'error');
        return;
      }
    }
    const earlier = stages.filter((n) => n !== 4);
    earlier.forEach((n) => setStage(n, 'working', null));
    setStatus('statusEarlier');
    const results = await Promise.allSettled(earlier.map(async (n) => {
      try {
        setStage(n, 'done', await runStage(n, signal));
      } catch (err) {
        if (err.name !== 'AbortError') console.error(err);
        setStage(n, 'failed', null);
        throw err;
      }
    }));
    const failed = results.find((r) => r.status === 'rejected');
    if (failed && failed.reason?.name !== 'AbortError') {
      const kind = failed.reason?.kind;
      setStatus(kind === 'auth' || kind === 'quota' ? 'statusFailed' : 'statusSomeFailed', errorText(failed.reason), 'warn');
    } else {
      setStatus('statusDone', null, 'ok');
    }
  } finally {
    state.busy = false;
    renderPlates();
    if (state.work.urls[3]) {
      await saveWork({ ...state.work });
      renderWorks();
    }
  }
}

function ensureKey() {
  if (DEMO || keyFor(state.provider)) return true;
  $('#key-alert').hidden = false;
  $('#settings').showModal();
  $('#api-key').focus();
  return false;
}

$('#composer').addEventListener('submit', (e) => {
  e.preventDefault();
  if (state.busy) return;
  const subject = $('#prompt').value.trim();
  if (state.mode === 'text' && !subject) { setStatus('needPrompt', null, 'warn'); $('#prompt').focus(); return; }
  if (state.mode === 'image' && !state.ref) { setStatus('needImage', null, 'warn'); return; }
  if (!ensureKey()) return;
  state.work = {
    id: crypto.randomUUID(),
    created: Date.now(),
    subject: state.mode === 'text' ? subject : '',
    note: state.mode === 'image' ? $('#ref-note').value.trim() : '',
    material: document.querySelector('input[name="material"]:checked').value,
    ref: state.mode === 'image' ? state.ref : null,
    engine: ENGINES[engineId()].name,
    urls: [null, null, null, null],
  };
  document.querySelector('.studio').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  generate([4, 1, 2, 3]);
});

function retry(n) {
  if (state.busy || !state.work || !ensureKey()) return;
  generate(n === 4 || !state.work.urls[3] ? [4, 1, 2, 3] : [n]);
}

// ---------- recent works ----------

async function renderWorks() {
  const works = await listWorks();
  const s = t();
  $('#works').hidden = !works.length;
  $('#works-list').replaceChildren(...works.map((w) => {
    const li = document.createElement('li');
    li.className = 'work';
    if (w.id === state.work?.id) li.setAttribute('aria-current', 'true');
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'work-open';
    open.title = s.openWork;
    const img = document.createElement('img');
    img.src = w.urls[3];
    img.alt = '';
    img.loading = 'lazy';
    const cap = document.createElement('span');
    cap.textContent = w.subject || w.note || s.fromImage;
    open.append(img, cap);
    open.addEventListener('click', () => loadWork(w));
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'work-del';
    del.setAttribute('aria-label', s.deleteWork);
    del.title = s.deleteWork;
    del.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17"/></svg>';
    del.addEventListener('click', async () => { await deleteWork(w.id); renderWorks(); });
    li.append(open, del);
    return li;
  }));
}

function loadWork(w) {
  if (state.busy) return;
  state.work = { ...w, urls: [...w.urls] };
  state.status = w.urls.map((u) => (u ? 'done' : 'failed'));
  if (w.subject) { setMode('text'); $('#prompt').value = w.subject; }
  if (w.ref) { state.ref = w.ref; $('#ref-img').src = w.ref; $('#drop-empty').hidden = true; $('#drop-preview').hidden = false; $('#ref-note').value = w.note ?? ''; setMode('image'); }
  const mat = document.querySelector(`input[name="material"][value="${w.material}"]`);
  if (mat) mat.checked = true;
  setStatus(null);
  renderPlates();
  renderWorks();
  document.querySelector('.studio').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ---------- lightbox ----------

const lb = { index: 0, timer: null };
const doneIndexes = () => state.status.flatMap((s, i) => (s === 'done' ? [i] : []));

function showLightbox(i) {
  const s = t();
  lb.index = i;
  const url = state.work?.urls[i];
  const img = $('#lb-img');
  img.classList.remove('in');
  void img.offsetWidth;
  if (url) { img.src = url; img.alt = s.stages[i].title; }
  img.classList.add('in');
  $('#lightbox').style.setProperty('--pig', `var(--p${i + 1})`);
  $('#lb-step').textContent = s.step(i + 1);
  $('#lb-title').textContent = `${ROMAN[i]}. ${s.stages[i].title}`;
  $('#lb-desc').textContent = s.stages[i].desc;
  const dl = $('#lb-download');
  dl.href = url ?? '#';
  dl.download = `modelage-${i + 1}.${url?.startsWith('data:image/png') ? 'png' : 'jpg'}`;
  const done = doneIndexes();
  $('#lb-prev').disabled = !done.some((d) => d < i);
  $('#lb-next').disabled = !done.some((d) => d > i);
  $('#lb-dots').replaceChildren(...[0, 1, 2, 3].map((d) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.style.setProperty('--pig', `var(--p${d + 1})`);
    b.setAttribute('aria-label', `${ROMAN[d]}. ${s.stages[d].title}`);
    b.setAttribute('aria-current', String(d === i));
    b.disabled = !done.includes(d);
    b.addEventListener('click', () => { stopPlay(); showLightbox(d); });
    return b;
  }));
}

function openLightbox(i) {
  if (state.status[i] !== 'done') return;
  showLightbox(i);
  $('#lightbox').showModal();
}
function step(dir) {
  const done = doneIndexes();
  const next = dir > 0 ? done.find((d) => d > lb.index) : done.findLast((d) => d < lb.index);
  if (next !== undefined) showLightbox(next);
}
function stopPlay() {
  clearInterval(lb.timer);
  lb.timer = null;
  $('#lightbox').classList.remove('playing');
}
function play() {
  const done = doneIndexes();
  if (done.length < 2) return;
  if (!$('#lightbox').open) $('#lightbox').showModal();
  stopPlay();
  $('#lightbox').classList.add('playing');
  let k = 0;
  showLightbox(done[0]);
  lb.timer = setInterval(() => {
    k += 1;
    if (k >= done.length) { stopPlay(); return; }
    showLightbox(done[k]);
  }, 1700);
}

$('#lb-prev').addEventListener('click', () => { stopPlay(); step(-1); });
$('#lb-next').addEventListener('click', () => { stopPlay(); step(1); });
$('#lb-play').addEventListener('click', play);
$('#play').addEventListener('click', play);
$('#lightbox').addEventListener('close', stopPlay);
$('#lightbox').addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft') { stopPlay(); step(-1); }
  if (e.key === 'ArrowRight') { stopPlay(); step(1); }
});
{
  let x0 = null;
  const fig = document.querySelector('.lb-figure');
  fig.addEventListener('pointerdown', (e) => { x0 = e.clientX; });
  fig.addEventListener('pointerup', (e) => {
    if (x0 === null) return;
    const dx = e.clientX - x0;
    x0 = null;
    if (Math.abs(dx) > 40) { stopPlay(); step(dx < 0 ? 1 : -1); }
  });
}

// ---------- PDF ----------

function loadJsPdf() {
  if (window.jspdf) return Promise.resolve(window.jspdf.jsPDF);
  return new Promise((resolve, reject) => {
    const sc = document.createElement('script');
    sc.src = './vendor/jspdf.umd.min.js';
    sc.onload = () => resolve(window.jspdf.jsPDF);
    sc.onerror = reject;
    document.head.append(sc);
  });
}

const PIGMENTS = [[196, 98, 63], [205, 152, 48], [86, 148, 126], [70, 98, 170]];

$('#pdf').addEventListener('click', async () => {
  const jsPDF = await loadJsPdf();
  const s = t();
  const w = state.work;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  const M = 16;
  doc.setFillColor(247, 241, 232);
  doc.rect(0, 0, W, doc.internal.pageSize.getHeight(), 'F');
  PIGMENTS.forEach((c, i) => { doc.setFillColor(...c); doc.rect(M + i * ((W - 2 * M) / 4), 12, (W - 2 * M) / 4, 1.4, 'F'); });
  doc.setFont('times', 'italic');
  doc.setFontSize(30);
  doc.setTextColor(42, 35, 32);
  doc.text('Modelage', W / 2, 30, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(110, 98, 90);
  const date = new Date(w.created).toLocaleDateString(state.lang === 'fr' ? 'fr-FR' : 'en-GB', { year: 'numeric', month: 'long', day: 'numeric' });
  doc.text(`${s.pdfSubtitle} · ${date}`, W / 2, 37, { align: 'center' });
  let y = 45;
  const subject = w.subject || w.note;
  if (subject) {
    doc.setFont('times', 'italic');
    doc.setFontSize(12);
    doc.setTextColor(70, 60, 55);
    const lines = doc.splitTextToSize(state.lang === 'fr' ? `« ${subject} »` : `“${subject}”`, W - 2 * M);
    doc.text(lines.slice(0, 3), W / 2, y, { align: 'center' });
    y += lines.slice(0, 3).length * 5.2 + 3;
  }
  const gap = 8;
  const size = (W - 2 * M - gap) / 2;
  const rowH = size + 22;
  for (let i = 0; i < 4; i++) {
    const x = M + (i % 2) * (size + gap);
    const top = y + Math.floor(i / 2) * (rowH + 4);
    doc.setFillColor(255, 253, 249);
    doc.setDrawColor(226, 217, 204);
    doc.roundedRect(x, top, size, rowH, 2, 2, 'FD');
    const url = w.urls[i];
    if (url) {
      try { doc.addImage(url, url.startsWith('data:image/png') ? 'PNG' : 'JPEG', x + 3, top + 3, size - 6, size - 6, undefined, 'FAST'); } catch (err) { console.error(err); }
    } else {
      doc.setFontSize(9);
      doc.setTextColor(150);
      doc.text(s.pdfMissing, x + size / 2, top + size / 2, { align: 'center' });
    }
    doc.setFillColor(...PIGMENTS[i]);
    doc.rect(x + 3, top + size, 10, 1.2, 'F');
    doc.setFont('times', 'italic');
    doc.setFontSize(13);
    doc.setTextColor(...PIGMENTS[i]);
    doc.text(ROMAN[i], x + 3, top + size + 8);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(42, 35, 32);
    doc.text(s.stages[i].title, x + 13, top + size + 8);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(110, 98, 90);
    doc.text(doc.splitTextToSize(s.stages[i].desc, size - 16), x + 13, top + size + 13);
  }
  doc.setFontSize(8);
  doc.setTextColor(150, 140, 130);
  doc.text(`mco.dev/modelage · ${w.engine ?? ''}`, W / 2, doc.internal.pageSize.getHeight() - 8, { align: 'center' });
  doc.save(`${s.pdfFile}-${new Date(w.created).toISOString().slice(0, 10)}.pdf`);
});

// ---------- settings ----------

function renderProvider() {
  const s = t();
  for (const input of document.querySelectorAll('#provider input')) input.checked = input.value === state.provider;
  $('#provider-help').textContent = s.providerHelp[state.provider];
  $('#key-label').textContent = s.keyLabel[state.provider];
  $('#api-key').value = keyFor(state.provider);
  $('#api-key').placeholder = state.provider === 'openai' ? 'sk-…' : 'AIza…';
  $('#key-link').textContent = `${s.keyLink[state.provider]} ↗`;
  $('#key-link').href = ENGINES[state.provider].keyUrl;
  $('#show-key').textContent = $('#api-key').type === 'password' ? s.show : s.hide;
  $('#engine-note').textContent = s.engineNote(ENGINES[engineId()].name);
}
for (const input of document.querySelectorAll('#provider input')) {
  input.addEventListener('change', () => { state.provider = input.value; ls.set('provider', state.provider); renderProvider(); });
}
$('#api-key').addEventListener('input', (e) => ls.set(`key-${state.provider}`, e.target.value.trim()));
$('#show-key').addEventListener('click', () => {
  const k = $('#api-key');
  k.type = k.type === 'password' ? 'text' : 'password';
  renderProvider();
});
for (const input of document.querySelectorAll('#quality input')) {
  input.checked = input.value === state.quality;
  input.addEventListener('change', () => { state.quality = input.value; ls.set('quality', state.quality); });
}
$('#settings').addEventListener('close', () => { $('#key-alert').hidden = true; });

const schemeMeta = document.querySelector('meta[name="color-scheme"]');
for (const input of document.querySelectorAll('#scheme input')) {
  input.checked = input.value === schemeMeta.content;
  input.addEventListener('change', () => { schemeMeta.content = input.value; ls.set('scheme', input.value); });
}

// iPhone and iPad: Safari has no install API, so the Install button never appears there.
// Show how to install by hand instead (Share, then Add to Home Screen).
{
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (ios && !navigator.standalone && !matchMedia('(display-mode: standalone)').matches) {
    document.getElementById('install-tip').hidden = false;
    const field = document.getElementById('install-field');
    if (field) { field.hidden = false; document.getElementById('install').parentElement.hidden = true; }
  }
}

let installEvent = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; $('#install-field').hidden = false; });
$('#install').addEventListener('click', async () => {
  if (!installEvent) return;
  installEvent.prompt();
  await installEvent.userChoice;
  installEvent = null;
  $('#install-field').hidden = true;
});

// Polyfill-free fallback for browsers without Invoker Commands.
if (!('command' in HTMLButtonElement.prototype)) {
  for (const b of document.querySelectorAll('button[commandfor]')) {
    b.addEventListener('click', () => document.getElementById(b.getAttribute('commandfor'))?.showModal());
  }
}

applyLang();
