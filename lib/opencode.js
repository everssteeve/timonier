// Timonier — localisation et lancement d'OpenCode, le harness sous-jacent.

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

/** @returns {string|null} chemin du binaire OpenCode, ou `null` s'il est introuvable */
export function trouverOpencode(racine, env = process.env) {
  if (env.TIMONIER_OPENCODE_BIN) return existsSync(env.TIMONIER_OPENCODE_BIN) ? env.TIMONIER_OPENCODE_BIN : null;
  const local = join(racine, 'node_modules', '.bin', 'opencode');
  if (existsSync(local)) return local;
  const r = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['opencode'], { encoding: 'utf-8' });
  const chemin = (r.stdout || '').split('\n')[0].trim();
  return r.status === 0 && chemin ? chemin : null;
}

export function versionOpencode(bin) {
  const r = spawnSync(bin, ['--version'], { encoding: 'utf-8', timeout: 30000 });
  const m = /(\d+\.\d+\.\d+)/.exec(r.stdout || '');
  return m ? m[1] : null;
}

/** Configuration résolue par OpenCode pour ce projet, ou `null` si elle ne se charge pas. */
export function configResolue(bin, racine, env = process.env) {
  const r = spawnSync(bin, ["debug", "config"], { cwd: racine, env, encoding: "utf-8", timeout: 180000 });
  const sortie = r.stdout || '';
  const i = sortie.indexOf('{');
  if (r.status !== 0 || i < 0) return null;
  try { return JSON.parse(sortie.slice(i)); } catch { return null; }
}

/** Agents connus d'OpenCode dans ce projet. */
export function agents(bin, racine, env = process.env) {
  const r = spawnSync(bin, ['agent', 'list'], { cwd: racine, env, encoding: 'utf-8', timeout: 60000 });
  return [...(r.stdout || '').matchAll(/^([\w-]+) \((primary|subagent|all)\)/gm)].map((m) => ({ nom: m[1], mode: m[2] }));
}

/** Lance l'interface d'OpenCode sur le projet, en héritant du terminal. */
export function lancer(bin, racine, args = [], env = process.env) {
  const r = spawnSync(bin, args, { cwd: racine, env, stdio: 'inherit' });
  return r.status ?? 1;
}
