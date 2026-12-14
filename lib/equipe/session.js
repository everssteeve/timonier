// Timonier Équipe — sessions par cookie signé (HMAC-SHA256), sans stockage serveur.

import { createHmac, timingSafeEqual } from 'node:crypto';

export const COOKIE = 'te_session';
export const DUREE_S = 8 * 3600;

const signer = (secret, charge) => createHmac('sha256', secret).update(charge).digest('base64url');

/** @returns {string} valeur du cookie pour `utilisateur` */
export function ouvrirSession(secret, utilisateur, maintenant = Date.now()) {
  const charge = Buffer.from(JSON.stringify({ u: utilisateur, exp: Math.floor(maintenant / 1000) + DUREE_S })).toString('base64url');
  return `${charge}.${signer(secret, charge)}`;
}

/** @returns {string|null} nom de l'utilisateur si le cookie est authentique et non expiré */
export function lireSession(secret, valeur, maintenant = Date.now()) {
  const [charge, signature] = String(valeur || '').split('.');
  if (!charge || !signature) return null;
  const attendu = Buffer.from(signer(secret, charge));
  const recu = Buffer.from(signature);
  if (attendu.length !== recu.length || !timingSafeEqual(attendu, recu)) return null;
  try {
    const { u, exp } = JSON.parse(Buffer.from(charge, 'base64url').toString('utf-8'));
    return typeof u === 'string' && exp * 1000 > maintenant ? u : null;
  } catch {
    return null;
  }
}

export function lireCookie(entete, nom = COOKIE) {
  for (const part of String(entete || '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === nom) return v.join('=');
  }
  return null;
}

/** En-tête Set-Cookie. `secure` quand le serveur est derrière TLS. */
export function enteteCookie(valeur, { secure = false, effacer = false } = {}) {
  return `${COOKIE}=${effacer ? '' : valeur}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${effacer ? 0 : DUREE_S}${secure ? '; Secure' : ''}`;
}
