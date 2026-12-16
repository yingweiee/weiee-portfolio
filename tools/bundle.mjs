// Fold the wake page into one file you can double-click.
//
// index.html loads four scripts, a stylesheet and five cover images. Opened
// from the filesystem the scripts and the stylesheet would still resolve —
// they are relative — but the covers would not: bubbles.js asks for them by
// absolute path, which under file:// points at the root of the disk. So they
// come in as data URIs and the whole page becomes one file.
//
// The dials panel is left out by default. It is a 416KB workshop tool
// fetched by absolute path, and its gate treats an empty hostname — which is
// what file:// has — as "local, show the panel". Bundled as-is it would ask
// the disk root for DialKit, fail, and fall back to the TEST covers, so the
// standalone file would show reference patterns instead of the work. The
// gate is stubbed to false instead: the standalone file is the piece as a
// visitor sees it.
//
// --dials builds the other kind of file: the workshop one. DialKit comes in
// with everything else, the gate is forced open rather than shut, and the
// fetch it guards is replaced by a direct call, since there is nothing left
// to fetch. The one line that must also go is the one tying the reference
// covers to the same gate — on the server that rule is what stops a deploy
// shipping test patterns, but here the panel is the whole point and the
// covers should still be the real ones. It costs about 400KB.
//
// Two pages are built this way. The working tree makes default.html; the
// snapshot of what the live site serves — see tools/live-snapshot/README.md —
// makes waves.html, the earlier wave field, which has no covers at all and so
// needs nothing inlined but its code.
//
//   node tools/bundle.mjs --title Default --dials
//       -> default.html, from the working tree, with the panel
//   node tools/bundle.mjs --root tools/live-snapshot --out waves.html
//                         --title Waves
//       -> waves.html, from the snapshot
//
// --title renames the page. Both of these are built from a source whose own
// title is "ASCII wake", and two tabs reading the same thing is no use when
// the whole point of having them as files is to open them side by side. So
// each takes the name of the file it is written to.
//
// --root is taken relative to the project root. The output always lands
// beside the project, whichever tree it was read from.
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join, extname, isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, fallback) => {
  const i = process.argv.indexOf('--' + name);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};
const rootArg = arg('root', HERE);
const ROOT = isAbsolute(rootArg) ? rootArg : resolve(HERE, rootArg);
const OUT  = arg('out', 'default.html');
const TITLE = arg('title', null);
const DIALS = process.argv.includes('--dials');
// --env carries Fleet's reference environment maps into the file as well, so
// the dots can be screened from them when there is no server to fetch them
// from. They are NOT ours: see wake/assets/env/README.md. A file built this
// way is local-only, which is why default.html is in .gitignore and
// .vercelignore — built without --env it falls back to the work covers and
// is safe to ship, built with it it must not leave this machine.
const ENV = process.argv.includes('--env');
// --solo builds the phone piece: the globe turning on its own with one
// project open at a time and a button under it. It is a different thing
// from the site rather than a setting of it, so it gets its own file and
// its own artifact, and the flag is the only way in -- wake/bubbles.js
// ships SOLO_ON false and the live site must never boot into this.
const SOLO = process.argv.includes('--solo');
const read = (p) => readFile(join(ROOT, p), 'utf8');

const MIME = { '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
               '.png': 'image/png', '.gif': 'image/gif', '.svg': 'image/svg+xml' };

async function dataURI(rel) {
  const buf = await readFile(join(ROOT, rel));
  const type = MIME[extname(rel).toLowerCase()];
  if (!type) throw new Error('no mime for ' + rel);
  return `data:${type};base64,${buf.toString('base64')}`;
}

// A literal </script> inside a string would close the tag that carries it.
const safe = (s) => s.replace(/<\/script>/gi, '<\\/script>');
// Every replacement here goes in through a FUNCTION, never a string. A string
// replacement is scanned for $&, $`, $' and $1..$9, and minified React is full
// of $ — $$typeof alone would come out as $typeof and take the bundle with it.
const put = (hay, needle, body) => hay.replace(needle, () => body);

let html = await read('index.html');

// Comments first, so a tag that is commented out is never treated as live.
const live = html.replace(/<!--[\s\S]*?-->/g, (m) => ' '.repeat(m.length));

// ---- stylesheet ----------------------------------------------------------
const cssTag = live.match(/<link\b[^>]*rel=["']stylesheet["'][^>]*>/i);
let inlined = { css: 0, js: 0, img: 0 };
if (cssTag) {
  const href = cssTag[0].match(/href=["']([^"']+)["']/i)[1];
  const css = await read(href);
  html = put(html, cssTag[0], `<style>\n${css}\n    </style>`);
  inlined.css++;
}

// ---- images in the page --------------------------------------------------
// The covers are found inside bubbles.js, by quoted path. Anything the HTML
// itself asks for was not being looked at, which is fine while the page is
// only a canvas and stops being fine the moment it has an <img> in it: the
// whole point of this file is that what it writes out is ONE file, and a
// page that still reaches for /wake/assets/... is not that.
for (const [, src] of [...live.matchAll(/<img\b[^>]*\bsrc=["']([^"']+)["']/gi)]) {
  if (/^(?:data:|https?:|\/\/)/i.test(src)) continue;
  html = put(html, `src="${src}"`, `src="${await dataURI(src.replace(/^\//, ''))}"`);
  inlined.img++;
}

// The favicon is a <link>, not an <img>, so the loop above walks past it and
// the one file goes out still asking the disk root for /favicon.svg -- a
// request that in an artifact or a file:// page cannot be answered. Same
// treatment, different attribute.
for (const [, href] of [...live.matchAll(
       /<link\b[^>]*\brel=["'][^"']*\bicon\b[^"']*["'][^>]*\bhref=["']([^"']+)["']/gi)]) {
  if (/^(?:data:|https?:|\/\/)/i.test(href)) continue;
  html = put(html, `href="${href}"`, `href="${await dataURI(href.replace(/^\//, ''))}"`);
  inlined.img++;
}

// ---- scripts -------------------------------------------------------------
// ---- the panel, when it is wanted ----------------------------------------
// It goes in ahead of the first script, so DialKit is defined by the time
// controls.js reaches for it.
let panelBlock = '';
if (DIALS) {
  const dkCss = await read('wake/vendor/dialkit/dialkit.css');
  const dkJs  = await read('wake/vendor/dialkit/dialkit.js');
  panelBlock = `<style>\n${dkCss}\n    </style>\n    ` +
               `<script>\n${safe(dkJs)}\n    </script>\n    `;
  inlined.panel = (dkCss.length + dkJs.length) / 1024;
}

const tags = [...live.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*><\/script>/gi)];
for (const [tag, src] of tags) {
  let js = await read(src);

  if (src.endsWith('bubbles.js') && ENV) {
    // These are built by concatenation, not written out, so the path match
    // below cannot see them. The list goes in and the loop reads from it.
    //
    // How many there are is read off the source rather than written here
    // as well: two copies of the same number drifting apart is a silent
    // failure, where one copy is just a number to change.
    const m = js.match(/const ENV_N = (\d+);/);
    if (!m) throw new Error('could not find ENV_N in bubbles.js');
    const uris = [];
    for (let i = 1; i <= Number(m[1]); i++)
      uris.push(await dataURI(`wake/assets/env/env-${i}.webp`));
    const before = js;
    js = put(js, m[0], `${m[0]}\n  const ENV_URIS = ${JSON.stringify(uris)};`);
    js = put(js, "im.src = '/wake/assets/env/env-' + i + '.webp';",
      'im.src = ENV_URIS[i - 1];');
    if (js === before) throw new Error('could not inline the env covers');
    inlined.env = uris.length;
  }

  if (src.endsWith('bubbles.js')) {
    // The covers, by absolute path, become the pictures themselves.
    // Both trees: the covers under /wake/assets, and the per-project shot
    // sets under /assets/works that the bubbles cut between on hover.
    const srcs = [...js.matchAll(/"(\/(?:wake\/)?assets\/[^"]+\.(?:webp|jpg|jpeg|png|svg))"/g)];
    for (const [quoted, path] of srcs) {
      js = put(js, quoted, JSON.stringify(await dataURI(path.slice(1))));
      inlined.img++;
    }

    // The one switch the phone piece turns on. SOLO_ON is false in the
    // source and must stay that way: the live site shares this file.
    if (SOLO) {
      const b4 = js;
      js = put(js, 'const SOLO_ON = false;',
        'const SOLO_ON = true;    // bundled with --solo: the phone piece');
      if (js === b4) throw new Error('could not turn solo on');
    }
  }

  if (src.endsWith('controls.js')) {
    // The gate, one way or the other; see the note at the top.
    const before = js;
    js = put(js, /function wanted\(\) \{[\s\S]*?\n  \}/, DIALS
      ? 'function wanted() {\n' +
        '    return true;    // bundled with --dials: the panel opens\n' +
        '  }'
      : 'function wanted() {\n' +
        '    return false;   // bundled standalone: no dials panel\n' +
        '  }');
    if (js === before) throw new Error('could not stub wanted()');

    if (DIALS) {
      // Nothing left to fetch — DialKit is already on the page above.
      const b2 = js;
      js = put(js, /function loadPanel\(start\) \{[\s\S]*?\n  \}/,
        'function loadPanel(start) {\n' +
        '    // Bundled with --dials: DialKit is already on the page, so all\n' +
        '    // that is left of this is the wait for the field to arrive.\n' +
        '    afterArrival(start);\n' +
        '  }');
      if (js === b2) throw new Error('could not stub loadPanel()');

      // Without this the open gate would drag the reference covers in too.
      const b3 = js;
      js = put(js, 'if (wanted()) glass.covers = "test";',
        '// covers stay at their default here; see tools/bundle.mjs --dials');
      if (js === b3) throw new Error('could not drop the test-covers line');
    }
  }

  html = put(html, tag, (inlined.js === 0 ? panelBlock : '') +
                        `<script>\n${safe(js)}\n    </script>`);
  inlined.js++;
}

if (TITLE) {
  const t = html.match(/<title>[\s\S]*?<\/title>/i);
  if (!t) throw new Error('no <title> to rename');
  html = put(html, t[0], `<title>${TITLE}</title>`);
}

// Always written beside the project, whatever tree it was read from.
await writeFile(join(HERE, OUT), html);
console.log(`${OUT}  ${(Buffer.byteLength(html) / 1024).toFixed(0)} KB` +
            `  (${inlined.js} scripts, ${inlined.css} stylesheet, ${inlined.img} covers` +
            (inlined.env ? `, ${inlined.env} env` : '') +
            (inlined.panel ? `, panel ${inlined.panel.toFixed(0)} KB` : '') + ')');

// The workshop build also lands at _ref/work.html, which is what the dev
// server serves at "/" -- so the page you keep open is always the last
// build, and never a file that has been cleaned up from under it.
if (ENV) {
  const { mkdirSync, copyFileSync } = await import('node:fs');
  mkdirSync('_ref', { recursive: true });
  copyFileSync(OUT, '_ref/work.html');
  console.log('  also _ref/work.html  (served at /)');
}
