// Timonier Équipe — pages HTML rendues par le serveur, sans script.
//
// Tout texte venu d'un dépôt, d'un compte ou du journal passe par `e()` :
// un titre de mission ou un motif ne doit jamais devenir du balisage.

const CSS = `
:root{--paper:#f6f3ec;--sheet:#fbf9f4;--ink:#1b1d24;--muted:#5a5d68;--rule:#d9d3c4;--seal:#a3301a;--seal-soft:#f6e3dc;--proof:#1d5a47;--proof-soft:#e0ede7;--wait:#7a5a12;--wait-soft:#f3e9cf;--mono:ui-monospace,"SF Mono",Menlo,Consolas,monospace;--serif:"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;--sans:system-ui,-apple-system,"Segoe UI",sans-serif}
*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.5 var(--sans)}
a{color:inherit;text-underline-offset:.18em}:focus-visible{outline:3px solid var(--seal);outline-offset:2px}
.skip{position:absolute;left:-999px}.skip:focus{left:1rem;top:1rem;background:var(--sheet);padding:.5rem 1rem}
header.haut{border-bottom:1px solid var(--rule);padding:1rem clamp(1rem,4vw,3rem);display:flex;flex-wrap:wrap;gap:.5rem 2rem;align-items:baseline}
header.haut .marque{font:600 1.3rem/1.2 var(--serif);text-decoration:none}
nav ul{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:.25rem 1.25rem}
nav a[aria-current=page]{font-weight:600;text-decoration-thickness:2px}
.qui{margin-left:auto;display:flex;flex-wrap:wrap;gap:.25rem .75rem;align-items:baseline;color:var(--muted);font-size:.9rem}
main{padding:1.75rem clamp(1rem,4vw,3rem) 4rem;max-width:80rem;display:grid;grid-template-columns:minmax(0,1fr);gap:2.25rem}
h1{font:600 1.7rem/1.2 var(--serif);margin:0 0 .25rem}h2{font:600 1.2rem/1.3 var(--serif);margin:0 0 .5rem}
.sous{color:var(--muted);margin:0;max-width:70ch;font-size:.95rem}
.vide{color:var(--muted);border:1px dashed var(--rule);padding:1rem 1.25rem;margin:0}
.table{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:.92rem}
th,td{text-align:left;padding:.5rem 1rem .5rem 0;border-bottom:1px solid var(--rule);vertical-align:top}
th{font-size:.76rem;color:var(--muted);text-transform:uppercase;letter-spacing:.04em;font-weight:600;white-space:nowrap}
td.mono,code,pre{font-family:var(--mono);font-size:.85rem}td.mono{white-space:nowrap}td small{display:block;color:var(--muted);margin-top:.25rem;max-width:32ch}
.tag{display:inline-block;font:600 .7rem/1 var(--sans);letter-spacing:.04em;text-transform:uppercase;padding:.28rem .45rem;border:1px solid currentColor;white-space:nowrap}
.t-ok{color:var(--proof);background:var(--proof-soft)}.t-ko{color:var(--seal);background:var(--seal-soft)}.t-wait{color:var(--wait);background:var(--wait-soft)}
ul.constats{list-style:none;margin:0;padding:0;display:grid;gap:.5rem}
ul.constats li{background:var(--sheet);border:1px solid var(--rule);padding:.75rem 1rem;display:flex;flex-wrap:wrap;gap:.5rem .75rem;align-items:baseline}
pre{background:#171922;color:#f1ede3;padding:1rem;overflow-x:auto;margin:0;line-height:1.5;white-space:pre-wrap;word-break:break-word}
form.ligne{display:flex;flex-wrap:wrap;gap:.75rem;align-items:end}
form.pile{display:grid;gap:.9rem;max-width:22rem}
label{display:grid;gap:.25rem;font-size:.9rem;font-weight:600}
input,select{font:1rem var(--sans);padding:.5rem .6rem;border:1px solid var(--ink);background:var(--sheet);color:var(--ink);min-width:0}
button{font:600 .9rem var(--sans);background:var(--ink);color:var(--sheet);border:1px solid var(--ink);padding:.55rem 1rem;cursor:pointer}
button.lien{background:none;color:inherit;border:0;padding:0;text-decoration:underline;font-weight:400}
.alerte{border:1px solid var(--seal);background:var(--seal-soft);color:var(--seal);padding:.75rem 1rem;margin:0}
footer{padding:0 clamp(1rem,4vw,3rem) 2rem;color:var(--muted);font-size:.85rem;max-width:75ch}
`;

/** Échappe un texte pour le HTML. */
export const e = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const TONS = { ouverte: 'ok', active: 'ok', approuvee: 'ok', terminee: 'ok', autorise: 'ok', PASS: 'ok', complet: 'ok', absente: 'wait', brouillon: 'wait', suspendue: 'wait', averti: 'wait', 'en-attente': 'wait', 'en-cours': 'wait', CONDITIONAL: 'wait', JNSP: 'wait', info: 'wait', invalidee: 'ko', fermee: 'ko', abandonnee: 'ko', refuse: 'ko', refusee: 'ko', echec: 'ko', FAIL: 'ko', incomplet: 'ko', alerte: 'ko', illisible: 'ko' };
export const tag = (texte) => `<span class="tag t-${TONS[texte] || 'wait'}">${e(texte || 'inconnu')}</span>`;
const quand = (iso) => (iso ? e(new Date(iso).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })) : '');
const tableau = (entetes, lignes) => `<div class="table"><table><thead><tr>${entetes.map((h) => `<th scope="col">${e(h)}</th>`).join('')}</tr></thead><tbody>${lignes.join('')}</tbody></table></div>`;
const vide = (texte) => `<p class="vide">${e(texte)}</p>`;

const MENU = [['/', 'Registre'], ['/constats', 'Séparation des tâches'], ['/journal', 'Journal'], ['/executions', 'Exécutions']];

export function page({ titre, courant, compte, corps, jeton }) {
  const nav = compte ? `<nav aria-label="Sections"><ul>${MENU.map(([href, nom]) => `<li><a href="${href}"${href === courant ? ' aria-current="page"' : ''}>${nom}</a></li>`).join('')}</ul></nav>
<div class="qui"><span>${e(compte.nom)} (${e(compte.roles.join(', '))})</span><form method="post" action="/deconnexion"><input type="hidden" name="jeton" value="${e(jeton)}"><button class="lien" type="submit">Se déconnecter</button></form></div>` : '';
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${e(titre)} · Timonier Équipe</title><style>${CSS}</style></head>
<body><a class="skip" href="#contenu">Aller au contenu</a><header class="haut"><a class="marque" href="/">Timonier Équipe</a>${nav}</header>
<main id="contenu">${corps}</main>
<footer>Ce serveur ne prend aucune décision. Ouvrir une Gate ou approuver une mission se fait dans le dépôt, par une personne, avec <code>npx aiad-sdd</code>. Ce qui est affiché vient des dépôts et se reconstruit à partir d'eux.</footer></body></html>`;
}

export function vueConnexion({ erreur }) {
  return page({ titre: 'Connexion', corps: `<section><h1>Connexion</h1><p class="sous">Comptes créés par l'administrateur du serveur, en ligne de commande.</p></section>
${erreur ? `<p class="alerte" role="alert">${e(erreur)}</p>` : ''}
<form class="pile" method="post" action="/connexion"><label>Nom<input type="text" name="nom" autocomplete="username" required autofocus></label><label>Mot de passe<input name="mdp" type="password" autocomplete="current-password" required></label><div><button type="submit">Se connecter</button></div></form>` });
}

export function vueRegistre({ registre, constats, compte, jeton }) {
  const lignes = registre.depots.map((d) => {
    if (!d.lisible) return `<tr><td><a href="/depot/${e(d.id)}">${e(d.id)}</a></td><td colspan="5">${tag('illisible')} ${e(d.motif)}</td></tr>`;
    const ouvertes = d.gates.filter((g) => g.etat === 'ouverte').length;
    const alertes = constats.filter((c) => c.depot === d.id && c.gravite === 'alerte').length;
    return `<tr><td><a href="/depot/${e(d.id)}">${e(d.id)}</a></td><td class="mono">${e(d.commit?.sha?.slice(0, 8) || '')}</td><td>${ouvertes} / ${d.gates.length}</td><td>${d.missions.length}</td><td>${d.dossiers.length}</td><td>${alertes ? `${tag('alerte')} ${alertes}` : tag('PASS').replace('PASS', 'aucun')}</td></tr>`;
  });
  return page({ titre: 'Registre', courant: '/', compte, jeton, corps: `<section><h1>Registre</h1><p class="sous">${registre.genere ? `État des dépôts au ${quand(registre.genere)}.` : 'Aucune synchronisation n\'a encore eu lieu : lancez <code>timonier equipe sync</code>.'}</p></section>
<section aria-label="Dépôts">${registre.depots.length ? tableau(['Dépôt', 'Commit', 'Gates ouvertes', 'Missions', 'Dossiers', 'Constats'], lignes) : vide('Aucun dépôt dans equipe.json.')}</section>` });
}

export function vueDepot({ depot, constats, compte, jeton }) {
  if (!depot.lisible) return page({ titre: depot.id, courant: '/', compte, jeton, corps: `<section><h1>${e(depot.id)}</h1><p class="alerte">${e(depot.motif)}</p></section>` });
  const gates = depot.gates.map((g) => `<tr><td class="mono">${e(g.spec)}</td><td>${tag(g.etat)}</td><td>${e(g.auteur_spec || '')}</td><td>${e(g.ouvert_par || '')}</td><td>${quand(g.date)}</td><td>${g.sqs != null ? `${e(g.sqs)}/5` : ''}</td><td>${e(g.profil || '')}</td></tr>`);
  const missions = depot.missions.map((m) => `<tr><td class="mono">${e(m.id)}</td><td>${e(m.titre)}</td><td>${tag(m.statut)}</td><td>${m.progression ? `${e(m.progression.verifies)} / ${e(m.progression.total)}` : ''}</td><td>${e(m.approbation?.valide ? m.approbation.par : 'en attente')}</td><td>${e((m.arrets || []).map((a) => a.motif).join(' ') || '')}</td></tr>`);
  const dossiers = depot.dossiers.map((d) => (d.illisible ? `<tr><td class="mono">${e(d.spec)}</td><td colspan="5">${tag('illisible')}</td></tr>`
    : `<tr><td class="mono"><a href="/depot/${e(depot.id)}/dossier/${e(d.spec)}">${e(d.spec)}</a></td><td>${tag(d.complet ? 'complet' : 'incomplet')}</td><td>${tag(d.controle?.verdict || 'illisible')}${d.controle?.verdict !== 'PASS' && d.controle?.motifs?.length ? `<small>${e(d.controle.motifs[0])}</small>` : ''}</td><td>${d.signe ? 'signé' : 'non signé'}</td><td>${tag(d.preuve?.verdict || 'absente')}</td><td>${quand(d.date)}</td></tr>`));
  const mes = constats.filter((c) => c.depot === depot.id);
  return page({ titre: depot.id, courant: '/', compte, jeton, corps: `<section><h1>${e(depot.id)}</h1><p class="sous">Commit <code>${e(depot.commit?.sha?.slice(0, 12) || 'inconnu')}</code> du ${quand(depot.commit?.date)} · aiad-sdd ${e(depot.aiad || 'introuvable')}</p></section>
<section aria-labelledby="t-c"><h2 id="t-c">Constats d'organisation</h2>${mes.length ? listeConstats(mes) : vide('Aucun constat sur ce dépôt.')}</section>
<section aria-labelledby="t-g"><h2 id="t-g">Gates</h2>${gates.length ? tableau(['SPEC', 'État', 'Auteur de la SPEC', 'Ouverte par', 'Date', 'SQS', 'Profil'], gates) : vide('Aucune SPEC.')}</section>
<section aria-labelledby="t-m"><h2 id="t-m">Missions</h2>${missions.length ? tableau(['Mission', 'Titre', 'Statut', 'Lots vérifiés', 'Approuvée par', 'Arrêts'], missions) : vide('Aucune mission.')}</section>
<section aria-labelledby="t-d"><h2 id="t-d">Dossiers de preuves</h2>${dossiers.length ? tableau(['SPEC', 'Dossier', 'Contrôle d\'intégrité', 'Signature', 'Preuve', 'Constitué le'], dossiers) : vide('Aucun dossier. Un dossier se constitue avec `npx aiad-sdd evidence pack <SPEC>`.')}</section>` });
}

export function vueDossier({ depot, dossier, piece, compte, jeton }) {
  const pieces = dossier.pieces.map((p) => `<tr><td>${e(p.role)}</td><td class="mono">${p.present ? `<a href="/depot/${e(depot.id)}/dossier/${e(dossier.spec)}?piece=${encodeURIComponent(p.chemin)}#piece">${e(p.chemin)}</a>` : e(p.chemin)}</td><td>${tag(p.present ? 'complet' : 'incomplet').replace('complet', p.present ? 'présente' : 'absente').replace('inprésente', 'absente')}</td><td class="mono">${e((p.sha256 || '').slice(0, 23))}</td></tr>`);
  return page({ titre: `Dossier ${dossier.spec}`, courant: '/', compte, jeton, corps: `<section><h1>Dossier de preuves : ${e(dossier.spec)}</h1><p class="sous"><a href="/depot/${e(depot.id)}">${e(depot.id)}</a> · constitué le ${quand(dossier.date)} · empreinte <code>${e((dossier.empreinte || '').slice(0, 23))}</code></p></section>
<section aria-labelledby="t-s"><h2 id="t-s">Synthèse</h2>${tableau(['Élément', 'État', 'Détail'], [
    `<tr><td>Dossier</td><td>${tag(dossier.complet ? 'complet' : 'incomplet')}</td><td>${e(dossier.manquants.join(' ; '))}</td></tr>`,
    `<tr><td>Contrôle d'intégrité (aiad-sdd evidence check)</td><td>${tag(dossier.controle?.verdict || 'illisible')}</td><td>${e((dossier.controle?.motifs || []).join(' ; '))}</td></tr>`,
    `<tr><td>Gate</td><td>${tag(dossier.gate?.etat || 'absente')}</td><td>${dossier.gate?.ouvert_par ? `ouverte par ${e(dossier.gate.ouvert_par)} le ${quand(dossier.gate.date)}, SQS ${e(dossier.gate.sqs)}/5` : ''}</td></tr>`,
    `<tr><td>Preuve d'exécution</td><td>${tag(dossier.preuve?.verdict || 'absente')}</td><td>${dossier.preuve?.date ? `du ${quand(dossier.preuve.date)}${dossier.preuve.commit ? `, commit ${e(String(dossier.preuve.commit).slice(0, 12))}` : ''}` : ''}</td></tr>`,
    `<tr><td>Signature</td><td>${tag(dossier.signe ? 'complet' : 'info').replace('complet', 'signé').replace('info', 'non signé')}</td><td>${dossier.signe ? 'HMAC : prouve l\'intégrité à qui détient la clé.' : 'Intégrité limitée à la cohérence des empreintes.'}</td></tr>`,
  ])}</section>
<section aria-labelledby="t-p"><h2 id="t-p">Pièces</h2>${tableau(['Rôle', 'Fichier', 'État', 'Empreinte'], pieces)}</section>
${piece ? `<section id="piece" aria-labelledby="t-l"><h2 id="t-l">${e(piece.chemin)}</h2>${piece.ok ? `<pre tabindex="0">${e(piece.texte)}</pre>` : `<p class="alerte">${e(piece.motif)}</p>`}</section>` : ''}` });
}

function listeConstats(liste) {
  return `<ul class="constats">${liste.map((c) => `<li>${tag(c.gravite)}<strong><a href="/depot/${e(c.depot)}">${e(c.depot)}</a> · ${e(c.spec)}</strong><span>${e(c.texte)}</span></li>`).join('')}</ul>`;
}

export function vueConstats({ constats, comptes, compte, jeton }) {
  const annuaire = comptes.map((c) => `<tr><td>${e(c.nom)}</td><td>${e(c.roles.join(', '))}</td><td>${e((c.identites || []).join(', '))}</td></tr>`);
  return page({ titre: 'Séparation des tâches', courant: '/constats', compte, jeton, corps: `<section><h1>Séparation des tâches</h1><p class="sous">Le serveur rapproche les noms inscrits dans les dépôts des comptes de l'équipe. Ce sont des constats d'organisation, pas des verdicts : un nom déclaré dans une Gate n'est pas une identité prouvée, et seule la forge (commits signés, branches protégées) peut l'établir.</p></section>
<section aria-labelledby="t-c"><h2 id="t-c">Constats</h2>${constats.length ? listeConstats(constats) : vide('Aucun constat : chaque Gate ouverte l\'a été par un approbateur habilité, distinct de l\'auteur.')}</section>
<section aria-labelledby="t-a"><h2 id="t-a">Annuaire</h2>${tableau(['Compte', 'Rôles', 'Noms employés dans les dépôts'], annuaire)}</section>` });
}

export function vueJournal({ entrees, integrite, compte, jeton }) {
  const lignes = entrees.slice(-200).reverse().map((x) => `<tr><td>${e(x.seq)}</td><td>${quand(x.recu)}</td><td>${e(x.utilisateur)}</td><td>${e(x.depot)}</td><td>${e(x.evenement?.outil || x.evenement?.type)}</td><td class="mono">${e(x.evenement?.cible || '')}</td><td>${x.evenement?.verdict ? tag(x.evenement.verdict) : ''}</td><td>${e(x.evenement?.motif || '')}</td></tr>`);
  return page({ titre: 'Journal', courant: '/journal', compte, jeton, corps: `<section><h1>Journal commun</h1><p class="sous">Écritures tentées par les agents sur les postes de l'équipe, envoyées par le plugin Timonier. Le contenu écrit n'est jamais transmis. Les entrées sont chaînées : en retirer ou en modifier une rompt la chaîne.</p></section>
<section aria-labelledby="t-i"><h2 id="t-i">Intégrité</h2><p>${tag(integrite.ok ? 'PASS' : 'FAIL')} ${integrite.ok ? `${e(integrite.entrees)} entrée(s), chaîne intacte.` : e(integrite.motif)}</p></section>
<section aria-labelledby="t-e"><h2 id="t-e">Dernières entrées</h2>${lignes.length ? tableau(['N°', 'Reçu', 'Compte', 'Dépôt', 'Outil', 'Fichier', 'Verdict', 'Motif'], lignes) : vide('Aucune entrée. Un poste envoie son journal quand `timonier.json` déclare ce serveur.')}</section>` });
}

export function vueExecutions({ executions, registre, actif, peutDemander, sortie, compte, jeton, message }) {
  const lignes = executions.map((j) => `<tr><td class="mono"><a href="/executions?job=${e(j.id)}#sortie">${e(j.id)}</a></td><td>${e(j.depot)}</td><td class="mono">${e(j.mission)} ${e(j.lot)}</td><td>${e(j.demandeur)}</td><td>${tag(j.etat)}</td><td>${quand(j.demande)}</td><td class="mono">${e(j.etat === 'terminee' || j.commit ? j.branche : '')}</td><td>${e(j.motifs.join(' '))}</td></tr>`);
  const options = registre.depots.filter((d) => d.lisible).map((d) => `<option value="${e(d.id)}">${e(d.id)}</option>`).join('');
  const formulaire = !actif ? vide('Les exécutions hors poste sont désactivées sur ce serveur (executions.actif dans equipe.json).')
    : !peutDemander ? vide('Seul un compte au rôle pe peut demander une exécution.')
      : `<form class="ligne" method="post" action="/executions"><input type="hidden" name="jeton" value="${e(jeton)}"><label>Dépôt<select name="depot" required>${options}</select></label><label>Mission<input type="text" name="mission" placeholder="MISSION-001" pattern="MISSION-[0-9]+" required></label><label>Lot<input type="text" name="lot" placeholder="L1" required></label><button type="submit">Demander l'exécution</button></form>`;
  return page({ titre: 'Exécutions', courant: '/executions', compte, jeton, corps: `<section><h1>Exécutions hors poste</h1><p class="sous">Le serveur lance l'agent sur un lot que le CLI propose, dans un worktree isolé, et range le résultat sur une branche <code>timonier/…</code> du dépôt. Il ne pousse rien et ne fusionne rien : relire la branche et décider reste le travail d'une personne.</p></section>
${message ? `<p class="alerte" role="status">${e(message)}</p>` : ''}
<section aria-labelledby="t-n"><h2 id="t-n">Nouvelle demande</h2>${formulaire}</section>
<section aria-labelledby="t-l"><h2 id="t-l">Demandes</h2>${lignes.length ? tableau(['Id', 'Dépôt', 'Lot', 'Demandeur', 'État', 'Demandée', 'Branche', 'Motifs'], lignes) : vide('Aucune demande.')}</section>
${sortie != null ? `<section id="sortie" aria-labelledby="t-s"><h2 id="t-s">Sortie de l'agent</h2>${sortie ? `<pre tabindex="0">${e(sortie)}</pre>` : vide('Aucune sortie pour cette demande.')}</section>` : ''}` });
}
