// Timonier — état d'un projet, lu dans le CLI et affiché tel quel.
//
// Règle d'architecture : l'application affiche des verdicts, elle ne les calcule
// pas. Tout ce qui suit vient de `aiad-sdd … --json`. La seule transformation
// est la « file des décisions » : pour chaque état qui attend un humain, on
// affiche la commande à taper. On ne décide rien et on n'exécute rien.

import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { aiadJson, versionAiad } from './aiad.js';

/** Dernières lignes du journal du plugin (les plus récentes d'abord). */
export function lireJournal(racine, limite = 50) {
  const chemin = join(racine, '.timonier', 'journal.jsonl');
  if (!existsSync(chemin)) return [];
  const lignes = readFileSync(chemin, 'utf-8').split('\n').filter(Boolean);
  const out = [];
  for (const ligne of lignes.slice(-limite).reverse()) {
    try { out.push(JSON.parse(ligne)); } catch { /* ligne tronquée : ignorée */ }
  }
  return out;
}

/** File des décisions humaines déduite des états rendus par le CLI. */
export function decisions(gates, missions) {
  const file = [];
  for (const g of gates) {
    if (g.etat === 'absente') {
      file.push({ type: 'gate', cible: g.spec, titre: `Gate à ouvrir : ${g.spec}`, detail: 'La SPEC n\'a pas de Gate enregistrée. Aucun code ne doit être écrit pour elle.', commande: `npx aiad-sdd gate open ${g.spec} --by <votre-nom> --sqs <1-5>` });
    } else if (g.etat === 'invalidee') {
      file.push({ type: 'gate', cible: g.spec, titre: `Gate à rouvrir : ${g.spec}`, detail: 'La SPEC a changé depuis son approbation.', commande: `npx aiad-sdd gate open ${g.spec} --by <votre-nom> --sqs <1-5>` });
    }
  }
  for (const m of missions) {
    const id = m.id;
    if (m.statut === 'brouillon') {
      const invalide = (m.detail?.motifs || []).some((x) => /Contrat invalide/.test(x));
      file.push({ type: 'mission', cible: id, titre: `Contrat de mission à ${invalide ? 'compléter' : 'approuver'} : ${id}`, detail: (m.detail?.motifs || []).join(' ') || 'Le contrat attend une approbation humaine.', commande: invalide ? `npx aiad-sdd mission plan ${id}` : `npx aiad-sdd mission approve ${id} --by <votre-nom>` });
    }
    for (const a of m.detail?.arrets || []) {
      const point = a.regle === 'point-humain';
      file.push({ type: point ? 'point-humain' : 'arret', cible: id, titre: `${point ? 'Point humain' : 'Arrêt'} sur ${id}`, detail: a.motif || a.regle, commande: point ? `npx aiad-sdd mission checkpoint ${id} <vague> --by <votre-nom>` : `npx aiad-sdd mission status ${id}` });
    }
  }
  return file;
}

/**
 * @returns {{ projet: string, aiad: string|null, lisible: boolean, gates: object[], missions: object[], decisions: object[], journal: object[], genere: string }}
 */
export function etatProjet(racine, options = {}) {
  const version = versionAiad(racine, options);
  const g = aiadJson(racine, ['gate', 'list'], options);
  const liste = aiadJson(racine, ['mission', 'list'], options);
  const gates = Array.isArray(g?.gates) ? g.gates : [];
  const missions = (Array.isArray(liste?.missions) ? liste.missions : []).map((m) => ({
    ...m,
    detail: aiadJson(racine, ['mission', 'status', m.id], options),
  }));
  return {
    projet: basename(racine),
    aiad: version,
    lisible: g !== null && liste !== null,
    gates,
    missions,
    decisions: decisions(gates, missions),
    journal: lireJournal(racine),
    genere: new Date().toISOString(),
  };
}
