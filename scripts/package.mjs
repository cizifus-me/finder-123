// scripts/package.mjs — 크롬 웹스토어 업로드용 zip 생성 (dist/123-finder-<version>.zip)
// 확장 실행에 필요한 파일만 포함하고 개발용 파일(tests, scripts, package.json 등)은 제외한다.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));

const EXCLUDE = new Set(['package.json', 'package-lock.json', 'firestore.rules', 'list.json']);
const INCLUDE_EXT = new Set(['.js', '.html', '.css', '.json', '.png']);

const files = fs.readdirSync(ROOT)
  .filter((f) => fs.statSync(path.join(ROOT, f)).isFile())
  .filter((f) => INCLUDE_EXT.has(path.extname(f)) && !EXCLUDE.has(f));
const langFiles = fs.readdirSync(path.join(ROOT, 'lang')).filter((f) => f.endsWith('.json')).map((f) => `lang/${f}`);
const all = [...files, ...langFiles].sort();

// manifest/HTML이 참조하는 파일이 빠지지 않았는지 확인
const referenced = new Set(['manifest.json', manifest.background.service_worker, manifest.action.default_popup,
  ...manifest.content_scripts.flatMap((c) => c.js), ...Object.values(manifest.action.default_icon)]);
fs.readdirSync(ROOT).filter((f) => f.endsWith('.html')).forEach((f) => {
  const html = fs.readFileSync(path.join(ROOT, f), 'utf8');
  for (const m of html.matchAll(/(?:src|href)="(?!https?:|#|mailto:)([^"#?]+)"/g)) referenced.add(m[1].replace(/^\.\//, ''));
});
const sw = fs.readFileSync(path.join(ROOT, manifest.background.service_worker), 'utf8');
for (const m of sw.matchAll(/'([\w-]+\.js)'/g)) referenced.add(m[1]);
const missing = [...referenced].filter((f) => !all.includes(f));
if (missing.length) {
  console.error('참조되지만 패키지에 없는 파일:', missing.join(', '));
  process.exit(1);
}

const dist = path.join(ROOT, 'dist');
fs.mkdirSync(dist, { recursive: true });
const out = path.join(dist, `123-finder-${manifest.version}.zip`);
fs.rmSync(out, { force: true });
execFileSync('zip', ['-q', '-X', out, ...all], { cwd: ROOT, stdio: 'inherit' });
console.log(`${path.relative(ROOT, out)} (${all.length}개 파일, ${(fs.statSync(out).size / 1024).toFixed(1)}KB)`);
