// Timonier Équipe — serveur HTTP auto-hébergé.
//
// Il lit, il n'écrit pas dans les dépôts (hors branches `timonier/…` des
// exécutions, si elles sont activées). Aucune route n'ouvre de Gate ni
// n'approuve de mission. Aucun appel sortant : ni télémétrie, ni service tiers.
// TLS : à poser devant, par un proxy inverse de l'établissement.

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { spawn } from 'node:child_process';
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { compteDuJeton, lireComptes, verifierMotDePasse } from './comptes.js';
import { fichierDonnees } from './config.js';
import { constats } from './constats.js';
import { creerFile, demander, lireSortie, listerExecutions } from './executions.js';
import { ajouter, lireJournal, verifier } from './journal.js';
import { lirePiece, lireRegistre } from './registre.js';
import { COOKIE, enteteCookie, lireCookie, lireSession, ouvrirSession } from './session.js';
import { vueConnexion, vueConstats, vueDepot, vueDossier, vueExecutions, vueJournal, vueRegistre, page, e } from './vues.js';

const BIN = fileURLToPath(new URL('../../bin/timonier.js', import.meta.url));
const ENTETES = {
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin', // le navigateur envoie alors son origine sur nos propres formulaires
  'Cache-Control': 'no-store',
};

/** Secret de session, créé au premier démarrage (mode 0600). */
export function secretServeur(config) {
  const f = fichierDonnees(config, 'secret');
  if (!existsSync(f)) { writeFileSync(f, randomBytes(48).toString('base64url'), { mode: 0o600 }); chmodSync(f, 0o600); }
  return readFileSync(f, 'utf-8').trim();
}

function lireCorps(req, max) {
  return new Promise((resolve, reject) => {
    let taille = 0;
    const morceaux = [];
    req.on('data', (m) => { taille += m.length; if (taille > max) { reject(new Error('trop-gros')); req.destroy(); } else morceaux.push(m); });
    req.on('end', () => resolve(Buffer.concat(morceaux).toString('utf-8')));
    req.on('error', reject);
  });
}

/** Limite les essais de connexion : 5 échecs par nom ou par adresse, puis 15 minutes d'attente. */
function creerFrein(max = 5, fenetreMs = 15 * 60000) {
  const echecs = new Map();
  const etat = (cle, t) => { const x = echecs.get(cle); return x && t - x.debut < fenetreMs ? x : null; };
  return {
    bloque: (cles, t = Date.now()) => cles.some((c) => (etat(c, t)?.n || 0) >= max),
    echec: (cles, t = Date.now()) => { for (const c of cles) { const x = etat(c, t) || { n: 0, debut: t }; x.n += 1; echecs.set(c, x); } },
    succes: (cles) => { for (const c of cles) echecs.delete(c); },
  };
}

/**
 * @param {object} config configuration chargée
 * @param {{ secure?: boolean, env?: object, synchroniser?: () => void }} [options]
 */
export function creerServeur(config, options = {}) {
  const secret = options.secret || secretServeur(config);
  const frein = creerFrein();
  const file = creerFile(config, () => lireRegistre(config), { env: options.env });
  const jetonForm = (cookie) => createHmac('sha256', secret).update(`form:${cookie}`).digest('base64url');
  const memeJeton = (a, b) => { const x = Buffer.from(String(a || '')); const y = Buffer.from(String(b || '')); return x.length === y.length && timingSafeEqual(x, y); };

  let syncEnCours = false;
  const synchroniser = options.synchroniser || (() => {
    if (syncEnCours) return;
    syncEnCours = true;
    const enfant = spawn(process.execPath, [BIN, 'equipe', 'sync', '--config', config.fichier], { stdio: 'ignore', env: options.env || process.env });
    enfant.on('close', () => { syncEnCours = false; });
    enfant.on('error', () => { syncEnCours = false; });
  });

  const html = (res, code, corps, entetes = {}) => { res.writeHead(code, { ...ENTETES, 'Content-Type': 'text/html; charset=utf-8', ...entetes }); res.end(corps); };
  const json = (res, code, objet) => { res.writeHead(code, { ...ENTETES, 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(objet)); };
  const rediriger = (res, vers, entetes = {}) => { res.writeHead(303, { ...ENTETES, Location: vers, ...entetes }); res.end(); };
  const erreur = (res, code, titre, texte, ctx = {}) => html(res, code, page({ titre, corps: `<section><h1>${e(titre)}</h1><p class="sous">${e(texte)}</p></section>`, ...ctx }));

  async function traiter(req, res) {
    const url = new URL(req.url, 'http://local');
    const chemin = url.pathname;
    const methode = req.method;

    if (chemin === '/api/sante' && methode === 'GET') return json(res, 200, { ok: true });

    // API des postes : jeton porteur, jamais de cookie.
    if (chemin.startsWith('/api/')) {
      const porteur = /^Bearer (.+)$/.exec(req.headers.authorization || '');
      const compte = porteur ? compteDuJeton(config, porteur[1]) : null;
      if (!compte) return json(res, 401, { erreur: 'Jeton absent ou inconnu.' });
      if (chemin === '/api/journal' && methode === 'POST') {
        if (!compte.roles.includes('pe')) return json(res, 403, { erreur: 'Rôle pe requis pour envoyer un journal.' });
        let corps;
        try { corps = JSON.parse(await lireCorps(req, 256 * 1024)); } catch { return json(res, 400, { erreur: 'Corps JSON attendu, 256 Ko au plus.' }); }
        if (!Array.isArray(corps?.evenements) || corps.evenements.length > 500) return json(res, 400, { erreur: 'evenements : tableau de 500 entrées au plus.' });
        if (!config.depots.some((d) => d.id === corps.depot)) return json(res, 400, { erreur: 'Dépôt inconnu de ce serveur.' });
        return json(res, 200, { ecrits: ajouter(config, { utilisateur: compte.nom, depot: corps.depot, evenements: corps.evenements }) });
      }
      if (chemin === '/api/registre' && methode === 'GET') return json(res, 200, lireRegistre(config));
      return json(res, 404, { erreur: 'Route inconnue.' });
    }

    if (!['GET', 'POST'].includes(methode)) return erreur(res, 405, 'Méthode refusée', 'Ce serveur ne répond qu\'à GET et POST.');

    const cookie = lireCookie(req.headers.cookie);
    const nom = lireSession(secret, cookie);
    const compte = nom ? lireComptes(config).find((u) => u.nom === nom) || null : null;

    // Toute écriture par formulaire vient de la même origine.
    if (methode === 'POST') {
      const origine = req.headers.origin;
      let hote = null;
      try { hote = origine ? new URL(origine).host : null; } catch { hote = ''; }
      if (origine && hote !== req.headers.host) return erreur(res, 403, 'Origine refusée', 'Cette demande ne vient pas de ce serveur.');
    }

    if (chemin === '/connexion') {
      if (methode === 'GET') return compte ? rediriger(res, '/') : html(res, 200, vueConnexion({}));
      const champs = new URLSearchParams(await lireCorps(req, 8 * 1024).catch(() => ''));
      const cles = [`n:${String(champs.get('nom') || '').toLowerCase()}`, `a:${req.socket.remoteAddress}`];
      if (frein.bloque(cles)) return html(res, 429, vueConnexion({ erreur: 'Trop d\'essais. Réessayez dans 15 minutes.' }));
      const ok = verifierMotDePasse(config, champs.get('nom'), champs.get('mdp'));
      if (!ok) { frein.echec(cles); return html(res, 401, vueConnexion({ erreur: 'Nom ou mot de passe incorrect.' })); }
      frein.succes(cles);
      return rediriger(res, '/', { 'Set-Cookie': enteteCookie(ouvrirSession(secret, ok.nom), { secure: options.secure }) });
    }

    if (!compte) return rediriger(res, '/connexion', cookie ? { 'Set-Cookie': enteteCookie('', { effacer: true, secure: options.secure }) } : {});
    const jeton = jetonForm(cookie);
    const ctx = { compte, jeton };
    const registre = lireRegistre(config);
    const comptes = lireComptes(config);
    const faits = constats(registre, comptes, config.politiques);

    if (methode === 'POST') {
      const champs = new URLSearchParams(await lireCorps(req, 8 * 1024).catch(() => ''));
      if (!memeJeton(champs.get('jeton'), jeton)) return erreur(res, 403, 'Formulaire expiré', 'Rechargez la page puis recommencez.', ctx);
      if (chemin === '/deconnexion') return rediriger(res, '/connexion', { 'Set-Cookie': enteteCookie('', { effacer: true, secure: options.secure }) });
      if (chemin === '/synchroniser') {
        if (!compte.roles.includes('admin') && !compte.roles.includes('pe')) return erreur(res, 403, 'Refusé', 'Rôle admin ou pe requis.', ctx);
        synchroniser();
        return rediriger(res, '/');
      }
      if (chemin === '/executions') {
        if (!compte.roles.includes('pe')) return erreur(res, 403, 'Refusé', 'Seul un compte au rôle pe peut demander une exécution.', ctx);
        const job = demander(config, registre, { depot: champs.get('depot'), mission: champs.get('mission'), lot: champs.get('lot'), demandeur: compte.nom }, { env: options.env });
        ajouter(config, { utilisateur: compte.nom, depot: job.depot, evenements: [{ type: 'execution.demande', cible: `${job.mission} ${job.lot}`, verdict: job.etat === 'refusee' ? 'refuse' : 'autorise', motif: job.motifs.join(' ') || `exécution ${job.id}` }] });
        if (job.etat === 'en-attente') file.avancer();
        return rediriger(res, `/executions?job=${job.id}`);
      }
      return erreur(res, 404, 'Page inconnue', 'Cette adresse ne correspond à rien.', ctx);
    }

    if (chemin === '/') return html(res, 200, vueRegistre({ registre, constats: faits, ...ctx }));
    if (chemin === '/constats') return html(res, 200, vueConstats({ constats: faits, comptes, ...ctx }));
    if (chemin === '/journal') return html(res, 200, vueJournal({ entrees: lireJournal(config), integrite: verifier(config), ...ctx }));
    if (chemin === '/executions') {
      const id = url.searchParams.get('job');
      const executions = listerExecutions(config);
      const job = id ? executions.find((j) => j.id === id) : null;
      return html(res, 200, vueExecutions({ executions, registre, actif: config.executions.actif, peutDemander: compte.roles.includes('pe'), sortie: job ? lireSortie(config, job.id) : null, message: job?.etat === 'refusee' ? `Demande refusée. ${job.motifs.join(' ')}` : null, ...ctx }));
    }
    const m = /^\/depot\/([a-z0-9-]+)(?:\/dossier\/([A-Za-z0-9._-]+))?$/.exec(chemin);
    if (m) {
      const depot = registre.depots.find((d) => d.id === m[1]);
      if (!depot) return erreur(res, 404, 'Dépôt inconnu', 'Ce dépôt n\'est pas dans le registre.', ctx);
      if (!m[2]) return html(res, 200, vueDepot({ depot, constats: faits, ...ctx }));
      const dossier = (depot.dossiers || []).find((d) => d.spec === m[2] && !d.illisible);
      if (!dossier) return erreur(res, 404, 'Dossier introuvable', 'Aucun dossier de preuves lisible pour cette SPEC.', ctx);
      const demandee = url.searchParams.get('piece');
      const piece = demandee ? { chemin: demandee, ...lirePiece(depot, dossier.spec, demandee) } : null;
      return html(res, 200, vueDossier({ depot, dossier, piece, ...ctx }));
    }
    return erreur(res, 404, 'Page inconnue', 'Cette adresse ne correspond à rien.', ctx);
  }

  const serveur = createServer((req, res) => {
    traiter(req, res).catch((err) => {
      if (res.headersSent) { res.end(); return; }
      const trop = err?.message === 'trop-gros';
      res.writeHead(trop ? 413 : 500, { ...ENTETES, 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(trop ? 'Corps trop volumineux.' : 'Erreur interne.');
    });
  });
  serveur.synchroniser = synchroniser;
  serveur.file = file;
  return serveur;
}

/** Démarre le serveur et la synchronisation périodique. */
export function demarrer(config, { port = 4520, hote = '127.0.0.1', secure = false, periodeMin = 5, env } = {}) {
  const serveur = creerServeur(config, { secure, env });
  serveur.synchroniser();
  const minuteur = setInterval(() => serveur.synchroniser(), periodeMin * 60000);
  minuteur.unref();
  serveur.file.avancer();
  return new Promise((resolve, reject) => {
    serveur.once('error', reject);
    serveur.listen(port, hote, () => resolve({ serveur, url: `http://${hote}:${serveur.address().port}` }));
  });
}
