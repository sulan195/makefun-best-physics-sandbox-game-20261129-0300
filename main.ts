// Tumbleforge — Physics Sandbox: a make.fun best-physics-sandbox-game-20261129-0300 entry.
// (Node 22, standard library only.) The game lives in this directory's game/ folder: plain
// static files a desktop browser loads offline (game/index.html plus its ES modules and the
// vendored three.js build under game/vendor/, no network request at all). This program hands
// the entry in: it copies game/ and screenshots/ from beside this file to /output and writes
// /output/dossier.json — the summary the judge reads — with the vendored make.fun library.
//
// Serve it locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The caps the sealed gate enforces on this competition (RULES.txt "The gate"): game/ holds at
// most 993 files/directories and 48 MiB, index.html at most 1 MiB, every path at most 1000 bytes,
// 3-4 screenshots at most 256 KiB each, dossier.json at most 1.5 MiB and built from at most
// 160 KiB of source text. buildDossier refuses anything over them; we fail loudly here instead
// of shipping an entry the gate would refuse.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function fail(message: string): never {
  console.error(`main.ts: ${message}`);
  process.exit(1);
}

// Walk a directory tree and count entries + bytes, so a local run reports the same caps the
// gate would refuse before buildDossier stops at its first refusal.
function walkTree(dir: string, rel = ''): { entries: number; bytes: number; files: string[] } {
  let entries = 0;
  let bytes = 0;
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = rel === '' ? entry.name : `${rel}/${entry.name}`;
    entries += 1;
    const full = join(dir, entry.name);
    const stat = lstatSync(full);
    if (stat.isSymbolicLink()) fail(`game/${path} is a symbolic link (game/ holds plain files only)`);
    if (stat.isDirectory()) {
      const sub = walkTree(full, path);
      entries += sub.entries;
      bytes += sub.bytes;
      files.push(...sub.files);
    } else if (stat.isFile()) {
      bytes += stat.size;
      files.push(path);
    } else {
      fail(`game/${path} is not a plain file or directory`);
    }
  }
  return { entries, bytes, files };
}

const gameDir = join(here, 'game');
if (!existsSync(join(gameDir, 'index.html'))) fail('game/index.html is missing');
const tree = walkTree(gameDir);
if (tree.entries > 993) fail(`game/ has ${tree.entries} files and directories (max 993)`);
if (tree.bytes > 50331648) fail(`game/ comes to ${tree.bytes} bytes (max 48 MiB)`);
for (const file of tree.files) {
  if (Buffer.byteLength(file) > 1000) fail(`game/${file} is a path over 1000 bytes`);
}

mkdirSync(out, { recursive: true });
cpSync(gameDir, join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  fail(`no dossier.json written: buildDossier refuses this entry: ${err.message}`);
}

console.log(`main.ts: wrote ${out}/game (${tree.entries} entries), screenshots, dossier.json`);
