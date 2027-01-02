# Licence des graphismes

Les modèles 3D de `public/modeles/` (`marche.glb`, `village.glb`, `objets.glb`) sont
**construits par les scripts de `outils/blender/`** (`commun.py`, `marche.py`, `village.py`, `objets.py`) :
géométrie, couleurs et animations écrites dans le script, sans aucun modèle, texture ni ressource tierce. Les dessins
des fiches d'objets (`public/images/<forme>.svg`, un par forme) et la tête du compagnon (SVG de `src/ecrans/compagnon.js`) sont dessinés à la main en SVG, pour ce jeu.
Les portraits (`public/images/portraits/`) sont rendus depuis les modèles 3D du jeu, et les images du tutoriel
(`public/images/tutoriel/`) et de la fiche du portail
(`public/fiche/`) sont des captures du jeu (source IGN ci-dessous).

Ils sont placés dans le **domaine public** : [CC0 1.0 Universel](https://creativecommons.org/publicdomain/zero/1.0/deed.fr).
Chacun peut les copier, modifier, distribuer et utiliser, même à des fins commerciales, sans demander l'autorisation
ni citer l'auteur.

**Terrains des grandes villes** (`ressources/terrains/*.bin`, relief et obstacles, dans Git depuis #794) : **Source : IGN, BD TOPO, RGE ALTI, Licence Ouverte
Etalab 2.0**, retouchés pour 1880 ; les sources de chaque ville sont citées ci-dessous.

**Grande scène « Marseille vers 1880 »** (`outils/blender/marseille.py`, modèles et terrains de `ressources/`,
publiés hors Git, #487) : construite d'après les données ouvertes de l'IGN (extrait `outils/ign/vieux-port.json`) :
**Source : IGN, BD TOPO, RGE ALTI, BD ORTHO, Licence Ouverte Etalab 2.0** (tracés des rues nommées : BD TOPO,
`voie_nommee`, extrait `outils/ign/voies.json`)
([Licence Ouverte 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/)). Emprises, hauteurs et relief
viennent de ces données ; la géométrie, les textures et les couleurs sont écrites par le script (CC0 ci-dessus pour
cette part). Données : BD TOPO, édition du
15 septembre 2026 ; BD ORTHO, photos aériennes de 2023 à 2026 ; RGE ALTI, consulté en décembre 2026 (détail :
`outils/README.md`, « Crédits »). Toute réutilisation doit garder la mention de la source et de ces dates. Il en va de même du **plan de la mini-carte**
(`ressources/images/marseille-carte.webp`, dessiné par `outils/ign/carte.py` d'après le même extrait retouché, #492),
dont la source est rappelée sous la carte agrandie du jeu.

**Grande scène « Nantes vers 1880 »** (`outils/blender/nantes.py`, modèles et terrains de `ressources/`, publiés hors Git, #659) :
mêmes données IGN et même licence que Marseille (extrait `outils/ign/nantes/extrait.json`, rues `voies.json`). Rives et île
(`outils/ign/nantes/1880.json`) relevées sur la carte de l'état-major et contrôlées sur les photographies aériennes de 1950-1965
(IGN, Licence Ouverte Etalab 2.0 ; référence seulement, aucune image copiée) ; articles de Wikipédia (CC BY-SA 4.0, faits seulement) :
[Comblements de Nantes](https://fr.wikipedia.org/wiki/Comblements_de_Nantes), [Île Feydeau](https://fr.wikipedia.org/wiki/%C3%8Ele_Feydeau),
[Ancien tramway de Nantes](https://fr.wikipedia.org/wiki/Ancien_tramway_de_Nantes),
[Place de la Petite-Hollande](https://fr.wikipedia.org/wiki/Place_de_la_Petite-Hollande) (#660). Gares, navires, réverbères, marchandises et
rive sud : dessinés pour le jeu, d'après la carte pour leur place, sans modèle ni image de tiers.

**Grande scène « La Rochelle vers 1880 »** (`outils/blender/la-rochelle.py`, modèles et terrains de `ressources/`, publiés hors Git, #717) :
mêmes données IGN et même licence que Marseille (extrait `outils/ign/la-rochelle/extrait.json`, rues `voies.json`). Rives du port, chenal et
bassins d'après le plan général du port de mai 1873 (16FI 70, Archives municipales et communautaires de La Rochelle) ; côte de la baie et
digue d'après la carte de l'état-major (IGN) : référence seulement, aucune image copiée. Vase, hauteur des bassins et terres au loin :
dessin plausible, marqué `provisoire` dans `outils/ign/la-rochelle/1880.json`. Rempart du Gabut et église Saint-Jean-du-Pérot (#718,
`outils/blender/monuments/rempart_du_gabut.py`, `eglise_saint_jean_du_perot.py`) : dessinés pour le jeu, d'après le même plan, une gravure de 1868
(16FI 16), une photographie de 1884 (34FI 3514) et les notices IA17000002, PA00104878 et PA00105306 de la base Mérimée : référence
seulement, aucune image copiée. Tour Saint-Nicolas (#719, `tour_saint_nicolas.py`, `pierre_usee.py`) : dessinée par script d'après les
photographies 34FI 3513 et 34FI 3514, la même gravure, l'article [Tour Saint-Nicolas](https://fr.wikipedia.org/wiki/Tour_Saint-Nicolas)
(CC BY-SA 4.0, faits seulement) et des photographies de Wikimedia Commons, **regardées** pour les proportions, aucune copiée.
Tours de la Chaîne et de la Lanterne, Grosse Horloge (#720, `tour_de_la_chaine.py`, `tour_de_la_lanterne.py`, `grosse_horloge.py`) : dessinées par
script d'après les mêmes images d'archives, le dessin de Lancelot publié en 1873 (17FI 43), le « Front sur la mer, état actuel » de Juste Lisch, la coupe
de la Lanterne par Viollet-le-Duc, et des photographies de Wikimedia Commons, **regardées** pour les proportions, aucune copiée.
Hôtel de ville, hôtel Fleuriau, Bourse, temple et cathédrale (#721, `hotel_de_ville_renaissance.py`, `hotel_fleuriau.py`, `hotel_de_la_bourse.py`,
`temple_saint_michel.py`, `cathedrale_classique.py`, `facades.py`) : dessinés par script sur les emprises de l'IGN ; images **regardées** seulement,
aucune copiée ni distribuée. Titre, auteur, lien et licence de chacune : `sources` de `outils/ign/la-rochelle/1880.json`.
Arcades des rues (#722, `galerie_arcades.py`) : dessinées par script d'après Couneau (*La Rochelle disparue*, 1904) et des photographies de Wikimedia
Commons, regardées seulement. Noms des rues : ouvrages du domaine public cités dans le même fichier.
Bateaux échoués, feux d'alignement, piles de bois et filets (#723, `port.py`, `feu_d_alignement.py`) : dessinés par script (CC0 ci-dessus), d'après les images
d'archives déjà citées, regardées seulement.

**Grande scène « Paris, juillet 1880 »** (`outils/blender/paris.py`, modèles et terrains de `ressources/`, publiés hors Git, #750) :
mêmes données IGN et même licence que Marseille (extrait `outils/ign/paris/extrait.json`, rues `voies.json`). Rives, île, ponts et emprise des
Tuileries comparés au plan de Paris de Charles Smith (Logerot, 1880 ; Paris Musées, domaine public, sur Wikimedia Commons) et aux plans du guide
Baedeker *Paris and its environs* (1881, archive.org) : référence seulement, aucune image copiée. Quais bas, pontons, niveau de la Seine et terres
au loin : dessin plausible, marqué `provisoire` dans `outils/ign/paris/1880.json`. Façades, toits de zinc (textures dessinées par `immeubles_zinc.py`), ponts
et îlots au loin (#751) : dessin du projet, d'après des textes consultés (Fondation Napoléon, Ville de Paris, Wikipédia, Grace's Guide).
Notre-Dame, sa sacristie et la maison du parvis (#752, `monuments/notre_dame.py`) : dessin du projet. Dimensions : article « Cathédrale Notre-Dame de Paris » de
Wikipédia. Proportions relevées sur des photographies du XIXe siècle, domaine public, sur Wikimedia Commons : Édouard Baldus (façade et abside, années 1850 à
1870), Ernest Ladrey (vers 1875), et une vue de la maison au sud-ouest (Médiathèque du patrimoine, APMH00005275). Référence seulement, aucune image copiée.
Palais de Justice, Sainte-Chapelle, tour de l'Horloge, statue d'Henri IV, demi-lunes du Pont Neuf et marché aux fleurs (#753, `monuments/palais_de_justice.py`,
`sainte_chapelle.py`, `tour_de_l_horloge.py`, `statue_equestre.py`, `ville.py`, `paris.py`) : dessin du projet. Dimensions et dates : articles « Sainte-Chapelle », « Palais de la
Cité », « Tour de l'Horloge du palais de la Cité », « Pont Neuf » et « Statue équestre d'Henri IV » de Wikipédia. Images regardées sur Wikimedia Commons, aucune
copiée : Édouard Baldus et frères Bisson (Sainte-Chapelle, années 1850 et 1860), Charles Meryon (*La Tour de l'Horloge*, 1852), un dessin de 1867 (D.1925), la
façade est du palais (Préfecture de police, service photographique), le Pont-Neuf vers 1860-1870 (Library of Congress), la statue de profil (Gallica, btv1b10665615t), et des
photographies récentes de l'horloge et de la statue pour leurs couleurs.
Hôtel de Ville en chantier, blocs de pierre, tour Saint-Jacques, place du Châtelet et Hôtel-Dieu (#754, `monuments/chantier_hotel_de_ville.py`, `tour_saint_jacques.py`,
`place_du_chatelet.py`, `hotel_dieu.py`, `repere.py`, `paris.py`) : dessin du projet. Dimensions et dates : articles « Hôtel de ville de Paris », « Tour Saint-Jacques », « Square de
la Tour-Saint-Jacques », « Place du Châtelet », « Fontaine du Palmier » et « Hôtel-Dieu de Paris » de Wikipédia. Images regardées, aucune copiée : Victor Dargaud, *L'Hôtel de
Ville en reconstruction* (1880, musée Carnavalet, P1238, CC0) ; *Place du Châtelet et Pont au Change* (lithographie, 1876) et deux vues de la place par Charles Marville
(domaine public, Wikimedia Commons) ; photographies d'aujourd'hui de la tour et de l'Hôtel-Dieu sur Wikimedia Commons, pour leurs étages et leurs couleurs.
Ruines et jardin des Tuileries, pavillons de Flore et de Marsan, arc du Carrousel, palais d'Orsay (#755, `monuments/brule.py`, `ruines_des_tuileries.py`,
`jardin_des_tuileries.py`, `pavillons_du_louvre.py`, `arc_du_carrousel.py`, `palais_d_orsay.py`) : dessin du projet. Dimensions et dates : articles « Arc de triomphe du
Carrousel », « Palais d'Orsay » et « Pont des Arts » de Wikipédia. Images regardées, aucune copiée : plan du jardin et du palais en 1878 par Hoffbauer (Brown University
Library), photographies de Godefroy (Carnavalet, PH83415), de Wulff (BnF), d'Alphonse Liébert (1871) et de Neurdein (pont des Arts, 1885-1890), peintures de Jane de Montchenu
(1882) et du pavillon de Flore (Carnavalet, P2597), toutes dans le domaine public ou CC0.
Panthéon et hôtel des Invalides (#836, `monuments/pantheon.py`, `hotel_des_invalides.py`) : dessin du projet. Dimensions et dates : articles « Panthéon (Paris) » et
« Hôtel des Invalides » de Wikipédia, guide Baedeker de 1881 ; emprises : IGN. Images regardées, aucune copiée : coupes de Viollet-le-Duc (1881), photographies des frères
Bisson et d'Édouard Baldus, coupe du Dôme gravée au XVIIIe siècle (Wikimedia Commons, domaine public ou CC BY-SA), photographies d'aujourd'hui de la façade nord.

Palais du Trocadéro, École militaire et jardin du Champ-de-Mars (#758, `monuments/palais_du_trocadero.py`, `ecole_militaire.py`, `jardin_du_champ_de_mars.py`) : dessin du
projet. Dimensions et dates : article « Palais du Trocadéro » de Wikipédia ; emprises : IGN. Images regardées, aucune copiée : vue stéréoscopique d'E. Neurdein (1878, Wikimedia
Commons, CC BY 2.0), panorama pris de la tour Eiffel (PH2792, musée Carnavalet, CC0), plan de Charles Smith (1880), photographies d'aujourd'hui de l'École militaire
(Wikimedia Commons). Jardin : texte d'Ernest Maindron, *Le Champ de Mars, 1751-1889* (1889, archive.org, domaine public).
Veille de la fête (#757, `fete.py`, `paris.py`, `src/scene/attelage.js`) : drapeaux, lanternes, caisses de livres, fontaines Wallace, bateaux-lavoirs et omnibus : dessin du projet,
formes et places plausibles, aucune image copiée.
Bateau à vapeur (#756, `src/scene/bateau.js`) : dessin du projet, forme plausible. Carte de Paris (`images/paris-carte.webp`) : IGN, BD TOPO, Licence Ouverte Etalab 2.0, retouchée pour
1880. Noms des rues : guide Baedeker de 1881 (domaine public) et articles des rues de Paris de Wikipédia (faits seulement).

**Monuments de Nantes** (`outils/blender/monuments/` : `palais_de_la_bourse.py`, `ile_feydeau.py`, `marche_petite_hollande.py`,
`eglise_sainte_croix.py`, #661) : dessinés par script (CC0 ci-dessus) sur les emprises de l'IGN ; les images ont été **regardées** pour
l'ordonnance et les proportions, aucune n'est copiée ni distribuée. Sources :

- Palais de la Bourse (Nantes), Wikipédia, consulté en décembre 2026 (#658, #661), CC BY-SA 4.0 (faits seulement) :
  https://fr.wikipedia.org/wiki/Palais_de_la_Bourse_(Nantes) ;
- Place du Commerce avant les comblements, inconnu, vers 1900, domaine public :
  https://commons.wikimedia.org/wiki/File:Place_du_Commerce_Nantes_avant_comblements.jpg ;
- Nantes. Vue de la Bourse (La France de nos jours), Rijksmuseum, RP-P-1907-4393, 1863-1864, CC0 :
  https://commons.wikimedia.org/wiki/File:Zicht_op_een_trein_en_het_Palais_de_la_Bourse_in_Nantes_Nantes._Vue_de_la_Bourse_(titel_op_object)_Hedendaags_Frankrijk_(serietitel)_La_France_de_nos_jours_(serietitel_op_object),_RP-P-1907-4393.jpg ;
- Palais Bourse - Nantes, façade ouest, Chabe01, 2022, CC BY-SA 4.0 (référence seulement) :
  https://commons.wikimedia.org/wiki/File:Palais_Bourse_-_Nantes_(FR44)_-_2022-09-19_-_1.jpg ;
- Nantes, Quai Turenne, Eagertourist, 2026, CC0 :
  https://commons.wikimedia.org/wiki/File:Nantes,_Quai_Turenne.jpg ;
- Nantes - Quai Turenne - 01, François de Dijon, 2019, CC BY-SA 4.0 (référence seulement) :
  https://commons.wikimedia.org/wiki/File:Nantes_-_Quai_Turenne_-_01.jpg ;
- Temple du Goût, façade côté quai, Ferdine75, 2013, CC BY-SA 3.0 (référence seulement) :
  https://commons.wikimedia.org/wiki/File:Temple_du_Go%C3%BBt_fa%C3%A7ade_c%C3%B4t%C3%A9_quai.jpg ;
- Nantes, rue Kervégan, inconnu, 1900-1910, domaine public :
  https://commons.wikimedia.org/wiki/File:Nantes.Rue_Kervegan.jpg ;
- La Bourse, vue prise de l'île Gloriette, Neurdein (ND), Wellcome Collection M0017112, vers 1900, CC BY 4.0 (référence seulement) :
  https://commons.wikimedia.org/wiki/File:Views_of_nantes,_'La_Bourse'_taken_from_the_Ile_Gloriette._Wellcome_M0017112.jpg ;
- Nantes, vue prise de l'île de la Gloriette (photochrome), Detroit Publishing Co., Library of Congress, 1890-1900, domaine public :
  https://commons.wikimedia.org/wiki/File:Panorama_and_bourse_from_La_Gloirette_(i.e.,_Gloriette),_Nantes,_France-LCCN2001698483.jpg ;
- Îles Gloriette et Feydeau, Phototype Vasselier, vers 1905, domaine public :
  https://commons.wikimedia.org/wiki/File:%C3%8Eles_Gloriette_et_Feydeau.jpg ;
- Église Sainte-Croix de Nantes, Wikipédia, consulté en décembre 2026 (#658, #661), CC BY-SA 4.0 (faits seulement) :
  https://fr.wikipedia.org/wiki/%C3%89glise_Sainte-Croix_de_Nantes ;
- Nantes. Vue de l'église Sainte-Croix (La France de nos jours), Léon Auguste Asselineau, fonds Ancely, 1853-1876, domaine public :
  https://commons.wikimedia.org/wiki/File:Nantes_-_Vue_de_l'Eglise_Ste._Croix_-_Fonds_Ancely_-_B315556101_A_MERCEREAU_7_019.jpg ;
- Église Sainte-Croix à Nantes, inconnu, 1880, CC0 :
  https://commons.wikimedia.org/wiki/File:Eglise_sainte_Croix_%C3%A0_Nantes_1880.jpg ;
- Église Sainte-Croix, façade, Eagertourist, 2026, CC0 :
  https://commons.wikimedia.org/wiki/File:%C3%89glise_Sainte-Croix,_Fa%C3%A7ade.jpg.

**Château et cathédrale de Nantes** (`chateau_des_ducs.py`, `cathedrale_saint_pierre.py`, #664) : même règle, images **regardées** seulement.
**L'avancement exact du chœur de la cathédrale en 1880 n'est pas sourcé.** Les sources disent : nouveau chevet entrepris en 1840, vieux
chœur démoli à partir de 1876, vieille tour de la croisée démolie en 1886, inauguration en 1891 ; un projet de sacristies de 1878 est encore
à l'examen en janvier 1880. Une photographie non datée montre le haut du chœur déjà couvert, une tour dépassant du toit. Dessin plausible, donc : la
limite entre ce qui est couvert et ce qui monte, l'abside et les chapelles inachevées, les échafaudages, la grue, la loge et les blocs.
Au château, dessin plausible aussi : nombre et place des baies, chaussée de l'entrée, profondeur des douves. Sources :

- Château des ducs de Bretagne, Wikipédia, consulté en décembre 2026 (#658, #664), CC BY-SA 4.0 (faits seulement) :
  https://fr.wikipedia.org/wiki/Ch%C3%A2teau_des_ducs_de_Bretagne ;
- Plan du château des ducs de Bretagne, Oie blanche, 2018, CC BY-SA 4.0 (référence seulement) :
  https://commons.wikimedia.org/wiki/File:Plan_Ch%C3%A2teau_des_ducs_de_Bretagne.png ;
- Nantes 2 (le château et le pont de la Rotonde), photo-carte, Victor Girard, seconde moitié du XIXe siècle, domaine public :
  https://commons.wikimedia.org/wiki/File:Nantes_2_Victor_Girard.jpg ;
- Nantes, côté est du château, agence Rol, 1912, domaine public :
  https://commons.wikimedia.org/wiki/File:Nantes,_c%C3%B4t%C3%A9_est_du_ch%C3%A2teau_-_btv1b6922396z.jpg ;
- Nantes, côté ouest du château, agence Rol, 1912, domaine public :
  https://commons.wikimedia.org/wiki/File:Nantes,_c%C3%B4t%C3%A9_ouest_du_ch%C3%A2teau_-_btv1b6922398s.jpg ;
- Nantes, porte d'entrée du château, agence Rol, 1912, domaine public :
  https://commons.wikimedia.org/wiki/File:Nantes,_porte_d%27entr%C3%A9e_du_ch%C3%A2teau_-_btv1b6922397c.jpg ;
- Nantes, le château, vue prise du quai du Port-Maillard, ND Phot., carte postale n° 37, avant 1902, domaine public :
  https://commons.wikimedia.org/wiki/File:ND_37_-_NANTES_-_Le_Chateau,_vue_prise_du_Quai_du_Port_Maillard.jpg ;
- Nantes, le château, les remparts et la tour de la Loire, V. J. B. Joubert, ND Phot., vers 1910, domaine public :
  https://commons.wikimedia.org/wiki/File:Petit_Gouvernement.jpg ;
- Vue aérienne du château des ducs de Bretagne, Jibi44, 2008, CC BY-SA 3.0 (référence seulement) :
  https://commons.wikimedia.org/wiki/File:Nantes_a%C3%A9rien_ch%C3%A2teau3.jpg ;
- Château des ducs de Bretagne, logis sur la cour, Florestan, 2008, CC BY 3.0 (référence seulement) :
  https://commons.wikimedia.org/wiki/File:Ch%C3%A2teau_des_ducs_de_Bretagne_-_Palais_du_Grand_Gouvernement.jpg ;
- Cathédrale Saint-Pierre-et-Saint-Paul de Nantes, Wikipédia, consulté en décembre 2026 (#658, #664), CC BY-SA 4.0 (faits seulement) :
  https://fr.wikipedia.org/wiki/Cath%C3%A9drale_Saint-Pierre-et-Saint-Paul_de_Nantes ;
- Notre histoire : l'éternel chantier de la cathédrale de Nantes, Nantes Métropole, consulté en décembre 2026 (#658, #664), faits seulement :
  https://metropole.nantes.fr/actualites/notre-histoire-l-eternel-chantier-de-la-cathedrale-de-nantes ;
- Cathédrale de Nantes, le monument, Ministère de la Culture, DRAC des Pays de la Loire, consulté en décembre 2026 (#658, #664), faits seulement :
  https://www.culture.gouv.fr/regions/drac-pays-de-la-loire/monuments-historiques-dans-les-pays-de-la-loire/cathedrale-de-nantes/le-monument ;
- Nantes 4 (la Loire, le château et la cathédrale), photo-carte, Victor Girard, seconde moitié du XIXe siècle, domaine public :
  https://commons.wikimedia.org/wiki/File:Nantes_4_Victor_Girard.jpg ;
- Projet de construction des sacristies de la cathédrale de Nantes, E. Boismen, Archives nationales, 30 octobre 1878, visé en janvier 1880, domaine public :
  https://commons.wikimedia.org/wiki/File:Projet_de_construction_des_sacristies_de_la_cath%C3%A9drale_de_Nantes_1878_-_Archives_nationales.jpg ;
- Nantes. La Cathédrale (photochrome), Photoglob, Library of Congress, vers 1890, domaine public :
  https://commons.wikimedia.org/wiki/File:Nantes._La_Cath%C3%A9drale_LCCN2017659796.jpg ;
- Nantes, cathédrale vue du donjon du château, agence Rol, 1912, domaine public :
  https://commons.wikimedia.org/wiki/File:Nantes,_cath%C3%A9drale_vue_du_donjon_du_ch%C3%A2teau_-_btv1b6922401t.jpg ;
- Cathédrale de Nantes, façade principale, Gregor2806, 2011, CC0 :
  https://commons.wikimedia.org/wiki/File:Kathedrale_von_Nantes_Hauptfassade.jpg.

**Graslin, place Royale, passage Pommeraye, escalier Sainte-Anne** (`theatre_graslin.py`, `place_royale.py`, `passage_pommeraye.py`,
`escalier_sainte_anne.py`, #665) : même règle, images **regardées** seulement. Dessin plausible, faute de source : flancs du théâtre et nombre de
marches du perron en 1880 (treize ici, quatorze à l'origine) ; devantures de la place Royale, gestes des statues et ordre des quatre affluents ; façades
sur cour, nombre de marches et de statues du passage. **Escalier Sainte-Anne** : 122 marches selon la source, dont la partie basse, deux volées
de part et d'autre du palier, a été refaite dans les années 1970 ; elle est ici une seule volée droite. La date de la statue est discutée (1851 ou 1871),
avant 1880 dans les deux cas. Sources :

- Théâtre Graslin, Wikipédia, consulté le 26/12/2026, CC BY-SA 4.0 (faits) :
  https://fr.wikipedia.org/wiki/Th%C3%A9%C3%A2tre_Graslin ;
- Vue du théâtre Graslin à Nantes, Rijksmuseum, 1833-1835, CC0 :
  https://commons.wikimedia.org/wiki/File:Zicht_op_het_Th%C3%A9%C3%A2tre_Graslin_te_Nantes,_RP-P-1905-3509_(cropped).jpg ;
- Théâtre Graslin, Avi1111 (Wikimedia Commons), 2017, CC BY-SA 4.0 (regardée, non copiée) :
  https://commons.wikimedia.org/wiki/File:Th%C3%A9%C3%A2tre_Graslin_(2).jpg ;
- Théâtre Graslin à Nantes, Olga.Mach (Wikimedia Commons), 2014, CC BY-SA 4.0 (regardée, non copiée) :
  https://commons.wikimedia.org/wiki/File:Th%C3%A9%C3%A2tre_Graslin_%C3%A0_Nantes_-_Loire_Atlantique.jpg ;
- Place Royale (Nantes), Wikipédia, consulté le 26/12/2026, CC BY-SA 4.0 (faits) :
  https://fr.wikipedia.org/wiki/Place_Royale_(Nantes) ;
- Nantes, place Royale (fonds Bertrand, BnF), Neurdein et autres photographes, 1865-1881, Domaine public :
  https://commons.wikimedia.org/wiki/File:496_phot._en_6_albums,_don_du_baron_Bertrand_en_1894_-_btv1b8594569r_(0852_of_1046).jpg ;
- Fontaine de la place Royale, Eusebius (Wikimedia Commons), 2008, CC BY 3.0 (regardée, non copiée) :
  https://commons.wikimedia.org/wiki/File:Nantes_-_fontaine_de_la_Place_Royale.jpg ;
- Place Royale, François de Dijon (Wikimedia Commons), 2019, CC BY-SA 4.0 (regardée, non copiée) :
  https://commons.wikimedia.org/wiki/File:Nantes_-_Place_Royale_-_01.jpg ;
- Passage Pommeraye, Wikipédia, consulté le 26/12/2026, CC BY-SA 4.0 (faits) :
  https://fr.wikipedia.org/wiki/Passage_Pommeraye ;
- Entrée du passage Pommeraye, rue Santeuil, Tgllyn (Wikimedia Commons), 2021, CC BY-SA 4.0 (regardée, non copiée) :
  https://commons.wikimedia.org/wiki/File:Entr%C3%A9e_du_passage_Pommeraye_rue_Santeuil.jpg ;
- Entrée du passage Pommeraye, rue de la Fosse, Tgllyn (Wikimedia Commons), 2021, CC BY-SA 4.0 (regardée, non copiée) :
  https://commons.wikimedia.org/wiki/File:Entr%C3%A9e_du_passage_Pommeraye_rue_de_La_Fosse.jpg ;
- Passage Pommeraye, vu du haut, Loïc LLH (Wikimedia Commons), 2012, CC BY-SA 3.0 (regardée, non copiée) :
  https://commons.wikimedia.org/wiki/File:Passage_Pommeraye_haut.JPG ;
- Escalier du passage Pommeraye, JS73 (Wikimedia Commons), 2005, CC BY-SA 3.0 (regardée, non copiée) :
  https://commons.wikimedia.org/wiki/File:Passage-pommeraye-2.jpg ;
- Quai Marquis-d'Aiguillon : escalier et statue Sainte-Anne, Wikipédia, consulté le 26/12/2026, CC BY-SA 4.0 (faits) :
  https://fr.wikipedia.org/wiki/Escalier_Sainte-Anne ;
- Escalier Sainte-Anne vu du quai Marquis-d'Aiguillon, Rehtse (Wikimedia Commons), 2015, CC BY-SA 4.0 (regardée, non copiée) :
  https://commons.wikimedia.org/wiki/File:Nantes_-_France_-_Escalier_Sainte-Anne_vu_du_quai_Marquis-d%27Aiguillon.jpg ;
- Escalier Sainte-Anne vu du haut, Rehtse (Wikimedia Commons), 2015, CC BY-SA 4.0 (regardée, non copiée) :
  https://commons.wikimedia.org/wiki/File:Nantes_-_France_-_Escalier_Sainte-Anne_vu_du_haut.jpg ;
- Statue de sainte Anne, Rehtse (Wikimedia Commons), 2015, CC BY-SA 4.0 (regardée, non copiée) :
  https://commons.wikimedia.org/wiki/File:Nantes_-_France_-_Statue_Saint-Anne.JPG.

**Grande scène « Bordeaux vers 1880 »** (`outils/blender/bordeaux.py`, modèles et terrains de `ressources/`, publiés hors
Git, #551) : mêmes données, même licence et même partage que Marseille (extrait `outils/ign/bordeaux/extrait.json`, rues
`voies.json`) : **Source : IGN, BD TOPO, RGE ALTI, BD ORTHO, Licence Ouverte Etalab 2.0**. Le pont de pierre
est dessiné par un script d'après l'axe et les altitudes de la BD TOPO et les dimensions de 1822 données par
[Wikipédia](https://fr.wikipedia.org/wiki/Pont_de_pierre_(Bordeaux)) (faits seulement, aucune image copiée).

**Retouches de 1880 de Bordeaux** (`outils/ign/bordeaux/1880.json`, #552) : rives, cales, sols, arbres, rails, passerelle
et bâtiments d'après 1880, sources citées règle par règle ; ce qui n'a pas été trouvé y est marqué `provisoire` (dessin
plausible). Navires, grues, marchandises, tentes, baraque, abri (#584), fontaine et statues sont dessinés par `outils/blender/bordeaux.py` (CC0
ci-dessus), sans copie d'image. Sources :

- BD TOPO et RGE ALTI, IGN, https://geoservices.ign.fr/ (Licence Ouverte Etalab 2.0) ;
- carte de l'état-major (1820-1866) et photographies aériennes 1950-1965, IGN, https://remonterletemps.ign.fr/ (Licence
  Ouverte Etalab 2.0 ; tracés relevés, aucune image copiée) ;
- vues anciennes du domaine public, regardées pour les navires, la chèvre de levage, l'abri ouvert (#584), les réverbères et les arbres : Maxime
  Lalanne, « Bordeaux », eau-forte, 1873, https://commons.wikimedia.org/wiki/File:Bordeaux_(NYPL_b14945259-ps_prn_cd10_145).jpg ;
  Alfred Smith, « Tramway devant les Quinconces par temps de pluie »,
  https://commons.wikimedia.org/wiki/File:Alfred_Smith_-_Tramway_devant_les_Quinconces_par_temps_de_pluie.jpg ;
- tentes et baraque de planches (#584) : photographie de la place de la Bourse et de la rade, fonds du baron Bertrand
  (1865-1881), citée avec les monuments ci-dessous ;
- articles de Wikipédia (CC BY-SA 4.0 ; faits seulement) : [Port de Bordeaux](https://fr.wikipedia.org/wiki/Port_de_Bordeaux),
  [Place des Quinconces](https://fr.wikipedia.org/wiki/Place_des_Quinconces),
  [Fontaine des Trois Grâces](https://fr.wikipedia.org/wiki/Fontaine_des_Trois_Gr%C3%A2ces_(Bordeaux)),
  [Passerelle Eiffel](https://fr.wikipedia.org/wiki/Passerelle_Eiffel),
  [Gare de Bordeaux-Bastide](https://fr.wikipedia.org/wiki/Gare_de_Bordeaux-Bastide),
  [Ancien tramway de Bordeaux](https://fr.wikipedia.org/wiki/Ancien_tramway_de_Bordeaux) ;
- place du marché des Capucins (#557, faits seulement, aucun texte copié) : Marché des Capucins, Bordeaux Métropole, service
  du patrimoine, consulté en décembre 2026 : https://identificationpatrimoine.bordeaux-metropole.fr/lieux/marche-des-capucins.

**Monuments de Bordeaux faits à la main** (`outils/blender/monuments/`, #553 : place de la Bourse, Grand-Théâtre, colonnes
rostrales, porte Cailhau, pont de pierre) : formes et textures écrites dans les scripts (CC0 ci-dessus), sans modèle ni
image importés. Les vues ci-dessous ont été **regardées** pour les proportions et l'état de 1880, jamais copiées :

- photographies du domaine public : fonds du baron Bertrand (Société de géographie, BnF, 1865-1881),
  la place de la Bourse et la rade, https://commons.wikimedia.org/wiki/File:496_phot._en_6_albums,_don_du_baron_Bertrand_en_1894_-_btv1b8594569r_(0178_of_1046).jpg ;
  le Grand-Théâtre, https://commons.wikimedia.org/wiki/File:496_phot._en_6_albums,_don_du_baron_Bertrand_en_1894_-_btv1b8594569r_(0188_of_1046).jpg ;
  le pont vu de La Bastide, https://commons.wikimedia.org/wiki/File:496_phot._en_6_albums,_don_du_baron_Bertrand_en_1894_-_btv1b8594569r_(0180_of_1046).jpg ;
  la place de la Bourse en 1900, https://commons.wikimedia.org/wiki/File:La_place_de_Bourse_%C3%A0_Bordeaux_en_1900.jpg ;
  les colonnes rostrales (bibliothèque municipale de Pau, Gallica), https://commons.wikimedia.org/wiki/File:Bordeaux_-_Colonnes_rostrales_-_btv1b10581524c.jpg ;
- lithographie du domaine public (« La France de nos jours », BnF, Gallica), la porte Cailhau,
  https://commons.wikimedia.org/wiki/File:Bordeaux,_Vue_de_la_Porte_du_Caillau_(i.e._Cailhau)_-_btv1b10572056n.jpg ;
- photographie sous licence libre d'une maquette du musée d'Aquitaine, l'octroi du pont,
  https://commons.wikimedia.org/wiki/File:Mus%C3%A9e_d%27Aquitaine_-_Octroi_du_pont_de_Bordeaux_01.jpg ;
- articles de Wikipédia (CC BY-SA 4.0 ; faits seulement) : [Place de la Bourse](https://fr.wikipedia.org/wiki/Place_de_la_Bourse_(Bordeaux)),
  [Grand Théâtre de Bordeaux](https://fr.wikipedia.org/wiki/Grand_Th%C3%A9%C3%A2tre_de_Bordeaux),
  [Porte Cailhau](https://fr.wikipedia.org/wiki/Porte_Cailhau).

Suite (#554 : porte de la Grosse Cloche, flèche Saint-Michel, gare d'Orléans, tour Pey-Berland, cathédrale Saint-André), même
règle : formes et textures écrites dans les scripts, vues **regardées** pour les proportions, jamais copiées :

- lithographies du domaine public : la tour et l'église Saint-Michel (Charles Mercereau, avant 1860),
  https://commons.wikimedia.org/wiki/File:Bordeaux_-_Vue_de_la_Tour_et_de_l%27Eglise_de_St._Michel_-_Fonds_Ancely_-_B315556101_A_MERCEREAU_7_052.jpg ;
  le clocher Pey-Berland et l'abside de la cathédrale (Charles Mercereau, avant 1863),
  https://commons.wikimedia.org/wiki/File:Bordeaux_-_Clocher_de_Pey-Berland_et_Abside_de_la_Cath%C3%A9drale_St._Andr%C3%A9_-_Fonds_Ancely_-_B315556101_A_MERCEREAU_7_089.jpg ;
  la gare d'Orléans et le pont, https://commons.wikimedia.org/wiki/File:Bordeaux_-_Gare_d%27Orl%C3%A9ans_(a).jpg ;
- photographies du domaine public : l'échafaudage de la tour Saint-Michel (Alphonse Terpereau, 1865),
  https://commons.wikimedia.org/wiki/File:Alphonse_Terpereau,_%C3%89chafaudage_de_la_tour_Saint-Michel,_1865.jpg ;
  la gare d'Orléans vers 1905, https://commons.wikimedia.org/wiki/File:Bordeaux_-_Gare_d%27Orl%C3%A9ans_(1905).jpg ;
  la cathédrale (Archives nationales, XIXe siècle), https://commons.wikimedia.org/wiki/File:Cathedrale_Bordeaux_69_Archives_nationales_France.jpg ;
- photographies récentes sous licence libre : la Grosse Cloche, https://commons.wikimedia.org/wiki/File:Bordeaux-grosse_cloche-2014a.jpg ;
  la basilique Saint-Michel, https://commons.wikimedia.org/wiki/File:Bordeaux_-_Basilique_Saint-Michel_-_Vue_g%C3%A9n%C3%A9rale.jpg ;
  la tour Pey-Berland, https://commons.wikimedia.org/wiki/File:Bordeaux_-_Tour_Pey-Berland.jpg ;
  la cathédrale, https://commons.wikimedia.org/wiki/File:Bordeaux_Cath%C3%A9drale_R01.jpg ;
- articles de Wikipédia (CC BY-SA 4.0 ; faits seulement) : [Grosse cloche de Bordeaux](https://fr.wikipedia.org/wiki/Grosse_cloche_de_Bordeaux),
  [Basilique Saint-Michel de Bordeaux](https://fr.wikipedia.org/wiki/Basilique_Saint-Michel_de_Bordeaux),
  [Tour Pey-Berland](https://fr.wikipedia.org/wiki/Tour_Pey-Berland),
  [Cathédrale Saint-André de Bordeaux](https://fr.wikipedia.org/wiki/Cath%C3%A9drale_Saint-Andr%C3%A9_de_Bordeaux),
  [Gare de Bordeaux-Bastide](https://fr.wikipedia.org/wiki/Gare_de_Bordeaux-Bastide).

**Porte de Bourgogne** (`outils/blender/monuments/porte_de_bourgogne.py`, #829) : même règle, formes et textures écrites dans le script (CC0 ci-dessus), vues
**regardées** seulement, jamais copiées :

- « Porte Salinière, à Bordeaux », vue stéréoscopique n° 1927, entre 1862 et 1876 (Rijksmuseum, CC0), https://commons.wikimedia.org/wiki/File:Porte_de_Bourgogne_te_Bordeaux_Porte_Salini%C3%A8re,_%C3%A0_Bordeaux_(titel_op_object),_RP-F-F06377.jpg ;
- carte postale LL n° 26, avant septembre 1909 (domaine public), https://commons.wikimedia.org/wiki/File:Bordeaux_-_Porte_des_Salini%C3%A8res_(LL)_1.jpg ;
- photographies des deux côtés, Chabe01, 10 septembre 2022 (CC BY-SA 4.0), https://commons.wikimedia.org/wiki/File:Porte_Bourgogne_-_Bordeaux_(FR33)_-_2022-09-10_-_3.jpg ;
- faits seulement : [Porte de Bourgogne](https://fr.wikipedia.org/wiki/Porte_de_Bourgogne), Wikipédia (CC BY-SA 4.0) ; inventaire du patrimoine de Bordeaux Métropole,
  https://identificationpatrimoine.bordeaux-metropole.fr/lieux/porte-de-bourgogne.

**Porte Saint-Pierre de Nantes** (`outils/blender/monuments/porte_saint_pierre.py`, #832) : même règle, formes et textures écrites dans le script (CC0 ci-dessus), vues
**regardées** seulement, jamais copiées :

- « Nantes, face latérale de la cathédrale Saint-Pierre sur la place Louis XVI », dessin d'A. Karl, France-Album, 1893-1894 (BnF, domaine public), https://commons.wikimedia.org/wiki/File:France-Album_-_fascicules_9-24_-_dessins_originaux_A._Karl._-_btv1b10336505m_(422_of_600).jpg ;
- « Cours Saint-Pierre, à Nantes », lithographie, entre 1833 et 1835 (Rijksmuseum, CC0), https://commons.wikimedia.org/wiki/File:Gezicht_op_de_Cours_Saint-Pierre_en_Saint-André_te_Nantes,_RP-P-1905-3506.jpg ;
- photographies du côté de la place, Selbymay, 28 mai 2012 (CC BY-SA 3.0), https://commons.wikimedia.org/wiki/File:Nantes_-_Porte_Saint-Pierre_02.jpg ;
- photographies de la tourelle et du côté de la ville, Ab2804, 2007 (CC BY-SA 3.0), https://commons.wikimedia.org/wiki/File:Porte_Saint-Pierre_à_Nantes.JPG, et Llann Wé², 2011 (CC BY-SA 4.0) ;
- faits seulement (Wikipédia, CC BY-SA 4.0) : porte Saint-Pierre, https://fr.wikipedia.org/wiki/Porte_Saint-Pierre_(Nantes) ; porte Sauvetout, https://fr.wikipedia.org/wiki/Porte_Sauvetout ;
  Le Lieu unique (tour LU, 1909), https://fr.wikipedia.org/wiki/Le_Lieu_unique.

Noms des rues de Nantes vers 1880 (section `rues` de `outils/ign/nantes/1880.json`, #663 ; faits seulement, aucun texte copié) :

- Notices sur les rues, ruelles, cours, impasses, quais, ponts, boulevards et promenades de la ville de Nantes, Édouard Pied, imprimerie A. Dugas, 1906 (préface de mars 1905), avec la table des noms anciens et actuels, domaine public :
  https://fr.wikisource.org/wiki/Notices_sur_les_rues_de_Nantes ;
- Guide à Nantes, librairie Th. Veloppé, 1886 (page de titre ; le catalogue écrit 1877), domaine public :
  https://archive.org/details/ldpd_11608039_000 ;
- Rue Charles-Brunellière, Wikipédia, consulté en décembre 2026 (#663), CC BY-SA 4.0 (faits seulement) :
  https://fr.wikipedia.org/wiki/Rue_Charles-Brunelli%C3%A8re ;
- Place René-Bouhier, Wikipédia, consulté en décembre 2026 (#663), CC BY-SA 4.0 (faits seulement) :
  https://fr.wikipedia.org/wiki/Place_Ren%C3%A9-Bouhier ;
- Rue du Général-Leclerc-de-Hauteclocque, Wikipédia, consulté en décembre 2026 (#663), CC BY-SA 4.0 (faits seulement) :
  https://fr.wikipedia.org/wiki/Rue_du_G%C3%A9n%C3%A9ral-Leclerc-de-Hauteclocque ;
- Place Maréchal-Foch, Wikipédia, consulté en décembre 2026 (#663), CC BY-SA 4.0 (faits seulement) :
  https://fr.wikipedia.org/wiki/Place_Mar%C3%A9chal-Foch ;
- Rue du Roi-Albert (Nantes), Wikipédia, consulté en décembre 2026 (#663), CC BY-SA 4.0 (faits seulement) :
  https://fr.wikipedia.org/wiki/Rue_du_Roi-Albert_(Nantes) ;
- Place Marc-Elder, Wikipédia, consulté en décembre 2026 (#663), CC BY-SA 4.0 (faits seulement) :
  https://fr.wikipedia.org/wiki/Place_Marc-Elder ;
- Rue des Petites-Écuries (Nantes), Wikipédia, consulté en décembre 2026 (#663), CC BY-SA 4.0 (faits seulement) :
  https://fr.wikipedia.org/wiki/Rue_des_Petites-%C3%89curies_(Nantes) ;
- Rue des Échevins (Nantes), Wikipédia, consulté en décembre 2026 (#663), CC BY-SA 4.0 (faits seulement) :
  https://fr.wikipedia.org/wiki/Rue_des_%C3%89chevins_(Nantes) ;
- Rue de la Marne (Nantes), Wikipédia, consulté en décembre 2026 (#663), CC BY-SA 4.0 (faits seulement) :
  https://fr.wikipedia.org/wiki/Rue_de_la_Marne_(Nantes) ;
- Rue de Verdun (Nantes), Wikipédia, consulté en décembre 2026 (#663), CC BY-SA 4.0 (faits seulement) :
  https://fr.wikipedia.org/wiki/Rue_de_Verdun_(Nantes) ;
- Rue de la Paix (Nantes), Wikipédia, consulté en décembre 2026 (#663), CC BY-SA 4.0 (faits seulement) :
  https://fr.wikipedia.org/wiki/Rue_de_la_Paix_(Nantes) ;
- Rue des Poissonniers (Nantes), Wikipédia, consulté en décembre 2026 (#663), CC BY-SA 4.0 (faits seulement) :
  https://fr.wikipedia.org/wiki/Rue_des_Poissonniers_(Nantes) ;
- Rue Flandres-Dunkerque-40, Wikipédia, consulté en décembre 2026 (#663), CC BY-SA 4.0 (faits seulement) :
  https://fr.wikipedia.org/wiki/Rue_Flandres-Dunkerque-40 ;
- Rue Maurice-Sibille, Wikipédia, consulté en décembre 2026 (#663), CC BY-SA 4.0 (faits seulement) :
  https://fr.wikipedia.org/wiki/Rue_Maurice-Sibille ;
- Rue Beaurepaire (Nantes), Wikipédia, consulté en décembre 2026 (#663), CC BY-SA 4.0 (faits seulement) :
  https://fr.wikipedia.org/wiki/Rue_Beaurepaire_(Nantes) ;
- Rue des Deux-Ponts (Nantes), Wikipédia, consulté en décembre 2026 (#663), CC BY-SA 4.0 (faits seulement) :
  https://fr.wikipedia.org/wiki/Rue_des_Deux-Ponts_(Nantes) ;
- Cours Olivier-de-Clisson, Wikipédia, consulté en décembre 2026 (#663), CC BY-SA 4.0 (faits seulement) :
  https://fr.wikipedia.org/wiki/Cours_Olivier-de-Clisson ;
- Rue Paul-Dubois (Nantes), Wikipédia, consulté en décembre 2026 (#663), CC BY-SA 4.0 (faits seulement) :
  https://fr.wikipedia.org/wiki/Rue_Paul-Dubois_(Nantes) ;
- Impasse Joseph-Peignon, Wikipédia, consulté en décembre 2026 (#663), CC BY-SA 4.0 (faits seulement) :
  https://fr.wikipedia.org/wiki/Impasse_Joseph-Peignon ;
- Rue Gaston-Veil, Wikipédia, consulté en décembre 2026 (#663), CC BY-SA 4.0 (faits seulement) :
  https://fr.wikipedia.org/wiki/Rue_Gaston-Veil ;
- Allée de la Tremperie, Wikipédia, consulté en décembre 2026 (#663), CC BY-SA 4.0 (faits seulement) :
  https://fr.wikipedia.org/wiki/All%C3%A9e_de_la_Tremperie ;
- Cours John-Kennedy, Wikipédia, consulté en décembre 2026 (#663), CC BY-SA 4.0 (faits seulement) :
  https://fr.wikipedia.org/wiki/Cours_John-Kennedy ;
- Rue Ferréol-Bolo, Wikipédia, consulté en décembre 2026 (#663), CC BY-SA 4.0 (faits seulement) :
  https://fr.wikipedia.org/wiki/Rue_Ferr%C3%A9ol-Bolo ;
- Rue Pélisson, Wikipédia, consulté en décembre 2026 (#663), CC BY-SA 4.0 (faits seulement) :
  https://fr.wikipedia.org/wiki/Rue_P%C3%A9lisson ;
- Cours Cambronne, Wikipédia, consulté en décembre 2026 (#663), CC BY-SA 4.0 (faits seulement) :
  https://fr.wikipedia.org/wiki/Cours_Cambronne ;
- Rue des Trois-Croissants, Wikipédia, consulté en décembre 2026 (#663), CC BY-SA 4.0 (faits seulement) :
  https://fr.wikipedia.org/wiki/Rue_des_Trois-Croissants.

Noms des rues de Bordeaux vers 1880 (section `rues` du même fichier, #556 ; faits seulement, aucun texte copié) :

- Bordeaux (guides Joanne), Hachette, numérisé par l'université Bordeaux Montaigne, vers 1888 : https://1886.u-bordeaux-montaigne.fr/files/original/b196d3db9e57e61961ffd3e8e281ea0341808c2f.pdf ;
- Les noms des rues de Bordeaux, Paul Courteault, numérisé par l'université Bordeaux Montaigne, 1919 : https://1886.u-bordeaux-montaigne.fr/files/original/1c0076db954a1da1a6c24bbe2128188dad3b5f0c.pdf ;
- Bordeaux, métropole du Sud-Ouest, Ouvrage du 47e congrès de l'Association française pour l'avancement des sciences, 1923 : https://1886.u-bordeaux-montaigne.fr/files/original/ec1f698504dc067acd232d068524764654b3990c.pdf ;
- Recensement du patrimoine de Bordeaux, tome 1, Bordeaux Métropole, mis en ligne en 2022 : https://identificationpatrimoine.bordeaux-metropole.fr/sites/MET-LIEUXPAT-DRUPAL/files/2022-09/Tome%201.pdf ;
- Notice de la place du Pont (Stalingrad), Bordeaux Métropole, mis en ligne en 2026 : https://identificationpatrimoine.bordeaux-metropole.fr/sites/MET-LIEUXPAT-DRUPAL/files/2026-05/OA1-BD_506.pdf ;
- Bordeaux, archéogéographie, Bordeaux Métropole, mis en ligne en 2022 : https://identificationpatrimoine.bordeaux-metropole.fr/sites/MET-LIEUXPAT-DRUPAL/files/2022-09/Bordeaux%20Arch%C3%A9ogeographie-Re%20Centres.pdf ;
- Noms des anciennes rues et édifices de Bordeaux, Geneawiki, extrait lu dans un moteur de recherche, page non ouverte (décembre 2026, #556) : https://fr.geneawiki.com/index.php/Noms_des_anciennes_rues_et_%C3%A9difices_de_Bordeaux ;
- Odonymie de Bordeaux pendant la Révolution, Wikipédia, consulté en décembre 2026 (#556) : https://fr.wikipedia.org/wiki/Odonymie_de_Bordeaux_pendant_la_R%C3%A9volution ;
- Port de la Lune, Wikipédia, consulté en décembre 2026 (#556) : https://fr.wikipedia.org/wiki/Port_de_la_Lune ;
- Place Camille-Jullian (Bordeaux), Wikipédia, consulté en décembre 2026 (#556) : https://fr.wikipedia.org/wiki/Place_Camille-Jullian_(Bordeaux) ;
- Pont Saint-Jean (Bordeaux), Wikipédia, consulté en décembre 2026 (#556) : https://fr.wikipedia.org/wiki/Pont_Saint-Jean_(Bordeaux).

**Retouches de 1880** (`outils/ign/1880.json`, appliqué par `outils/ign/retouches.py`, #489) : les écarts à l'IGN
d'aujourd'hui (rive nord d'avant 1943 et vieux quartier derrière la Bourse redessinés, kiosques, pontons, Mucem et
tours modernes retirés, noms des rues de 1880, monuments faits à la main : fort Saint-Jean, hôtel de ville, Consigne sanitaire, chantier de la Major et
Notre-Dame-de-la-Garde au loin, #490)
s'appuient sur des sources du
domaine public ou sous licence ouverte, citées règle par règle dans le fichier :

- « Remonter le temps : cartes et photographies aériennes anciennes comparées à aujourd'hui », IGN,
  https://remonterletemps.ign.fr (Licence Ouverte Etalab 2.0) ;
- « Plans de la ville de Marseille du XIXe siècle (plan précis à retenir avec le musée) », Bibliothèque nationale de
  France, Gallica, https://gallica.bnf.fr (domaine public).

Les monuments faits à la main (`outils/blender/monuments/`, #490) sont dessinés par leur script, textures comprises
(pierre de taille, bossages, tuiles, bandes de la Major : motifs écrits dans `monuments/formes.py`, CC0 ci-dessus), sans modèle ni image
tierce. Les tracés marqués `provisoire` sont simplifiés (îlots tirés à graine fixe le long d'une rue) et restent à valider par
le musée d'après les plans de l'époque, comme tous les noms de rues de 1880.

**Tour des Trinitaires et ouvrage du fort Saint-Nicolas** (`outils/blender/monuments/tour_des_trinitaires.py` et `ouvrage_du_fort_saint_nicolas.py`, #833) : même
règle, formes et textures écrites dans les scripts (CC0 ci-dessus), vues **regardées** seulement, jamais copiées :

- « Tour des trinitaires (vue du sud-ouest) », Robert Valette, 20 novembre 2009 (CC BY-SA 4.0), https://commons.wikimedia.org/wiki/File:Tour_des_trinitaires.jpg ;
- « Marseille Fort Saint Nicolas demi lune Villeroy », Rvalette (CC BY-SA 3.0), https://commons.wikimedia.org/wiki/File:Marseille_Fort_Saint_Nicolas_demi_lune_Villeroy.JPG ;
- hauteurs : « LiDAR HD : modèles numériques de surface et de terrain », IGN (Licence Ouverte Etalab 2.0), https://geoservices.ign.fr/lidarhd ;
- faits seulement (Wikipédia, CC BY-SA 4.0) : « Tour des Trinitaires », https://fr.wikipedia.org/wiki/Tour_des_Trinitaires, et « Fort Saint-Nicolas (Marseille) »,
  https://fr.wikipedia.org/wiki/Fort_Saint-Nicolas_(Marseille).

**Humains réalistes** (`ressources/modeles/personnage.glb`, `homme.glb`, `femme.glb`, `femme1880.glb` (robe dessinée par `outils/blender/robe.py`, #728 ; ressources du même pack), `ancien.glb` et `compagnon.glb`, publiés hors Git, construit par
`outils/blender/humains.py` et `outils/blender/mocap.py`, #519) :

- générés avec **MakeHuman / MPFB 2.0.18** (extension de Blender, http://static.makehumancommunity.org/mpfb.html) :
  les personnages exportés par MakeHuman et MPFB sont sous **CC0**. MPFB lui-même (GPL-3.0-or-later) est un outil de
  la chaîne, installé sur la machine du développeur, jamais copié dans le dépôt ni dans le build ;
- ressources du pack officiel **« makehuman_system_assets »** (MakeHuman Community,
  https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html), **toutes sous CC0** (« This
  asset was explicitly released as CC0 in september 2020 ») : corps simplifié `proxymeshes/male1591`, peau
  `skins/young_caucasian_male`, yeux `eyes/low-poly` et texture `eyes/materials/brown_eye`, sourcils
  `eyebrows/eyebrow001`, cheveux `hair/short02`, costume `clothes/male_casualsuit06`, chaussures `clothes/shoes06`,
  chapeau `clothes/fedora01` ; depuis la partie 2 : corps `proxymeshes/female1605`, peaux
  `skins/middleage_caucasian_male`, `skins/young_caucasian_female` et `skins/old_caucasian_male`, textures d'yeux
  `eyes/materials/grey_eye` et `brownlight_eye`, sourcils `eyebrows/eyebrow002`, `eyebrow005` et `eyebrow010`, cheveux
  `hair/short01`, `short03`, `short04` et `braid01`, costumes `clothes/male_casualsuit03`, `male_casualsuit05` et
  `female_elegantsuit01`, chaussures `clothes/shoes01`, `shoes02` et `shoes03` ; depuis la partie 3 (coupes de
  l'avatar) : cheveux `hair/bob01`, `bob02`, `long01`, `afro01` et `ponytail01` (mention CC0 vérifiée dans chaque
  fichier) ; costumes de la photo souvenir (#653) : costume `clothes/male_elegantsuit01`, dents `teeth/teeth_base`. Leurs textures sont réduites et neutralisées par le script ; le pack reste hors du dépôt ;
- animations `marche` et `course` reciblées depuis la **CMU Graphics Lab Motion Capture Database**
  (http://mocap.cs.cmu.edu ; « The motion capture data may be copied, modified, or redistributed without
  permission » ; base créée avec le soutien de la NSF, EIA-0196217) : fichiers d'origine `07.asf` et `07_12.amc`
  (marche rapide), `16.asf` et `16_46.amc` (course), dans `outils/mocap/cmu/`. Aucune animation Mixamo ;
- sac à dos, ombre peinte, foulard, casquette et tablier (tirés du corps et du costume), animations `repos`,
  `interaction`, gestes de Lou (`saut`, `non`, `oui`, `signe`, `danse`) et lunettes de l'avatar : écrits par le
  script, CC0 ci-dessus.

**Photographe de 1880 et sa chambre en bois** (`ressources/modeles/photographe1880.glb` et `chambre1880.glb`, publiés hors Git,
construits par `outils/blender/photographe.py`, #654) :

- corps, peau, yeux, sourcils, cheveux `hair/short04`, costume `clothes/male_elegantsuit01` et chaussures `clothes/shoes01` :
  MakeHuman / MPFB, CC0, comme ci-dessus ; la texture du costume est retouchée (drap, pantalon gris, cravate noire) ;
- basques de la redingote, melon, moustache, chambre, voile, textures de bois et gestes : écrits par le script, CC0.

Sources (faits seulement, aucune image copiée) :

- **loupe, drap noir, molette, châssis** : D. V. Monckhoven, *Traité général de photographie*, 7e édition, 1880, § 189 et 190,
  p. 147 et 148, https://archive.org/details/traitegeneraldep00monc : le verre dépoli couvert d'un drap noir sous lequel on met
  la tête, le bouton de la crémaillère tourné de la main droite, la loupe de deux lentilles dans des tubes qui coulissent,
  appliquée sur le verre dépoli, puis le châssis mis à sa place ;
- **ordre des gestes** : W. de W. Abney, *Instruction in Photography*, 6e édition, 1884,
  https://archive.org/details/instructioninpho00abne ;
- **melon, moustache, col blanc, cravate noire, veste sombre et pantalon gris clair** : Gustave Caillebotte, *Dans un café*,
  1880, musée des Beaux-Arts de Rouen (domaine public), https://commons.wikimedia.org/wiki/File:G._Caillebotte_-_Dans_un_caf%C3%A9.jpg ;
- **plausible, non sourcé** : la redingote portée avec un melon par un photographe (le tableau montre une veste plus courte) ;
  l'essence des bois et la couleur du soufflet. D'après les images validées par le porteur le 25/12/2026.

**Sons du bouchon et de la tirette** (#655) : fabriqués par calcul (`outils/sons/photographe.mjs`), sans enregistrement ni source
extérieure, CC0.

**Son du câble** (#866) : fabriqué par calcul (`outils/sons/cable.mjs`), sans enregistrement ni source extérieure, CC0.

**Grande scène « Lyon, décembre 1880 »** (`outils/blender/lyon.py`, `paysage.py`, `immeubles_hauts.py`, `pont_suspendu.py`, `portes.py`, `monuments/`, modèles et terrains de `ressources/`, #859 à #863) : mêmes données IGN et même licence que
Marseille (`outils/ign/lyon/extrait.json`, `voies.json`, `paysage.json`). Murs de quai relevés sur les photographies aériennes de 1950-1965 et comparés à la carte de
l'état-major (IGN) : référence seulement, aucune image copiée. Façades dessinées par calcul ; pont du Change d'après une
photographie vers 1870 et une gravure de 1861 (Wikimedia Commons, CC0), regardées seulement. Cathédrale, palais de justice, temple du Change et fontaine : modelés par script d'après des photographies du XIXe siècle
(domaine public) et d'aujourd'hui, regardées seulement ; aucune image copiée, liens dans `sources`. Églises Saint-Nizier et Saint-Paul, gare Saint-Paul, galerie de la rue Juiverie et Fourvière : de même, d'après des photographies et un dessin coté
(domaine public, et une photographie CC BY-SA 4.0 de 1887), hauteurs du LiDAR HD de l'IGN (Licence Ouverte 2.0). Hôtel de ville, fontaine des Terreaux, palais Saint-Pierre et gare
de la ficelle : de même, d'après des photographies, une gravure de 1884 et des cartes postales d'avant 1907 (domaine public), et deux photographies d'aujourd'hui (CC BY 4.0 et CC BY-SA 4.0). Statue de
Jacquard : aucune image trouvée, dessin plausible. Noms de rues : Archives municipales de Lyon (faits seulement). Bas-ports, ponts, niveau de la Saône et couleurs : dessin plausible, marqué `provisoire` dans
`outils/ign/lyon/1880.json`.

**Grande scène « Strasbourg, mai 1880 »** (`outils/blender/strasbourg.py`, modèles et terrains de `ressources/`, #885) : mêmes données IGN et même licence que Marseille
(`outils/ign/strasbourg/extrait.json`, `voies.json`, `paysage.json`). Plans de 1880 et 1881 (Harvard Map Collection), photographies de 1871 et 1897 (BNU, Numistral) : référence seulement, aucune
image copiée, liens dans `sources` de `outils/ign/strasbourg/1880.json`. Écluse, chutes et niveau d'aval : dessin plausible. Maisons, toits, ponts, pont-levis et bains (#886), monuments et roue à eau
(#887, d'après des vues de 1865 à 1899) : dessinés par les scripts, textures calculées, aucune image reprise.

Aucun autre modèle CC0 externe n'est utilisé à ce jour. Tout modèle ou texture ajouté (Kenney, Quaternius, Poly Haven…) sera
noté ici avec sa source, son auteur et sa licence, et retouché pour garder le style du jeu (low poly coloré, matières
unies).
