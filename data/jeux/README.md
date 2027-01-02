# Jeux de données (#84)

Contenus prêts à charger : démonstration, tests, scénarios. Un dossier par jeu : `data/jeux/<nom>/jeu.yaml` et ses
images (`images/`).

```bash
bin/console app:jeu                              # liste des jeux, chargés ou non
bin/console app:jeu charger demo-musee --dry-run # ce qui serait créé ou mis à jour, sans rien écrire
bin/console app:jeu charger demo-musee           # charge ou recharge (sans doublon)
bin/console app:jeu charger demo-musee --remettre # tout remettre comme dans le fichier (voir « Recharger un jeu »)
bin/console app:jeu retirer demo-musee --dry-run # ce qui serait supprimé, sans rien supprimer
bin/console app:jeu retirer demo-musee           # supprime tout ce que le jeu a créé, images comprises (confirmation ;
                                                 # -n pour un script)
```

Dans les tests PHPUnit (trait `DatabaseTestTrait`) : `$this->chargerJeu('test-minimal')`, `$this->retirerJeu()`.

## À quoi sert un jeu de données (#446)

Un jeu de données **installe d'un coup un contenu jouable** depuis le portail, le même en local, en test et en
production. Sans lui, il faudrait, à la main dans l'admin : importer l'interactif, envoyer les images, créer une
exposition, un parcours, y placer l'interactif dans une étape et régler sa configuration.

**Pourquoi une exposition et un parcours ?** Dans Navinum, un visiteur ne lance jamais un interactif seul : il le
lance depuis une **étape d'un parcours** (`ParcoursInteractif`), elle-même rattachée à une **exposition**. C'est
l'étape qui porte la configuration propre au musée (niveaux, énigmes, secrets, titre), l'adresse du portail
(`/expositions/<exposition>/<parcours>/<étape>`), son QR code et le jeton de lancement (`?nv=`). Un interactif
importé mais placé dans aucune étape existe dans l'admin, mais aucun visiteur ne peut y jouer. Le jeu de données crée
donc le plus petit ensemble jouable : exposition → parcours → étape.

Exemple, `data/jeux/devoilement/jeu.yaml` :

| Section | Ce qu'elle crée | Pourquoi |
|---|---|---|
| `image` | la photo de la tour Eiffel, dans la médiathèque | logo et illustration de l'exposition (source et licence) |
| `typologie`, `organisateur` | « Joueur », « Navinum (jeu Dévoilement) » | une exposition a toujours un éditeur et un diffuseur |
| `interactif` | Dévoilement, importé de son manifeste s'il n'existe pas (8 niveaux, 3 médailles) | le jeu lui-même |
| `exposition` | « Monuments du monde » | là où le visiteur trouve le jeu dans le portail ; `enPreparation: true` la cache des visiteurs (#868), et l'admin garde la main : un rechargement ne défait pas son choix |
| `parcours` | « Le tour du monde en huit monuments », une étape avec Dévoilement | l'étape qu'on lance (config, adresse, QR code) |

**Ce que fait `app:jeu retirer`** : il supprime **exactement** ce que le jeu a créé (liste `jeu_donnees_element`),
dans l'ordre inverse du chargement. Concrètement :

- supprimés, même déplacés dans l'admin : l'exposition, les parcours et leurs étapes (celles ajoutées à la main dans ces parcours comprises), les médailles propres au jeu, l'organisateur et les images
  créés par lui ; l'interactif **seulement si c'est le jeu qui l'a importé**, avec ses médailles de manifeste ;
- par conséquent (contraintes de la base) : les médailles **gagnées par les visiteurs** pour ces médailles, les jetons
  de lancement de ces étapes, si l'interactif est retiré la mémoire des joueurs dans ce jeu, et si la typologie est
  créée par le jeu (aucune « Joueur » avant lui) l'XP gagnée dans cette typologie ;
- gardés : un interactif ou une typologie qui existaient déjà (partagés, jamais modifiés ni retirés), une image encore
  utilisée ailleurs, les comptes des visiteurs et leur XP dans une typologie partagée, le journal des visites (le lien
  vers l'exposition, le parcours ou l'interactif passe à vide).

En production, les interactifs sont importés par `bin/deployer` (manifestes) **avant** les jeux de données : le jeu
les réutilise alors et ne les retire jamais. `--dry-run` montre la liste avant tout retrait.

**Qui s'en sert** :

- **Démonstration** : `demo-musee` (un musée fictif complet) et les jeux de chaque interactif, chargés en local et en
  prod pour montrer Navinum (`bin/deployer --jeu <nom>`).
- **Tests** : `test-minimal` et les jeux marqués `test`, chargés par `$this->chargerJeu()` dans PHPUnit : chaque
  scénario de jeu part du même contenu que la démo.
- **Contenu réel** : pas encore. Un musée crée ses expositions dans l'admin ; un jeu de données peut servir de point
  de départ, mais ce qu'il crée est retiré avec lui (`retirer`) : ne pas y bâtir un contenu de production durable.

| Jeu | Contenu | Environnements |
|---|---|---|
| `demo-musee` | Musée fictif : « Impressionnistes » et « Le monde marin », 4 parcours avec le quiz (salles et anecdotes « Le savais-tu ? » sur le premier, #234), 4 médailles, œuvres du domaine public | dev, prod |
| `sept-differences` | Jeu des 7 différences (#100) : interactif, deux scènes en deux niveaux (facile, difficile #166) et leurs différences secrètes, exposition, parcours course et coopératif ; ses 3 médailles illustrées viennent de son manifeste (#169) | dev, prod, test |
| `devoilement` | Jeu « Dévoilement » (#177) : interactif et ses 8 niveaux (monuments du monde, photos libres de Wikimedia Commons créditées), exposition « Monuments du monde », parcours ; ses 3 médailles viennent de son manifeste | dev, prod, test |
| `mini-jeux` | Mini-jeux d'une minute (#746) : exposition « Les petits jeux », parcours « Une minute pour jouer », une étape par mini-jeu (« Lever de rideau », « Rayon de soleil » #851, « La tour du sonneur » #644, « Cartons percés » #867) | dev, prod, test |
| `archives-oubliees` | « Les Archives oubliées » (#254), mission « La bibliothèque interdite » (#262, #263) : briefing, trois salles reliées qui s'ouvrent au fil des énigmes, cinq énigmes (une de chaque type : code, ordre, choix, zone, association), solutions, indices et débriefings secrets dans la configuration du placement ; exposition et parcours | dev, prod, test |
| `rangement-voyage` | « La malle à ranger » (#348) : interactif, exposition « Les entrepôts du monde » et deux parcours, le port de Marseille vers 1880 et Venise vers 1490 (thème « La route des épices », #362, sources en commentaire). Pour chacun, 8 zones, 15 marchandises et 8 pages de carnet dans la configuration du placement (zone, fiche, indices et pages secrets : le serveur tire les objets de chaque entrepôt, juge chaque caisse et répartit les pages ; textes à valider par le musée) | dev, prod, test |
| `worldtrip` | « WorldTrip » (#373, missions #392) : interactif, exposition « Villes de 1880 », montrée en carte (#879 : Paris, Nantes, La Rochelle, Bordeaux, Marseille, dans cet ordre), cinq voyages : Marseille vers 1880 (#493 : 7 PNJ en costumes de 1880, 6 objets, 2 missions courtes au niveau « 1 · Premiers pas » et 2 nouvelles au niveau « 2 · Toute la ville » (#573, #697), textes à relire par le musée ; médailles des monuments du carnet, une par niveau, déclarées par le manifeste) ; Bordeaux vers 1880 (#557, #745, #852 : 8 personnages, 6 objets, 3 missions au nord puis 3 au sud, ses deux médailles) ; Nantes vers 1880 (#667 : de même, 7 personnages, 6 objets, 2 missions puis 3, ses deux médailles) ; La Rochelle vers 1880 (#724 : 6 personnages, 5 objets, 2 missions par niveau dont une au ton sobre, ses deux médailles) ; Paris, juillet 1880 (#759 : 6 personnages, 5 objets, trois niveaux de 2 missions, dont une au ton sobre, ses trois médailles) ; Lyon, décembre 1880 (#868 : 12 personnages, 9 objets, trois niveaux de 2 missions, dont une au ton sobre, ses trois médailles), à part, dans une exposition en préparation ; bonne réponse, indices et explication de chaque étape secrets | dev, prod, test |
| `voyages-test` | Deux petits voyages de WorldTrip aux missions courtes, le marché (Rosa) et le village côtier (Marco), pour PHPUnit et `bin/parties-test` ; retirés du portail le 28/12/2026 | dev, test |
| `passion-cuisine` | Passion « Cuisine » (#409) : les jeux existants déclinés sur un thème, sans changement de code. Exposition « Cuisine » et un parcours « À table ! » : le quiz (3 thèmes de 10 questions, une anecdote par question), Dévoilement (8 tableaux et photos du domaine public ou CC0) et les 7 différences (*La Laitière* de Vermeer, facile ; *La Marchande de fruits* de Louise Moillon, difficile ; en équipe, 4 minutes) ; source de chaque fait en commentaire, textes à valider ; licences dans `LICENCE.md` ; toutes les images sont dans ce jeu de données (`@image:cle` dans la configuration des étapes, #631) | dev, prod, test |
| `passion-faune-marine` | Passion « Faune marine » (#738), sur le modèle de `passion-cuisine` : exposition « Faune marine » et un parcours « Sous la surface » : le quiz (5 thèmes de 10 questions, de la plus facile à la plus difficile), Dévoilement (15 images : gravures, estampes, mosaïque et photos du domaine public ou CC0) et les 7 différences (6 scènes, 3 faciles et 3 difficiles ; en équipe, 4 minutes) ; source de chaque fait en commentaire, textes à valider ; licences dans `LICENCE.md` ; toutes les images sont dans ce jeu de données | dev, prod, test |
| `passion-peintres` | Passion « Peintres » (#739), sur le même modèle : exposition « Peintres » (ordre 2) et un parcours « Les chefs-d'œuvre » : le quiz (5 thèmes de 10 questions), Dévoilement (15 tableaux, de Raphaël à Kandinsky, objectif de 75 % à 90 %) et les 7 différences (7 scènes, 4 faciles et 3 difficiles : cinq tableaux retouchés, annoncés comme tels, et les deux scènes de L'atelier du peintre reprises de `sept-differences`, à garder identiques) ; source de chaque fait en commentaire, textes à valider ; licences dans `LICENCE.md` | dev, prod, test |
| `secrets-du-musee` | Scènes du portail pour « Les secrets du musée » (#870), exposition créée dans l'admin : la scène de l'exposition et de cinq de ses étapes, avec leurs images (section `scene`, « Scènes d'un contenu créé dans l'admin »). Ne crée ni exposition, ni parcours, ni étape | dev, prod, test |
| `test-minimal` | Une exposition, un parcours avec le quiz, deux médailles, une image | test, dev |
| `parties-test` | Parties automatiques à 2 joueurs (#456, `bin/parties-test`) : un parcours où Dévoilement (2 manches de 20 s), 7 différences (une scène, course de 90 s) et la Malle à ranger (un entrepôt de 30 s) sont placés en configuration courte, et le quiz deux fois avec un thème différent (#591) ; interactifs partagés, jamais modifiés | dev, test |

## Recharger un jeu : ce qui a été rangé dans l'admin est gardé (#778)

| Dans l'admin, on a… | `charger` | `charger --remettre` |
|---|---|---|
| déplacé un parcours ou une étape | reste où il est | revient à sa place |
| changé un nom, un titre, un ordre ou une adresse | gardé | ceux du fichier |
| supprimé une exposition, un parcours ou une étape | ne revient pas | recréé |
| ajouté une étape à la main dans un parcours du jeu | gardée, jamais modifiée | gardée aussi |
| changé le contenu ou les réglages (configuration, image, scène, fiche, textes, dates) | ceux du fichier | ceux du fichier |

- **Une étape garde son identifiant** : scores, rendez-vous, écrans et parties la suivent. Elle est supprimée si le fichier ne l'a
  plus, même déplacée, et remplacée si le fichier lui donne un autre interactif.
- **Ce que l'admin n'a pas changé suit le fichier** : un nom ou un ordre corrigé dans `jeu.yaml` arrive au rechargement.
- **Nouvelle étape du fichier** : placée derrière celle qui la précède dans le fichier. Rien n'est créé dans un parcours ou une
  exposition supprimés.
- **Rapport** : « Gardés comme rangés dans l'admin » liste chaque cas, aussi en `--dry-run`.
- **Clé d'une étape** : `cle`, sinon `slug`, sinon la clé de l'interactif (`quiz`, puis `quiz-2`…). Quand le même interactif est
  placé plusieurs fois sans `slug`, donner une `cle` avant le premier chargement : sinon, une étape insérée avant les autres prend l'identité de la
  suivante. Changer cette clé ensuite supprime l'étape et en crée une autre.
- **Jeu chargé avant ce suivi** : au premier rechargement, ses étapes sont reconnues par leur adresse, leur titre, l'adresse
  qu'elles ont quittée, puis leur interactif et leur date de création. Tout nom, ordre ou place différent du fichier est alors gardé, même si
  c'est le fichier qui a changé : lancer d'abord `--dry-run`. Une étape supprimée avant ce premier rechargement revient une fois.
  Pour retirer un tel jeu après avoir déplacé ses étapes, le recharger d'abord.

## Garanties

- **Suivi** : chaque élément créé, étapes comprises, est enregistré (`jeu_donnees_element`), avec le rangement que donnait le fichier. Recharger ne met à jour que ces éléments ;
  retirer ne supprime qu'eux. Rien d'autre n'est jamais modifié.
- **Partage** : un interactif (désigné par son manifeste) ou une typologie qui existe déjà est utilisé tel quel, et
  n'est jamais retiré. S'il n'existe pas, le jeu le crée (et le retirera).
- **Conflits refusés** : une médaille ou un organisateur du même nom qui n'appartient pas au jeu bloque le chargement.
- **Manifeste à jour** (#483) : si l'interactif en base est dans une version plus ancienne que le manifeste que le jeu
  désigne (`public/interactifs/<id>/navinum.json`), le chargement est refusé, aussi en `--dry-run`, avec la commande à
  lancer d'abord : `bin/console app:interactif:import public/interactifs/<id>/navinum.json`. Sinon la configuration
  serait validée avec l'ancien schéma. Le jeu n'importe jamais lui-même un interactif partagé. `bin/deployer` importe
  les manifestes modifiés avant les jeux ; dans PHPUnit, `$this->chargerJeu()` réimporte d'abord les manifestes plus
  récents que la base de test (`manifestesAJour()`).
- **Champs inconnus refusés** (#483) : une configuration (`config` d'un placement, `configuration` d'un interactif) qui
  contient un champ que le schéma de l'interactif ne déclare pas est refusée, avec le chemin du champ (ex.
  `themes[0].couleur`) : faute de frappe, ou manifeste en base à réimporter. Un objet laissé libre par le schéma
  (`additionalProperties`, `patternProperties`, `oneOf`…) n'est pas contrôlé (`ConfigSchema::champsInconnus()`).
  Les réglages communs de l'onglet Général (`modeBorne`, `bandeau`, `joueursMax`, niveaux de difficulté…) sont acceptés
  même si l'interactif ne les déclare pas, avec les contrôles de l'admin (#570) : si `niveauxProposes` ne contient pas
  le niveau par défaut du manifeste, donner aussi `niveauParDefaut`. `modeBorne` est sans effet dans une étape : c'est le
  mode de l'exposition, réglé dans l'admin, qui décide (#313).
- **Médailles d'un jeu** (#169) : celles que déclare le manifeste d'un interactif sont créées par l'import du manifeste
  (suivies par le jeu qui crée l'interactif, et retirées avec lui) ; un jeu de données ne les redéclare pas (chargement
  refusé). Il peut en revanche ajouter des médailles propres au musée (ex. « Fidèle »). Une médaille encore donnée par un
  autre interactif (« En équipe », commune aux jeux, #502) n'est pas retirée : elle est ensuite suivie avec cet autre jeu.
- **Transaction** : en cas d'erreur, rien n'est écrit (images comprises).
- **Environnements** : `environnements: [dev, prod]` limite où le jeu peut être chargé (liste vide : partout).

## Format de `jeu.yaml`

Sections chargées dans cet ordre (une référence pointe vers une section précédente) : `image`, `typologie`,
`organisateur`, `interactif`, `exposition`, `parcours`, `medaille`, `scene`. Chaque élément a une **clé stable** (minuscules,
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
    ordre: 1                          # facultatif (#598) : place dans le portail ; sinon après les autres, par date
    synopsis: …
    description: …
    question: D'où vient ce mot ?     # facultative (#598), 150 caractères au plus, jamais sans `reponse`
    reponse: …                        # 400 caractères au plus
    logo: '@image:nympheas'           # ou une adresse
    illustration: '@image:nympheas'
    scene:                            # facultative (#597) : ce que dessine le portail ; sinon scène automatique (le logo)
      sol: { image: '@image:nympheas' }
      couleur: '#5cc2b5'              # entre guillemets, sinon YAML lit un commentaire
      objets:                         # 0 à 5 images détourées (PNG ou WebP) ; aucune : sol obligatoire
        - { image: '@image:barque', taille: 1.2, animation: flotte }
    publics: Tout public              # pas de clé pour le mode (#313) : l'exposition prend celui du portail, puis l'admin
    langues: fr
    debut: '2026-01-15'
    fin: '2027-06-30'
    editeur: '@organisateur:musee'
    diffuseur: '@organisateur:musee'
parcours:
  lumiere:
    libelle: La lumière en plein air
    slug: lumiere                     # facultatif ; jamais « parcours » (adresse réservée)
    image: '@image:nympheas'          # facultative, ou une adresse ; donnée par l'API du portail
    ordre: 1
    expositions: ['@exposition:impressionnistes']
    interactifs:                      # étapes, mises à jour à chaque chargement
      - interactif: '@interactif:quiz'
        cle: quiz                     # facultative (#778) : reconnaît l'étape d'un chargement à l'autre ; sinon `slug`, sinon l'interactif
        ordre: 1
        titre: Le quiz de la lumière  # facultatif : titre de l'étape (#464) ; sinon nom de l'élément unique ou libellé
        slug: quiz-lumiere            # facultatif, unique dans le parcours ; sinon calculé depuis le titre de l'étape
        image: '@image:nympheas'      # facultative (#650), ou une adresse : image de l'étape ; sinon celle de l'interactif
        fiche: { duree: 10 min, etapes: [ … ] }   # facultative (#705) : textes du musée ; sinon la fiche livrée par le jeu
        scene: { objets: [ … ] }      # facultative, même format que celle de l'exposition ; sinon l'image de l'étape, ou la scène de l'interactif
        config: { nbQuestions: 5, themes: [ … ] }   # validée par le JSON Schema de l'interactif ; images : '@image:cle'
medaille:
  maitre-lumiere:
    libelle: Maître de la lumière     # nom unique dans Navinum
    description: …
    condition: …                      # texte affiché aux visiteurs
    unique: true
    image: '@image:medaille-lumiere'
    exposition: '@exposition:impressionnistes'
    interactif: '@interactif:quiz'
scene:                                # facultative (#870) : sur une exposition ou une étape créée dans l'admin
  accueil:
    adresse: mon-exposition           # ou mon-exposition/mon-parcours/mon-etape
    scene: { objets: [ … ] }          # même format que celle de l'exposition
```

Titre d'une étape (#464) : clé `titre` du placement, à côté de `config`. Une ancienne `config.titre` est encore
acceptée : elle est déplacée dans le titre de l'étape et le chargement affiche un avertissement, sauf si le JSON Schema
de l'interactif déclare lui-même un réglage `titre` (la malle à ranger), qui reste alors dans `config`.

Image d'une étape (#650) : clé `image` du placement. À donner quand un même jeu sert dans plusieurs expositions, sinon toutes
ses étapes montrent celle du jeu. Le visiteur la voit avant de jouer : elle ne doit pas donner une réponse. Clé retirée du
fichier : le rechargement revient à l'image du jeu.

Fiche d'une étape (#705) : clé `fiche` du placement, les réglages du musée, tous facultatifs : `sousTitre`, `duree`, `texte`, `etapes` (0 à 4 :
`titre`, `texte`, `image: '@image:cle'`, `cachee: true`) et `arrivee` (les mêmes clés). Un champ absent suit la fiche du jeu, étape par étape
selon le rang (`{}` : l'étape du jeu telle quelle). L'image de l'affiche est `image`. Mêmes contrôles que l'admin.

Exposition en carte (#875) : `affichage: carte` et `fondCarte: <clé d'un fond>` sur l'exposition ; `latitude`, `longitude` (ensemble), `phrase` (120 caractères au
plus) et `repere` sur ses parcours. Sur l'exposition aussi,
`bientot: { nom, latitude, longitude, phrase, repere }` (#877) : prochain lieu annoncé, sans jeu ; les deux derniers sont facultatifs. Clé absente : ce que l'admin a réglé est gardé ; `null` : vidé. Fonds et repères livrés : `public/cartes/README.md`.

**Montrer Lyon** (#879, seulement après l'accord du porteur) : sa place, sa phrase, son repère et son rang (`ordre: 6`, au bout du tour) sont prêts sur `lyon-1880`. Dans `data/jeux/worldtrip/jeu.yaml` :

1. au parcours `lyon-1880`, remplacer `expositions: ['@exposition:lyon-en-preparation']` par `expositions: ['@exposition:villes-de-1880']` ;
2. supprimer l'exposition `lyon-en-preparation` (tout son bloc) ; après le rechargement, la supprimer aussi dans l'admin : elle y reste, vide ;
3. citer Lyon dans la `description` du jeu et dans celle de « Villes de 1880 » ;
4. adapter les deux tests qui vérifient qu'elle est cachée (`JeuWorldTripLyonMissionsTest`, `CartesLivreesTest`) ;
5. après la mise en ligne, `bin/console app:jeu charger worldtrip --dry-run`, lire le rapport, puis la même commande sans `--dry-run`.

Le parcours et son étape gardent leur identifiant, donc leur adresse et les parties déjà jouées. Aucun code ni repère à ajouter.

5 parcours au plus par exposition (20 en carte) (#598) : comptés une fois tout le jeu chargé, parcours ajoutés à la main dans l'admin
compris. Au-delà, le chargement est refusé et rien n'est écrit.

Scènes du portail (#597) : format complet dans `docs/projet/portail.md`, « Scènes du portail animé ». Les images sont
des références `@image:cle` (ou des adresses de la médiathèque). Une scène refusée bloque le chargement, avec le champ en
cause (`exposition:impressionnistes : scene.objets[0].animation : …`). `scene` retirée du fichier : le rechargement
revient à la scène automatique. `retirer` supprime les images des scènes du jeu, sauf si elles servent encore ailleurs.

Images : domaine public ou droits acquis, source et licence toujours renseignées ; 1 600 px au plus pour garder le
dépôt léger.

`@image:cle` vaut pour `logo`, `illustration`, `image`, `scene`, et dans une **configuration** (#631) : `config` d'une étape,
`configuration` d'un interactif. Elle y est acceptée dans les champs que le schéma de l'interactif déclare
`"format": "navinum-media"`, à tout niveau (`niveaux[0].image`) ; le chargement la remplace par l'adresse de la médiathèque, et le
jeu reçoit une adresse absolue.

```yaml
config:
  niveaux:
    - image: '@image:cezanne'       # entre guillemets, sinon YAML refuse le « @ »
```

- **Clé inconnue, ou champ qui n'attend pas une image** : chargement refusé, rien n'est écrit, et le message donne le champ
  (`parcours:a-table : configuration de « Dévoilement » : niveaux[0].image : Référence « @image:absente » inconnue`).
- **Images d'un thème** : les mettre ici, pas dans le dossier de l'interactif. Sinon tous les musées les téléchargent avec le jeu, et
  chaque thème demande un nouveau build. Le dossier de l'interactif garde seulement ses images par défaut (`images/x.jpg`,
  chemin relatif, toujours accepté, créditées dans son manifeste).
- **Retrait** : les images partent avec le jeu de données, sauf celles qu'une autre étape, médaille ou scène utilise encore.
- **Changer le fichier d'une image** : lui donner une nouvelle clé. Au rechargement, une clé déjà connue garde son fichier ; seuls
  le titre, le texte alternatif et les crédits sont mis à jour.
- Pas dans un texte mis en forme (`navinum-texte`), qui cite l'identifiant d'une image.

Crédits (#447) : `titre`, `auteur`, `source` et `licence` de chaque image sont **montrés aux visiteurs** sur la page
« Crédits » du portail (`/credits`), sans rien déclarer de plus. Écrire la licence sous son nom exact (« CC BY-SA 4.0 »,
« CC0 », « Domaine public ») : le lien vers son texte en dépend. Les œuvres livrées dans le dossier d'un interactif se
déclarent dans son manifeste, clé `credits` (`docs/projet/kit-developpeur.md`, « Le manifeste »), pas ici. Auteur ou
licence incertains : ne pas deviner, ne pas utiliser l'image.

### Scènes d'un contenu créé dans l'admin (#870)

La section `scene` donne sa scène à une exposition ou à une étape que le jeu n'a pas créée, trouvée par son **adresse dans le
portail** : `<exposition>` ou `<exposition>/<parcours>/<étape>`. Les mêmes images arrivent ainsi en local et en production.

- **Seule la scène change** : ni nom, ni ordre, ni réglage, ni logo. Rien n'est créé ; rien à cette adresse : un avertissement, et le
  reste est chargé.
- **Une scène réglée dans l'admin est gardée** : déjà composée avant le premier chargement, modifiée ou rendue automatique depuis.
  Le rapport le dit (« Gardés ») ; `--remettre` pose celle du fichier.
- **Recharger** met à jour les scènes posées. L'exposition ou l'étape est suivie par son identifiant : changer son adresse dans
  l'admin ne casse rien.
- **Retirer** le jeu, ou enlever une scène du fichier : retour à la scène automatique, sauf si l'admin l'a changée. L'exposition et
  ses étapes restent.
- Pour un contenu livré par un jeu de données, écrire la `scene` dans ce jeu : sinon son rechargement la remplace.

### Objets détourés des scènes (#605)

Les expositions « Impressionnistes », « Le monde marin », « Œil de lynx au musée », « Villes de 1880 », « Les entrepôts
du monde », « Monuments du monde », « Cuisine », « Faune marine » et « Peintres » livrent leur scène. Leurs objets sont dans `images/scene/`, déclarés dans
`image` comme les autres (clé `scene-…`), et contrôlés par `tests/Unit/JeuxDeDonnees/ScenesLivreesTest.php` :

- **WebP transparent, 150 Ko au plus**, 600 px de côté suffisent (720 pour un très grand objet) : un objet est montré sur
  300 px environ au plus. Image rognée au ras de l'objet : son bas est posé au sol, sa largeur donne sa taille.
- **Auteur, source et licence de l'œuvre d'origine** sur chaque objet, même tiré d'une image déjà déclarée. Une photo
  « CC BY-SA » donne un objet « CC BY-SA » de la même version. Le titre dit que l'image est détourée. Au doute, ne pas
  prendre l'image.
- **Le premier objet est devant** : y mettre le plus petit ou le plus parlant, les grands derrière. `sol` reprend une zone
  calme de l'œuvre (l'eau, un mur uni) avec `cadrage` ; un objet du même ton que son sol disparaît.
- `balance` et `flotte` conviennent à ce qui a un sens (un navire, un animal) ; `traverse` et `tourne` le retournent.
- Un jeu ne se sert que de ses propres images : la Grande Vague est donc dans trois jeux. D'un tableau qui ne sert qu'au sol, livrer
  seulement la zone montrée, avec un `cadrage` de l'image entière (`x: 0, y: 0, largeur: 100, hauteur: 100`).
- **Image retirée du fichier** : le rechargement la laisse dans la médiathèque, sans usage ; la supprimer dans l'admin.
- **Étapes** : « Impressionnistes », « Le monde marin », « Œil de lynx au musée », WorldTrip, « Cuisine », « Faune
  marine » et « Peintres » donnent une `scene` à chaque placement, car le même interactif y sert plusieurs fois. Un jeu à un seul thème (Dévoilement, La malle à
  ranger, Les Archives oubliées) la porte dans son manifeste (`x-navinum.scene`, `docs/projet/kit-developpeur.md`) : rien à
  écrire ici.
- Une étape est dessinée plus petite que son exposition : **1 à 3 objets**, et une autre composition que la sienne.
- **Sous un globe, un objet haut est coupé** par le verre : le garder plus large que haut, ou prendre `plat`.

Essai rapide sans base : `tests/Portail/essai-chemin.html` (mode d'emploi en tête du fichier).
