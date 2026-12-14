# Timonier Équipe

Le serveur d'équipe de Timonier : un registre des dépôts, des dossiers de preuves lisibles par la fonction risque, un journal commun, des constats de séparation des tâches, et des exécutions d'agent hors du poste de travail.

**État : prototype, non publié.** Essayé en local le 14 décembre 2026 avec `aiad-sdd` 2.0.0 (voir « Essais » plus bas). Aucune installation dans un établissement.

![Fiche d'un dépôt : constats, Gates, missions, dossiers de preuves](equipe.png)

## Principe

Le serveur n'a pas d'état qui fasse foi. Tout ce qu'il affiche vient des dépôts, par le CLI `aiad-sdd … --json`, et se reconstruit en entier à partir d'eux. Il ne décide rien : aucune route n'ouvre de Gate ni n'approuve de mission. Ces gestes restent dans le dépôt, par une personne, avec `npx aiad-sdd`.

Il ne dépend d'aucun service de l'éditeur : Node.js 22 ou plus, git, et `aiad-sdd`. Zéro dépendance npm, aucun appel sortant, aucune télémétrie.

## Mise en route

```sh
timonier equipe init                                   # écrit equipe.json
timonier equipe user add c.martin --roles approbateur,pe --as "C Martin"
timonier equipe user add r.risque --roles risque
timonier equipe sync                                   # reconstruit le registre
timonier equipe serve --port 4520                      # http://127.0.0.1:4520
```

Le mot de passe est demandé au clavier, ou lu dans `TIMONIER_EQUIPE_MDP`. Il n'est jamais passé en argument.

`equipe.json` :

```json
{
  "depots": [
    { "id": "paiements", "url": "git@forge.exemple:banque/paiements.git", "branche": "main" },
    { "id": "outils", "chemin": "/srv/depots/outils" }
  ],
  "donnees": ".timonier-equipe",
  "politiques": { "auteur_distinct": true },
  "executions": { "actif": false, "commande": ["opencode", "run", "--agent", "aiad-pe"], "delai_min": 60 }
}
```

Un dépôt se déclare par `url` (le serveur le clone et le tient à jour) ou par `chemin` (un dépôt déjà présent sur la machine).

## Rôles

| Rôle | Ce qu'il permet |
|---|---|
| `risque` | Lire le registre, les dossiers de preuves, les constats et le journal. Rien d'autre. |
| `pe` | Lire, envoyer le journal de son poste, demander une exécution, relancer une synchronisation. |
| `approbateur` | Lire. Le rôle sert aux constats : il dit qui est habilité à ouvrir une Gate dans les dépôts. |
| `admin` | Lire, relancer une synchronisation. Les comptes se gèrent en ligne de commande, sur la machine. |

`--as` relie un compte aux noms employés dans les dépôts (`--by` des Gates, auteur des SPEC).

## Ce que montre le serveur

- **Registre** : pour chaque dépôt, le commit lu, les Gates avec leur auteur et leur approbateur, les missions, les dossiers de preuves.
- **Dossier de preuves** : la synthèse, le verdict de `aiad-sdd evidence check`, et le contenu de chaque pièce. Un lecteur de la fonction risque le consulte depuis un navigateur, sans compte dans un harness ni accès au dépôt.
- **Séparation des tâches** : Gate ouverte par un nom inconnu de l'annuaire, par un compte sans le rôle approbateur, ou par l'auteur de la SPEC ; Gate invalidée par une modification de la SPEC.
- **Journal commun** : ce que les agents ont tenté d'écrire sur les postes, envoyé par le plugin Timonier. Chaque entrée porte l'empreinte de la précédente.
- **Exécutions** : les demandes, leur état, la branche produite, la sortie de l'agent.

## Journal des postes

Dans le `timonier.json` du dépôt :

```json
{ "equipe": { "url": "https://timonier.exemple.interne", "depot": "paiements", "jeton_env": "TIMONIER_EQUIPE_JETON" } }
```

Le jeton s'obtient avec `timonier equipe token <nom>` et se range dans l'environnement du poste, jamais dans le dépôt. Le plugin envoie l'outil, le fichier visé, le verdict et le motif. Le contenu écrit n'est jamais transmis, et le serveur écarte tout champ imprévu. Si le serveur est injoignable, l'envoi est repris au prochain événement.

`timonier equipe verify-journal` vérifie la chaîne.

## Exécutions hors poste

Désactivées par défaut. Une fois activées, un compte `pe` demande l'exécution d'un lot de mission. Le serveur :

1. demande à `aiad-sdd mission next` si ce lot peut partir, et refuse sinon avec le motif du CLI ;
2. refuse si le dépôt n'a pas le garde Timonier (`.opencode/plugins/timonier.js`) ;
3. crée un worktree et une branche `timonier/<id>` ;
4. y lance la commande configurée, avec `AIAD_AGENT_SESSION=1` ;
5. commite le résultat sur la branche, hooks du dépôt compris.

Il ne pousse rien et ne fusionne rien. Une exécution à la fois.

## Sécurité

- Mots de passe hachés par scrypt, un sel par compte. Jetons d'API stockés hachés. `comptes.json` en mode 0600.
- Session par cookie signé (HMAC), `HttpOnly`, `SameSite=Strict`, huit heures. Jeton par formulaire et contrôle d'origine sur toute écriture.
- Cinq échecs de connexion bloquent le nom et l'adresse pendant quinze minutes.
- Politique de contenu stricte : aucun script, aucune ressource externe. Tout texte venu d'un dépôt est échappé.
- Une pièce n'est servie que si le dossier la liste et qu'elle reste dans le dépôt.
- Le serveur écoute sur `127.0.0.1` par défaut. Le chiffrement se pose devant, par un proxy inverse de l'établissement (`--behind-tls`).

## Limites connues

- **Pas de SSO.** Comptes locaux seulement. Ni OIDC, ni SAML, ni second facteur. C'est le premier manque pour un établissement.
- **Les constats rapprochent des noms déclarés.** Le `--by` d'une Gate est une déclaration. Seule la forge (commits signés, branches protégées) établit qui a réellement enregistré la décision. Les constats sont des signaux, pas des preuves d'identité.
- **Le journal commun est chaîné, pas signé.** La chaîne détecte une entrée modifiée ou retirée. Elle ne détecte ni la troncature de la fin du fichier, ni une réécriture complète par qui a la main sur le serveur.
- **Le blocage après cinq échecs** permet à un tiers d'empêcher un compte de se connecter pendant quinze minutes.
- **Exécutions.** Pas de bac à sable : l'agent tourne avec les droits du compte du serveur. Une écriture faite par une commande shell échappe au garde, comme sur le poste. Aucun budget n'est mesuré. La branche reste sur la machine du serveur. Pour un dépôt déclaré par `chemin`, le verdict du CLI est lu sur la copie de travail alors que le worktree part du dernier commit.
- **Un serveur, un processus.** Pas de haute disponibilité, pas de verrou entre deux instances.
- **Pas de politique de modèles ni de fournisseurs** par dépôt, pas d'export OpenTelemetry.
- **Aucun audit de sécurité externe.**

## Essais (14 décembre 2026)

Sur un dépôt d'essai, avec `aiad-sdd` 2.0.0 réel :

| Essai | Résultat |
|---|---|
| Registre reconstruit après suppression du cache | identique |
| Lecteur `risque` : registre, dépôt, dossier, pièce | lus ; aucune action proposée |
| Pièce hors du dossier, traversée de chemin | refusées |
| Sans session ; cookie falsifié ; formulaire sans jeton ; origine tierce | renvoi à la connexion ; 403 |
| Journal envoyé par un compte `risque` | 403 |
| Journal envoyé par le plugin (lancé sous Node, pas dans OpenCode) | reçu, sans contenu, chaîne intacte |
| Ligne du journal modifiée à la main | détectée |
| Gate ouverte par l'auteur de la SPEC, par un inconnu ; mission approuvée sans habilitation | trois alertes |
| Dossier dont une pièce a changé après l'assemblage | contrôle d'intégrité FAIL, affiché |
| Exécution demandée par `risque` ; lot bloqué ; mission inconnue ; lot mal formé | refusées |
| Exécution d'un lot prêt, avec un faux agent | branche `timonier/…`, `main` intact |
| Accessibilité WCAG 2 AA (pa11y), dix pages | aucune erreur |

Non essayé : une exécution avec un vrai agent OpenCode ; un dépôt cloné par `url` ; l'écoute derrière un proxy TLS ; plusieurs utilisateurs simultanés.
