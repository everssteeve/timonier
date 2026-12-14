import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { chmodSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { diagnostiquer } from '../lib/doctor.js';
import { initialiser } from '../lib/init.js';
import { fauxAiad, projet } from './aide.js';

/** Faux OpenCode : répond à --version, `debug config` et `agent list`. */
function fauxOpencode(racine, { agents = ['aiad-pe', 'aiad-relecteur', 'aiad-verificateur'], config = true } = {}) {
  const chemin = join(racine, 'faux-opencode');
  writeFileSync(chemin, `#!/usr/bin/env node
const a = process.argv.slice(2).join(' ');
if (a === '--version') console.log('1.19.6');
else if (a === 'debug config') { ${config ? "console.log(require('fs').readFileSync('opencode.jsonc','utf-8').replace(/^\\/\\/.*$/mg,'').replace(/,(\\s*[}\\]])/g,'$1'))" : 'process.exit(1)'}; }
else if (a === 'agent list') console.log(${JSON.stringify(agents)}.map((n) => n + ' (primary)').join('\\n'));
`);
  chmodSync(chemin, 0o755);
  return chemin;
}

function monter(options) {
  const racine = projet();
  const env = { ...process.env, TIMONIER_AIAD_BIN: fauxAiad(racine) };
  initialiser(racine, { env });
  return { racine, env: { ...env, TIMONIER_OPENCODE_BIN: fauxOpencode(racine, options) } };
}

test('doctor — tout branché : PASS', () => {
  const { racine, env } = monter();
  const r = diagnostiquer(racine, { env });
  assert.equal(r.code, 0, JSON.stringify(r.controles.filter((c) => c.etat !== 'ok')));
});

test('doctor — OpenCode absent : FAIL, et la configuration est dite non vérifiable', () => {
  const { racine, env } = monter();
  const r = diagnostiquer(racine, { env: { ...env, TIMONIER_OPENCODE_BIN: join(racine, 'absent') } });
  assert.equal(r.code, 1);
  assert.equal(r.controles.find((c) => c.nom === 'OpenCode installé').etat, 'ko');
  assert.equal(r.controles.find((c) => c.nom === 'Configuration chargée par OpenCode').etat, 'inconnu');
});

test('doctor — agent manquant, plugin modifié et garde affaibli sont signalés', () => {
  const { racine, env } = monter({ agents: ['aiad-pe'] });
  writeFileSync(join(racine, '.opencode/plugins/timonier.js'), '// vidé');
  writeFileSync(join(racine, 'timonier.json'), JSON.stringify({ garde: 'inactif' }));
  const r = diagnostiquer(racine, { env });
  const etat = (nom) => r.controles.find((c) => c.nom === nom).etat;
  assert.equal(r.code, 1);
  assert.deepEqual([etat('Plugin de garde'), etat('Garde de Gate'), etat('Agents AIAD vus par OpenCode')], ['ko', 'ko', 'ko']);
});

test('doctor — configuration qu\'OpenCode ne charge pas : FAIL', () => {
  const { racine, env } = monter({ config: false });
  const r = diagnostiquer(racine, { env });
  assert.equal(r.controles.find((c) => c.nom === 'Configuration chargée par OpenCode').etat, 'ko');
});
