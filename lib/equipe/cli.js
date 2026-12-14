// Timonier Équipe — sous-commandes `timonier equipe …`.

import { existsSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { ROLES, chargerConfig } from './config.js';
import { emettreJeton, enregistrerCompte, lireComptes, revoquerJetons, supprimerCompte } from './comptes.js';
import { constats } from './constats.js';
import { verifier } from './journal.js';
import { lireRegistre, synchroniser } from './registre.js';

export const AIDE_EQUIPE = `
  timonier equipe : serveur d'équipe auto-hébergé (prototype)

    equipe init                         écrit un equipe.json d'exemple
    equipe user add <nom> --roles a,b   crée ou met à jour un compte [--as <nom dans les dépôts>,…]
    equipe user list | remove <nom>
    equipe token <nom>                  émet un jeton d'API (affiché une seule fois)
    equipe token revoke <nom>           révoque tous les jetons du compte
    equipe sync                         reconstruit le registre à partir des dépôts
    equipe status [--json]              registre et constats, sans serveur
    equipe verify-journal               vérifie la chaîne du journal commun
    equipe serve [--port 4520] [--host 127.0.0.1] [--behind-tls]

  Options communes : --config <equipe.json> (défaut : ./equipe.json)
  Rôles : ${Object.keys(ROLES).join(', ')}
  Mot de passe : demandé au clavier, ou lu dans TIMONIER_EQUIPE_MDP. Jamais en argument.
`;

const option = (args, nom) => { const i = args.indexOf(nom); return i >= 0 ? args[i + 1] : undefined; };

/** Demande un mot de passe sans l'afficher. */
function demanderMotDePasse(invite) {
  return new Promise((ok) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl.question(invite, (v) => { rl.close(); process.stdout.write('\n'); ok(v); });
    rl._writeToOutput = (texte) => { if (texte.includes(invite)) process.stdout.write(invite); };
  });
}

export async function equipe(args, { env = process.env, log = console.log, err = console.error } = {}) {
  const [sous, ...reste] = args;
  const fichier = resolve(option(args, '--config') || 'equipe.json');
  if (!sous || ['help', '-h', '--help'].includes(sous)) { log(AIDE_EQUIPE); return 0; }

  if (sous === 'init') {
    if (existsSync(fichier)) { err(`  ✗ ${fichier} existe déjà.`); return 1; }
    writeFileSync(fichier, `${JSON.stringify({ depots: [{ id: 'mon-depot', chemin: '../mon-depot' }], donnees: '.timonier-equipe', politiques: { auteur_distinct: true }, executions: { actif: false, commande: ['opencode', 'run', '--agent', 'aiad-pe'], delai_min: 60 } }, null, 2)}\n`);
    log(`  ✓ ${fichier} écrit. Déclarez vos dépôts, puis : timonier equipe user add <nom> --roles admin`);
    return 0;
  }

  const config = chargerConfig(fichier);

  if (sous === 'user') {
    const [action, nom] = reste;
    if (action === 'list') {
      for (const c of lireComptes(config)) log(`  ${c.nom.padEnd(20)} ${c.roles.join(', ').padEnd(28)} ${(c.identites || []).join(', ')}  (${(c.jetons || []).length} jeton(s))`);
      return 0;
    }
    if (action === 'remove') { const r = supprimerCompte(config, nom); (r.ok ? log : err)(r.ok ? `  ✓ Compte ${nom} supprimé.` : `  ✗ ${r.motif}`); return r.ok ? 0 : 1; }
    if (action === 'add') {
      const roles = (option(reste, '--roles') || '').split(',').map((r) => r.trim()).filter(Boolean);
      const identites = (option(reste, '--as') || '').split(',').map((r) => r.trim()).filter(Boolean);
      const existe = lireComptes(config).some((c) => c.nom === nom);
      let motDePasse = env.TIMONIER_EQUIPE_MDP;
      if (!motDePasse && process.stdin.isTTY && (!existe || reste.includes('--password'))) motDePasse = await demanderMotDePasse(`  Mot de passe pour ${nom} : `);
      const r = enregistrerCompte(config, { nom, roles, motDePasse, identites: identites.length ? identites : undefined });
      (r.ok ? log : err)(r.ok ? `  ✓ Compte ${nom} enregistré (${roles.join(', ')}).` : `  ✗ ${r.motif}`);
      return r.ok ? 0 : 1;
    }
    err(AIDE_EQUIPE); return 1;
  }

  if (sous === 'token') {
    if (reste[0] === 'revoke') { const r = revoquerJetons(config, reste[1]); (r.ok ? log : err)(r.ok ? `  ✓ Jetons de ${reste[1]} révoqués.` : `  ✗ ${r.motif}`); return r.ok ? 0 : 1; }
    const r = emettreJeton(config, reste[0]);
    if (!r.ok) { err(`  ✗ ${r.motif}`); return 1; }
    log(`  Jeton de ${reste[0]} (affiché une seule fois, à ranger dans l'environnement du poste) :\n\n  ${r.jeton}\n`);
    return 0;
  }

  if (sous === 'sync') {
    const registre = synchroniser(config, { env });
    for (const d of registre.depots) log(`  ${d.lisible ? '✓' : '✗'} ${d.id} : ${d.lisible ? `${d.gates.length} Gate(s), ${d.missions.length} mission(s), ${d.dossiers.length} dossier(s)` : d.motif}`);
    return registre.depots.every((d) => d.lisible) ? 0 : 1;
  }

  if (sous === 'status') {
    const registre = lireRegistre(config);
    const faits = constats(registre, lireComptes(config), config.politiques);
    if (reste.includes('--json')) { log(JSON.stringify({ registre, constats: faits }, null, 2)); return 0; }
    log(`\n  Registre du ${registre.genere || '(jamais synchronisé)'} : ${registre.depots.length} dépôt(s)\n`);
    for (const d of registre.depots) log(`  ${d.lisible ? '✓' : '✗'} ${d.id}${d.lisible ? ` : ${d.gates.filter((g) => g.etat === 'ouverte').length}/${d.gates.length} Gate(s) ouverte(s)` : ` : ${d.motif}`}`);
    log(`\n  Constats : ${faits.length}`);
    for (const c of faits) log(`    • [${c.gravite}] ${c.depot} ${c.spec} : ${c.texte}`);
    log('');
    return faits.some((c) => c.gravite === 'alerte') ? 1 : 0;
  }

  if (sous === 'verify-journal') {
    const r = verifier(config);
    (r.ok ? log : err)(r.ok ? `  ✓ Journal commun : ${r.entrees} entrée(s), chaîne intacte.` : `  ✗ Journal commun altéré. ${r.motif}`);
    return r.ok ? 0 : 1;
  }

  if (sous === 'serve') {
    const { demarrer } = await import('./serveur.js');
    const port = Number(option(reste, '--port') || 4520);
    const hote = option(reste, '--host') || '127.0.0.1';
    const secure = reste.includes('--behind-tls');
    if (!lireComptes(config).length) { err('  ✗ Aucun compte. Créez-en un : timonier equipe user add <nom> --roles admin'); return 1; }
    if (hote !== '127.0.0.1' && hote !== 'localhost' && !secure) err('  ! Écoute hors de la machine sans --behind-tls : les mots de passe circuleraient en clair. Placez un proxy TLS devant.');
    const { url } = await demarrer(config, { port, hote, secure, env });
    log(`\n  Timonier Équipe : ${url}\n  ${config.depots.length} dépôt(s). Exécutions hors poste : ${config.executions.actif ? 'activées' : 'désactivées'}. Ctrl+C pour arrêter.\n`);
    return new Promise(() => {});
  }

  err(`  Commande inconnue : equipe ${sous}\n${AIDE_EQUIPE}`);
  return 1;
}
