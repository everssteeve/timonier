// Timonier Équipe — journal commun, en ajout seul et chaîné.
//
// Chaque entrée porte l'empreinte de la précédente : retirer ou modifier une
// ligne casse la chaîne à la vérification. Ce n'est pas une signature : qui
// peut écrire le fichier peut le réécrire en entier. La chaîne détecte
// l'altération partielle, pas la substitution complète.

import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { fichierDonnees } from './config.js';

const CHAMPS = ['ts', 'type', 'outil', 'cible', 'verdict', 'motif', 'session'];
const GENESE = 'sha256:' + '0'.repeat(64);
const fichier = (config) => fichierDonnees(config, 'journal.jsonl');
const empreinte = (entree) => `sha256:${createHash('sha256').update(JSON.stringify(entree)).digest('hex')}`;

export function lireJournal(config) {
  const f = fichier(config);
  if (!existsSync(f)) return [];
  return readFileSync(f, 'utf-8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return { illisible: true }; } });
}

/** Ne garde que les champs attendus, en chaînes bornées : le journal ne reçoit jamais de contenu de fichier. */
export function assainir(evenement) {
  const propre = {};
  for (const c of CHAMPS) {
    if (typeof evenement?.[c] === 'string' && evenement[c]) propre[c] = evenement[c].slice(0, 500);
  }
  return propre;
}

/** Ajoute des événements au nom de `utilisateur`. @returns {number} nombre d'entrées écrites */
export function ajouter(config, { utilisateur, depot, evenements }, maintenant = () => new Date().toISOString()) {
  const existant = lireJournal(config);
  let precedent = existant.length ? existant.at(-1).empreinte : GENESE;
  let seq = existant.length;
  let ecrits = 0;
  for (const brut of evenements) {
    const evenement = assainir(brut);
    if (!evenement.type) continue;
    seq += 1;
    const corps = { seq, recu: maintenant(), utilisateur, depot: String(depot || '').slice(0, 64), evenement, precedent };
    const entree = { ...corps, empreinte: empreinte(corps) };
    appendFileSync(fichier(config), `${JSON.stringify(entree)}\n`);
    precedent = entree.empreinte;
    ecrits += 1;
  }
  return ecrits;
}

/** @returns {{ ok: boolean, entrees: number, motif?: string }} */
export function verifier(config) {
  const entrees = lireJournal(config);
  let precedent = GENESE;
  for (let i = 0; i < entrees.length; i += 1) {
    const { empreinte: lue, ...corps } = entrees[i];
    if (entrees[i].illisible) return { ok: false, entrees: entrees.length, motif: `Ligne ${i + 1} illisible.` };
    if (corps.seq !== i + 1) return { ok: false, entrees: entrees.length, motif: `Ligne ${i + 1} : numéro ${corps.seq} inattendu (entrée retirée ou déplacée).` };
    if (corps.precedent !== precedent) return { ok: false, entrees: entrees.length, motif: `Ligne ${i + 1} : chaîne rompue.` };
    if (empreinte(corps) !== lue) return { ok: false, entrees: entrees.length, motif: `Ligne ${i + 1} : contenu modifié.` };
    precedent = lue;
  }
  return { ok: true, entrees: entrees.length };
}
