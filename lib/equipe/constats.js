// Timonier Équipe — constats d'organisation sur la séparation des tâches.
//
// Ces constats ne sont pas des verdicts de la méthode : le CLI reste seul juge
// de la validité d'une Gate. Le serveur ajoute ce que le dépôt ne peut pas
// savoir : qui, dans l'annuaire de l'équipe, est habilité à approuver.
// Ils rapprochent des noms déclarés (`--by`, auteur de SPEC) de comptes :
// un nom déclaré n'est pas une identité prouvée.

import { compteDeIdentite } from './comptes.js';

/**
 * @returns {{ depot: string, spec: string, gravite: 'alerte'|'info', regle: string, texte: string }[]}
 */
export function constats(registre, comptes, politiques) {
  const out = [];
  for (const depot of registre.depots || []) {
    for (const g of depot.gates || []) {
      if (g.etat === 'invalidee') out.push({ depot: depot.id, spec: g.spec, gravite: 'info', regle: 'gate-invalidee', texte: `La SPEC a changé depuis l'approbation de ${g.ouvert_par || 'la Gate'} : la Gate ne vaut plus.` });
      if (g.etat !== 'ouverte') continue;
      const approbateur = compteDeIdentite(comptes, g.ouvert_par);
      const auteur = compteDeIdentite(comptes, g.auteur_spec);
      if (!approbateur) {
        out.push({ depot: depot.id, spec: g.spec, gravite: 'alerte', regle: 'approbateur-inconnu', texte: `Gate ouverte par « ${g.ouvert_par} », qui ne correspond à aucun compte de l'équipe.` });
      } else if (!approbateur.roles.includes('approbateur')) {
        out.push({ depot: depot.id, spec: g.spec, gravite: 'alerte', regle: 'approbateur-non-habilite', texte: `Gate ouverte par ${approbateur.nom}, qui n'a pas le rôle approbateur.` });
      }
      const memeNom = g.auteur_spec && g.ouvert_par && String(g.auteur_spec).toLowerCase() === String(g.ouvert_par).toLowerCase();
      const memeCompte = approbateur && auteur && approbateur.nom === auteur.nom;
      if (politiques.auteur_distinct && (memeNom || memeCompte)) {
        out.push({ depot: depot.id, spec: g.spec, gravite: 'alerte', regle: 'auteur-approbateur', texte: `La SPEC a été écrite et approuvée par la même personne (${approbateur?.nom || g.ouvert_par}).` });
      }
    }
    for (const m of depot.missions || []) {
      if (!m.approbation?.valide) continue;
      const approbateur = compteDeIdentite(comptes, m.approbation.par);
      if (!approbateur) out.push({ depot: depot.id, spec: m.id, gravite: 'alerte', regle: 'approbateur-inconnu', texte: `Mission approuvée par « ${m.approbation.par} », qui ne correspond à aucun compte de l'équipe.` });
      else if (!approbateur.roles.includes('approbateur')) out.push({ depot: depot.id, spec: m.id, gravite: 'alerte', regle: 'approbateur-non-habilite', texte: `Mission approuvée par ${approbateur.nom}, qui n'a pas le rôle approbateur.` });
    }
  }
  return out;
}
