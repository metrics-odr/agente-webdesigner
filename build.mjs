// Build mínimo: minifica HTML/CSS/JS, põe hash nos arquivos e escreve em dist/.
// As pastas /<cliente>/<pagina>/ são copiadas mantendo as URLs.
import { transform } from 'esbuild';
import { transform as cssTransform } from 'lightningcss';
import { minify as minifyHtml } from 'html-minifier-terser';
import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const DIST = path.join(ROOT, 'dist');
const SKIP_DIRS = new Set(['node_modules', 'dist', 'api']); // só na raiz
const SKIP_ROOT_FILES = new Set([
  'package.json', 'package-lock.json', 'build.mjs', 'vercel.json',
]);
const INLINE_CSS_MAX = 20 * 1024; // CSS pequeno vai inline (sem request bloqueante)
const CSS_TARGETS = { chrome: 90 << 16, firefox: 90 << 16, safari: 14 << 16 };

const hash = (buf) => createHash('sha256').update(buf).digest('hex').slice(0, 8);
const toPosix = (p) => p.split(path.sep).join('/');
const hashed = (rel, code) => rel.replace(/\.(css|js)$/, `.${hash(code)}.$1`);

async function* walk(dir) {
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (dir === ROOT && SKIP_DIRS.has(e.name)) continue;
      yield* walk(p);
    } else {
      if (dir === ROOT && (SKIP_ROOT_FILES.has(e.name) || e.name.endsWith('.md'))) continue;
      yield p;
    }
  }
}

async function write(rel, data) {
  const out = path.join(DIST, rel);
  await fs.mkdir(path.dirname(out), { recursive: true });
  await fs.writeFile(out, data);
}

await fs.rm(DIST, { recursive: true, force: true });

const assets = new Map(); // rel -> { kind, code, out }
const htmls = [];
const others = [];

for await (const f of walk(ROOT)) {
  const rel = toPosix(path.relative(ROOT, f));
  const ext = path.extname(f).toLowerCase();
  if (ext === '.css') {
    const { code } = cssTransform({
      filename: f, code: await fs.readFile(f), minify: true, targets: CSS_TARGETS,
    });
    const text = Buffer.from(code).toString('utf8');
    assets.set(rel, { kind: 'css', code: text, out: hashed(rel, text) });
  } else if (ext === '.js') {
    const { code } = await transform(await fs.readFile(f, 'utf8'), {
      minify: true, target: 'es2019', charset: 'utf8', legalComments: 'none',
    });
    assets.set(rel, { kind: 'js', code, out: hashed(rel, code) });
  } else if (ext === '.html') {
    htmls.push(rel);
  } else {
    others.push(rel);
  }
}

const used = new Set();
const inlined = new Set();
const htmlOut = [];

for (const rel of htmls) {
  let html = await fs.readFile(path.join(ROOT, rel), 'utf8');
  const dir = path.posix.dirname(rel);
  const resolve = (u) => {
    if (/^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(u) || u.startsWith('data:')) return null;
    const clean = u.split(/[?#]/)[0];
    return clean.startsWith('/') ? clean.slice(1) : path.posix.normalize(path.posix.join(dir, clean));
  };

  html = html.replace(/<link\s[^>]*rel=["']stylesheet["'][^>]*>/gi, (tag) => {
    const m = tag.match(/href=["']([^"']+)["']/i);
    const key = m && resolve(m[1]);
    const a = key && assets.get(key);
    if (!a || a.kind !== 'css') return tag;
    if (Buffer.byteLength(a.code) <= INLINE_CSS_MAX) {
      inlined.add(key);
      return `<style>${a.code}</style>`;
    }
    used.add(key);
    return tag.replace(m[1], '/' + a.out);
  });

  html = html.replace(/(<script\s[^>]*src=["'])([^"']+)(["'])/gi, (all, pre, u, post) => {
    const key = resolve(u);
    const a = key && assets.get(key);
    if (!a) return all;
    used.add(key);
    return pre + '/' + a.out + post;
  });

  htmlOut.push([rel, html]);
}

for (const [rel, a] of assets) {
  if (inlined.has(rel) && !used.has(rel)) continue;
  await write(a.out, a.code);
}

for (const [rel, html] of htmlOut) {
  const min = await minifyHtml(html, {
    collapseWhitespace: true,
    removeComments: true,
    removeRedundantAttributes: true,
    removeScriptTypeAttributes: true,
    removeStyleLinkTypeAttributes: true,
    minifyJS: true,
    minifyCSS: false, // CSS já minificado pelo lightningcss
  });
  await write(rel, min);
}

// TODO: otimizar imagens (jpg/png -> webp/avif com sharp) quando houver imagens.
for (const rel of others) {
  await fs.mkdir(path.dirname(path.join(DIST, rel)), { recursive: true });
  await fs.copyFile(path.join(ROOT, rel), path.join(DIST, rel));
}

console.log(`build ok: ${htmls.length} html, ${assets.size} css/js, ${others.length} outros -> dist/`);
