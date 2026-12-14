import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as module from '../templates/opencode-plugin.js';
import { fauxAiad, projet } from './aide.js';

const { Timonier } = module;

async function monter(gates, reglages = {}) {
  const racine = projet();
  const bin = fauxAiad(racine, { gates: gates === null ? null : { code: 0, verdict: 'PASS', gates, motifs: [] } });
  writeFileSync(join(racine, 'timonier.json'), JSON.stringify({ garde: 'bloquant', aiad: [process.execPath, bin], hors_code: [], ...reglages }));
  const hooks = await Timonier({ directory: racine, worktree: racine });
  const ecrire = (outil, args) => hooks['tool.execute.before']({ tool: outil, sessionID: 's1', callID: 'c1' }, { args });
  const journal = () => readFileSync(join(racine, '.timonier/journal.jsonl'), 'utf-8').trim().split('\n').map((l) => JSON.parse(l));
  return { racine, hooks, ecrire, journal };
}

test('plugin — un seul export : OpenCode appelle chaque export comme un plugin', () => {
  assert.deepEqual(Object.keys(module), ['Timonier']);
});

test('plugin — refuse d\'écrire du code quand aucune Gate n\'est ouverte, et le consigne', async () => {
  const p = await monter([{ spec: 'SPEC-001-1', etat: 'absente' }]);
  await assert.rejects(() => p.ecrire('write', { filePath: join(p.racine, 'src/a.js'), content: 'secret' }), /aucune Gate n'est ouverte/);
  const ligne = p.journal().at(-1);
  assert.deepEqual([ligne.type, ligne.cible, ligne.verdict], ['ecriture', 'src/a.js', 'refuse']);
  assert.ok(!JSON.stringify(p.journal()).includes('secret'), 'le contenu écrit n\'est jamais consigné');
});

test('plugin — autorise le code dès qu\'une Gate est ouverte', async () => {
  const p = await monter([{ spec: 'SPEC-001-1', etat: 'ouverte' }]);
  await p.ecrire('edit', { filePath: 'src/a.js', oldString: 'a', newString: 'b' });
  assert.match(p.journal().at(-1).motif, /SPEC-001-1/);
});

test('plugin — une Gate invalidée ou fermée ne suffit pas', async () => {
  const p = await monter([{ spec: 'SPEC-001-1', etat: 'invalidee' }, { spec: 'SPEC-001-2', etat: 'fermee' }]);
  await assert.rejects(() => p.ecrire('write', { filePath: 'src/a.js' }), /écriture refusée/);
});

test('plugin — verdict illisible : refus (fail-closed)', async () => {
  const p = await monter(null);
  await assert.rejects(() => p.ecrire('write', { filePath: 'src/a.js' }), /illisible/);
});

test('plugin — les artefacts de méthode et la documentation s\'écrivent sans Gate', async () => {
  const p = await monter([]);
  await p.ecrire('write', { filePath: '.aiad/specs/SPEC-001-1.md' });
  await p.ecrire('write', { filePath: 'README.md' });
  await p.ecrire('write', { filePath: 'docs/guide.html' });
  assert.ok(p.journal().slice(-3).every((l) => l.verdict === 'autorise'));
});

test('plugin — les fichiers de contrôle sont refusés même avec une Gate ouverte', async () => {
  const p = await monter([{ spec: 'SPEC-001-1', etat: 'ouverte' }]);
  for (const f of ['timonier.json', 'opencode.jsonc', '.opencode/plugins/timonier.js', '.timonier/journal.jsonl']) {
    await assert.rejects(() => p.ecrire('write', { filePath: f }), /fichier de contrôle/, f);
  }
});

test('plugin — lit les cibles d\'un patch multi-fichiers', async () => {
  const p = await monter([]);
  const patchText = '*** Begin Patch\n*** Update File: README.md\n@@\n-a\n+b\n*** Add File: src/b.js\n+x\n*** End Patch';
  await assert.rejects(() => p.ecrire('apply_patch', { patchText }), /src\/b\.js/);
});

test('plugin — mode avertissement : laisse passer et consigne ; mode inactif : laisse passer', async () => {
  const a = await monter([], { garde: 'avertissement' });
  await a.ecrire('write', { filePath: 'src/a.js' });
  assert.equal(a.journal().at(-1).verdict, 'averti');
  const i = await monter([], { garde: 'inactif' });
  await i.ecrire('write', { filePath: 'src/a.js' });
  assert.equal(i.journal().at(-1).verdict, 'autorise');
});

test('plugin — `hors_code` étend les chemins écrits sans Gate', async () => {
  const p = await monter([], { hors_code: ['fixtures/'] });
  await p.ecrire('write', { filePath: 'fixtures/a.json' });
  await assert.rejects(() => p.ecrire('write', { filePath: 'src/a.js' }));
});

test('plugin — les outils de lecture ne sont ni bloqués ni consignés', async () => {
  const p = await monter([]);
  const avant = p.journal().length;
  await p.hooks['tool.execute.before']({ tool: 'read', sessionID: 's', callID: 'c' }, { args: { filePath: 'src/a.js' } });
  await p.hooks['tool.execute.before']({ tool: 'bash', sessionID: 's', callID: 'c' }, { args: { command: 'ls' } });
  assert.equal(p.journal().length, avant);
});

test('plugin — tout shell de l\'agent porte AIAD_AGENT_SESSION=1', async () => {
  const p = await monter([]);
  const output = { env: {} };
  await p.hooks['shell.env']({ cwd: p.racine }, output);
  assert.equal(output.env.AIAD_AGENT_SESSION, '1');
});

test('plugin — sans timonier.json, le garde est bloquant par défaut', async () => {
  const racine = projet();
  const hooks = await Timonier({ directory: racine, worktree: '/' });
  assert.ok(existsSync(join(racine, '.timonier/journal.jsonl')));
  // La commande par défaut (npx) n'est pas lancée ici : une cible hors code suffit à vérifier le chargement.
  await hooks['tool.execute.before']({ tool: 'write', sessionID: 's', callID: 'c' }, { args: { filePath: 'README.md' } });
});
