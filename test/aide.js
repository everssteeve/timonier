// Faux CLI aiad-sdd pour les tests : rend des sorties JSON fixes, sans réseau.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export function projet() {
  return mkdtempSync(join(tmpdir(), 'timonier-'));
}

/** Écrit un faux `aiad-sdd` dont les réponses sont données par `reponses`. */
export function fauxAiad(dossier, reponses = {}) {
  const defaut = {
    version: 'aiad-sdd v2.0.0',
    gates: { code: 0, verdict: 'PASS', gates: [], motifs: [] },
    missions: { code: 0, verdict: 'PASS', missions: [], motifs: [] },
    statuts: {},
    statutsGate: {},
    prochains: {},
    controles: {},
    ...reponses,
  };
  const chemin = join(dossier, 'faux-aiad.mjs');
  writeFileSync(chemin, `
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
const R = ${JSON.stringify(defaut)};
const a = process.argv.slice(2);
const dire = (o) => { console.log(typeof o === 'string' ? o : JSON.stringify(o)); };
if (a[0] === '--version') dire(R.version);
else if (a[0] === 'init') { mkdirSync('.aiad', { recursive: true }); dire('init ok'); }
else if (a[0] === 'emit-rules') {
  mkdirSync('.opencode/agents', { recursive: true });
  if (!existsSync('opencode.jsonc')) writeFileSync('opencode.jsonc', '// DO NOT EDIT\\n{\\n  "mcp": { "aiad-sdd": { "type": "local", "command": ["npx", "aiad-sdd", "mcp"], "enabled": true } },\\n}\\n');
  dire('emit ok');
}
else if (a[0] === 'gate' && a[1] === 'list') { if (R.gates === null) dire('panne'); else dire(R.gates); }
else if (a[0] === 'mission' && a[1] === 'list') dire(R.missions);
else if (a[0] === 'gate' && a[1] === 'status') dire(R.statutsGate[a[2]] || { code: 2, verdict: 'JNSP', motifs: ['inconnue'] });
else if (a[0] === 'mission' && a[1] === 'next') dire(R.prochains[a[2]] || { code: 2, verdict: 'JNSP', motifs: ['Mission introuvable.'], lots: [] });
else if (a[0] === 'evidence' && a[1] === 'check') dire(R.controles[a[2]] || { code: 0, verdict: 'PASS', motifs: [] });
else if (a[0] === 'mission' && a[1] === 'status') dire(R.statuts[a[2]] || { code: 2, verdict: 'JNSP', motifs: ['inconnue'] });
else { dire('commande inconnue'); process.exit(1); }
`);
  return chemin;
}

export function ecrire(racine, chemin, contenu) {
  const cible = join(racine, chemin);
  mkdirSync(join(cible, '..'), { recursive: true });
  writeFileSync(cible, contenu);
}
