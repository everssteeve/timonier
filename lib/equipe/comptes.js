// Timonier Équipe — comptes, rôles, mots de passe et jetons.
//
// Fichier `<données>/comptes.json`, écrit avec le mode 0600. Mots de passe
// hachés par scrypt avec un sel par compte ; jetons d'API stockés hachés
// (SHA-256 : ce sont 32 octets aléatoires, pas des secrets choisis).
// `identites` relie un compte aux noms employés dans les dépôts
// (`--by` des Gates, auteur des SPEC, identité git).

import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { ROLES, fichierDonnees } from './config.js';

const fichier = (config) => fichierDonnees(config, 'comptes.json');
const hacher = (mdp, sel) => scryptSync(mdp, sel, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
const sha = (texte) => createHash('sha256').update(texte).digest('hex');

export function lireComptes(config) {
  const f = fichier(config);
  if (!existsSync(f)) return [];
  return JSON.parse(readFileSync(f, 'utf-8')).utilisateurs || [];
}

function ecrireComptes(config, utilisateurs) {
  const f = fichier(config);
  writeFileSync(f, `${JSON.stringify({ utilisateurs }, null, 2)}\n`, { mode: 0o600 });
  chmodSync(f, 0o600);
}

/** Crée ou met à jour un compte. @returns {{ ok: boolean, motif?: string }} */
export function enregistrerCompte(config, { nom, roles, motDePasse, identites }) {
  if (!/^[a-z0-9][a-z0-9._-]{1,63}$/.test(nom || '')) return { ok: false, motif: 'Nom attendu : minuscules, chiffres, point, tiret (2 à 64 caractères).' };
  const inconnus = (roles || []).filter((r) => !ROLES[r]);
  if (!roles?.length || inconnus.length) return { ok: false, motif: `Rôles attendus parmi : ${Object.keys(ROLES).join(', ')}.` };
  const utilisateurs = lireComptes(config);
  const existant = utilisateurs.find((u) => u.nom === nom);
  if (!existant && !motDePasse) return { ok: false, motif: 'Un nouveau compte exige un mot de passe.' };
  if (motDePasse && motDePasse.length < 12) return { ok: false, motif: 'Mot de passe : 12 caractères au moins.' };
  const compte = existant || { nom, jetons: [] };
  compte.roles = [...new Set(roles)];
  compte.identites = [...new Set([nom, ...(identites || existant?.identites || [])])];
  if (motDePasse) { const sel = randomBytes(16).toString('hex'); compte.mdp = { sel, hash: hacher(motDePasse, sel) }; }
  if (!existant) utilisateurs.push(compte);
  ecrireComptes(config, utilisateurs);
  return { ok: true };
}

export function supprimerCompte(config, nom) {
  const utilisateurs = lireComptes(config);
  const reste = utilisateurs.filter((u) => u.nom !== nom);
  if (reste.length === utilisateurs.length) return { ok: false, motif: `Compte inconnu : ${nom}.` };
  ecrireComptes(config, reste);
  return { ok: true };
}

/** @returns {object|null} le compte si le mot de passe est bon. Temps constant, y compris pour un nom inconnu. */
export function verifierMotDePasse(config, nom, motDePasse) {
  const compte = lireComptes(config).find((u) => u.nom === nom);
  const sel = compte?.mdp?.sel || '00'.repeat(16);
  const attendu = Buffer.from(compte?.mdp?.hash || '00'.repeat(64), 'hex');
  const recu = Buffer.from(hacher(String(motDePasse || ''), sel), 'hex');
  return timingSafeEqual(attendu, recu) && compte?.mdp ? compte : null;
}

/** Émet un jeton d'API. Sa valeur n'est rendue qu'une fois. */
export function emettreJeton(config, nom) {
  const utilisateurs = lireComptes(config);
  const compte = utilisateurs.find((u) => u.nom === nom);
  if (!compte) return { ok: false, motif: `Compte inconnu : ${nom}.` };
  const secret = randomBytes(32).toString('base64url');
  const id = randomBytes(4).toString('hex');
  compte.jetons = [...(compte.jetons || []), { id, hash: sha(secret), cree: new Date().toISOString() }];
  ecrireComptes(config, utilisateurs);
  return { ok: true, id, jeton: `te_${id}_${secret}` };
}

export function revoquerJetons(config, nom) {
  const utilisateurs = lireComptes(config);
  const compte = utilisateurs.find((u) => u.nom === nom);
  if (!compte) return { ok: false, motif: `Compte inconnu : ${nom}.` };
  compte.jetons = [];
  ecrireComptes(config, utilisateurs);
  return { ok: true };
}

/** @returns {object|null} le compte porteur du jeton */
export function compteDuJeton(config, jeton) {
  const m = /^te_([0-9a-f]{8})_([A-Za-z0-9_-]{20,})$/.exec(jeton || '');
  if (!m) return null;
  const attendu = Buffer.from(sha(m[2]), 'hex');
  for (const compte of lireComptes(config)) {
    for (const j of compte.jetons || []) {
      if (j.id === m[1] && timingSafeEqual(Buffer.from(j.hash, 'hex'), attendu)) return compte;
    }
  }
  return null;
}

/** Compte correspondant à un nom employé dans un dépôt, ou `null`. */
export function compteDeIdentite(comptes, identite) {
  if (!identite) return null;
  const cle = String(identite).toLowerCase();
  return comptes.find((c) => (c.identites || [c.nom]).some((i) => i.toLowerCase() === cle)) || null;
}
