import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { decisions, etatProjet, lireJournal } from '../lib/etat.js';
import { demarrer } from '../lib/board.js';
import { ecrire, fauxAiad, projet } from './aide.js';

const BIN = fileURLToPath(new URL('../bin/timonier.js', import.meta.url));
const GATES = [{ spec: 'SPEC-001-1', etat: 'ouverte', ouvert_par: 'c.martin', date: '2026-12-14T08:00:00.000Z', sqs: 4 }, { spec: 'SPEC-001-2', etat: 'absente' }, { spec: 'SPEC-001-3', etat: 'invalidee' }];
const MISSIONS = [{ id: 'MISSION-001', titre: 'Plafond', intent: 'INTENT-001', statut: 'brouillon', lots: 1 }, { id: 'MISSION-002', titre: 'Journal', intent: 'INTENT-001', statut: 'active', lots: 2 }];
const STATUTS = {
  'MISSION-001': { code: 2, verdict: 'JNSP', motifs: ['Le contrat n\'a pas été approuvé par un humain.'], arrets: [] },
  'MISSION-002': { code: 1, verdict: 'CONDITIONAL', motifs: [], arrets: [{ regle: 'point-humain', motif: 'Point humain avant la vague 2.' }, { regle: 'budget', motif: 'Budget tokens dépassé.' }] },
};

function monter() {
  const racine = projet();
  const env = { ...process.env, TIMONIER_AIAD_BIN: fauxAiad(racine, { gates: { code: 0, verdict: 'PASS', gates: GATES, motifs: [] }, missions: { code: 0, verdict: 'PASS', missions: MISSIONS, motifs: [] }, statuts: STATUTS }) };
  return { racine, env };
}

test('decisions — une entrée par état qui attend un humain, avec la commande à taper', () => {
  const file = decisions(GATES, MISSIONS.map((m) => ({ ...m, detail: STATUTS[m.id] })));
  assert.deepEqual(file.map((d) => [d.type, d.cible]), [['gate', 'SPEC-001-2'], ['gate', 'SPEC-001-3'], ['mission', 'MISSION-001'], ['point-humain', 'MISSION-002'], ['arret', 'MISSION-002']]);
  assert.match(file[0].commande, /^npx aiad-sdd gate open SPEC-001-2 --by <votre-nom>/);
  assert.match(file[2].commande, /mission approve MISSION-001/);
  assert.match(file[3].commande, /mission checkpoint MISSION-002/);
  assert.ok(file.every((d) => d.commande.startsWith('npx aiad-sdd ')));
});

test('decisions — un contrat invalide renvoie vers le plan, pas vers l\'approbation', () => {
  const file = decisions([], [{ id: 'MISSION-009', statut: 'brouillon', detail: { motifs: ['Contrat invalide :', 'Budget non fixé.'] } }]);
  assert.match(file[0].titre, /à compléter/);
  assert.match(file[0].commande, /mission plan MISSION-009/);
});

test('decisions — rien à décider quand tout est ouvert et actif', () => {
  assert.deepEqual(decisions([{ spec: 'S', etat: 'ouverte' }], [{ id: 'M', statut: 'active', detail: { arrets: [] } }]), []);
});

test('etatProjet — rend les verdicts du CLI et le journal, sans rien calculer', () => {
  const { racine, env } = monter();
  ecrire(racine, '.timonier/journal.jsonl', '{"ts":"2026-12-14T08:00:00Z","type":"ecriture","cible":"a.js","verdict":"refuse"}\nligne cassée\n{"ts":"2026-12-14T08:01:00Z","type":"ecriture","cible":"b.js","verdict":"autorise"}\n');
  const s = etatProjet(racine, { env });
  assert.equal(s.aiad, '2.0.0');
  assert.equal(s.lisible, true);
  assert.deepEqual(s.gates, GATES);
  assert.deepEqual(s.missions.map((m) => m.detail.verdict), ['JNSP', 'CONDITIONAL']);
  assert.equal(s.decisions.length, 5);
  assert.deepEqual(s.journal.map((j) => j.cible), ['b.js', 'a.js']);
});

test('etatProjet — CLI muet : état déclaré illisible, aucune décision inventée', () => {
  const racine = projet();
  const env = { ...process.env, TIMONIER_AIAD_BIN: join(racine, 'absent.mjs') };
  const s = etatProjet(racine, { env });
  assert.equal(s.lisible, false);
  assert.deepEqual([s.gates, s.missions, s.decisions], [[], [], []]);
  assert.deepEqual(lireJournal(racine), []);
});

test('board — sert la page et l\'état, refuse l\'écriture et les hôtes tiers', async () => {
  const { racine, env } = monter();
  const { serveur, url } = await demarrer(racine, { port: 0, env });
  try {
    const page = await fetch(url);
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-security-policy'), /default-src 'none'/);
    assert.match(await page.text(), /Décisions qui vous attendent/);
    const etat = await (await fetch(`${url}api/etat`)).json();
    assert.equal(etat.decisions.length, 5);
    assert.equal((await fetch(`${url}api/etat`, { method: 'POST' })).status, 405);
    assert.equal((await fetch(`${url}inconnu`)).status, 404);
    const { request } = await import('node:http');
    const statut = await new Promise((ok) => { request(url, { headers: { Host: 'evil.example' } }, (r) => { r.resume(); ok(r.statusCode); }).end(); });
    assert.equal(statut, 403);
  } finally {
    serveur.close();
  }
});

test('cli — version, aide, status --json, commande inconnue', () => {
  const { racine, env } = monter();
  const lancer = (...args) => spawnSync(process.execPath, [BIN, ...args], { cwd: racine, env, encoding: 'utf-8' });
  assert.match(lancer('--version').stdout, /^timonier \d+\.\d+\.\d+/);
  assert.match(lancer('help').stdout, /n'ouvre aucune Gate/);
  const s = lancer('status', '--json');
  assert.equal(s.status, 0);
  assert.equal(JSON.parse(s.stdout).decisions.length, 5);
  assert.match(lancer('status').stdout, /Décisions en attente : 5/);
  assert.equal(lancer('inconnue').status, 1);
  assert.equal(lancer('board', '--port', 'abc').status, 1);
});

test('cli — start sans OpenCode : message clair, code 1', () => {
  const { racine, env } = monter();
  const r = spawnSync(process.execPath, [BIN], { cwd: racine, env: { ...env, TIMONIER_OPENCODE_BIN: join(racine, 'absent') }, encoding: 'utf-8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /OpenCode est introuvable/);
});
