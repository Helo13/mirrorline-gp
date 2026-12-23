import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { buildDossier } from './vendor/makefun-game.ts';

const rootDir = resolve(import.meta.dirname ?? process.cwd());
const outDir = resolve(process.env.MAKEFUN_OUTPUT_DIR || '/output');

const gameSrc = join(rootDir, 'game');
const shotsSrc = join(rootDir, 'screenshots');
const gameDst = join(outDir, 'game');
const shotsDst = join(outDir, 'screenshots');

mkdirSync(outDir, { recursive: true });

if (existsSync(gameSrc)) {
  cpSync(gameSrc, gameDst, { recursive: true, force: true });
} else {
  throw new Error(`Missing game directory at ${gameSrc}`);
}

if (existsSync(shotsSrc)) {
  cpSync(shotsSrc, shotsDst, { recursive: true, force: true });
} else {
  mkdirSync(shotsDst, { recursive: true });
}

const dossier = buildDossier(outDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
});

writeFileSync(join(outDir, 'dossier.json'), dossier);
console.log(`MIRRORLINE GP exported to ${outDir} (dossier.json: ${dossier.byteLength} bytes)`);
