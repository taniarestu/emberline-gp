// EMBERLINE GP — entry program for make.fun best-racing-game-20261202-2000.
// Copies game/ and screenshots/ from this repository into the output directory
// and writes /output/dossier.json with buildDossier from vendor/makefun-game.ts.
// Node 22 standard library only; runs as `node main.ts` with no build step.
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildDossier } from './vendor/makefun-game.ts';

const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const root = new URL('.', import.meta.url).pathname;

function copyTree(src: string, dest: string): void {
  // Only the directory itself is created here; /output is the grader's mount
  // point and is never removed, only filled.
  mkdirSync(dest, { recursive: true });
  cpSync(src, dest, { recursive: true, dereference: false });
}

function main(): void {
  const gameSrc = join(root, 'game');
  const shotsSrc = join(root, 'screenshots');
  if (!existsSync(gameSrc)) throw new Error('game/: no such directory in this repository');
  if (!existsSync(shotsSrc)) throw new Error('screenshots/: no such directory in this repository');
  mkdirSync(outDir, { recursive: true });
  copyTree(gameSrc, join(outDir, 'game'));
  copyTree(shotsSrc, join(outDir, 'screenshots'));
  const dossier = buildDossier(outDir, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
  });
  writeFileSync(join(outDir, 'dossier.json'), dossier);
  console.log(`emberline-gp: wrote ${join(outDir, 'dossier.json')} (${dossier.length} bytes)`);
}

main();
