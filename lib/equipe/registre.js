// Timonier Équipe — registre des dépôts, reconstruit en entier à partir d'eux.
//
// Pour chaque dépôt : commit courant, Gates (avec leur enregistrement),
// missions et dossiers de preuves. Tout vient du CLI `aiad-sdd … --json` ou
// des fichiers du dépôt. `registre.json` n'est qu'un cache : le supprimer puis
// relancer la synchronisation rend le même contenu.

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { aiadJson, versionAiad } from '../aiad.js';
import { dossierDonnees, fichierDonnees } from './config.js';

function git(cwd, args, timeout = 300000) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf-8', timeout });
  return { ok: r.status === 0, sortie: (r.stdout || '').trim(), erreur: (r.stderr || '').trim() };
}

/** Chemin local du dépôt ; clone ou met à jour un dépôt distant. */
export function preparerDepot(config, depot) {
  if (depot.chemin) return existsSync(depot.chemin) ? { ok: true, chemin: depot.chemin } : { ok: false, motif: `Chemin introuvable : ${depot.chemin}` };
  const cible = join(dossierDonnees(config, 'depots'), depot.id);
  if (!existsSync(join(cible, '.git'))) {
    const args = ['clone', '--quiet'];
    if (depot.branche) args.push('--branch', depot.branche);
    const r = git(config.donnees, [...args, '--', depot.url, cible]);
    return r.ok ? { ok: true, chemin: cible } : { ok: false, motif: `Clone impossible : ${r.erreur.split('\n').pop()}` };
  }
  const f = git(cible, ['fetch', '--quiet', 'origin']);
  if (!f.ok) return { ok: false, motif: `Mise à jour impossible : ${f.erreur.split('\n').pop()}`, chemin: cible };
  const ref = depot.branche ? `origin/${depot.branche}` : 'origin/HEAD';
  const r = git(cible, ['reset', '--quiet', '--hard', ref]);
  return r.ok ? { ok: true, chemin: cible } : { ok: false, motif: `Alignement impossible sur ${ref}`, chemin: cible };
}

function dossiers(chemin, options) {
  const racine = join(chemin, '.aiad', 'evidence');
  if (!existsSync(racine)) return [];
  const out = [];
  for (const spec of readdirSync(racine).sort()) {
    const f = join(racine, spec, 'dossier.json');
    if (!existsSync(f)) continue;
    let dossier;
    try { dossier = JSON.parse(readFileSync(f, 'utf-8')); } catch { out.push({ spec, illisible: true }); continue; }
    const controle = aiadJson(chemin, ['evidence', 'check', spec], options);
    out.push({ spec, date: dossier.date, complet: dossier.complet, signe: dossier.signe, manquants: dossier.manquants || [], gate: dossier.gate || null, preuve: dossier.preuve || null, pieces: dossier.pieces || [], empreinte: dossier.empreinte_dossier, controle: controle ? { verdict: controle.verdict, motifs: controle.motifs || [] } : null });
  }
  return out;
}

/** Instantané d'un dépôt. */
export function instantane(config, depot, options = {}) {
  const prep = preparerDepot(config, depot);
  const base = { id: depot.id, origine: depot.url || depot.chemin };
  if (!prep.ok) return { ...base, lisible: false, motif: prep.motif };
  const chemin = prep.chemin;
  if (!existsSync(join(chemin, '.aiad'))) return { ...base, chemin, lisible: false, motif: 'Ce dépôt n\'a pas de dossier .aiad/.' };
  const commit = git(chemin, ['log', '-1', '--format=%H|%cI|%s']);
  const [sha = null, date = null, ...sujet] = commit.ok ? commit.sortie.split('|') : [];
  const liste = aiadJson(chemin, ['gate', 'list'], options);
  const gates = (liste?.gates || []).map((g) => {
    const detail = g.etat === 'absente' ? null : aiadJson(chemin, ['gate', 'status', g.spec], options);
    const e = detail?.enregistrement;
    return { ...g, auteur_spec: e?.auteur_spec ?? null, profil: e?.profil ?? null, identite_git: e?.identite_git?.nom ?? null, motifs: detail?.motifs || [] };
  });
  const missions = (aiadJson(chemin, ['mission', 'list'], options)?.missions || []).map((m) => {
    const d = aiadJson(chemin, ['mission', 'status', m.id], options);
    return { ...m, verdict: d?.verdict ?? null, approbation: d?.approbation ?? null, progression: d?.progression ?? null, consommation: d?.consommation ?? null, arrets: d?.arrets || [], motifs: d?.motifs || [] };
  });
  return { ...base, chemin, lisible: liste !== null, ...(liste === null ? { motif: 'Le CLI aiad-sdd ne répond pas dans ce dépôt.' } : {}), commit: sha ? { sha, date, sujet: sujet.join('|') } : null, aiad: versionAiad(chemin, options), gates, missions, dossiers: dossiers(chemin, options) };
}

/** Reconstruit le registre et l'écrit dans le cache. */
export function synchroniser(config, options = {}) {
  const registre = { genere: new Date().toISOString(), depots: config.depots.map((d) => instantane(config, d, options)) };
  writeFileSync(fichierDonnees(config, 'registre.json'), `${JSON.stringify(registre, null, 2)}\n`);
  return registre;
}

export function lireRegistre(config) {
  const f = join(config.donnees, 'registre.json');
  if (!existsSync(f)) return { genere: null, depots: [] };
  try { return JSON.parse(readFileSync(f, 'utf-8')); } catch { return { genere: null, depots: [] }; }
}

/**
 * Contenu d'une pièce de dossier. Seuls les chemins listés par le dossier sont
 * servis, et seulement s'ils restent dans le dépôt.
 * @returns {{ ok: boolean, texte?: string, motif?: string }}
 */
export function lirePiece(depot, spec, cheminPiece) {
  const dossier = (depot.dossiers || []).find((d) => d.spec === spec);
  const piece = dossier?.pieces.find((p) => p.chemin === cheminPiece);
  if (!piece || !depot.chemin) return { ok: false, motif: 'Pièce absente de ce dossier.' };
  const racine = resolve(depot.chemin);
  const cible = resolve(racine, piece.chemin);
  if (!cible.startsWith(racine + sep) || !existsSync(cible)) return { ok: false, motif: 'Pièce introuvable dans le dépôt.' };
  const octets = readFileSync(cible);
  if (octets.length > 512 * 1024) return { ok: true, texte: `${octets.subarray(0, 512 * 1024).toString('utf-8')}\n[tronqué à 512 Ko]` };
  return { ok: true, texte: octets.toString('utf-8') };
}
