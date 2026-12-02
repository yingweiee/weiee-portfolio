/* ══ wei-ee ying — index (v2) ═══════════════════════════════════════════
   A keyboard-first index of the work. The list is the site; the pictures
   are summoned from it and put away again.

   The shape of this file: the data, then the index (render, move, filter),
   then the viewer (open, step, close), then one key handler that routes
   to whichever of those is in front. There is no framework and no build —
   it is a module, like the rest of this repo's scripts, and it runs from
   the filesystem as happily as from a server.
   ═══════════════════════════════════════════════════════════════════════ */

/* Where the pictures live. v2 sits beside v1 in the same repo and shares
   its assets rather than duplicating twenty-seven files; if this is ever
   deployed as a root of its own, this is the one line that changes. */
const BASE = '../assets/works';

/* The work. Carried over from v1's PROJECT_SET — the copy and the links are
   the part that took the effort — but reshaped for an index: `kind` is what
   the eyebrow said, `accent` is the work's own brand colour, and the frames
   are named rather than counted so a set with mixed formats needs no special
   case. `hidden` shelves a work without deleting it, exactly as v1 does: the
   counter reads one fewer and nothing else has to know. */
const WORKS = [
  {
    slug: 'voiceflow', accent: '#9deaff', kind: 'site, brand',
    title: 'Voiceflow', shots: 6,
    body: 'Voiceflow is the AI agent platform for customer experience '
        + 'automation. Build, launch, and scale chat and voice AI agents for '
        + 'customer support and CX.',
    href: 'https://www.voiceflow.com',
  },
  {
    slug: 'reducto', accent: '#edbdff', kind: 'site, brand',
    title: 'Reducto', shots: 5,
    body: 'Reducto is the agentic document platform for leading AI teams — a '
        + 'comprehensive toolkit for document tasks, built for enterprise '
        + 'performance at scale.',
    href: 'https://www.reducto.ai',
  },
  {
    slug: 'colosseum', accent: '#cdcef9', kind: 'site, brand',
    title: 'Colosseum', shots: 6,
    body: 'Colosseum hosts and organises the world’s largest online '
        + 'hackathons, where elite crypto founders launch startups on Solana '
        + 'and beyond.',
    href: 'https://www.colosseum.com',
  },
  {
    /* Its export drops the hyphen, so the folder and the file stem differ. */
    slug: 'david-ai', stem: 'davidai', accent: '#ffbea5', kind: 'site',
    title: 'David AI', shots: 5,
    body: 'David AI is an audio data research company — trusted by top AI labs '
        + 'to develop the proprietary audio datasets that power their models.',
    href: 'https://www.withdavid.ai/',
  },
  {
    slug: 'orchestra', accent: '#a7d5b8', kind: 'site', hidden: true,
    title: 'Orchestra Bio', shots: 5,
    body: 'Orchestra helps R&D organizations unify planning, automate '
        + 'operations, and reduce the risks that derail breakthrough science.',
    href: 'https://www.orchestra.bio',
  },
  {
    /* Video, and the set did not arrive in one format — so these are named
       outright rather than generated from a count. */
    slug: 'compositions', accent: '#dee90e', kind: 'motion study',
    title: 'Compositions',
    files: ['compositions-asset-01.mov',
            'compositions-asset-02.mp4',
            'compositions-asset-03.mp4'],
    body: 'An ongoing series of short motion studies: experimental loops '
        + 'learning how to create shaders that interact, move and behave in '
        + 'different mediums.',
    /* No href, and none coming — this one is not a client site to visit. */
  },
];

/* The frames of one work, as paths. A `shots` count generates the stills;
   `files` names them when the set is mixed. */
const framesOf = (w) =>
  (w.files ?? Array.from({ length: w.shots }, (_, i) =>
    `${w.stem ?? w.slug}-asset-${String(i + 1).padStart(2, '0')}.webp`))
    .map((f) => `${BASE}/${w.slug}/${f}`);

const isVideo = (src) => /\.(mp4|mov|webm)$/i.test(src);

const SHELF = WORKS.filter((w) => !w.hidden).map((w) => ({
  ...w, frames: framesOf(w),
}));

/* ── the page ───────────────────────────────────────────────────────── */

const $ = (sel) => document.querySelector(sel);
const list      = $('[data-list]');
const find      = $('[data-find]');
const findInput = $('[data-find-input]');
const findHits  = $('[data-find-hits]');
const empty     = $('[data-empty]');
const countEl   = $('[data-count]');
const say       = $('[data-say]');
const viewer    = $('[data-viewer]');
const vStage    = $('[data-viewer-stage]');
const vTitle    = $('[data-viewer-title]');
const vCount    = $('[data-viewer-count]');
const vVisit    = $('[data-viewer-visit]');
const help      = $('[data-help]');

/* `shown` is the filtered view of SHELF and is what every index key works
   on; `at` indexes into it, not into SHELF, so moving never lands on a row
   that is filtered out. */
let shown = SHELF.slice();
let at = 0;
let frame = 0;

const current = () => shown[at];
const announce = (s) => { say.textContent = s; };

/* ── render ─────────────────────────────────────────────────────────── */

function draw() {
  list.replaceChildren();
  shown.forEach((w, i) => {
    const row = document.createElement('li');
    row.className = 'row';
    row.id = `row-${w.slug}`;
    row.setAttribute('role', 'option');
    row.style.setProperty('--accent', w.accent);
    row.dataset.i = String(i);
    row.setAttribute('aria-selected', String(i === at));
    row.innerHTML =
      `<span class="row__n">${String(i + 1).padStart(2, '0')}</span>` +
      `<span class="row__title"></span>` +
      `<span class="row__kind"></span>` +
      `<span class="row__count">${w.frames.length} ${isVideo(w.frames[0]) ? 'clips' : 'frames'}</span>` +
      `<span class="row__dot" aria-hidden="true"></span>`;
    /* The two fields that are content go in as text, not as markup: they are
       data, and an apostrophe or an ampersand in a title should never be able
       to become an element. */
    row.querySelector('.row__title').textContent = w.title;
    row.querySelector('.row__kind').textContent = w.kind;
    list.append(row);

    if (i === at) list.append(detailFor(w));
  });

  list.setAttribute('aria-activedescendant', current() ? `row-${current().slug}` : '');
  empty.hidden = shown.length > 0;
  countEl.textContent = `${SHELF.length} works`;
  findHits.textContent = shown.length === SHELF.length
    ? '' : `${shown.length} of ${SHELF.length}`;
}

/* The open row's description and links. A separate element rather than a
   child of the row, because a grid row cannot hold a second line without
   the columns of every other row moving to let it. */
function detailFor(w) {
  const d = document.createElement('li');
  d.className = 'detail';
  d.setAttribute('role', 'presentation');
  d.style.setProperty('--accent', w.accent);

  const p = document.createElement('p');
  p.className = 'detail__body';
  p.textContent = w.body;

  const links = document.createElement('p');
  links.className = 'detail__links';

  const open = document.createElement('a');
  open.className = 'link';
  open.href = w.frames[0];
  open.dataset.accent = '';
  open.textContent = `open ${w.frames.length} ${isVideo(w.frames[0]) ? 'clips' : 'frames'} `;
  /* The key, in its own element so the phone can drop it — there is no ↵
     there, and a hint for a key you do not have is just a wrong label. */
  const ret = document.createElement('span');
  ret.className = 'ret';
  ret.textContent = '↵';
  open.append(ret);
  open.addEventListener('click', (e) => { e.preventDefault(); openViewer(); });
  links.append(open);

  if (w.href) {
    const visit = document.createElement('a');
    visit.className = 'link';
    visit.href = w.href;
    visit.target = '_blank';
    visit.rel = 'noopener noreferrer';
    /* The host, not the full URL: in a monospace column the protocol and the
       trailing slash are four words of noise on every line. */
    visit.textContent = `${new URL(w.href).host.replace(/^www\./, '')} ↗`;
    links.append(visit);
  }

  d.append(p, links);
  return d;
}

/* ── moving ─────────────────────────────────────────────────────────── */

function moveTo(i, { wrap = true } = {}) {
  if (!shown.length) return;
  at = wrap
    ? (i + shown.length) % shown.length
    : Math.min(shown.length - 1, Math.max(0, i));
  draw();
  const row = list.querySelector('[aria-selected="true"]');
  /* `nearest` rather than `center`: on an index this short the list rarely
     scrolls at all, and centring would jump the page for no reason. */
  row?.scrollIntoView({ block: 'nearest' });
  announce(`${current().title}, ${at + 1} of ${shown.length}`);
}

/* ── filter ─────────────────────────────────────────────────────────── */

function applyFilter(q) {
  const needle = q.trim().toLowerCase();
  const keep = (w) =>
    !needle ||
    w.title.toLowerCase().includes(needle) ||
    w.kind.toLowerCase().includes(needle) ||
    w.slug.includes(needle);
  /* Hold the selection across a filter where it survives the cut, so typing
     and then deleting leaves you where you were rather than at the top. */
  const held = current();
  shown = SHELF.filter(keep);
  const again = shown.indexOf(held);
  at = again >= 0 ? again : 0;
  draw();
}

function openFind() {
  find.hidden = false;
  findInput.focus();
  findInput.select();
}

function closeFind({ clear = true } = {}) {
  if (clear) { findInput.value = ''; applyFilter(''); }
  find.hidden = true;
  list.focus();
}

findInput.addEventListener('input', () => applyFilter(findInput.value));
find.addEventListener('submit', (e) => { e.preventDefault(); closeFind({ clear: false }); });

/* ── viewer ─────────────────────────────────────────────────────────── */

function openViewer(n = 0) {
  const w = current();
  if (!w) return;
  frame = n;
  viewer.hidden = false;
  viewer.style.setProperty('--accent', w.accent);
  vTitle.textContent = w.title;
  vVisit.hidden = !w.href;
  paintFrame();
  viewer.focus?.();
  announce(`${w.title}, frame 1 of ${w.frames.length}`);
}

function paintFrame() {
  const w = current();
  const src = w.frames[frame];
  vCount.textContent =
    `${String(frame + 1).padStart(2, '0')} / ${String(w.frames.length).padStart(2, '0')}`;

  const media = isVideo(src)
    ? Object.assign(document.createElement('video'), {
        src, autoplay: true, loop: true, muted: true, playsInline: true,
      })
    : Object.assign(document.createElement('img'), {
        src, alt: `${w.title} — frame ${frame + 1} of ${w.frames.length}`,
        decoding: 'async',
      });

  /* The step zones go back in over the picture each time, so a click lands
     on them rather than on the <img> whichever frame is up. */
  const zone = (dir) => {
    const b = document.createElement('button');
    b.className = 'viewer__step';
    b.type = 'button';
    b.dataset.step = dir;
    b.setAttribute('aria-label', dir === 'prev' ? 'Previous frame' : 'Next frame');
    b.addEventListener('click', () => step(dir === 'prev' ? -1 : 1));
    return b;
  };

  vStage.replaceChildren(media, zone('next'), zone('prev'));

  /* The next one, quietly, so stepping through a set is instant after the
     first. Only ever one ahead — a set is six pictures, not a gallery. */
  const next = w.frames[(frame + 1) % w.frames.length];
  if (!isVideo(next)) new Image().src = next;
}

function step(d) {
  const n = current().frames.length;
  frame = (frame + d + n) % n;
  paintFrame();
  announce(`frame ${frame + 1} of ${n}`);
}

function closeViewer() {
  viewer.hidden = true;
  /* Stop the video actually playing — hiding it does not. */
  vStage.replaceChildren();
  list.focus();
  announce(`${current()?.title ?? ''}, index`);
}

/* ── keys ───────────────────────────────────────────────────────────── */
/* One handler, routed by what is in front: help, then viewer, then filter,
   then the index. Keeping it in one place is what makes it possible to say
   for certain that `esc` always goes back exactly one step. */

addEventListener('keydown', (e) => {
  const k = e.key;
  const typing = document.activeElement === findInput;

  if (!help.hidden) {
    if (k === 'Escape' || k === '?' || k === 'Enter') { help.hidden = true; list.focus(); e.preventDefault(); }
    return;
  }

  if (!viewer.hidden) {
    if (k === 'Escape')                      { closeViewer(); e.preventDefault(); }
    else if (k === 'ArrowRight' || k === 'j' || k === ' ') { step(1); e.preventDefault(); }
    else if (k === 'ArrowLeft'  || k === 'k') { step(-1); e.preventDefault(); }
    else if (k === 'o' && current()?.href)   { window.open(current().href, '_blank', 'noopener'); }
    return;
  }

  if (typing) {
    if (k === 'Escape')      { closeFind(); e.preventDefault(); }
    else if (k === 'ArrowDown') { moveTo(at + 1); e.preventDefault(); }
    else if (k === 'ArrowUp')   { moveTo(at - 1); e.preventDefault(); }
    else if (k === 'Enter' && shown.length) { closeFind({ clear: false }); openViewer(); e.preventDefault(); }
    return;
  }

  /* A modifier means the key belongs to the browser, not to us. */
  if (e.metaKey || e.ctrlKey || e.altKey) return;

  if (k === 'ArrowDown' || k === 'j')      { moveTo(at + 1); e.preventDefault(); }
  else if (k === 'ArrowUp' || k === 'k')   { moveTo(at - 1); e.preventDefault(); }
  else if (k === 'Home')                   { moveTo(0, { wrap: false }); e.preventDefault(); }
  else if (k === 'End')                    { moveTo(shown.length - 1, { wrap: false }); e.preventDefault(); }
  else if (k === 'Enter')                  { openViewer(); e.preventDefault(); }
  else if (k === '/')                      { openFind(); e.preventDefault(); }
  else if (k === '?')                      { help.hidden = false; e.preventDefault(); }
  else if (k === 'o' && current()?.href)   { window.open(current().href, '_blank', 'noopener'); }
  else if (k === 'Escape' && findInput.value) { closeFind(); }
  else if (/^[1-9]$/.test(k) && Number(k) <= shown.length) {
    moveTo(Number(k) - 1, { wrap: false });
    e.preventDefault();
  }
});

/* ── pointer ────────────────────────────────────────────────────────── */
/* The mouse does what the keyboard does, one step at a time: a click selects,
   a click on the selected row opens it. That rule is worth the small surprise
   of needing two clicks — it means a click never fetches a picture you did
   not ask for, which is the premise of the whole index. */

list.addEventListener('click', (e) => {
  const row = e.target.closest('.row');
  if (!row) return;
  const i = Number(row.dataset.i);
  if (i === at) openViewer(); else moveTo(i);
});

help.addEventListener('click', () => { help.hidden = true; list.focus(); });

/* ── go ─────────────────────────────────────────────────────────────── */

draw();
list.focus();
