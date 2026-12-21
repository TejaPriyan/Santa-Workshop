#!/usr/bin/env node
/**
 * Santa's Voxel Workshop — Zero-dependency CI & local verification script.
 * Runs cleanly with: node scripts/verify.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];
const warnings = [];
const checks = [];

const rel = (p) => path.relative(ROOT, p).replace(/\\/g, '/');
const existsNonEmpty = (p) => {
  try {
    const st = fs.statSync(p);
    return st.isFile() && st.size > 0;
  } catch {
    return false;
  }
};
const fail = (scope, msg) => errors.push(`[${scope}] ${msg}`);
const pass = (name, detail = '') => checks.push({ name, detail });

function stripComments(code) {
  let out = '';
  let i = 0;
  const n = code.length;
  while (i < n) {
    const ch = code[i];
    const nx = code[i + 1];
    // Line comment
    if (ch === '/' && nx === '/') {
      while (i < n && code[i] !== '\n') i++;
      continue;
    }
    // Block comment
    if (ch === '/' && nx === '*') {
      i += 2;
      while (i < n && !(code[i] === '*' && code[i + 1] === '/')) {
        if (code[i] === '\n') out += '\n';
        i++;
      }
      i += 2;
      continue;
    }
    // Strings & template literals (basic skip so quotes inside comments don't desync)
    if (ch === "'" || ch === '"' || ch === '`') {
      const q = ch;
      out += code[i++];
      while (i < n) {
        const c = code[i++];
        out += c;
        if (c === '\\' && i < n) {
          out += code[i++];
          continue;
        }
        if (c === q) break;
      }
      continue;
    }
    out += code[i++];
  }
  return out;
}

function stripCommentsAndStrings(code) {
  let out = '';
  let i = 0;
  const n = code.length;
  while (i < n) {
    const ch = code[i];
    const nx = code[i + 1];
    if (ch === '/' && nx === '/') {
      while (i < n && code[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && nx === '*') {
      i += 2;
      while (i < n && !(code[i] === '*' && code[i + 1] === '/')) {
        if (code[i] === '\n') out += '\n';
        i++;
      }
      i += 2;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      const q = ch;
      out += ' ';
      i++;
      while (i < n) {
        const c = code[i++];
        if (c === '\n') out += '\n';
        if (c === '\\' && i < n) {
          if (code[i] === '\n') out += '\n';
          i++;
          continue;
        }
        if (c === q) break;
      }
      out += ' ';
      continue;
    }
    out += code[i++];
  }
  return out;
}

/* ==================== 1. JS Syntax Check ==================== */
const jsDir = path.join(ROOT, 'js');
const jsFiles = fs.existsSync(jsDir)
  ? fs
      .readdirSync(jsDir)
      .filter((f) => f.endsWith('.js'))
      .sort()
      .map((f) => path.join(jsDir, f))
  : [];

if (jsFiles.length === 0) fail('syntax', 'No js/*.js files found');
const syntaxTargets = [...jsFiles];
const swPath = path.join(ROOT, 'sw.js');
if (fs.existsSync(swPath)) syntaxTargets.push(swPath);

let syntaxOk = 0;
for (const file of syntaxTargets) {
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
    syntaxOk++;
  } catch (err) {
    fail('syntax', `${rel(file)} failed node --check: ${err.stderr?.toString().trim() || err.message}`);
  }
}
pass('JS syntax (node --check)', `${syntaxOk}/${syntaxTargets.length} passed`);

/* ==================== 2. ES Module Exports & Imports ==================== */
const exportMap = new Map();

function parseDirectExports(src) {
  const code = stripComments(src);
  const names = new Set();
  const reExports = [];
  const starExports = [];

  for (const m of code.matchAll(/^\s*export\s+(?:default\s+)?(?:async\s+)?(?:function\*?|class|const|let|var)\s+([A-Za-z_$][\w$]*)/gm)) {
    names.add(m[1]);
  }
  if (/^\s*export\s+default\b/m.test(code)) {
    names.add('default');
  }
  // Destructured exports: export const { a, b: c } = ... or export const [x, y] = ...
  for (const m of code.matchAll(/^\s*export\s+(?:const|let|var)\s*\{([^}]+)\}\s*=/gm)) {
    for (const part of m[1].split(',')) {
      const cleaned = part.trim().split('=')[0].trim();
      if (!cleaned) continue;
      const pieces = cleaned.split(':');
      const local = (pieces[pieces.length - 1] || '').trim();
      if (/^[A-Za-z_$][\w$]*$/.test(local)) names.add(local);
    }
  }
  // Named export lists: export { a, b as c } [from './x.js']
  for (const m of code.matchAll(/^\s*export\s*\{([^}]+)\}(?:\s*from\s*['"]([^'"]+)['"])?/gm)) {
    const spec = m[1];
    const from = m[2];
    for (const part of spec.split(',')) {
      const token = part.trim();
      if (!token) continue;
      const asMatch = token.match(/^([A-Za-z_$][\w$]*)\s+as\s+([A-Za-z_$][\w$]*)$/);
      const localName = asMatch ? asMatch[1] : token;
      const exportedName = asMatch ? asMatch[2] : token;
      if (!/^[A-Za-z_$][\w$]*$/.test(exportedName)) continue;
      if (from) reExports.push({ localName, exportedName, from });
      else names.add(exportedName);
    }
  }
  // Star re-exports: export * from './x.js' or export * as ns from './x.js'
  for (const m of code.matchAll(/^\s*export\s*\*\s*(?:as\s+([A-Za-z_$][\w$]*)\s*)?from\s*['"]([^'"]+)['"]/gm)) {
    if (m[1]) names.add(m[1]);
    else starExports.push(m[2]);
  }
  return { names, reExports, starExports };
}

for (const file of jsFiles) {
  const src = fs.readFileSync(file, 'utf8');
  exportMap.set(file, parseDirectExports(src));
}

function getAllExports(file, seen = new Set()) {
  if (seen.has(file)) return new Set();
  seen.add(file);
  const info = exportMap.get(file);
  if (!info) return new Set();
  const out = new Set(info.names);
  for (const re of info.reExports) {
    out.add(re.exportedName);
  }
  for (const from of info.starExports) {
    if (!from.startsWith('.')) continue;
    const target = path.resolve(path.dirname(file), from);
    for (const n of getAllExports(target, seen)) {
      if (n !== 'default') out.add(n);
    }
  }
  return out;
}

let importCount = 0;
let missingThreeImports = 0;

for (const file of jsFiles) {
  const raw = fs.readFileSync(file, 'utf8');
  const code = stripComments(raw);
  const bare = stripCommentsAndStrings(raw);
  const dir = path.dirname(file);

  // Check THREE. references import 'three'
  const usesThree = /\bTHREE\./.test(bare);
  const importsThree = /\bimport\s+(?:[^;'"]*\s+from\s+)?['"]three['"]/.test(code);
  if (usesThree && !importsThree) {
    missingThreeImports++;
    fail('three-import', `${rel(file)} references THREE.* without importing 'three'`);
  }

  // Static imports: import ... from './...'
  for (const m of code.matchAll(/\bimport\s+([^;'"]+)\s+from\s*['"](\.[^'"]+)['"]/g)) {
    const clause = m[1].trim();
    const spec = m[2];
    const target = path.resolve(dir, spec);
    importCount++;
    if (!fs.existsSync(target)) {
      fail('imports', `${rel(file)} imports missing file ${spec}`);
      continue;
    }
    const targetExports = getAllExports(target);
    const braced = clause.match(/\{([\s\S]*?)\}/);
    if (braced) {
      for (const part of braced[1].split(',')) {
        const token = part.trim();
        if (!token) continue;
        const asMatch = token.match(/^([A-Za-z_$][\w$]*)\s+as\s+[A-Za-z_$][\w$]*$/);
        const imported = asMatch ? asMatch[1] : token;
        if (!targetExports.has(imported)) {
          fail('exports', `${rel(file)} imports '${imported}' from ${spec}, but it is not exported`);
        }
      }
    }
    // Default import (outside braces and not namespace import)
    const withoutBraces = clause.replace(/\{[\s\S]*?\}/, '').replace(/,$/, '').trim();
    if (withoutBraces && !withoutBraces.startsWith('*')) {
      if (!targetExports.has('default')) {
        fail('exports', `${rel(file)} default-imports '${withoutBraces}' from ${spec}, which has no default export`);
      }
    }
  }

  // Re-export paths: export ... from './...'
  for (const m of code.matchAll(/\bexport\s+(?:\*|\{[\s\S]*?\})\s*(?:as\s+[A-Za-z_$][\w$]*\s*)?from\s*['"](\.[^'"]+)['"]/g)) {
    const spec = m[1];
    const target = path.resolve(dir, spec);
    importCount++;
    if (!fs.existsSync(target)) {
      fail('imports', `${rel(file)} re-exports from missing file ${spec}`);
    }
  }

  // Side-effect imports: import './...'
  for (const m of code.matchAll(/\bimport\s+['"](\.[^'"]+)['"]/g)) {
    const spec = m[1];
    const target = path.resolve(dir, spec);
    importCount++;
    if (!fs.existsSync(target)) {
      fail('imports', `${rel(file)} side-effect imports missing file ${spec}`);
    }
  }
}
pass('ES module imports/exports', `${importCount} relative links verified, ${missingThreeImports} missing 'three' imports`);

/* ==================== 3. JSON Validation ==================== */
for (const jsonName of ['package.json', 'manifest.json', 'vercel.json']) {
  const full = path.join(ROOT, jsonName);
  if (!existsNonEmpty(full)) {
    fail('json', `Missing or empty required JSON file: ${jsonName}`);
    continue;
  }
  try {
    JSON.parse(fs.readFileSync(full, 'utf8'));
  } catch (err) {
    fail('json', `${jsonName} is invalid JSON: ${err.message}`);
  }
}
pass('JSON syntax', 'package.json, manifest.json, vercel.json');

/* ==================== 4. XML Validation (sitemap.xml) ==================== */
const sitemapPath = path.join(ROOT, 'sitemap.xml');
if (!existsNonEmpty(sitemapPath)) {
  fail('sitemap', 'Missing or empty sitemap.xml');
} else {
  const xml = fs.readFileSync(sitemapPath, 'utf8').trim();
  if (!xml.startsWith('<?xml')) {
    fail('sitemap', 'sitemap.xml must start with an <?xml ...?> declaration');
  }
  // Check for unescaped ampersands
  const badAmp = xml.match(/&(?!amp;|lt;|gt;|quot;|apos;|#\d+;|#x[0-9a-fA-F]+;)/g);
  if (badAmp) fail('sitemap', `sitemap.xml contains ${badAmp.length} unescaped '&' character(s)`);

  // Strip XML declaration and comments, check tag nesting stack
  const stripped = xml.replace(/<\?xml[\s\S]*?\?>/g, '').replace(/<!--[\s\S]*?-->/g, '');
  const stack = [];
  let tagErrors = 0;
  for (const m of stripped.matchAll(/<(\/?)([A-Za-z_][\w:.-]*)(?:\s[^<>]*?)?(\/?)>/g)) {
    const [, closing, tag, selfClose] = m;
    if (selfClose === '/') continue;
    if (closing) {
      const top = stack.pop();
      if (top !== tag) {
        fail('sitemap', `Malformed XML tag nesting: expected </${top || 'none'}>, got </${tag}>`);
        tagErrors++;
        break;
      }
    } else {
      stack.push(tag);
    }
  }
  if (!tagErrors && stack.length > 0) {
    fail('sitemap', `Unclosed XML tag(s): ${stack.join(', ')}`);
  }
  const locs = [...stripped.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)].map((m) => m[1]);
  if (locs.length === 0) {
    fail('sitemap', 'sitemap.xml contains zero <loc> entries');
  }
  for (const u of locs) {
    try {
      const parsed = new URL(u);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        fail('sitemap', `Invalid <loc> URL protocol: ${u}`);
      }
    } catch {
      fail('sitemap', `Invalid <loc> URL: ${u}`);
    }
  }
  pass('sitemap.xml', `${locs.length} <loc> URL(s) validated`);
}

/* ==================== 5. Required SEO/GEO/AEO & GitHub Files ==================== */
const requiredFiles = [
  'index.html',
  'about.html',
  'robots.txt',
  'sitemap.xml',
  'llms.txt',
  'llms-full.txt',
  'humans.txt',
  '.well-known/security.txt',
  'LICENSE',
  'README.md',
  'CONTRIBUTING.md',
  'CODE_OF_CONDUCT.md',
  'SECURITY.md',
  'CHANGELOG.md',
  '.gitignore',
  '.editorconfig',
  '.gitattributes',
  '.github/workflows/ci.yml',
  '.github/CODEOWNERS',
  '.github/dependabot.yml',
  '.github/PULL_REQUEST_TEMPLATE.md',
];

let missingFiles = 0;
for (const f of requiredFiles) {
  if (!existsNonEmpty(path.join(ROOT, f))) {
    missingFiles++;
    fail('files', `Missing or empty required file: ${f}`);
  }
}
pass('Required files', `${requiredFiles.length - missingFiles}/${requiredFiles.length} present & non-empty`);

/* ==================== 6. index.html SEO / OG / Twitter / JSON-LD / Cleanliness ==================== */
const indexPath = path.join(ROOT, 'index.html');
if (existsNonEmpty(indexPath)) {
  const html = fs.readFileSync(indexPath, 'utf8');
  const requireRe = (re, label) => {
    if (!re.test(html)) fail('index.html', `Missing ${label}`);
  };
  requireRe(/<link[^>]+rel=["']canonical["'][^>]+href=["']https?:\/\/[^"']+["']/i, 'canonical <link>');
  requireRe(/<meta[^>]+name=["']description["'][^>]+content=["'][^"']+["']/i, 'meta description');
  requireRe(/<meta[^>]+property=["']og:title["'][^>]+content=["'][^"']+["']/i, 'og:title');
  requireRe(/<meta[^>]+property=["']og:description["'][^>]+content=["'][^"']+["']/i, 'og:description');
  requireRe(/<meta[^>]+property=["']og:image["'][^>]+content=["'][^"']+["']/i, 'og:image');
  requireRe(/<meta[^>]+property=["']og:(?:url|type)["'][^>]+content=["'][^"']+["']/i, 'og:url/og:type');
  requireRe(/<meta[^>]+name=["']twitter:card["'][^>]+content=["'][^"']+["']/i, 'twitter:card');
  requireRe(/<meta[^>]+name=["']twitter:title["'][^>]+content=["'][^"']+["']/i, 'twitter:title');
  requireRe(/<meta[^>]+name=["']twitter:description["'][^>]+content=["'][^"']+["']/i, 'twitter:description');
  requireRe(/<meta[^>]+name=["']twitter:image["'][^>]+content=["'][^"']+["']/i, 'twitter:image');

  if (/@tailwindcss|cdn\.tailwindcss\.com/i.test(html)) {
    fail('index.html', 'Forbidden Tailwind CDN reference detected');
  }
  if (/cursor\s*:\s*none/i.test(html)) {
    fail('index.html', 'Forbidden cursor:none rule detected');
  }

  // JSON-LD @graph check
  const ldBlocks = [...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  if (ldBlocks.length === 0) {
    fail('index.html', 'Missing <script type="application/ld+json"> structured data');
  } else {
    let hasFaq = false;
    let hasApp = false;
    let hasGraph = false;
    for (const [idx, m] of ldBlocks.entries()) {
      try {
        const data = JSON.parse(m[1]);
        const nodes = Array.isArray(data['@graph']) ? (hasGraph = true, data['@graph']) : [data];
        for (const node of nodes) {
          const types = Array.isArray(node?.['@type']) ? node['@type'] : [node?.['@type']];
          if (types.includes('FAQPage')) hasFaq = true;
          if (types.includes('WebApplication') || types.includes('SoftwareApplication')) hasApp = true;
        }
      } catch (err) {
        fail('index.html', `JSON-LD block #${idx + 1} invalid JSON: ${err.message}`);
      }
    }
    if (!hasGraph) fail('index.html', 'JSON-LD is missing @graph array');
    if (!hasFaq) fail('index.html', 'JSON-LD @graph is missing FAQPage');
    if (!hasApp) fail('index.html', 'JSON-LD @graph is missing WebApplication/SoftwareApplication');
  }
  pass('index.html SEO/JSON-LD', 'Checked meta, OG, Twitter, JSON-LD @graph, no Tailwind/cursor:none');
}

// Check CSS files for cursor:none or Tailwind leftovers
const cssDir = path.join(ROOT, 'css');
if (fs.existsSync(cssDir)) {
  for (const f of fs.readdirSync(cssDir).filter((x) => x.endsWith('.css'))) {
    const css = fs.readFileSync(path.join(cssDir, f), 'utf8');
    if (/cursor\s*:\s*none/i.test(css)) fail('css', `css/${f} contains forbidden cursor:none`);
    if (/@tailwindcss|cdn\.tailwindcss\.com/i.test(css)) fail('css', `css/${f} references Tailwind CDN`);
  }
}

/* ==================== 7. sw.js Precache Local Files ==================== */
if (existsNonEmpty(swPath)) {
  const swSrc = fs.readFileSync(swPath, 'utf8');
  const swCode = stripComments(swSrc);
  const arrMatch =
    swCode.match(/const\s+(?:CORE_ASSETS|PRECACHE_ASSETS|STATIC_ASSETS|PRECACHE|ASSETS)\s*=\s*\[([\s\S]*?)\]/) ||
    swCode.match(/addAll\s*\(\s*\[([\s\S]*?)\]\s*\)/);
  if (!arrMatch) {
    warnings.push('[sw.js] Could not locate precache asset array literal');
  } else {
    const entries = [...arrMatch[1].matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1]);
    let missingSw = 0;
    for (const entry of entries) {
      if (/^https?:\/\//i.test(entry) || entry === './' || entry === '/') continue;
      const clean = entry.replace(/^\.\//, '').replace(/^\//, '').split(/[?#]/)[0];
      if (!clean) continue;
      const target = path.join(ROOT, clean);
      if (!fs.existsSync(target)) {
        missingSw++;
        fail('sw.js', `Precache entry does not exist locally: ${entry}`);
      }
    }
    pass('sw.js precache', `${entries.length} entry(s) checked, ${missingSw} missing`);
  }
}

/* ==================== Summary ==================== */
console.log("=== Santa's Voxel Workshop — Verification Summary ===");
for (const c of checks) {
  console.log(`  PASS  ${c.name}${c.detail ? ` — ${c.detail}` : ''}`);
}
for (const w of warnings) {
  console.warn(`  WARN  ${w}`);
}
if (errors.length > 0) {
  console.error(`\nFAIL (${errors.length} error${errors.length === 1 ? '' : 's'}):`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log('\nALL VERIFICATION CHECKS PASSED.');
