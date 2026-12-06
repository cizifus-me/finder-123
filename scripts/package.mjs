// scripts/package.mjs — 크롬 웹스토어 업로드용 zip 생성 (dist/123-finder-<version>.zip)
// 확장 실행에 필요한 폴더만 포함하고 개발용 파일(tests, scripts, docs, package.json 등)은 제외한다.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));

// 확장에 들어가는 폴더
const DIRS = ['background', 'content', 'shared', 'pages', 'icons', 'assets', 'lang'];
const INCLUDE_EXT = new Set(['.js', '.html', '.css', '.json', '.png']);

const walk = (dir) => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
  const rel = `${dir}/${e.name}`;
  if (e.isDirectory()) return walk(rel);
  return INCLUDE_EXT.has(path.extname(e.name)) ? [rel] : [];
});
const all = ['manifest.json', ...DIRS.flatMap(walk)].sort();

// manifest/HTML/서비스워커가 참조하는 파일이 빠지지 않았는지 확인
const referenced = new Set([manifest.background.service_worker, manifest.action.default_popup,
  ...manifest.content_scripts.flatMap((c) => c.js), ...Object.values(manifest.action.default_icon),
  ...Object.values(manifest.icons || {})]);
for (const f of all.filter((f) => f.endsWith('.html'))) {
  const html = fs.readFileSync(path.join(ROOT, f), 'utf8');
  for (const m of html.matchAll(/(?:src|href)="(?!https?:|#|mailto:)([^"#?]+)"/g)) {
    referenced.add(path.posix.normalize(path.posix.join(path.posix.dirname(f), m[1])));
  }
}
const sw = fs.readFileSync(path.join(ROOT, manifest.background.service_worker), 'utf8');
for (const m of sw.matchAll(/'\/([\w/-]+\.js)'/g)) referenced.add(m[1]);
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
