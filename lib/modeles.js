// Timonier — routage des modèles par rôle.
//
// Chaque rôle de la démarche est un agent OpenCode. Le modèle de chacun se règle
// dans `opencode.jsonc` (clé `agent.<nom>.model`, format `fournisseur/modèle`).
// Sans réglage, l'agent prend le modèle par défaut d'OpenCode.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fichierConfig } from './init.js';
import { ecrire, lire } from './jsonc.js';

export const ROLES = {
  pe: { agent: 'aiad-pe', role: 'Product Engineer : conduit le cycle, écrit le code sous Gate' },
  relecteur: { agent: 'aiad-relecteur', role: 'Relecteur : relit le changement, sans écrire' },
  verificateur: { agent: 'aiad-verificateur', role: 'Vérificateur : lance les contrôles, lit les preuves' },
};

function charger(racine) {
  const chemin = fichierConfig(racine);
  const texte = existsSync(chemin) ? readFileSync(chemin, 'utf-8') : '{}';
  return { chemin, texte, config: lire(texte) };
}

/** @returns {{ cle: string, agent: string, role: string, modele: string|null }[]} */
export function routage(racine) {
  const { config } = charger(racine);
  return Object.entries(ROLES).map(([cle, r]) => ({ cle, ...r, modele: config.agent?.[r.agent]?.model ?? null }));
}

/** Règle (ou retire, avec `modele` vide) le modèle d'un rôle. */
export function reglerModele(racine, cle, modele) {
  const role = ROLES[cle];
  if (!role) return { ok: false, motif: `Rôle inconnu : ${cle}. Rôles : ${Object.keys(ROLES).join(', ')}.` };
  if (modele && !/^[\w.-]+\/[\w.:@/-]+$/.test(modele)) return { ok: false, motif: `Modèle attendu au format fournisseur/modèle, reçu : ${modele}.` };
  const { chemin, texte, config } = charger(racine);
  config.agent = config.agent || {};
  const entree = { ...(config.agent[role.agent] || {}) };
  if (modele) entree.model = modele; else delete entree.model;
  if (Object.keys(entree).length) config.agent[role.agent] = entree; else delete config.agent[role.agent];
  if (!Object.keys(config.agent).length) delete config.agent;
  writeFileSync(chemin, ecrire(config, texte));
  return { ok: true, agent: role.agent, modele: modele || null };
}
