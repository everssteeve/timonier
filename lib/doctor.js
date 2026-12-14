// Timonier — diagnostic : ce qui est branché, vérifié sur les outils réels.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { versionAiad } from './aiad.js';
import { AGENT_DEFAUT, GABARIT_PLUGIN } from './init.js';
import { agents, configResolue, trouverOpencode, versionOpencode } from './opencode.js';

const ATTENDUS = ['aiad-pe', 'aiad-relecteur', 'aiad-verificateur'];

/** @returns {{ code: number, controles: { nom: string, etat: 'ok'|'ko'|'inconnu', detail: string }[] }} */
export function diagnostiquer(racine, { env = process.env } = {}) {
  const controles = [];
  const noter = (nom, etat, detail = '') => controles.push({ nom, etat, detail });

  const majeure = Number(process.versions.node.split('.')[0]);
  noter('Node.js ≥ 22', majeure >= 22 ? 'ok' : 'ko', process.versions.node);

  const aiad = versionAiad(racine, { env });
  noter('aiad-sdd ≥ 2.0', aiad && Number(aiad.split('.')[0]) >= 2 ? 'ok' : 'ko', aiad || 'ne répond pas');
  noter('Projet AIAD (.aiad/)', existsSync(join(racine, '.aiad')) ? 'ok' : 'ko', existsSync(join(racine, '.aiad')) ? '' : 'lancer `timonier init`');

  const plugin = join(racine, '.opencode', 'plugins', 'timonier.js');
  if (!existsSync(plugin)) noter('Plugin de garde', 'ko', 'absent : lancer `timonier init`');
  else noter('Plugin de garde', readFileSync(plugin, 'utf-8') === readFileSync(GABARIT_PLUGIN, 'utf-8') ? 'ok' : 'ko', readFileSync(plugin, 'utf-8') === readFileSync(GABARIT_PLUGIN, 'utf-8') ? 'à jour' : 'différent du gabarit : relancer `timonier init`');

  let garde = null;
  try { garde = JSON.parse(readFileSync(join(racine, 'timonier.json'), 'utf-8')).garde; } catch { /* absent */ }
  noter('Garde de Gate', garde === 'bloquant' ? 'ok' : 'ko', garde ? `mode ${garde}` : 'timonier.json absent ou illisible');

  const bin = trouverOpencode(racine, env);
  if (!bin) {
    noter('OpenCode installé', 'ko', 'introuvable : `npm install -g opencode-ai`');
    noter('Configuration chargée par OpenCode', 'inconnu', 'non vérifiable sans OpenCode');
  } else {
    noter('OpenCode installé', 'ok', versionOpencode(bin) || bin);
    const config = configResolue(bin, racine, env);
    if (!config) {
      noter('Configuration chargée par OpenCode', 'ko', '`opencode debug config` échoue');
    } else {
      noter('Configuration chargée par OpenCode', 'ok', '');
      noter('Serveur MCP aiad-sdd déclaré', config.mcp?.['aiad-sdd']?.enabled !== false && config.mcp?.['aiad-sdd'] ? 'ok' : 'ko', (config.mcp?.['aiad-sdd']?.command || []).join(' '));
      noter('Agent par défaut', config.default_agent === AGENT_DEFAUT ? 'ok' : 'ko', config.default_agent || 'non réglé');
      const vus = agents(bin, racine, env).map((a) => a.nom);
      const manquants = ATTENDUS.filter((a) => !vus.includes(a));
      noter('Agents AIAD vus par OpenCode', manquants.length ? 'ko' : 'ok', manquants.length ? `manquants : ${manquants.join(', ')}` : ATTENDUS.join(', '));
    }
  }
  return { code: controles.some((c) => c.etat === 'ko') ? 1 : controles.some((c) => c.etat === 'inconnu') ? 2 : 0, controles };
}
