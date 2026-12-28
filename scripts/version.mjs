// Usage: node scripts/version.mjs check | bump <patch|minor|major> | guard
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';

const GRADLE = 'android/app/build.gradle';
const PKG = 'package.json';
const NOTES_LOCALES = ['pl-PL', 'en-US'];
const NOTES_LIMIT = 500;
const CODE_RE = /^(\s*versionCode\s+)(\d+)(\s*)$/m;
const NAME_RE = /^(\s*versionName\s+")(\d+\.\d+\.\d+)(")/m;

const fail = (message) => {
  process.stderr.write(`version: ${message}\n`);
  process.exit(1);
};

const read = () => {
  if (!existsSync(GRADLE)) fail(`${GRADLE} not found; run "pnpm exec cap add android" first`);
  const gradle = readFileSync(GRADLE, 'utf8');
  const pkgText = readFileSync(PKG, 'utf8');
  const code = CODE_RE.exec(gradle);
  const name = NAME_RE.exec(gradle);
  if (!code || !name) fail(`versionCode or versionName "X.Y.Z" not found in ${GRADLE}`);
  const pkgVersion = JSON.parse(pkgText).version;
  if (name[2] !== pkgVersion) fail(`versionName ${name[2]} != package.json ${pkgVersion}`);
  return { gradle, pkgText, code: Number(code[2]), name: name[2] };
};

const nextVersion = (name, kind) => {
  const [major, minor, patch] = name.split('.').map(Number);
  const next = {
    major: `${major + 1}.0.0`,
    minor: `${major}.${minor + 1}.0`,
    patch: `${major}.${minor}.${patch + 1}`,
  }[kind];
  if (!next) fail('usage: bump <patch|minor|major>');
  return next;
};

const highestUploadedCode = () => {
  const tags = execFileSync('git', ['tag', '--list', 'build-*'], { encoding: 'utf8' });
  return Math.max(0, ...(tags.match(/\d+/g) ?? []).map(Number));
};

const notesProblem = (name) => {
  for (const locale of NOTES_LOCALES) {
    const path = `release-notes/${name}/whatsnew-${locale}`;
    const text = existsSync(path) ? readFileSync(path, 'utf8').trim() : '';
    if (!text) return `${path} is missing or empty`;
    if (text.length > NOTES_LIMIT)
      return `${path} has ${String(text.length)} characters, the limit is ${String(NOTES_LIMIT)}`;
  }
  return undefined;
};

const [command, kind] = process.argv.slice(2);
const current = read();

if (command === 'check') {
  process.stdout.write(`ok ${current.name} (${String(current.code)})\n`);
} else if (command === 'bump') {
  const name = nextVersion(current.name, kind);
  const code = current.code + 1;
  writeFileSync(
    GRADLE,
    current.gradle
      .replace(CODE_RE, (_m, pre, _v, post) => `${pre}${String(code)}${post}`)
      .replace(NAME_RE, (_m, pre, _v, post) => `${pre}${name}${post}`),
  );
  writeFileSync(
    PKG,
    current.pkgText.replace(/("version":\s*")[^"]+/, (_m, pre) => `${pre}${name}`),
  );
  process.stdout.write(`${current.name} (${String(current.code)}) -> ${name} (${String(code)})\n`);
} else if (command === 'guard') {
  const publish = process.env.PUBLISH === 'true';
  const uploaded = highestUploadedCode();
  if (current.code <= uploaded) {
    const message = `versionCode ${String(current.code)} already uploaded (build-${String(uploaded)}); run pnpm version:bump`;
    if (publish) fail(message);
    process.stdout.write(`warning: ${message}\n`);
  }
  const problem = notesProblem(current.name);
  if (problem) {
    if (publish) fail(problem);
    process.stdout.write(`warning: ${problem}\n`);
  }
  if (publish && process.env.GITHUB_REF !== 'refs/heads/main') fail('publish only from refs/heads/main');
  if (process.env.GITHUB_OUTPUT)
    appendFileSync(process.env.GITHUB_OUTPUT, `code=${String(current.code)}\nname=${current.name}\n`);
  process.stdout.write(`guard ok: ${current.name} (${String(current.code)}), ${publish ? 'publish' : 'dry run'}\n`);
} else {
  fail('usage: check | bump <patch|minor|major> | guard');
}
