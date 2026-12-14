import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { GABARIT_PLUGIN, initialiser } from '../lib/init.js';
import { lire } from '../lib/jsonc.js';
import { reglerModele, routage } from '../lib/modeles.js';
import { fauxAiad, projet } from './aide.js';

function env(racine) {
  return { ...process.env, TIMONIER_AIAD_BIN: fauxAiad(racine) };
}

test('init — installe AIAD, le plugin, les réglages et règle la configuration OpenCode', () => {
  const racine = projet();
  const e = env(racine);
  const r = initialiser(racine, { env: e });
  assert.equal(r.code, 0, JSON.stringify(r.etapes));
  assert.ok(existsSync(join(racine, '.aiad')));
  assert.equal(readFileSync(join(racine, '.opencode/plugins/timonier.js'), 'utf-8'), readFileSync(GABARIT_PLUGIN, 'utf-8'));
  const reglages = JSON.parse(readFileSync(join(racine, 'timonier.json'), 'utf-8'));
  assert.equal(reglages.garde, 'bloquant');
  assert.deepEqual(reglages.aiad, [process.execPath, e.TIMONIER_AIAD_BIN]);
  const texte = readFileSync(join(racine, 'opencode.jsonc'), 'utf-8');
  assert.ok(texte.startsWith('// DO NOT EDIT'), 'en-tête conservé');
  const config = lire(texte);
  assert.equal(config.default_agent, 'aiad-pe');
  assert.deepEqual(config.mcp['aiad-sdd'].command, [process.execPath, e.TIMONIER_AIAD_BIN, 'mcp']);
});

test('init — relancé, conserve les réglages et l\'agent par défaut choisis', () => {
  const racine = projet();
  const e = env(racine);
  initialiser(racine, { env: e });
  writeFileSync(join(racine, 'timonier.json'), JSON.stringify({ garde: 'avertissement', aiad: ['x'], hors_code: ['gen/'] }));
  const chemin = join(racine, 'opencode.jsonc');
  const config = lire(readFileSync(chemin, 'utf-8'));
  config.default_agent = 'plan';
  writeFileSync(chemin, JSON.stringify(config));
  const r = initialiser(racine, { env: e });
  assert.equal(r.code, 0);
  assert.equal(JSON.parse(readFileSync(join(racine, 'timonier.json'), 'utf-8')).garde, 'avertissement');
  assert.equal(lire(readFileSync(chemin, 'utf-8')).default_agent, 'plan');
});

test('init — s\'arrête si le CLI aiad-sdd échoue', () => {
  const racine = projet();
  const casse = join(racine, 'casse.mjs');
  writeFileSync(casse, 'process.exit(1)');
  const r = initialiser(racine, { env: { ...process.env, TIMONIER_AIAD_BIN: casse } });
  assert.equal(r.code, 1);
  assert.ok(!existsSync(join(racine, 'timonier.json')));
});

test('models — règle puis retire le modèle d\'un rôle sans toucher au reste', () => {
  const racine = projet();
  initialiser(racine, { env: env(racine) });
  assert.ok(routage(racine).every((r) => r.modele === null));
  assert.equal(reglerModele(racine, 'relecteur', 'anthropic/claude-sonnet-5-5').ok, true);
  assert.equal(routage(racine).find((r) => r.cle === 'relecteur').modele, 'anthropic/claude-sonnet-5-5');
  const config = lire(readFileSync(join(racine, 'opencode.jsonc'), 'utf-8'));
  assert.equal(config.default_agent, 'aiad-pe');
  assert.equal(reglerModele(racine, 'relecteur', '').ok, true);
  assert.equal(lire(readFileSync(join(racine, 'opencode.jsonc'), 'utf-8')).agent, undefined);
});

test('models — refuse un rôle inconnu et un modèle mal formé', () => {
  const racine = projet();
  initialiser(racine, { env: env(racine) });
  assert.equal(reglerModele(racine, 'chef', 'a/b').ok, false);
  assert.equal(reglerModele(racine, 'pe', 'sans-fournisseur').ok, false);
});
