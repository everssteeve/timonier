// Timonier — appel du CLI `aiad-sdd`, seule source de vérité des règles.
//
// Timonier n'évalue aucune règle de la méthode : il demande un verdict au CLI
// et l'affiche. Ordre de résolution du binaire : variable TIMONIER_AIAD_BIN
// (tests, développement), dépendance locale du projet, puis `npx aiad-sdd@^2`.

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

/** @returns {string[]} commande (binaire + premiers arguments) qui lance aiad-sdd */
export function commandeAiad(racine, env = process.env) {
  if (env.TIMONIER_AIAD_BIN) return [process.execPath, env.TIMONIER_AIAD_BIN];
  const local = join(racine, 'node_modules', 'aiad-sdd', 'bin', 'aiad-sdd.js');
  if (existsSync(local)) return [process.execPath, local];
  return ['npx', '--yes', 'aiad-sdd@^2'];
}

/**
 * Lance `aiad-sdd <args>` dans `racine`.
 * @returns {{ code: number, stdout: string, stderr: string }}
 */
export function aiad(racine, args, { env = process.env, timeout = 120000 } = {}) {
  const [bin, ...debut] = commandeAiad(racine, env);
  const r = spawnSync(bin, [...debut, ...args], { cwd: racine, env, encoding: 'utf-8', timeout });
  return { code: r.status ?? 2, stdout: r.stdout || '', stderr: r.stderr || (r.error ? String(r.error.message) : '') };
}

/**
 * Lance une commande `--json` et rend l'objet lu, ou `null` si la sortie n'est pas du JSON.
 * Le code de sortie n'est pas une erreur : 1 = FAIL et 2 = JNSP sont des verdicts.
 */
export function aiadJson(racine, args, options) {
  const r = aiad(racine, [...args, '--json'], options);
  const debut = r.stdout.indexOf('{');
  if (debut < 0) return null;
  try { return JSON.parse(r.stdout.slice(debut)); } catch { return null; }
}

/** Version du CLI (ex. « 2.0.0 »), ou `null` s'il ne répond pas. */
export function versionAiad(racine, options) {
  const r = aiad(racine, ['--version'], options);
  const m = /(\d+\.\d+\.\d+(?:-[\w.]+)?)/.exec(r.stdout);
  return m ? m[1] : null;
}
