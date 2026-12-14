import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { ecrire, entete, epurer, lire } from '../lib/jsonc.js';

test('lire — commentaires de ligne, de bloc et virgules finales', () => {
  const texte = '// en-tête\n{\n  /* bloc */ "a": 1, // fin\n  "b": [1, 2,],\n}\n';
  assert.deepEqual(lire(texte), { a: 1, b: [1, 2] });
});

test('lire — ne touche pas au contenu des chaînes', () => {
  const texte = '{ "url": "https://opencode.ai/config.json", "motif": "a, }", "c": "x /* y */", "d": "q\\"//z" }';
  assert.deepEqual(lire(texte), { url: 'https://opencode.ai/config.json', motif: 'a, }', c: 'x /* y */', d: 'q"//z' });
});

test('epurer — un JSON strict ressort identique', () => {
  const texte = JSON.stringify({ a: [1, { b: 'c' }] }, null, 2);
  assert.equal(epurer(texte), texte);
});

test('ecrire — conserve l\'en-tête de commentaires et rend un fichier relisible', () => {
  const origine = '// DO NOT EDIT\n// deuxième ligne\n{ "a": 1 }\n';
  const sortie = ecrire({ a: 1, b: 2 }, origine);
  assert.ok(sortie.startsWith('// DO NOT EDIT\n// deuxième ligne\n{'));
  assert.deepEqual(lire(sortie), { a: 1, b: 2 });
});

test('entete — vide quand le fichier commence par l\'objet ou par autre chose qu\'un commentaire', () => {
  assert.equal(entete('{ "a": 1 }'), '');
  assert.equal(entete('texte { "a": 1 }'), '');
});

test('lire — un fichier invalide lève une erreur', () => {
  assert.throws(() => lire('{ "a": }'));
});
