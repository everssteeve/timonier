import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chargerConfig, ConfigInvalide } from '../lib/equipe/config.js';
import { compteDeIdentite, compteDuJeton, emettreJeton, enregistrerCompte, lireComptes, revoquerJetons, verifierMotDePasse } from '../lib/equipe/comptes.js';
import { constats } from '../lib/equipe/constats.js';
import { demander, executer, listerExecutions } from '../lib/equipe/executions.js';
import { ajouter, lireJournal, verifier } from '../lib/equipe/journal.js';
import { instantane, lirePiece, lireRegistre, synchroniser } from '../lib/equipe/registre.js';
import { lireSession, ouvrirSession } from '../lib/equipe/session.js';
import { creerServeur } from '../lib/equipe/serveur.js';
import { Timonier } from '../templates/opencode-plugin.js';
import { ecrire, fauxAiad, projet } from './aide.js';

const MDP = 'un-mot-de-passe-long';
const git = (cwd, ...args) => spawnSync('git', args, { cwd, encoding: 'utf-8' });

/** Un dépôt git avec .aiad, un dossier de preuves, et un faux aiad-sdd. */
function depot(reponses = {}) {
  const racine = projet();
  const bin = fauxAiad(racine, {
    gates: { code: 0, verdict: 'PASS', gates: [{ spec: 'SPEC-001-1', etat: 'ouverte', ouvert_par: 'c.martin', date: '2026-12-14T08:00:00Z', sqs: 4 }], motifs: [] },
    statutsGate: { 'SPEC-001-1': { verdict: 'PASS', etat: 'ouverte', motifs: [], enregistrement: { auteur_spec: 'a.auteur', profil: 'regule', identite_git: { nom: 'C Martin' } } } },
    missions: { code: 0, verdict: 'PASS', missions: [{ id: 'MISSION-001', titre: 'Plafonds', statut: 'approuvee', lots: 1 }], motifs: [] },
    statuts: { 'MISSION-001': { verdict: 'PASS', approbation: { valide: true, par: 'c.martin' }, progression: { total: 1, verifies: 0 }, arrets: [], motifs: [] } },
    prochains: { 'MISSION-001': { code: 0, verdict: 'PASS', lots: [{ id: 'L1', spec: 'SPEC-001-1', pret: true, attend: null }, { id: 'L2', spec: 'SPEC-001-2', pret: false, attend: 'La Gate de SPEC-001-2 n\'est pas ouverte.' }], motifs: [] } },
    ...reponses,
  });
  ecrire(racine, '.aiad/gates/SPEC-001-1.json', '{"schema":"aiad-gate/1"}');
  ecrire(racine, '.aiad/evidence/SPEC-001-1/dossier.json', JSON.stringify({ spec: 'SPEC-001-1', date: '2026-12-14T09:00:00Z', complet: true, signe: false, manquants: [], gate: { etat: 'ouverte', ouvert_par: 'c.martin' }, preuve: { verdict: 'PASS' }, pieces: [{ role: 'gate', chemin: '.aiad/gates/SPEC-001-1.json', sha256: 'sha256:aa', present: true }], empreinte_dossier: 'sha256:bb' }));
  ecrire(racine, '.opencode/plugins/timonier.js', '// garde');
  ecrire(racine, 'secret.txt', 'hors dossier');
  git(racine, 'init', '-q', '-b', 'main');
  git(racine, 'add', '.aiad', '.opencode', 'secret.txt', 'faux-aiad.mjs');
  git(racine, '-c', 'user.name=t', '-c', 'user.email=t@t.invalid', 'commit', '-q', '--no-verify', '-m', 'init');
  return { racine, env: { ...process.env, TIMONIER_AIAD_BIN: bin } };
}

function equipe(depots, extra = {}) {
  const dossier = projet();
  writeFileSync(join(dossier, 'equipe.json'), JSON.stringify({ depots, donnees: 'donnees', ...extra }));
  return chargerConfig(join(dossier, 'equipe.json'));
}

test('config — refuse un identifiant invalide, un doublon, un dépôt sans origine unique', () => {
  const ecrireConfig = (contenu) => { const d = projet(); writeFileSync(join(d, 'equipe.json'), JSON.stringify(contenu)); return join(d, 'equipe.json'); };
  assert.throws(() => chargerConfig(ecrireConfig({ depots: [{ id: 'Mon Dépôt', chemin: '.' }] })), ConfigInvalide);
  assert.throws(() => chargerConfig(ecrireConfig({ depots: [{ id: 'a', chemin: '.' }, { id: 'a', chemin: '.' }] })), /double/);
  assert.throws(() => chargerConfig(ecrireConfig({ depots: [{ id: 'a', chemin: '.', url: 'https://x/y.git' }] })), /soit/);
  assert.throws(() => chargerConfig(ecrireConfig({ depots: [{ id: 'a', url: '--upload-pack=evil' }] })), /refusée/);
  assert.throws(() => chargerConfig('/nexiste/pas/equipe.json'), /introuvable/);
  const c = chargerConfig(ecrireConfig({ depots: [{ id: 'a', chemin: 'x' }] }));
  assert.equal(c.executions.actif, false, 'les exécutions sont désactivées par défaut');
  assert.equal(c.politiques.auteur_distinct, true);
});

test('comptes — mot de passe haché, fichier en 0600, refus des entrées faibles', () => {
  const c = equipe([]);
  assert.equal(enregistrerCompte(c, { nom: 'c.martin', roles: ['pe'], motDePasse: 'court' }).ok, false);
  assert.equal(enregistrerCompte(c, { nom: 'c.martin', roles: ['chef'], motDePasse: MDP }).ok, false);
  assert.equal(enregistrerCompte(c, { nom: 'C Martin', roles: ['pe'], motDePasse: MDP }).ok, false);
  assert.equal(enregistrerCompte(c, { nom: 'c.martin', roles: ['pe'] }).ok, false, 'un nouveau compte exige un mot de passe');
  assert.equal(enregistrerCompte(c, { nom: 'c.martin', roles: ['pe', 'approbateur'], motDePasse: MDP, identites: ['C Martin'] }).ok, true);
  const brut = readFileSync(join(c.donnees, 'comptes.json'), 'utf-8');
  assert.ok(!brut.includes(MDP), 'le mot de passe n\'est jamais écrit en clair');
  assert.equal(statSync(join(c.donnees, 'comptes.json')).mode & 0o777, 0o600);
  assert.equal(verifierMotDePasse(c, 'c.martin', MDP)?.nom, 'c.martin');
  assert.equal(verifierMotDePasse(c, 'c.martin', 'faux-mot-de-passe'), null);
  assert.equal(verifierMotDePasse(c, 'inconnu', MDP), null);
  assert.equal(compteDeIdentite(lireComptes(c), 'c martin')?.nom, 'c.martin', 'rapprochement insensible à la casse');
  assert.equal(enregistrerCompte(c, { nom: 'c.martin', roles: ['risque'] }).ok, true, 'changer les rôles ne redemande pas le mot de passe');
  assert.equal(verifierMotDePasse(c, 'c.martin', MDP)?.roles.join(), 'risque');
});

test('comptes — jeton d\'API stocké haché, reconnu, puis révoqué', () => {
  const c = equipe([]);
  enregistrerCompte(c, { nom: 'c.martin', roles: ['pe'], motDePasse: MDP });
  const { jeton } = emettreJeton(c, 'c.martin');
  assert.match(jeton, /^te_[0-9a-f]{8}_/);
  assert.ok(!readFileSync(join(c.donnees, 'comptes.json'), 'utf-8').includes(jeton.split('_')[2]));
  assert.equal(compteDuJeton(c, jeton)?.nom, 'c.martin');
  assert.equal(compteDuJeton(c, `${jeton}x`), null);
  assert.equal(compteDuJeton(c, 'nimporte'), null);
  assert.equal(emettreJeton(c, 'inconnu').ok, false);
  revoquerJetons(c, 'c.martin');
  assert.equal(compteDuJeton(c, jeton), null);
});

test('session — cookie signé : authentique, falsifié, expiré', () => {
  const t0 = Date.UTC(2026, 11, 14);
  const cookie = ouvrirSession('secret-a', 'c.martin', t0);
  assert.equal(lireSession('secret-a', cookie, t0 + 1000), 'c.martin');
  assert.equal(lireSession('secret-b', cookie, t0 + 1000), null, 'autre secret');
  const [charge, sig] = cookie.split('.');
  const forge = Buffer.from(JSON.stringify({ u: 'admin', exp: 9999999999 })).toString('base64url');
  assert.equal(lireSession('secret-a', `${forge}.${sig}`, t0), null, 'charge réécrite');
  assert.equal(lireSession('secret-a', charge, t0), null);
  assert.equal(lireSession('secret-a', cookie, t0 + 9 * 3600 * 1000), null, 'expiré après 8 heures');
});

test('journal — n\'accepte que les champs prévus et détecte toute altération', () => {
  const c = equipe([]);
  const n = ajouter(c, { utilisateur: 'c.martin', depot: 'd', evenements: [{ type: 'ecriture', cible: 'src/a.js', verdict: 'refuse', contenu: 'SECRET' }, { cible: 'sans type' }, { type: 'ecriture', cible: 'x'.repeat(900) }] });
  assert.equal(n, 2, 'une entrée sans type est ignorée');
  const lu = lireJournal(c);
  assert.ok(!JSON.stringify(lu).includes('SECRET'));
  assert.equal(lu[1].evenement.cible.length, 500, 'champs bornés');
  assert.equal(lu[1].precedent, lu[0].empreinte);
  assert.deepEqual(verifier(c), { ok: true, entrees: 2 });
  ajouter(c, { utilisateur: 'c.martin', depot: 'd', evenements: [{ type: 'ecriture', cible: 'b' }] });
  const f = join(c.donnees, 'journal.jsonl');
  const lignes = readFileSync(f, 'utf-8').trim().split('\n');
  writeFileSync(f, `${lignes.join('\n').replace('src/a.js', 'src/z.js')}\n`);
  assert.match(verifier(c).motif, /Ligne 1 : contenu modifié/);
  writeFileSync(f, `${[lignes[0], lignes[2]].join('\n')}\n`);
  assert.equal(verifier(c).ok, false, 'une entrée retirée rompt la chaîne');
  writeFileSync(f, `${lignes.slice(0, 2).join('\n')}\n`);
  assert.equal(verifier(c).ok, true, 'limite connue : une troncature en fin de fichier ne se voit pas');
});

test('constats — approbateur inconnu, non habilité, identique à l\'auteur, Gate invalidée', () => {
  const comptes = [{ nom: 'c.martin', roles: ['approbateur'], identites: ['c.martin', 'C Martin'] }, { nom: 'p.pe', roles: ['pe'], identites: ['p.pe'] }];
  const gate = (spec, par, auteur, etat = 'ouverte') => ({ spec, etat, ouvert_par: par, auteur_spec: auteur });
  const registre = { depots: [{ id: 'd', gates: [gate('S-1', 'c.martin', 'a.auteur'), gate('S-2', 'z.inconnu', 'a.auteur'), gate('S-3', 'p.pe', 'a.auteur'), gate('S-4', 'C Martin', 'c.martin'), gate('S-5', 'c.martin', 'a', 'invalidee'), gate('S-6', null, null, 'absente')], missions: [{ id: 'M-1', approbation: { valide: true, par: 'p.pe' } }, { id: 'M-2', approbation: { valide: false } }] }] };
  const regles = (pol) => constats(registre, comptes, pol).map((c) => `${c.spec}:${c.regle}`);
  assert.deepEqual(regles({ auteur_distinct: true }), ['S-2:approbateur-inconnu', 'S-3:approbateur-non-habilite', 'S-4:auteur-approbateur', 'S-5:gate-invalidee', 'M-1:approbateur-non-habilite']);
  assert.ok(!regles({ auteur_distinct: false }).includes('S-4:auteur-approbateur'), 'la politique se désactive');
});

test('registre — reconstruit en entier à partir du dépôt, et le cache se supprime sans perte', () => {
  const d = depot();
  const c = equipe([{ id: 'paiements', chemin: d.racine }, { id: 'absent', chemin: '/nexiste/pas' }]);
  const r1 = synchroniser(c, { env: d.env });
  const [p, absent] = r1.depots;
  assert.equal(p.lisible, true);
  assert.equal(p.commit.sha.length, 40);
  assert.deepEqual([p.gates[0].spec, p.gates[0].etat, p.gates[0].auteur_spec, p.gates[0].profil], ['SPEC-001-1', 'ouverte', 'a.auteur', 'regule']);
  assert.equal(p.missions[0].approbation.par, 'c.martin');
  assert.deepEqual([p.dossiers[0].spec, p.dossiers[0].complet, p.dossiers[0].controle.verdict], ['SPEC-001-1', true, 'PASS']);
  assert.equal(absent.lisible, false);
  writeFileSync(join(c.donnees, 'registre.json'), '{}');
  const r2 = synchroniser(c, { env: d.env });
  assert.deepEqual(r2.depots, r1.depots, 'aucun état propre : même registre après suppression du cache');
  assert.deepEqual(lireRegistre(c).depots, r1.depots);
});

test('registre — un CLI en panne rend le dépôt illisible, jamais « rien à signaler »', () => {
  const d = depot({ gates: null });
  const c = equipe([{ id: 'paiements', chemin: d.racine }]);
  const p = instantane(c, c.depots[0], { env: d.env });
  assert.equal(p.lisible, false);
  assert.match(p.motif, /ne répond pas/);
});

test('registre — une pièce n\'est servie que si le dossier la liste', () => {
  const d = depot();
  const c = equipe([{ id: 'paiements', chemin: d.racine }]);
  const p = instantane(c, c.depots[0], { env: d.env });
  assert.match(lirePiece(p, 'SPEC-001-1', '.aiad/gates/SPEC-001-1.json').texte, /aiad-gate/);
  assert.equal(lirePiece(p, 'SPEC-001-1', 'secret.txt').ok, false);
  assert.equal(lirePiece(p, 'SPEC-001-1', '../../etc/passwd').ok, false);
  p.dossiers[0].pieces.push({ role: 'piege', chemin: '../../../etc/hosts', present: true });
  assert.equal(lirePiece(p, 'SPEC-001-1', '../../../etc/hosts').ok, false, 'un dossier falsifié ne fait pas sortir du dépôt');
});

/** Serveur de test sur un port libre. */
async function serveur(extra = {}) {
  const d = depot();
  const c = equipe([{ id: 'paiements', chemin: d.racine }], extra);
  enregistrerCompte(c, { nom: 'c.martin', roles: ['pe', 'approbateur'], motDePasse: MDP });
  enregistrerCompte(c, { nom: 'r.risque', roles: ['risque'], motDePasse: MDP });
  synchroniser(c, { env: d.env });
  const s = creerServeur(c, { secret: 'secret-de-test', env: d.env, synchroniser: () => {} });
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${s.address().port}`;
  const appel = (chemin, o = {}) => fetch(url + chemin, { redirect: 'manual', ...o });
  const connecter = async (nom, mdp = MDP) => {
    const r = await appel('/connexion', { method: 'POST', body: new URLSearchParams({ nom, mdp }) });
    return { statut: r.status, cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
  };
  const jetonForm = async (cookie) => /name="jeton" value="([^"]+)"/.exec(await (await appel('/executions', { headers: { cookie } })).text())[1];
  return { c, d, s, url, appel, connecter, jetonForm, fermer: () => new Promise((ok) => s.close(ok)) };
}

test('serveur — rien sans session, lecture pour la fonction risque, aucune route de décision', async () => {
  const t = await serveur();
  try {
    for (const chemin of ['/', '/depot/paiements', '/journal', '/constats', '/executions']) {
      const r = await t.appel(chemin);
      assert.deepEqual([r.status, r.headers.get('location')], [303, '/connexion'], chemin);
    }
    assert.equal((await t.connecter('r.risque', 'faux-mot-de-passe')).statut, 401);
    const { statut, cookie } = await t.connecter('r.risque');
    assert.equal(statut, 303);
    for (const chemin of ['/', '/depot/paiements', '/depot/paiements/dossier/SPEC-001-1', '/constats', '/journal', '/executions']) {
      assert.equal((await t.appel(chemin, { headers: { cookie } })).status, 200, chemin);
    }
    const piece = await (await t.appel('/depot/paiements/dossier/SPEC-001-1?piece=.aiad/gates/SPEC-001-1.json', { headers: { cookie } })).text();
    assert.match(piece, /aiad-gate\/1/);
    const fuite = await (await t.appel('/depot/paiements/dossier/SPEC-001-1?piece=secret.txt', { headers: { cookie } })).text();
    assert.ok(!fuite.includes('hors dossier') && fuite.includes('Pièce absente'));
    assert.equal((await t.appel('/depot/inconnu', { headers: { cookie } })).status, 404);
    assert.equal((await t.appel('/', { method: 'PUT', headers: { cookie } })).status, 405);
    const jeton = await t.jetonForm(cookie);
    for (const chemin of ['/gate/open', '/depot/paiements/gate', '/mission/approve']) {
      assert.equal((await t.appel(chemin, { method: 'POST', headers: { cookie }, body: new URLSearchParams({ jeton }) })).status, 404, `${chemin} n'existe pas`);
    }
    const r = await t.appel('/', { headers: { cookie } });
    assert.match(r.headers.get('content-security-policy'), /default-src 'none'/);
  } finally { await t.fermer(); }
});

test('serveur — formulaire sans jeton, origine tierce et cookie falsifié sont refusés', async () => {
  const t = await serveur();
  try {
    const { cookie } = await t.connecter('c.martin');
    const corps = new URLSearchParams({ depot: 'paiements', mission: 'MISSION-001', lot: 'L1' });
    assert.equal((await t.appel('/executions', { method: 'POST', headers: { cookie }, body: corps })).status, 403);
    assert.equal((await t.appel('/deconnexion', { method: 'POST', headers: { cookie, origin: 'http://evil.example' }, body: corps })).status, 403);
    assert.equal((await t.appel('/connexion', { method: 'POST', headers: { origin: 'null' }, body: new URLSearchParams({ nom: 'c.martin', mdp: MDP }) })).status, 403, 'origine opaque : refus net, pas une erreur interne');
    assert.equal((await t.appel('/connexion', { method: 'POST', headers: { origin: t.url }, body: new URLSearchParams({ nom: 'c.martin', mdp: MDP }) })).status, 303, 'même origine : acceptée');
    const forge = `te_session=${Buffer.from(JSON.stringify({ u: 'c.martin', exp: 9999999999 })).toString('base64url')}.AAAA`;
    assert.equal((await t.appel('/', { headers: { cookie: forge } })).status, 303);
  } finally { await t.fermer(); }
});

test('serveur — cinq échecs de connexion bloquent le compte un quart d\'heure', async () => {
  const t = await serveur();
  try {
    for (let i = 0; i < 5; i += 1) assert.equal((await t.connecter('c.martin', 'faux-mot-de-passe')).statut, 401);
    assert.equal((await t.connecter('c.martin')).statut, 429, 'même le bon mot de passe attend');
  } finally { await t.fermer(); }
});

test('serveur — API des postes : jeton requis, rôle pe pour écrire, texte échappé à l\'affichage', async () => {
  const t = await serveur();
  try {
    const pe = emettreJeton(t.c, 'c.martin').jeton;
    const risque = emettreJeton(t.c, 'r.risque').jeton;
    const poster = (jeton, corps) => t.appel('/api/journal', { method: 'POST', headers: { 'content-type': 'application/json', ...(jeton ? { authorization: `Bearer ${jeton}` } : {}) }, body: JSON.stringify(corps) });
    const evenements = [{ type: 'ecriture', outil: 'write', cible: '<script>alert(1)</script>', verdict: 'refuse', contenu: 'SECRET' }];
    assert.equal((await poster(null, { depot: 'paiements', evenements })).status, 401);
    assert.equal((await poster(risque, { depot: 'paiements', evenements })).status, 403);
    assert.equal((await poster(pe, { depot: 'autre', evenements })).status, 400);
    assert.equal((await poster(pe, { depot: 'paiements', evenements: 'x' })).status, 400);
    assert.deepEqual(await (await poster(pe, { depot: 'paiements', evenements })).json(), { ecrits: 1 });
    assert.equal(lireJournal(t.c)[0].utilisateur, 'c.martin', 'l\'auteur vient du jeton, pas du corps');
    const { cookie } = await t.connecter('r.risque');
    const page = await (await t.appel('/journal', { headers: { cookie } })).text();
    assert.ok(page.includes('&lt;script&gt;') && !page.includes('<script>alert') && !page.includes('SECRET'));
    assert.equal((await t.appel('/api/registre', { headers: { authorization: `Bearer ${risque}` } })).status, 200);
    assert.equal((await t.appel('/api/registre', { headers: { cookie } })).status, 401, 'l\'API n\'accepte pas le cookie');
  } finally { await t.fermer(); }
});

test('exécutions — refusées si désactivées, si le rôle manque, ou si le CLI ne propose pas le lot', async () => {
  const eteint = await serveur();
  try {
    const job = demander(eteint.c, lireRegistre(eteint.c), { depot: 'paiements', mission: 'MISSION-001', lot: 'L1', demandeur: 'c.martin' }, { env: eteint.d.env });
    assert.deepEqual([job.etat, /désactivées/.test(job.motifs[0])], ['refusee', true]);
  } finally { await eteint.fermer(); }
  const t = await serveur({ executions: { actif: true, commande: [process.execPath, '-e', 'process.exit(0)'] } });
  try {
    const registre = lireRegistre(t.c);
    const essai = (o) => demander(t.c, registre, { depot: 'paiements', mission: 'MISSION-001', lot: 'L1', demandeur: 'c.martin', ...o }, { env: t.d.env });
    assert.match(essai({ lot: 'L2' }).motifs[0], /ne peut pas partir : La Gate de SPEC-001-2/);
    assert.match(essai({ lot: 'L9' }).motifs[0], /ne propose pas le lot L9/);
    assert.match(essai({ mission: 'MISSION-404' }).motifs[0], /ne propose pas/);
    assert.match(essai({ lot: 'L1; rm -rf /' }).motifs[0], /mal formé/);
    assert.match(essai({ depot: 'inconnu' }).motifs[0], /inconnu ou illisible/);
    const { cookie } = await t.connecter('r.risque');
    const r = await t.appel('/executions', { method: 'POST', headers: { cookie }, body: new URLSearchParams({ jeton: await t.jetonForm(cookie), depot: 'paiements', mission: 'MISSION-001', lot: 'L1' }) });
    assert.equal(r.status, 403, 'la fonction risque ne lance rien');
    assert.ok(listerExecutions(t.c).every((j) => j.etat === 'refusee'));
  } finally { await t.fermer(); }
});

test('exécutions — sans le garde Timonier dans le dépôt, rien ne part', async () => {
  const t = await serveur({ executions: { actif: true, commande: [process.execPath, '-e', '0'] } });
  try {
    const registre = lireRegistre(t.c);
    registre.depots[0].chemin = projet();
    const job = demander(t.c, registre, { depot: 'paiements', mission: 'MISSION-001', lot: 'L1', demandeur: 'c.martin' }, { env: t.d.env });
    assert.match(job.motifs[0], /garde Timonier/);
  } finally { await t.fermer(); }
});

test('exécutions — un lot prêt s\'exécute dans un worktree et finit sur une branche, sans toucher main', async () => {
  const script = 'require("fs").writeFileSync("resultat.js", "// " + process.env.AIAD_AGENT_SESSION); console.log("fait");';
  const t = await serveur({ executions: { actif: true, commande: [process.execPath, '-e', script] } });
  try {
    const registre = lireRegistre(t.c);
    const avant = git(t.d.racine, 'rev-parse', 'main').stdout;
    const job = demander(t.c, registre, { depot: 'paiements', mission: 'MISSION-001', lot: 'L1', demandeur: 'c.martin' }, { env: t.d.env });
    assert.deepEqual([job.etat, job.spec], ['en-attente', 'SPEC-001-1']);
    const fin = await executer(t.c, registre, job, { env: t.d.env });
    assert.deepEqual([fin.etat, fin.fichiers, fin.code], ['terminee', 1, 0]);
    assert.equal(git(t.d.racine, 'rev-parse', 'main').stdout, avant, 'main n\'a pas bougé');
    assert.equal(git(t.d.racine, 'show', `${fin.branche}:resultat.js`).stdout, '// 1', 'AIAD_AGENT_SESSION est posé pour l\'agent');
    assert.ok(!existsSync(join(t.d.racine, 'resultat.js')), 'la copie de travail du dépôt n\'est pas touchée');
    assert.equal(git(t.d.racine, 'worktree', 'list').stdout.trim().split('\n').length, 1, 'worktree retiré');
    assert.match(git(t.d.racine, 'log', '-1', '--format=%an %s', fin.branche).stdout, /agent.*demandée par c\.martin/);
    assert.equal(listerExecutions(t.c)[0].etat, 'terminee');
  } finally { await t.fermer(); }
});

test('exécutions — un agent en échec est consigné comme tel', async () => {
  const t = await serveur({ executions: { actif: true, commande: [process.execPath, '-e', 'process.exit(3)'] } });
  try {
    const registre = lireRegistre(t.c);
    const job = demander(t.c, registre, { depot: 'paiements', mission: 'MISSION-001', lot: 'L1', demandeur: 'c.martin' }, { env: t.d.env });
    const fin = await executer(t.c, registre, job, { env: t.d.env });
    assert.deepEqual([fin.etat, fin.code], ['echec', 3]);
  } finally { await t.fermer(); }
});

test('plugin — envoie son journal au serveur d\'équipe, sans contenu, et reprend après une panne', async () => {
  const t = await serveur();
  const racine = projet();
  const bin = fauxAiad(racine, { gates: { code: 0, verdict: 'PASS', gates: [{ spec: 'SPEC-001-1', etat: 'absente' }], motifs: [] } });
  process.env.TIMONIER_TEST_JETON = emettreJeton(t.c, 'c.martin').jeton;
  const attendre = async (condition) => { for (let i = 0; i < 100 && !condition(); i += 1) await new Promise((ok) => setTimeout(ok, 30)); };
  try {
    writeFileSync(join(racine, 'timonier.json'), JSON.stringify({ garde: 'bloquant', aiad: [process.execPath, bin], equipe: { url: 'http://127.0.0.1:1', depot: 'paiements', jeton_env: 'TIMONIER_TEST_JETON' } }));
    const hooks = await Timonier({ directory: racine, worktree: racine });
    const ecrireCode = () => hooks['tool.execute.before']({ tool: 'write', sessionID: 's1', callID: 'c1' }, { args: { filePath: 'src/a.js', content: 'SECRET' } });
    await assert.rejects(ecrireCode, /aucune Gate/);
    await new Promise((ok) => setTimeout(ok, 150));
    assert.equal(lireJournal(t.c).length, 0, 'serveur injoignable : rien n\'est parti, l\'outil n\'a pas échoué pour autant');
    writeFileSync(join(racine, 'timonier.json'), JSON.stringify({ garde: 'bloquant', aiad: [process.execPath, bin], equipe: { url: t.url, depot: 'paiements', jeton_env: 'TIMONIER_TEST_JETON' } }));
    await assert.rejects(ecrireCode, /aucune Gate/);
    await attendre(() => lireJournal(t.c).length >= 3);
    const recu = lireJournal(t.c);
    assert.deepEqual(recu.map((x) => x.evenement.type), ['plugin.charge', 'ecriture', 'ecriture'], 'le retard est rattrapé, dans l\'ordre');
    assert.deepEqual([recu[1].utilisateur, recu[1].depot, recu[1].evenement.verdict, recu[1].evenement.cible], ['c.martin', 'paiements', 'refuse', 'src/a.js']);
    assert.ok(!JSON.stringify(recu).includes('SECRET'));
    assert.equal(verifier(t.c).ok, true);
    const curseur = join(racine, '.timonier/envoye');
    await attendre(() => existsSync(curseur) && readFileSync(curseur, 'utf-8') === '3');
    assert.equal(readFileSync(curseur, 'utf-8'), '3');
  } finally { delete process.env.TIMONIER_TEST_JETON; await t.fermer(); }
});
