// Prints the recordings that are missing as JSON, and deletes the ones nobody needs any more.
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { runnerImport } from 'vite';

const { module } = await runnerImport('./scripts/voice/lines.ts');
const wanted = new Set(module.allClips.map((clip) => clip.path));
for (const lang of ['zh', 'en']) {
  const folder = join('public/voice', lang);
  if (!existsSync(folder)) continue;
  for (const file of readdirSync(folder)) if (!wanted.has(`/voice/${lang}/${file}`)) rmSync(join(folder, file));
}
console.log(JSON.stringify(module.allClips.filter((clip) => !existsSync(join('public', clip.path)))));
