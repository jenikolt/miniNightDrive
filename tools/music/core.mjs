// Музыкальный код проекта для node: собирает src/music в память и отдаёт его функции.
import esbuild from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
export const ROOT = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
export async function core() {
  const r = await esbuild.build({
    absWorkingDir: ROOT,
    stdin: { contents: `export * from './src/music/core';`, resolveDir: ROOT, loader: 'ts' },
    bundle: true,
    write: false,
    format: 'esm',
    target: 'es2022',
    logLevel: 'error',
  });
  return import('data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].text).toString('base64'));
}
/** Десять (или n) песен подряд, как их услышит игрок. */
export function album(m, n, seed = 1, tape = 'evening') {
  const out = [];
  let past = [];
  for (let i = 0; i < n; i++) {
    const t = m.compose(m.songSeed(seed, i), tape, past);
    past = m.remember(past, t);
    out.push(t);
  }
  return out;
}
