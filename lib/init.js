// Timonier — installation dans un projet.
//
// `timonier init` enchaîne, sans rien réimplémenter d'aiad-sdd :
//   1. `aiad-sdd init` si le projet n'a pas de `.aiad/` ;
//   2. `aiad-sdd emit-rules --runtime opencode` (agents, commandes, permissions, serveur MCP) ;
//   3. le plugin OpenCode `.opencode/plugins/timonier.js` (garde de Gate, journal) ;
//   4. `timonier.json` (réglages du garde) s'il n'existe pas ;
//   5. dans `opencode.jsonc` : l'agent par défaut et le serveur MCP épinglé sur la commande résolue.

import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { aiad, commandeAiad } from './aiad.js';
import { ecrire, lire } from './jsonc.js';

const ICI = dirname(fileURLToPath(import.meta.url));
export const GABARIT_PLUGIN = join(ICI, '..', 'templates', 'opencode-plugin.js');
export const AGENT_DEFAUT = 'aiad-pe';

/** Fichier de configuration OpenCode du projet (`.jsonc` prioritaire). */
export function fichierConfig(racine) {
  for (const nom of ['opencode.jsonc', 'opencode.json']) {
    if (existsSync(join(racine, nom))) return join(racine, nom);
  }
  return join(racine, 'opencode.jsonc');
}

/**
 * @param {string} racine
 * @param {{ env?: NodeJS.ProcessEnv, log?: (ligne: string) => void }} [options]
 * @returns {{ code: number, etapes: { nom: string, ok: boolean, detail: string }[] }}
 */
export function initialiser(racine, { env = process.env, log = () => {} } = {}) {
  const etapes = [];
  const noter = (nom, ok, detail = '') => { etapes.push({ nom, ok, detail }); log(`  ${ok ? '✓' : '✗'} ${nom}${detail ? ` : ${detail}` : ''}`); return ok; };

  if (!existsSync(join(racine, '.aiad'))) {
    const r = aiad(racine, ['init'], { env });
    if (!noter('Méthode AIAD installée (.aiad/)', r.code === 0, r.code === 0 ? '' : (r.stderr || r.stdout).trim().split('\n').pop())) return { code: 1, etapes };
  } else {
    noter('Méthode AIAD déjà présente (.aiad/)', true);
  }

  const emis = aiad(racine, ['emit-rules', '--runtime', 'opencode'], { env });
  if (!noter('Agents, commandes et permissions OpenCode générés', emis.code === 0, emis.code === 0 ? '' : (emis.stderr || emis.stdout).trim().split('\n').pop())) return { code: 1, etapes };

  const plugin = join(racine, '.opencode', 'plugins', 'timonier.js');
  mkdirSync(dirname(plugin), { recursive: true });
  copyFileSync(GABARIT_PLUGIN, plugin);
  noter('Plugin de garde installé', true, '.opencode/plugins/timonier.js');

  const commande = commandeAiad(racine, env);
  const reglages = join(racine, 'timonier.json');
  if (!existsSync(reglages)) {
    writeFileSync(reglages, `${JSON.stringify({ garde: 'bloquant', aiad: commande, hors_code: [] }, null, 2)}\n`);
    noter('Réglages créés', true, 'timonier.json (garde : bloquant)');
  } else {
    noter('Réglages conservés', true, 'timonier.json');
  }

  const chemin = fichierConfig(racine);
  const texte = existsSync(chemin) ? readFileSync(chemin, 'utf-8') : '{}';
  let config;
  try { config = lire(texte); } catch (e) {
    noter('Configuration OpenCode lisible', false, `${chemin} : ${e.message}`);
    return { code: 1, etapes };
  }
  config.default_agent = config.default_agent || AGENT_DEFAUT;
  config.mcp = config.mcp || {};
  // Même binaire que le garde : un projet sans dépendance locale passerait sinon par un `npx` non épinglé.
  config.mcp['aiad-sdd'] = { ...(config.mcp['aiad-sdd'] || {}), type: 'local', command: [...commande, 'mcp'], enabled: true };
  writeFileSync(chemin, ecrire(config, texte));
  noter('Agent par défaut et serveur MCP réglés', true, `${config.default_agent}, dans ${chemin.split('/').pop()}`);

  return { code: 0, etapes };
}
