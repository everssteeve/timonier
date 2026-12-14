// Timonier — tableau de bord local : vue mission, file des décisions, journal.
//
// Serveur HTTP en lecture seule, lié à 127.0.0.1. Deux routes : la page et
// `GET /api/etat`. Aucune route n'écrit ni ne décide : ouvrir une Gate ou
// approuver une mission reste un geste humain, dans un terminal.

import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { etatProjet } from './etat.js';

const PAGE = join(dirname(fileURLToPath(import.meta.url)), '..', 'templates', 'board.html');
const SECURITE = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'",
};

/** @returns {import('node:http').Server} serveur non démarré */
export function creerServeur(racine, options = {}) {
  return createServer((req, res) => {
    // Refuse les requêtes venues d'une autre origine (rebinding DNS, page tierce).
    const hote = (req.headers.host || '').split(':')[0];
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(hote)) { res.writeHead(403, SECURITE).end('Hôte refusé'); return; }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { ...SECURITE, Allow: 'GET, HEAD' }).end('Lecture seule'); return; }
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname === '/') {
      res.writeHead(200, { ...SECURITE, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }).end(readFileSync(PAGE));
    } else if (url.pathname === '/api/etat') {
      let corps;
      try { corps = JSON.stringify(etatProjet(racine, options)); } catch (e) { res.writeHead(500, SECURITE).end(String(e.message)); return; }
      res.writeHead(200, { ...SECURITE, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }).end(corps);
    } else {
      res.writeHead(404, SECURITE).end('Introuvable');
    }
  });
}

/** Démarre le tableau de bord. @returns {Promise<{ serveur: import('node:http').Server, url: string }>} */
export function demarrer(racine, { port = 4517, ...options } = {}) {
  return new Promise((resolve, reject) => {
    const serveur = creerServeur(racine, options);
    serveur.once('error', reject);
    serveur.listen(port, '127.0.0.1', () => resolve({ serveur, url: `http://127.0.0.1:${serveur.address().port}/` }));
  });
}
