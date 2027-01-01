// Runs one kind of test and writes down which lines of src it reached:
//   node scripts/coverage.mjs unit       ->  coverage/unit/lcov.info
//   node scripts/coverage.mjs browsers   ->  coverage/browsers/lcov.info
import { spawnSync } from 'node:child_process';
import { existsSync, globSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, transform } from 'esbuild';
import { addScript, reachedLines } from './reached.mjs';

const kind = process.argv[2];
if (kind !== 'unit' && kind !== 'browsers') {
  throw new Error('Say which tests to measure: unit or browsers.');
}

const directory = resolve('coverage', kind);
const processes = join(directory, 'processes');
const pages = join(directory, 'pages');
rmSync(directory, { recursive: true, force: true });

function run(command, ...args) {
  const { status } = spawnSync(command, args, {
    stdio: 'inherit',
    env: { ...process.env, COVERAGE: directory, NODE_V8_COVERAGE: processes },
  });
  if (status !== 0) process.exit(status ?? 1);
}

if (kind === 'unit') {
  // tsx squeezes a file into one line, and then the report misses lines that were reached. This
  // build keeps the lines apart.
  const built = join(directory, 'tests');
  await build({
    entryPoints: globSync('src/**/*.test.ts'),
    outdir: built,
    bundle: true,
    packages: 'external',
    platform: 'node',
    format: 'esm',
    sourcemap: true,
  });
  run('node', '--test', '--test-timeout=60000', `${built}/**/*.test.js`);
} else {
  run('npm', 'run', 'test:e2e', '--', '--project=chromium');
}

/** The file in this repo behind a name in a source map, or null for code that is not measured. */
function pathOf(source, base) {
  const path = relative(
    '',
    source.startsWith('file:') ? fileURLToPath(source) : resolve(base, source),
  );
  return isMeasured(path) ? path : null;
}
const isMeasured = (path) => /^src\/.*\.tsx?$/.test(path) && !/\/tests\/|\.d\.ts$/.test(path);
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));

/** Which places of src each build ran. Two builds of one file cannot share: their maps differ. */
const builds = new Map();
function addBuild(script, functions) {
  if (!builds.has(script)) builds.set(script, new Map());
  addScript(builds.get(script), {
    functions,
    code: readFileSync(script, 'utf8'),
    map: read(`${script}.map`),
    pathOf: (source) => pathOf(source, dirname(script)),
  });
}

for (const recording of readdirSync(processes)) {
  for (const { url, functions } of read(join(processes, recording)).result) {
    const script = url.startsWith('file:') && relative('', fileURLToPath(url));
    // The rest are tools, and what a test itself imports. That is no use of the app.
    if (script && /^(dist|coverage)\//.test(script) && existsSync(`${script}.map`))
      addBuild(script, functions);
  }
}
if (kind === 'browsers') {
  for (const recording of readdirSync(pages)) {
    for (const { url, functions } of read(join(pages, recording))) {
      // Playwright's own scripts have no address.
      if (!url.startsWith('http')) continue;
      const script = join('dist/web', new URL(url).pathname);
      if (existsSync(`${script}.map`)) addBuild(script, functions);
    }
  }
}

// Every file with nothing run yet. What no test loads, or what a build leaves out because nothing
// uses it, would otherwise be missing from the report instead of missed.
const nothing = new Map();
for (const file of globSync('src/**/*.{ts,tsx}').filter(isMeasured)) {
  const { code, map } = await transform(readFileSync(file, 'utf8'), {
    loader: file.endsWith('x') ? 'tsx' : 'ts',
    jsx: 'automatic',
    sourcemap: true,
    sourcefile: resolve(file),
  });
  addScript(nothing, {
    functions: [],
    code,
    map: JSON.parse(map),
    pathOf: (name) => pathOf(name, ''),
  });
}

const records = [nothing, ...builds.values()].flatMap((places) =>
  [...places].map(([path, lines]) => {
    const reached = reachedLines(lines, readFileSync(path, 'utf8').split('\n'));
    const hits = [...reached].map(([number, isReached]) => `DA:${number},${isReached ? 1 : 0}`);
    return [`SF:${path}`, ...hits, 'end_of_record\n'].join('\n');
  }),
);
writeFileSync(join(directory, 'lcov.info'), records.join(''));
