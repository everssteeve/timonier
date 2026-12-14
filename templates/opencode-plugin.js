// Timonier — plugin OpenCode (installé dans .opencode/plugins/timonier.js par `timonier init`).
// NE PAS ÉDITER dans un projet : relancer `timonier init` pour le régénérer.
//
// Rôle : faire respecter par le harness ce que l'agent a reçu comme consigne.
//   1. Pas d'écriture de code applicatif sans Gate ouverte par un humain.
//      Le verdict vient du CLI `aiad-sdd gate list --json` : rien n'est évalué ici.
//   2. L'agent ne modifie ni ce plugin, ni sa configuration, ni le journal.
//   3. Tout shell lancé par l'agent porte AIAD_AGENT_SESSION=1 : le CLI y refuse
//      les décisions réservées à l'humain (ouvrir une Gate, approuver une mission).
//   4. Chaque appel d'outil d'écriture est consigné dans .timonier/journal.jsonl
//      (outil, cible, verdict), sans le contenu écrit.
//
// Limite connue : une écriture faite par une commande shell (`echo > fichier`)
// n'est pas vue par ce garde. Les règles de permission d'opencode.jsonc et le
// hook pre-commit d'aiad-sdd restent les barrières pour ce chemin.
//
// Un seul export : OpenCode appelle chaque fonction exportée comme un plugin.

import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, relative, sep } from 'node:path';

const OUTILS_ECRITURE = new Set(['edit', 'write', 'multiedit', 'patch', 'apply_patch']);
const PROTEGES = ['timonier.json', 'opencode.json', 'opencode.jsonc', '.opencode/plugins/', '.timonier/'];
const HORS_CODE = ['.aiad/', '.opencode/', '.claude/', 'docs/'];
const EXT_HORS_CODE = ['.md', '.mdx', '.txt'];
const DUREE_CACHE_MS = 5000;

export const Timonier = async ({ directory, worktree }) => {
  const racine = worktree && worktree !== '/' ? worktree : directory;
  let cache = { quand: 0, valeur: null };

  function config() {
    const defaut = { garde: 'bloquant', aiad: ['npx', '--yes', 'aiad-sdd@^2'], hors_code: [] };
    try {
      const lu = JSON.parse(readFileSync(join(racine, 'timonier.json'), 'utf-8'));
      return { ...defaut, ...lu };
    } catch {
      return defaut;
    }
  }

  function journal(entree) {
    try {
      const dossier = join(racine, '.timonier');
      if (!existsSync(dossier)) mkdirSync(dossier, { recursive: true });
      appendFileSync(join(dossier, 'journal.jsonl'), `${JSON.stringify({ ts: new Date().toISOString(), ...entree })}\n`);
    } catch {
      // Le journal ne doit jamais faire échouer un outil.
    }
    envoyer();
  }

  // Envoi du journal au serveur d'équipe, s'il est déclaré dans timonier.json :
  //   "equipe": { "url": "https://…", "depot": "<id>", "jeton_env": "TIMONIER_EQUIPE_JETON" }
  // Le jeton vient de l'environnement, jamais d'un fichier du dépôt. Un curseur
  // retient ce qui est parti : une panne du serveur retarde l'envoi, sans rien perdre.
  let envoiEnCours = false;
  async function envoyer() {
    const eq = config().equipe;
    const jeton = eq && process.env[eq.jeton_env || 'TIMONIER_EQUIPE_JETON'];
    if (!eq?.url || !eq.depot || !jeton || envoiEnCours) return;
    envoiEnCours = true;
    let reste = false;
    try {
      const curseur = join(racine, '.timonier', 'envoye');
      const lignes = readFileSync(join(racine, '.timonier', 'journal.jsonl'), 'utf-8').split('\n').filter(Boolean);
      const deja = existsSync(curseur) ? Number(readFileSync(curseur, 'utf-8')) || 0 : 0;
      const lot = lignes.slice(deja, deja + 200);
      if (lot.length === 0) return;
      const evenements = lot.map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
      const r = await fetch(new URL('/api/journal', eq.url), { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jeton}` }, body: JSON.stringify({ depot: eq.depot, evenements }), signal: AbortSignal.timeout(5000) });
      if (r.ok) {
        writeFileSync(curseur, String(deja + lot.length));
        reste = true; // des lignes ont pu s'ajouter pendant l'envoi
      }
    } catch {
      // Serveur injoignable : on réessaiera au prochain événement.
    } finally {
      envoiEnCours = false;
    }
    if (reste) envoyer();
  }

  function relatif(chemin) {
    const abs = isAbsolute(chemin) ? chemin : join(racine, chemin);
    return relative(racine, abs).split(sep).join('/');
  }

  /** Fichiers visés par un appel d'outil d'écriture. */
  function cibles(outil, args) {
    if (!args) return [];
    if (typeof args.filePath === 'string') return [relatif(args.filePath)];
    if (typeof args.path === 'string' && outil !== 'bash') return [relatif(args.path)];
    const patch = args.patchText || args.patch;
    if (typeof patch === 'string') {
      return [...patch.matchAll(/^\*\*\* (?:Add|Update|Delete) File: (.+)$/gm)].map((m) => relatif(m[1].trim()));
    }
    return [];
  }

  const commence = (chemin, prefixes) => prefixes.some((p) => (p.endsWith('/') ? chemin.startsWith(p) : chemin === p));

  /** Demande au CLI l'état des Gates. `null` = verdict illisible. */
  function gates(cfg) {
    const maintenant = Date.now();
    if (cache.valeur !== null && maintenant - cache.quand < DUREE_CACHE_MS) return cache.valeur;
    const [bin, ...debut] = cfg.aiad;
    const r = spawnSync(bin, [...debut, 'gate', 'list', '--json'], { cwd: racine, encoding: 'utf-8', timeout: 60000 });
    let valeur = null;
    try {
      const sortie = r.stdout || '';
      valeur = JSON.parse(sortie.slice(sortie.indexOf('{'))).gates;
      if (!Array.isArray(valeur)) valeur = null;
    } catch {
      valeur = null;
    }
    cache = { quand: maintenant, valeur };
    return valeur;
  }

  journal({ type: 'plugin.charge', garde: config().garde });

  return {
    'shell.env': async (_input, output) => {
      output.env.AIAD_AGENT_SESSION = '1';
    },

    'tool.execute.before': async (input, output) => {
      if (!OUTILS_ECRITURE.has(input.tool)) return;
      const cfg = config();
      const visees = cibles(input.tool, output && output.args);

      for (const cible of visees) {
        if (cible.startsWith('..')) continue; // hors projet : laissé aux permissions d'OpenCode
        if (commence(cible, PROTEGES)) {
          journal({ type: 'ecriture', outil: input.tool, cible, verdict: 'refuse', motif: 'fichier protégé', session: input.sessionID });
          throw new Error(`Timonier : ${cible} est un fichier de contrôle. Seul un humain le modifie, hors de la session de l'agent.`);
        }
      }

      const code = visees.filter((c) => !c.startsWith('..')
        && !commence(c, [...HORS_CODE, ...cfg.hors_code])
        && !EXT_HORS_CODE.some((e) => c.endsWith(e)));
      if (code.length === 0 || cfg.garde === 'inactif') {
        for (const cible of visees) journal({ type: 'ecriture', outil: input.tool, cible, verdict: 'autorise', motif: code.length === 0 ? 'hors code' : 'garde inactif', session: input.sessionID });
        return;
      }

      const liste = gates(cfg);
      const ouvertes = (liste || []).filter((g) => g.etat === 'ouverte').map((g) => g.spec);
      if (ouvertes.length > 0) {
        for (const cible of code) journal({ type: 'ecriture', outil: input.tool, cible, verdict: 'autorise', motif: `Gate ouverte : ${ouvertes.join(', ')}`, session: input.sessionID });
        return;
      }

      const motif = liste === null
        ? "l'état des Gates est illisible (aiad-sdd ne répond pas)"
        : 'aucune Gate n\'est ouverte';
      for (const cible of code) journal({ type: 'ecriture', outil: input.tool, cible, verdict: cfg.garde === 'bloquant' ? 'refuse' : 'averti', motif, session: input.sessionID });
      if (cfg.garde === 'bloquant') {
        throw new Error(
          `Timonier : écriture refusée sur ${code.join(', ')} : ${motif}. `
          + 'Arrête-toi et demande à la personne responsable d\'ouvrir la Gate dans son terminal : '
          + '`npx aiad-sdd gate open <SPEC> --by <nom> --sqs <1-5>`. Ne contourne pas ce refus.',
        );
      }
    },
  };
};
