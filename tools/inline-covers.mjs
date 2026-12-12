// Carry orbs.html's five covers inside it, so the file works opened straight
// from the filesystem.
//
// orbs.html is hand-written and still being tuned, so the pictures do not go
// where they would be read: they are appended as one block at the end, between
// markers, and the page picks them up through window.ORB_COVERS. Re-running
// this replaces that block rather than adding another. The paths stay in the
// page as the fallback, so dropping the block only costs the file:// case.
//
//   node tools/inline-covers.mjs
//
// With --env it ALSO inlines Fleet's environment maps, which is what the
// beads are screened from, and writes to orbs-env.html instead of over the
// page. That separation is the point: orbs.html is tracked and served, and
// those pictures are not ours to serve. The page falls back to the work
// covers whenever window.ORB_ENV is absent, so the tracked file is correct
// on its own and the --env build is only ever for looking at locally.
//
//   node tools/inline-covers.mjs --env
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PAGE = 'orbs.html';
const WITH_ENV = process.argv.includes('--env');
// Never over the tracked page when it would be carrying Fleet's pictures.
const OUT = WITH_ENV ? 'orbs-env.html' : PAGE;
const BEGIN = '<!-- covers:begin -->', END = '<!-- covers:end -->';
const MIME = { '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
               '.png': 'image/png' };

let html = await readFile(join(ROOT, PAGE), 'utf8');

// The lists the page itself declares, so the two cannot drift apart.
const listOf = (name) => {
  const block = html.match(new RegExp('const ' + name + ' = \\[([\\s\\S]*?)\\];'));
  if (!block) throw new Error('no ' + name + ' in ' + PAGE);
  return [...block[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
};

const encode = async (paths) => {
  const out = [];
  for (const p of paths) {
    const rel = p.replace(/^\//, '');
    const buf = await readFile(join(ROOT, rel));
    const type = MIME[extname(rel).toLowerCase()];
    if (!type) throw new Error('no mime for ' + rel);
    out.push(`data:${type};base64,${buf.toString('base64')}`);
  }
  return out;
};

const uris = await encode(listOf('IMG_PATHS'));
const envs = WITH_ENV ? await encode(listOf('ENV_PATHS')) : null;

const made = `${BEGIN}
<script>window.ORB_COVERS=${JSON.stringify(uris)};` +
  (envs ? `window.ORB_ENV=${JSON.stringify(envs)};` : '') +
  `</scr` + `ipt>
${END}`;

const had = html.indexOf(BEGIN);
if (had >= 0) {
  html = html.slice(0, had) + made + html.slice(html.indexOf(END) + END.length);
} else {
  // Before the page's own script, which reads it on the way past.
  const at = html.indexOf('<script>');
  if (at < 0) throw new Error('no script tag to sit in front of');
  html = html.slice(0, at) + made + '\n' + html.slice(at);
}

await writeFile(join(ROOT, OUT), html);
console.log(`${OUT}  ${(Buffer.byteLength(html) / 1024).toFixed(0)} KB` +
            `  (${uris.length} covers` +
            (envs ? `, ${envs.length} env — NOT ours, do not deploy` : '') +
            ` inlined)`);
