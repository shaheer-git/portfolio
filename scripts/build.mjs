/* Build the static site into dist/.
     node scripts/build.mjs                 production build
     node scripts/build.mjs --serve         production build + local server + rebuild on change
     node scripts/build.mjs --serve --dev   same, unminified with source maps

   What it does:
   - bundles src/js/main.js (with GSAP) and splits scene.js (with Three.js) into a lazy chunk,
     with content-hashed file names so they can be cached for a year;
   - minifies src/css/styles.css and inlines it into index.html (no render-blocking request);
   - copies src/assets;
   - writes _headers (cache rules for Netlify / Cloudflare Pages);
   - prints what the first visit downloads, gzipped. */
import * as esbuild from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, readdirSync, statSync, watch } from 'node:fs';
import { join, dirname, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'src');
const DIST = join(ROOT, 'dist');
const args = new Set(process.argv.slice(2));
const SERVE = args.has('--serve');
const DEV = args.has('--dev');

// When several rules match, the later one wins, so specific paths come after general ones.
const HEADERS = `/js/*
  Cache-Control: public, max-age=31536000, immutable
/assets/*
  Cache-Control: public, max-age=604800
/assets/fonts/*
  Cache-Control: public, max-age=31536000, immutable
/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
`;

const posix = (p) => p.split(sep).join('/');

async function build() {
  const started = Date.now();
  rmSync(DIST, { recursive: true, force: true });
  mkdirSync(DIST, { recursive: true });

  /* JavaScript */
  const result = await esbuild.build({
    entryPoints: [join(SRC, 'js', 'main.js')],
    absWorkingDir: ROOT,
    bundle: true,
    splitting: true,
    format: 'esm',
    target: ['es2020'],
    minify: !DEV,
    sourcemap: DEV ? 'inline' : false,
    legalComments: DEV ? 'inline' : 'linked',
    outdir: join(DIST, 'js'),
    entryNames: '[name]-[hash]',
    chunkNames: '[name]-[hash]',
    metafile: true,
    logLevel: 'warning',
  });
  const outputs = result.metafile.outputs;
  const mainOut = Object.keys(outputs).find((k) => outputs[k].entryPoint && posix(outputs[k].entryPoint).endsWith('src/js/main.js'));
  if (!mainOut) throw new Error('main.js output not found in the esbuild metafile');
  const mainSrc = posix(relative(DIST, join(ROOT, mainOut)));
  // Chunks main.js imports statically are preloaded so they download in parallel.
  const preloads = outputs[mainOut].imports
    .filter((i) => i.kind === 'import-statement')
    .map((i) => `<link rel="modulepreload" href="${posix(relative(DIST, join(ROOT, i.path)))}">`)
    .join('');

  /* CSS, inlined */
  const cssIn = readFileSync(join(SRC, 'css', 'styles.css'), 'utf8');
  const css = (await esbuild.transform(cssIn, { loader: 'css', minify: !DEV })).code
    .replace(/\.\.\/assets\//g, 'assets/') // paths become relative to index.html
    .trim();

  /* HTML */
  let html = readFileSync(join(SRC, 'index.html'), 'utf8');
  html = html.replace(/[ \t]*<!--[\s\S]*?-->\n?/g, '');
  html = html.replace('<link rel="stylesheet" href="css/styles.css">', () => `<style>${css}</style>`);
  html = html.replace('<script type="module" src="js/main.js"></script>', () => `${preloads}<script type="module" src="${mainSrc}"></script>`);
  if (!DEV) html = html.replace(/^[ \t]+/gm, '').replace(/\n{2,}/g, '\n');
  if (!html.includes(mainSrc) || !html.includes('<style>')) throw new Error('index.html placeholders not found — check the stylesheet and script tags');
  writeFileSync(join(DIST, 'index.html'), html);

  /* Assets + hosting files */
  cpSync(join(SRC, 'assets'), join(DIST, 'assets'), { recursive: true });
  writeFileSync(join(DIST, '_headers'), HEADERS);

  report(mainSrc, Date.now() - started);
}

function walk(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

function report(mainSrc, ms) {
  const kb = (n) => (n / 1024).toFixed(1).padStart(7) + ' KB';
  const rows = walk(DIST)
    .filter((f) => !f.endsWith('_headers') && !f.endsWith('.LEGAL.txt'))
    .map((f) => {
      const buf = readFileSync(f);
      const rel = posix(relative(DIST, f));
      const compressible = /\.(html|js|css|svg|json)$/.test(rel);
      return { rel, raw: buf.length, wire: compressible ? gzipSync(buf, { level: 9 }).length : buf.length };
    });
  const first = ['index.html', mainSrc, 'assets/fonts/archivo-latin.woff2', 'assets/portrait-720.webp'];
  console.log(`\nBuilt dist/ in ${ms} ms${DEV ? ' (dev)' : ''}\n`);
  console.log('  file'.padEnd(46) + 'size'.padStart(10) + 'over the wire'.padStart(16));
  for (const r of rows.sort((a, b) => a.rel.localeCompare(b.rel))) {
    const tag = first.includes(r.rel) ? '  first paint' : r.rel.includes('scene') ? '  after load' : '';
    console.log(('  ' + r.rel).padEnd(46) + kb(r.raw) + kb(r.wire).padStart(16) + tag);
  }
  const firstTotal = rows.filter((r) => first.includes(r.rel)).reduce((s, r) => s + r.wire, 0);
  const lazy = rows.filter((r) => r.rel.includes('scene')).reduce((s, r) => s + r.wire, 0);
  console.log(`\n  First paint (HTML+CSS, JS, font, portrait):${kb(firstTotal)}`);
  console.log(`  Loaded after the page is idle (Three.js): ${kb(lazy)}\n`);
}

await build();

if (SERVE) {
  const { serve } = await import('./serve.mjs');
  serve(DIST);
  let timer = null, busy = false;
  watch(SRC, { recursive: true }, () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      if (busy) return;
      busy = true;
      try { await build(); } catch (e) { console.error(e.message); }
      busy = false;
    }, 150);
  });
  console.log('  Watching src/ — save a file and refresh the browser.\n');
}
