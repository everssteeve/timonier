// Timonier Équipe — configuration du serveur (`equipe.json`).
//
// Le serveur n'a aucun état qui fasse foi : la configuration dit où sont les
// dépôts, tout le reste se reconstruit à partir d'eux. Seuls les comptes et le
// journal commun vivent dans le dossier de données.

import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';

export const ROLES = {
  admin: 'Administre les comptes, en ligne de commande',
  pe: 'Product Engineer : envoie son journal, demande des exécutions',
  approbateur: 'Habilité à ouvrir des Gates et approuver des missions (dans les dépôts)',
  risque: 'Lecture seule : registre, dossiers de preuves, journal',
};

export class ConfigInvalide extends Error {}

/**
 * @param {string} chemin fichier `equipe.json`
 * @returns {{ fichier: string, depots: { id: string, chemin?: string, url?: string, branche?: string }[], donnees: string, politiques: { auteur_distinct: boolean }, executions: { actif: boolean, commande: string[], delai_min: number } }}
 */
export function chargerConfig(chemin) {
  const fichier = resolve(chemin);
  if (!existsSync(fichier)) throw new ConfigInvalide(`Configuration introuvable : ${fichier}. Lancez \`timonier equipe init\`.`);
  let brut;
  try { brut = JSON.parse(readFileSync(fichier, 'utf-8')); } catch (e) { throw new ConfigInvalide(`${fichier} illisible : ${e.message}`); }
  const base = dirname(fichier);
  const abs = (p) => (isAbsolute(p) ? p : join(base, p));
  const depots = Array.isArray(brut.depots) ? brut.depots : [];
  const vus = new Set();
  for (const d of depots) {
    if (!d || !/^[a-z0-9][a-z0-9-]{0,62}$/.test(d.id || '')) throw new ConfigInvalide(`Dépôt sans identifiant valide (minuscules, chiffres, tirets) : ${JSON.stringify(d)}`);
    if (vus.has(d.id)) throw new ConfigInvalide(`Identifiant de dépôt en double : ${d.id}`);
    vus.add(d.id);
    if (!d.chemin === !d.url) throw new ConfigInvalide(`Dépôt ${d.id} : donner soit "chemin", soit "url".`);
    if (d.url && /^(-|ext::)/.test(d.url)) throw new ConfigInvalide(`Dépôt ${d.id} : url refusée.`);
  }
  const exe = brut.executions || {};
  return {
    fichier,
    depots: depots.map((d) => ({ ...d, chemin: d.chemin ? abs(d.chemin) : undefined })),
    donnees: abs(brut.donnees || '.timonier-equipe'),
    politiques: { auteur_distinct: brut.politiques?.auteur_distinct !== false },
    executions: {
      actif: exe.actif === true,
      commande: Array.isArray(exe.commande) && exe.commande.length ? exe.commande : ['opencode', 'run', '--agent', 'aiad-pe'],
      delai_min: Number.isFinite(exe.delai_min) && exe.delai_min > 0 ? exe.delai_min : 60,
    },
  };
}

/** Chemin d'un sous-dossier des données, créé s'il manque. */
export function dossierDonnees(config, ...sous) {
  const cible = join(config.donnees, ...sous);
  mkdirSync(config.donnees, { recursive: true, mode: 0o700 });
  mkdirSync(cible, { recursive: true });
  return cible;
}

/** Chemin d'un fichier des données ; son dossier parent est créé s'il manque. */
export function fichierDonnees(config, ...sous) {
  const cible = join(config.donnees, ...sous);
  mkdirSync(config.donnees, { recursive: true, mode: 0o700 });
  mkdirSync(dirname(cible), { recursive: true });
  return cible;
}
