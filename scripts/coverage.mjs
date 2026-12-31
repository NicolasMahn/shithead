// Runs one kind of test and writes down which lines of src it reached:
//   node scripts/coverage.mjs unit       ->  coverage/unit/lcov.info
//   node scripts/coverage.mjs browsers   ->  coverage/browsers/lcov.info
import { spawnSync } from 'node:child_process';
import { globSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
const lengths = (text) => text.split('\n').map((line) => line.length);
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));

const inProcesses = new Map();
for (const file of readdirSync(processes)) {
  const { result, 'source-map-cache': maps = {} } = read(join(processes, file));
  for (const { url, functions } of result) {
    const { data, lineLengths } = maps[url] ?? {};
    if (data)
      addScript(inProcesses, {
        functions,
        map: data,
        lineLengths,
        pathOf: (source) => pathOf(source, dirname(fileURLToPath(url))),
      });
  }
}
const inPages = new Map();
if (kind === 'browsers') {
  for (const file of readdirSync(pages)) {
    for (const { url, source, functions } of read(join(pages, file))) {
      const script = join('dist/web', new URL(url).pathname);
      addScript(inPages, {
        functions,
        map: read(`${script}.map`),
        lineLengths: lengths(source),
        pathOf: (name) => pathOf(name, dirname(script)),
      });
    }
  }
}
// Code that no test loads would otherwise be missing from the report instead of missed.
const untouched = new Map();
for (const file of globSync('src/**/*.{ts,tsx}').filter(isMeasured)) {
  if (inProcesses.has(file) || inPages.has(file)) continue;
  const { code, map } = await transform(readFileSync(file, 'utf8'), {
    loader: file.endsWith('x') ? 'tsx' : 'ts',
    jsx: 'automatic',
    sourcemap: true,
    sourcefile: resolve(file),
  });
  addScript(untouched, {
    functions: [],
    map: JSON.parse(map),
    lineLengths: lengths(code),
    pathOf: (name) => pathOf(name, ''),
  });
}

const records = [inProcesses, inPages, untouched].flatMap((places) =>
  [...places].map(([path, lines]) => {
    const reached = reachedLines(lines, readFileSync(path, 'utf8').split('\n'));
    const hits = [...reached].map(([number, isReached]) => `DA:${number},${isReached ? 1 : 0}`);
    return [`SF:${path}`, ...hits, 'end_of_record\n'].join('\n');
  }),
);
writeFileSync(join(directory, 'lcov.info'), records.join(''));
