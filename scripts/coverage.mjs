// Runs one kind of test and writes down which lines of src it reached:
//   node scripts/coverage.mjs unit       ->  coverage/unit/lcov.info
//   node scripts/coverage.mjs browsers   ->  coverage/browsers/lcov.info
import { spawnSync } from 'node:child_process';
import { globSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { build } from 'esbuild';
import { CoverageReport } from 'monocart-coverage-reports';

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

const report = new CoverageReport({
  outputDir: directory,
  clean: false,
  logging: 'error',
  reports: ['lcovonly', 'codecov'],
  entryFilter: ({ url }) => /\/coverage\/unit\/tests\/|\/dist\/server\.mjs|\/assets\//.test(url),
  sourceFilter: (path) =>
    /(^|\/)src\/.*\.tsx?$/.test(path) && !/\/tests\/|node_modules\//.test(path),
});
await report.addFromDir(processes);
if (kind === 'browsers') {
  const sourceMapOf = ({ url }) =>
    JSON.parse(readFileSync(join('dist/web', `${new URL(url).pathname}.map`), 'utf8'));
  for (const file of readdirSync(pages)) {
    const scripts = JSON.parse(readFileSync(join(pages, file), 'utf8'));
    await report.add(scripts.map((script) => ({ ...script, sourceMap: sourceMapOf(script) })));
  }
}
await report.generate();

// codecov.json has every line, but calls one reached when it shows a button that nobody pressed.
// lcov.info knows which functions never ran, so the line where one starts counts as missed.
// Branches are left out: they would mostly report fallbacks like `?? []`, which the compiler asks
// for and which never happen.
const lcov = join(directory, 'lcov.info');
const missed = new Set();
for (const record of readFileSync(lcov, 'utf8').split('end_of_record')) {
  const path = /^SF:(.*)$/m.exec(record)?.[1];
  // Both lists have the same order. The names repeat: every `(event) => …` is called "event".
  const calls = [...record.matchAll(/^FNDA:(\d+),/gm)].map(([, count]) => Number(count));
  for (const [index, [, number]] of [...record.matchAll(/^FN:(\d+),/gm)].entries()) {
    if (calls[index] === 0) missed.add(`${path}:${number}`);
  }
}
const { coverage } = JSON.parse(readFileSync(join(directory, 'codecov.json'), 'utf8'));
const records = Object.entries(coverage).map(([path, lines]) => [
  `SF:${path}`,
  ...Object.entries(lines).map(
    ([number, hits]) => `DA:${number},${hits === 0 || missed.has(`${path}:${number}`) ? 0 : 1}`,
  ),
  'end_of_record\n',
]);
writeFileSync(lcov, records.map((record) => record.join('\n')).join(''));
