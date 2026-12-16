# Jeux de données (#84)

Contenus prêts à charger : démonstration, tests, scénarios. Un dossier par jeu : `data/jeux/<nom>/jeu.yaml` et ses
images (`images/`).

```bash
bin/console app:jeu                              # liste des jeux, chargés ou non
bin/console app:jeu charger demo-musee --dry-run # ce qui serait créé ou mis à jour, sans rien écrire
bin/console app:jeu charger demo-musee           # charge ou recharge (sans doublon)
bin/console app:jeu retirer demo-musee --dry-run # ce qui serait supprimé, sans rien supprimer
bin/console app:jeu retirer demo-musee           # supprime tout ce que le jeu a créé, images comprises (confirmation ;
                                                 # -n pour un script)
```

Dans les tests PHPUnit (trait `DatabaseTestTrait`) : `$this->chargerJeu('test-minimal')`, `$this->retirerJeu()`.

| Jeu | Contenu | Environnements |
|---|---|---|
| `demo-musee` | Musée fictif : « Impressionnistes » et « Le monde marin », 4 parcours avec le quiz (salles et anecdotes « Le saviez-vous ? » sur le premier, #234), 4 médailles, œuvres du domaine public | dev, prod |
| `sept-differences` | Jeu des 7 différences (#100) : interactif, deux scènes en deux niveaux (facile, difficile #166) et leurs différences secrètes, exposition, parcours course et coopératif ; ses 3 médailles illustrées viennent de son manifeste (#169) | dev, prod, test |
| `devoilement` | Jeu « Dévoilement » (#177) : interactif et ses 8 niveaux (monuments du monde, photos libres de Wikimedia Commons créditées), exposition « Monuments du monde », parcours ; ses 3 médailles viennent de son manifeste | dev, prod, test |
| `archives-oubliees` | « Les Archives oubliées » (#254), mission « La bibliothèque interdite » (#262, #263) : briefing, trois salles reliées qui s'ouvrent au fil des énigmes, cinq énigmes (une de chaque type : code, ordre, choix, zone, association), solutions, indices et débriefings secrets dans la configuration du placement ; exposition et parcours | dev, prod, test |
| `rangement-voyage` | « La malle à ranger » (#348), le port de Marseille vers 1880 : interactif, 8 zones, 15 marchandises et 8 pages de carnet dans la configuration du placement (zone, fiche, indices et pages secrets : le serveur tire les objets de chaque entrepôt, juge chaque caisse et répartit les pages ; textes à valider par le musée), exposition et parcours | dev, prod, test |
| `worldtrip` | « WorldTrip » (#373, missions #392) : interactif, exposition « Le tour du monde en 3D » et deux parcours, deux voyages : le marché (Rosa, deux objets) et la mission de Rosa (un quiz devant les citrons, un dialogue, l'amphore à rapporter), puis le village côtier et la mission de Marco (un dialogue, son filet à rapporter) ; bonne réponse, indices et explication de chaque étape secrets | dev, prod, test |
| `test-minimal` | Une exposition, un parcours avec le quiz, deux médailles, une image | test, dev |

## Garanties

- **Suivi** : chaque élément créé est enregistré (`jeu_donnees_element`). Recharger ne met à jour que ces éléments ;
  retirer ne supprime qu'eux. Rien d'autre n'est jamais modifié.
- **Partage** : un interactif (désigné par son manifeste) ou une typologie qui existe déjà est utilisé tel quel, et
  n'est jamais retiré. S'il n'existe pas, le jeu le crée (et le retirera).
- **Conflits refusés** : une médaille ou un organisateur du même nom qui n'appartient pas au jeu bloque le chargement.
- **Médailles d'un jeu** (#169) : celles que déclare le manifeste d'un interactif sont créées par l'import du manifeste
  (suivies par le jeu qui crée l'interactif, et retirées avec lui) ; un jeu de données ne les redéclare pas (chargement
  refusé). Il peut en revanche ajouter des médailles propres au musée (ex. « Fidèle »).
- **Transaction** : en cas d'erreur, rien n'est écrit (images comprises).
- **Environnements** : `environnements: [dev, prod]` limite où le jeu peut être chargé (liste vide : partout).

## Format de `jeu.yaml`

Sections chargées dans cet ordre (une référence pointe vers une section précédente) : `image`, `typologie`,
`organisateur`, `interactif`, `exposition`, `parcours`, `medaille`. Chaque élément a une **clé stable** (minuscules,
chiffres, tirets) ; ne pas la changer, sinon l'élément est recréé. Références : `@type:cle`.

```yaml
titre: Musée de démonstration
description: …
environnements: [dev, prod]

image:
  nympheas:            # passe par la médiathèque : mêmes contrôles qu'un envoi dans l'admin
    fichier: images/monet-nympheas.jpg
    titre: Nymphéas (1906)
    texteAlternatif: Des nénuphars…   # accessibilité
    auteur: Claude Monet
    source: https://commons.wikimedia.org/wiki/File:…
    licence: Domaine public
typologie:
  joueur: { libelle: Joueur }
organisateur:
  musee: { libelle: Musée de démonstration Navinum }
interactif:
  quiz: { manifeste: public/interactifs/01a1ff1a-e2c7-7a84-a105-14bce90f8e06/navinum.json }   # interactif existant réutilisé, sinon importé
  # configuration: { … }   # configuration de l'interactif (mode autonome, secrets compris), seulement s'il est créé par le jeu
exposition:
  impressionnistes:
    libelle: Impressionnistes
    slug: impressionnistes            # adresse dans le portail (#399), facultative : sinon calculée depuis le libellé
    synopsis: …
    description: …
    logo: '@image:nympheas'           # ou une adresse
    illustration: '@image:nympheas'
    publics: Tout public
    langues: fr
    debut: '2026-01-15'
    fin: '2027-06-30'
    editeur: '@organisateur:musee'
    diffuseur: '@organisateur:musee'
parcours:
  lumiere:
    libelle: La lumière en plein air
    slug: lumiere                     # facultatif ; jamais « parcours » (adresse de la liste des parcours)
    image: '@image:nympheas'          # facultative, ou une adresse ; sinon le portail prend le logo du premier interactif
    ordre: 1
    expositions: ['@exposition:impressionnistes']
    interactifs:                      # placements, remplacés à chaque chargement
      - interactif: '@interactif:quiz'
        ordre: 1
        titre: Le quiz de la lumière  # facultatif : titre de l'étape (#464) ; sinon nom de l'élément unique ou libellé
        slug: quiz-lumiere            # facultatif, unique dans le parcours ; sinon calculé depuis le titre de l'étape
        config: { nbQuestions: 5, themes: [ … ] }   # validée par le JSON Schema de l'interactif
medaille:
  maitre-lumiere:
    libelle: Maître de la lumière     # nom unique dans Navinum
    description: …
    condition: …                      # texte affiché aux visiteurs
    unique: true
    image: '@image:medaille-lumiere'
    exposition: '@exposition:impressionnistes'
    interactif: '@interactif:quiz'
```

Titre d'une étape (#464) : clé `titre` du placement, à côté de `config`. Une ancienne `config.titre` est encore
acceptée : elle est déplacée dans le titre de l'étape et le chargement affiche un avertissement, sauf si le JSON Schema
de l'interactif déclare lui-même un réglage `titre` (la malle à ranger), qui reste alors dans `config`.

Images : domaine public ou droits acquis, source et licence toujours renseignées ; 1 600 px au plus pour garder le
dépôt léger.
