import { build } from 'esbuild';

await build({
  entryPoints: ['src/server/index.ts'],
  outfile: 'dist/server.mjs',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  sourcemap: Boolean(process.env.COVERAGE),
  define: { 'process.env.SHITHEAD_VERSION': JSON.stringify(process.env.SHITHEAD_VERSION ?? 'dev') },
  // Some bundled packages are CommonJS and call require at runtime.
  banner: {
    js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url); const __filename = import.meta.filename; const __dirname = import.meta.dirname;",
  },
});
