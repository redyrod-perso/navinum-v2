"""
Villes des grandes scènes de WorldTrip (#487, #551) : seule description de ce qui change d'une ville à l'autre pour la
chaîne de construction (extraire.py, terrain.py, retouches.py, carte.py, outils/blender/ville.py). Les scripts eux-mêmes ne
connaissent aucune ville ; le jeu non plus (il ne lit que src/scenes/<ville>/plan.json et ses ressources).

    python3 outils/ign/extraire.py bordeaux [--voies]
    python3 outils/ign/terrain.py bordeaux
    python3 outils/ign/carte.py bordeaux
    blender -b -P outils/blender/bordeaux.py [-- --detaille | --allege]

Sans nom de ville : Marseille, la première. Pour ajouter une ville : une entrée ici, un dossier outils/ign/<ville>/
(quartiers.json et 1880.json écrits à la main, le reste par les scripts), un lanceur outils/blender/<ville>.py et un plan
src/scenes/<ville>/plan.json.

Clés d'une ville :
- `dossier` : dossier des fichiers versionnés ; `extrait` : nom de l'extrait IGN dans ce dossier ;
- `zone` (sud, ouest, nord, est) et `origine` (latitude, longitude) : extraction (extraire.py) ;
- `eau` : nature des surfaces d'eau de la BD TOPO qui forment le bassin (texte contenu dans `nature`) ; `eau_en` (#885) : (x, z) d'un point
  du bassin, quand plusieurs eaux de cette nature se partagent la ville : les autres sont des `nappes` de 1880.json ;
- `niveau_eau` : altitude NGF (m) du plan d'eau, retranchée de toutes les altitudes : l'eau du jeu est à 0 m ;
- `berges` : vrai si le quai domine l'eau de plusieurs mètres (fleuve) : le relief du haut du quai est prolongé d'une
  case sur l'eau (terrain.prolonger_berges()), sinon la grille de 10 m ferait descendre le quai en pente vers l'eau ;
- `bras_etroits` (#659) : vrai si un bras d'eau ou la pointe d'une île peut passer entre deux points du relief (10 m) : les
  cases que traverse le bord de l'eau sont alors affinées, même quand leurs quatre coins sont du même côté ;
- `pointes` (#717) : vrai si un bout de quai peut entrer dans une case du relief sans atteindre aucun de ses points
  (terrain.prolonger_berges()) ;
- `facades` : couleurs des façades ;
- `couleur_eau` : couleur (linéaire) de l'eau des modèles (#552), absente : celle de la mer ;
- `bateaux` : `pas` (m entre deux places de barque le long des quais), `voiliers` (nombre de grands voiliers), `cap`
  ([min, max], ou absent : le long de la rive la plus proche), `ecart` (m entre deux voiliers), `zone` (polygone où ils
  mouillent ; absent : toute l'eau) ; None (#717) : aucun bateau tiré au sort ;
- `carte` : { echelle } : pixels par mètre du plan de la mini-carte (carte.py, #556) ; absent : ECHELLE de carte.py ;
- `photo` (#750) : largeur en pixels de la photo aérienne où se lit la couleur des toits ; absent : 2 400 ;
- `paysage` (#859) : { zone : (x0, z0, x1, z1), pas } : vrai relief de tout ce qui entoure la ville, jusque dans la brume, en m du jeu
  (extraire.py --paysage → paysage.json ; dessiné par blender/paysage.py) : collines, autre rive, fleuves. Remplace les `terres` ;
- `immeubles` : 'zinc' (#751, blender/immeubles_zinc.py), 'hauts' (#860, blender/immeubles_hauts.py) ou 'combles' (#886, blender/immeubles_combles.py) ; absent : enduit, volets et tuiles ;
- `rues_facades` (#860, avec 'hauts') : [{ style, zone, facades }] : sorte de façades ('ancien' ou 'classique') et couleurs dans une zone ; ailleurs,
  'classique' et `facades` ;
- `part_bois`, `facades_bois` (#886, avec 'combles') : part des façades à bois visibles (0 à 1 ; 0,5 si absente) et leurs couleurs ;
- `ombre_par_sommet` (#886) : vrai pour que les triangles d'une même face partagent l'ombre précalculée de leurs sommets communs : un quart de sommets
  en moins dans les modèles, sans différence visible ;
- `halles` : vrai si carte.py ajoute les halles de halles.py, dessinées par le lanceur de la ville.
"""
import os
import sys

ICI = os.path.dirname(os.path.abspath(__file__))
PAR_DEFAUT = 'marseille'

VILLES = {
    'marseille': {
        'dossier': ICI,
        'extrait': 'vieux-port.json',
        # Du fort Saint-Jean (ouest) au bas de la Canebière (est), du fort Saint-Nicolas (sud) au Panier (nord)
        'zone': (43.2905, 5.3590, 43.3005, 5.3800),
        'origine': (43.2951, 5.3743),  # quai des Belges, fond du Vieux-Port
        'eau': 'portuaire',
        'facades': ['#f3e6cc', '#ecd3a6', '#e2bb92', '#f4ede0', '#ebcdb8', '#dfc8a4', '#f0dcc0', '#e8c49c'],
        'bateaux': {'pas': 2.6, 'voiliers': 9, 'cap': [1.3, 1.8]},
        'halles': True,
    },
    'bordeaux': {
        'dossier': os.path.join(ICI, 'bordeaux'),
        'extrait': 'extrait.json',
        # Des Capucins (sud) aux Chartrons (nord), de la cathédrale Saint-André (ouest) à La Bastide (est)
        'zone': (44.8290, -0.5794, 44.8535, -0.5525),
        'origine': (44.8414, -0.5692),  # quai, devant la place de la Bourse
        'eau': 'Ecoulement naturel',
        'niveau_eau': 2.2,  # la Garonne du RGE ALTI, plane ; les quais sont à 5 ou 6 m NGF
        'berges': True,
        'couleur_eau': (0.17, 0.155, 0.10),  # la Garonne est limoneuse
        # Pierre blonde de Saint-Macaire et de Frontenac : crème à ocre clair, quelques façades patinées
        'facades': ['#efe2c4', '#e8d6b0', '#dcc79e', '#f2e8d2', '#e4d2b4', '#d3c09c', '#ebdcbe', '#dbc8a6'],
        'bateaux': {'pas': 14.0, 'voiliers': 16, 'ecart': 60.0,
                    # En aval du pont de pierre seulement : en amont, le port fluvial (#549, 12.3)
                    'zone': [[190, -1290], [700, -1290], [560, -1130], [420, -950], [310, -780], [270, -620], [265, -430], [290, -270],
                             [400, -80], [540, 100], [560, 180], [230, 180], [150, -30], [60, -250], [10, -450], [0, -600],
                             [20, -800], [90, -1000]]},
        # 2,1 × 2,6 km : 2 px/m feraient 21 Mpx à garder en mémoire sur un téléphone
        'carte': {'echelle': 1.25},
    },
    'nantes': {
        'dossier': os.path.join(ICI, 'nantes'),
        'extrait': 'extrait.json',
        # De la butte Sainte-Anne (sud-ouest) à la cathédrale (nord-est), l'île Feydeau au milieu
        'zone': (47.2009, -1.5800, 47.2200, -1.5460),
        'origine': (47.2132, -1.5577),  # place du Commerce
        'eau': 'Ecoulement naturel',
        # Hypothèse de dessin, pas un fait (#658) : la Loire du RGE ALTI est à -0,6 m NGF, mais elle a beaucoup baissé
        # depuis 1880 ; les quais sont vers 7 m NGF
        'niveau_eau': 3.0,
        'berges': True,
        'bras_etroits': True,
        'couleur_eau': (0.16, 0.16, 0.115),  # la Loire, chargée de sable et de vase
        # Pierre claire et enduits : teintes plausibles, sans source (#658)
        'facades': ['#efe9da', '#e6dcc6', '#d9cfba', '#f3eee2', '#ddd5c6', '#cfc7b6', '#eae0cc', '#d5cbb4'],
        'bateaux': {'pas': 16.0, 'voiliers': 9, 'ecart': 60.0,
                    # Au large du quai de la Fosse : les bras de la ville, étroits et coupés de ponts, n'ont que des barques
                    'zone': [[-420, 330], [-420, 400], [-900, 640], [-1150, 830], [-1150, 760], [-800, 520]]},
        'carte': {'echelle': 1.25},
    },
    'la-rochelle': {
        'dossier': os.path.join(ICI, 'la-rochelle'),
        'extrait': 'extrait.json',
        # Du bassin extérieur (sud) à la cathédrale (nord), de la tour de la Lanterne (ouest) au canal Maubec (est)
        'zone': (46.1528, -1.1590, 46.1624, -1.1480),
        'origine': (46.15812, -1.15368),  # Grosse Horloge
        'eau': 'bassin portuaire',
        # Basse mer de vive-eau (#717) : 0,7 m au-dessus du zéro des cartes marines (maree.info), lui-même à 3,5 m environ sous le
        # zéro NGF. Le bassin à flot, plein, est une nappe de 1880.json
        'niveau_eau': -2.8,
        'berges': True,
        'bras_etroits': True,
        'pointes': True,
        'couleur_eau': (0.15, 0.17, 0.14),  # eau chargée de vase
        # Calcaire clair et enduits : teintes plausibles, sans source (#717)
        'facades': ['#f1ebdc', '#e8dfcb', '#ddd2bb', '#f5f0e4', '#e2d9c8', '#d6cbb5', '#ece3cf', '#dacfba'],
        # Aucun bateau tiré au sort : à marée basse, ils sont couchés sur la vase et posés un à un (#716)
        'bateaux': None,
        'carte': {'echelle': 2},
    },
    'paris': {
        'dossier': os.path.join(ICI, 'paris'),
        'extrait': 'extrait.json',
        # De l'École militaire (sud) aux Tuileries (nord), du palais du Trocadéro (ouest) à l'Hôtel de Ville (est)
        'zone': (48.8500, 2.2865, 48.8660, 2.3565),
        'origine': (48.8534, 2.3488),  # parvis de Notre-Dame
        'eau': 'Ecoulement naturel',
        # La Seine du RGE ALTI entre ses barrages ; niveau de 1880 non trouvé, hypothèse de dessin (#750)
        'niveau_eau': 26.7,
        'berges': True,
        'bras_etroits': True,
        'pointes': True,
        'couleur_eau': (0.13, 0.16, 0.12),  # la Seine, verte et trouble
        # Pierre de taille de Paris, claire ou patinée : teintes plausibles, sans source (#750)
        'facades': ['#ece4d2', '#e2d8c3', '#d6cbb4', '#f0eadb', '#dcd3c2', '#cdc3b0', '#e7dcc6', '#d2c8b6'],
        'immeubles': 'zinc',  # façades à boutiques et balcons, toits de zinc (#751, blender/immeubles_zinc.py)
        'bateaux': None,
        # 5 km de large : la photo des toits en demande plus que les 2 400 px d'une ville ordinaire
        'photo': 5000,
        'carte': {'echelle': 1.25},
    },
    'lyon': {
        'dossier': os.path.join(ICI, 'lyon'),
        'extrait': 'extrait.json',
        # De la cathédrale Saint-Jean (sud) à la rue Terme (nord), du pied de Fourvière (ouest) à l'hôtel de ville (est)
        'zone': (45.7582, 4.8225, 45.7716, 4.8375),
        'origine': (45.7607, 4.8273),  # cathédrale Saint-Jean, 30 m à l'est de son portail
        'eau': 'Ecoulement naturel',
        'niveau_eau': 162.1,  # la Saône du RGE ALTI, tenue par un barrage en aval ; niveau de 1880 non trouvé, hypothèse de dessin (#859)
        'berges': True,
        'bras_etroits': True,
        'pointes': True,
        'couleur_eau': (0.14, 0.16, 0.12),  # la Saône, lente et verte
        # Immeubles de quatre à six étages, hautes fenêtres sans volets, longues cheminées : photographie des quais vers 1870 (#860)
        'immeubles': 'hauts',
        # Presqu'île : pierre et enduits clairs ; rive droite : ocres, roses et jaunes patinés. Teintes plausibles, sans source
        'facades': ['#e9dfca', '#ded2ba', '#e4d6bb', '#d5c8b0', '#ece4d4', '#d9cdb9', '#e2d3b4', '#cfc3ad'],
        'rues_facades': [{'style': 'ancien', 'zone': [[-400, 200], [-400, -820], [40, -760], [120, -637], [162, -480], [163, -300], [110, -40], [60, 200]],
                          'facades': ['#e4c6a2', '#dbb09a', '#e6d4ae', '#d2ab8c', '#e6d0b8', '#dabf9c', '#dcb7a6', '#eadcc2']}],
        'bateaux': None,
        'carte': {'echelle': 2},
        # Fourvière à l'ouest, la Croix-Rousse au nord, le Rhône à l'est ; au-delà de la brume (1 800 m) partout
        'paysage': {'zone': (-2200, -3100, 2700, 2100), 'pas': 50},
    },
    'strasbourg': {
        'dossier': os.path.join(ICI, 'strasbourg'),
        'extrait': 'extrait.json',
        # Du barrage des ponts couverts (ouest) au palais Rohan (est), du quai des Bateliers (sud) au nord de la cathédrale
        'zone': (48.5759, 7.7342, 48.5855, 7.7583),
        'origine': (48.5817, 7.7506),  # cathédrale
        'eau': 'Ecoulement naturel',
        'eau_en': (-200, 340),  # l'Ill en aval des moulins ; l'amont, retenu plus haut, est une nappe de 1880.json
        'niveau_eau': 136.1,  # l'aval, valeur d'aujourd'hui : niveau de 1880 illisible sur les plans, plausible (#885)
        'berges': True,
        'bras_etroits': True,
        'pointes': True,
        'couleur_eau': (0.12, 0.16, 0.12),  # l'Ill, lente et verte : teinte plausible, sans source
        # Enduits clairs, ocres et verts pâles : teintes plausibles, sans source (#885)
        'facades': ['#ece2cc', '#e3d3b0', '#d9c39a', '#dfe0c8', '#efe8d8', '#d8cdb6', '#e8d5bd', '#cfd3bb'],
        'immeubles': 'combles',  # grands toits de tuiles plates à lucarnes (#886, blender/immeubles_combles.py)
        # Une façade sur deux a ses bois visibles : mélange vu sur les photographies de 1871 et de 1890 (`rue-1890` de 1880.json), part plausible
        'part_bois': 0.5,
        'ombre_par_sommet': True,
        'facades_bois': ['#f0e6d2', '#eadcc0', '#e6d2b0', '#efe3d0', '#e2d3b8', '#ead5bf'],
        'bateaux': None,
        'carte': {'echelle': 2},
        # La plaine, jusqu'au-delà de la brume (1 800 m) ; un point tous les 100 m suffit à un sol plat
        'paysage': {'zone': (-3000, -2200, 2300, 2500), 'pas': 100},
    },
}

_choix = [None]


def choisir(nom):
    """Choisit la ville du lancement (lanceurs de Blender) et la rend."""
    if nom not in VILLES:
        raise SystemExit(f'ville inconnue : {nom} (connues : {", ".join(sorted(VILLES))})')
    _choix[0] = nom
    return courante()


def courante():
    """La ville choisie, sinon celle de la ligne de commande (premier argument sans « -- »), sinon PAR_DEFAUT."""
    if _choix[0] is None:
        mots = [a for a in sys.argv[1:] if a in VILLES]
        _choix[0] = mots[0] if mots else PAR_DEFAUT
    return dict(VILLES[_choix[0]], nom=_choix[0])


def chemin(ville, fichier):
    return os.path.join(ville['dossier'], fichier)
