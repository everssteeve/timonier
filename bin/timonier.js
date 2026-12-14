#!/usr/bin/env node
// Timonier — l'outil du Product Engineer pour la méthode AIAD.
// Distribution d'OpenCode reliée à SDD Mode (aiad-sdd). Sans dépendance.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RACINE_PAQUET = join(dirname(fileURLToPath(import.meta.url)), '..');
const VERSION = JSON.parse(readFileSync(join(RACINE_PAQUET, 'package.json'), 'utf-8')).version;

const AIDE = `
  Timonier ${VERSION} : l'outil du Product Engineer (méthode AIAD, SDD Mode, OpenCode)

  Usage : timonier <commande>

    init                 Installe AIAD, les agents OpenCode et le garde de Gate dans ce projet
    start [options]      Lance OpenCode sur l'agent Product Engineer (commande par défaut)
    board [--port N]     Tableau de bord local : décisions en attente, missions, Gates, journal
    status [--json]      Le même état, dans le terminal
    models               Affiche le modèle de chaque rôle
    models set <rôle> <fournisseur/modèle>   Règle le modèle d'un rôle (pe, relecteur, verificateur)
    models unset <rôle>  Revient au modèle par défaut d'OpenCode
    doctor [--json]      Vérifie ce qui est réellement branché

  Timonier n'ouvre aucune Gate et n'approuve aucune mission : ces décisions
  se prennent avec \`npx aiad-sdd\`, par une personne, dans son terminal.
`;

const SIGNES = { ok: '✓', ko: '✗', inconnu: '?' };

async function main(argv) {
  const [commande = 'start', ...reste] = argv;
  const racine = process.cwd();
  const json = reste.includes('--json');

  if (['-v', '--version', 'version'].includes(commande)) { console.log(`timonier ${VERSION}`); return 0; }
  if (['-h', '--help', 'help'].includes(commande)) { console.log(AIDE); return 0; }

  if (commande === 'equipe' || commande === 'team') {
    const { equipe } = await import('../lib/equipe/cli.js');
    return equipe(reste);
  }

  if (commande === 'init') {
    const { initialiser } = await import('../lib/init.js');
    console.log('\n  Timonier init\n');
    const r = initialiser(racine, { log: (l) => console.log(l) });
    console.log(r.code === 0 ? '\n  Prêt. Lancez `timonier doctor`, puis `timonier`.\n' : '\n  Installation interrompue.\n');
    return r.code;
  }

  if (commande === 'doctor') {
    const { diagnostiquer } = await import('../lib/doctor.js');
    const r = diagnostiquer(racine);
    if (json) { console.log(JSON.stringify(r, null, 2)); return r.code; }
    console.log('\n  Timonier doctor\n');
    for (const c of r.controles) console.log(`  ${SIGNES[c.etat]} ${c.nom}${c.detail ? ` : ${c.detail}` : ''}`);
    console.log(`\n  Verdict : ${['PASS', 'FAIL', 'JNSP'][r.code]}\n`);
    return r.code;
  }

  if (commande === 'status') {
    const { etatProjet } = await import('../lib/etat.js');
    const s = etatProjet(racine);
    if (json) { console.log(JSON.stringify(s, null, 2)); return s.lisible ? 0 : 2; }
    console.log(`\n  Timonier status : ${s.projet} (aiad-sdd ${s.aiad || 'introuvable'})\n`);
    if (!s.lisible) { console.log('  ? Le CLI aiad-sdd ne répond pas : état illisible.\n'); return 2; }
    console.log(`  Décisions en attente : ${s.decisions.length}`);
    for (const d of s.decisions) console.log(`    • ${d.titre}\n      ${d.commande}`);
    console.log(`\n  Missions : ${s.missions.length}`);
    for (const m of s.missions) console.log(`    • ${m.id} ${m.titre} : ${m.statut}${m.detail?.progression ? `, ${m.detail.progression.verifies}/${m.detail.progression.total} lots vérifiés` : ''}`);
    console.log(`\n  Gates : ${s.gates.length}`);
    for (const g of s.gates) console.log(`    • ${g.spec} : ${g.etat}${g.ouvert_par ? ` (${g.ouvert_par})` : ''}`);
    console.log('');
    return 0;
  }

  if (commande === 'models') {
    const { reglerModele, routage } = await import('../lib/modeles.js');
    const [action, role, modele] = reste;
    if (action === 'set' || action === 'unset') {
      if (!role || (action === 'set' && !modele)) { console.error('  Usage : timonier models set <rôle> <fournisseur/modèle> | timonier models unset <rôle>'); return 1; }
      const r = reglerModele(racine, role, action === 'set' ? modele : '');
      if (!r.ok) { console.error(`  ✗ ${r.motif}`); return 1; }
      console.log(`  ✓ ${r.agent} : ${r.modele || "modèle par défaut d'OpenCode"}`);
      return 0;
    }
    console.log('\n  Timonier models\n');
    for (const r of routage(racine)) console.log(`  ${r.cle.padEnd(13)} ${r.agent.padEnd(18)} ${r.modele || "(défaut d'OpenCode)"}\n  ${''.padEnd(13)} ${r.role}`);
    console.log('');
    return 0;
  }

  if (commande === 'board') {
    const { demarrer } = await import('../lib/board.js');
    const i = reste.indexOf('--port');
    const port = i >= 0 ? Number(reste[i + 1]) : 4517;
    if (!Number.isInteger(port) || port < 0 || port > 65535) { console.error('  ✗ --port attend un entier entre 0 et 65535.'); return 1; }
    const { url } = await demarrer(racine, { port });
    console.log(`\n  Timonier board : ${url}\n  Lecture seule, lié à 127.0.0.1. Ctrl+C pour arrêter.\n`);
    return new Promise(() => {}); // reste au premier plan
  }

  if (commande === 'start') {
    const { trouverOpencode, lancer } = await import('../lib/opencode.js');
    const { AGENT_DEFAUT } = await import('../lib/init.js');
    const bin = trouverOpencode(racine);
    if (!bin) { console.error('  ✗ OpenCode est introuvable. Installez-le (`npm install -g opencode-ai`), puis relancez `timonier`.'); return 1; }
    const args = reste.includes('--agent') ? reste : ['--agent', AGENT_DEFAUT, ...reste];
    return lancer(bin, racine, args);
  }

  console.error(`  Commande inconnue : ${commande}\n${AIDE}`);
  return 1;
}

main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e) => { console.error(`  ✗ ${e.message}`); process.exitCode = 1; });
