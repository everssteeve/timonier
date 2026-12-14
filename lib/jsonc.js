// Timonier — lecture et écriture de fichiers JSONC (commentaires, virgules finales).
//
// OpenCode accepte `opencode.jsonc`, et `aiad-sdd emit-rules` y place un en-tête
// en commentaire. On lit sans dépendance, et on réécrit en conservant cet en-tête.

/** Retire commentaires et virgules finales sans toucher au contenu des chaînes. */
export function epurer(texte) {
  let out = '';
  let i = 0;
  let chaine = false;
  while (i < texte.length) {
    const c = texte[i];
    const d = texte[i + 1];
    if (chaine) {
      out += c;
      if (c === '\\') { out += d ?? ''; i += 2; continue; }
      if (c === '"') chaine = false;
      i += 1;
    } else if (c === '"') {
      chaine = true; out += c; i += 1;
    } else if (c === '/' && d === '/') {
      while (i < texte.length && texte[i] !== '\n') i += 1;
    } else if (c === '/' && d === '*') {
      i += 2;
      while (i < texte.length && !(texte[i] === '*' && texte[i + 1] === '/')) i += 1;
      i += 2;
    } else {
      out += c; i += 1;
    }
  }
  // Virgules finales : hors chaînes uniquement.
  let res = '';
  chaine = false;
  for (let j = 0; j < out.length; j += 1) {
    const c = out[j];
    if (chaine) {
      res += c;
      if (c === '\\') { res += out[j + 1] ?? ''; j += 1; } else if (c === '"') chaine = false;
      continue;
    }
    if (c === '"') { chaine = true; res += c; continue; }
    if (c === ',') {
      let k = j + 1;
      while (k < out.length && /\s/.test(out[k])) k += 1;
      if (out[k] === '}' || out[k] === ']') continue;
    }
    res += c;
  }
  return res;
}

/** @returns {any} l'objet décrit par le texte JSONC */
export function lire(texte) {
  return JSON.parse(epurer(texte));
}

/** En-tête de commentaires placé avant la première accolade (conservé à l'écriture). */
export function entete(texte) {
  const i = texte.indexOf('{');
  if (i <= 0) return '';
  const avant = texte.slice(0, i);
  return /^\s*(\/\/.*\n|\/\*[\s\S]*?\*\/\s*|\s)*$/.test(avant) ? avant : '';
}

/** Sérialise `objet` en reprenant l'en-tête de `texteOrigine` s'il y en a un. */
export function ecrire(objet, texteOrigine = '') {
  return `${entete(texteOrigine)}${JSON.stringify(objet, null, 2)}\n`;
}
