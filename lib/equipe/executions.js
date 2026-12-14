// Timonier Équipe — exécutions d'agent hors du poste de travail.
//
// Un Product Engineer demande l'exécution d'un lot de mission. Le serveur :
//   1. demande au CLI si ce lot peut partir (`mission next`) : sinon, refus ;
//   2. crée un worktree et une branche `timonier/<id>` dans le dépôt du registre ;
//   3. y lance la commande d'agent configurée, avec AIAD_AGENT_SESSION=1 ;
//   4. commite le résultat sur la branche, hooks du dépôt compris.
// Il ne pousse rien, ne fusionne rien et n'ouvre aucune Gate : relire la
// branche et décider reste le travail d'une personne. Un job à la fois.
// Désactivé par défaut (`executions.actif`).

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync, createWriteStream } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { aiadJson } from '../aiad.js';
import { dossierDonnees } from './config.js';

const fichierJob = (config, id) => join(dossierDonnees(config, 'executions', id), 'job.json');
const ecrireJob = (config, job) => writeFileSync(fichierJob(config, job.id), `${JSON.stringify(job, null, 2)}\n`);

export function listerExecutions(config) {
  const racine = dossierDonnees(config, 'executions');
  return readdirSync(racine).map((id) => { try { return JSON.parse(readFileSync(join(racine, id, 'job.json'), 'utf-8')); } catch { return null; } })
    .filter(Boolean).sort((a, b) => b.demande.localeCompare(a.demande));
}

export function lireSortie(config, id, max = 64 * 1024) {
  if (!/^[0-9a-f]{12}$/.test(id)) return '';
  const f = join(config.donnees, 'executions', id, 'sortie.log');
  if (!existsSync(f)) return '';
  const t = readFileSync(f, 'utf-8');
  return t.length > max ? `[début tronqué]\n${t.slice(-max)}` : t;
}

/** Enregistre une demande. Le refus éventuel vient du CLI. */
export function demander(config, registre, { depot: depotId, mission, lot, demandeur }, options = {}) {
  const id = randomBytes(6).toString('hex');
  const job = { id, depot: depotId, mission, lot, demandeur, demande: new Date().toISOString(), etat: 'en-attente', motifs: [], branche: `timonier/${id}` };
  const refuser = (...motifs) => { Object.assign(job, { etat: 'refusee', motifs, fin: new Date().toISOString() }); ecrireJob(config, job); return job; };
  if (!config.executions.actif) return refuser('Les exécutions hors poste sont désactivées (executions.actif).');
  const depot = (registre.depots || []).find((d) => d.id === depotId);
  if (!depot?.chemin || !depot.lisible) return refuser(`Dépôt inconnu ou illisible : ${depotId}.`);
  if (!/^MISSION-\d+$/.test(mission || '') || !/^[A-Za-z0-9._-]{1,32}$/.test(lot || '')) return refuser('Mission ou lot mal formé.');
  if (!existsSync(join(depot.chemin, '.opencode', 'plugins', 'timonier.js'))) return refuser('Ce dépôt n\'a pas le garde Timonier (.opencode/plugins/timonier.js) : exécution refusée.');
  const suite = aiadJson(depot.chemin, ['mission', 'next', mission], options);
  if (!suite) return refuser('Le CLI aiad-sdd ne répond pas dans ce dépôt.');
  const propose = (suite.lots || []).find((l) => l.id === lot);
  if (!propose) return refuser(`Le CLI ne propose pas le lot ${lot}. ${(suite.motifs || []).join(' ') || 'Il est absent des prochains lots (déjà vérifié, bloqué par une dépendance, ou inconnu).'}`);
  if (propose.pret !== true) return refuser(`Le lot ${lot} ne peut pas partir : ${propose.attend || 'motif non précisé par le CLI'}`);
  const pret = propose;
  job.spec = pret.spec || null;
  ecrireJob(config, job);
  return job;
}

/** Exécute un job en attente. @returns {Promise<object>} le job à son état final */
export function executer(config, registre, job, { env = process.env } = {}) {
  const depot = registre.depots.find((d) => d.id === job.depot);
  const dossier = dossierDonnees(config, 'executions', job.id);
  const wt = join(dossier, 'wt');
  const finir = (etat, ...motifs) => { Object.assign(job, { etat, motifs: [...job.motifs, ...motifs], fin: new Date().toISOString() }); ecrireJob(config, job); return job; };
  const g = (cwd, args) => spawnSync('git', args, { cwd, encoding: 'utf-8', timeout: 120000 });

  const ajout = g(depot.chemin, ['worktree', 'add', '--quiet', '-b', job.branche, wt]);
  if (ajout.status !== 0) return Promise.resolve(finir('echec', `Worktree impossible : ${(ajout.stderr || '').trim().split('\n').pop()}`));
  Object.assign(job, { etat: 'en-cours', debut: new Date().toISOString() });
  ecrireJob(config, job);

  const consigne = `Tu travailles sur la mission ${job.mission}, lot ${job.lot}${job.spec ? ` (SPEC ${job.spec})` : ''}. Lis la SPEC, vérifie l'état de sa Gate avec les outils aiad-sdd, réalise le lot dans ce périmètre, puis lance la vérification. N'ouvre aucune Gate, ne pousse rien, ne fusionne rien. Arrête-toi au premier refus et explique-le.`;
  const [bin, ...args] = config.executions.commande;
  return new Promise((resolve) => {
    const sortie = createWriteStream(join(dossier, 'sortie.log'));
    const enfant = spawn(bin, [...args, consigne], { cwd: wt, env: { ...env, AIAD_AGENT_SESSION: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
    const minuteur = setTimeout(() => { job.motifs.push(`Délai de ${config.executions.delai_min} min dépassé : arrêt.`); enfant.kill('SIGTERM'); }, config.executions.delai_min * 60000);
    enfant.stdout.pipe(sortie, { end: false });
    enfant.stderr.pipe(sortie, { end: false });
    enfant.on('error', (e) => { clearTimeout(minuteur); sortie.end(); resolve(finir('echec', `Commande d'agent introuvable ou en erreur : ${e.message}`)); });
    enfant.on('close', (code) => {
      clearTimeout(minuteur);
      sortie.end();
      job.code = code;
      const etat = g(wt, ['status', '--porcelain']);
      job.fichiers = (etat.stdout || '').split('\n').filter(Boolean).length;
      let garde = false;
      if (job.fichiers > 0) {
        g(wt, ['add', '--all']);
        // Les hooks du dépôt (pre-commit d'aiad-sdd) s'appliquent : un refus n'est pas contourné.
        const c = g(wt, ['-c', 'user.name=Timonier Équipe (agent)', '-c', 'user.email=agent@timonier.invalid', 'commit', '--quiet', '-m', `chore(timonier): ${job.mission} ${job.lot}, exécution ${job.id} demandée par ${job.demandeur}`]);
        if (c.status !== 0) {
          garde = true;
          job.worktree = wt;
          job.motifs.push(`Commit refusé par le dépôt : ${((c.stderr || c.stdout || '').trim().split('\n').pop() || 'motif inconnu').slice(0, 300)}. Le worktree est conservé pour examen.`);
        }
      }
      job.commit = (g(wt, ['rev-parse', 'HEAD']).stdout || '').trim() || null;
      if (!garde) g(depot.chemin, ['worktree', 'remove', '--force', wt]);
      if (garde) { resolve(finir('echec')); return; }
      resolve(finir(code === 0 ? 'terminee' : 'echec', code === 0 ? `${job.fichiers} fichier(s) modifié(s) sur la branche ${job.branche}.` : `L'agent s'est arrêté avec le code ${code}.`));
    });
  });
}

/** File d'attente : un job à la fois. */
export function creerFile(config, lireRegistre, options = {}) {
  let occupe = false;
  async function avancer() {
    if (occupe) return;
    const suivant = listerExecutions(config).filter((j) => j.etat === 'en-attente').at(-1);
    if (!suivant) return;
    occupe = true;
    try { await executer(config, lireRegistre(), suivant, options); } finally { occupe = false; }
    avancer();
  }
  return { avancer, occupe: () => occupe };
}
