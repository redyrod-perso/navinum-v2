/*
 * État de la page : le seul endroit où il vit. La librairie @navinum/api (`api`, SEUL accès à Navinum) est créée ici
 * une fois pour toute la page.
 */
import { lointainPermis } from './logique/qualite.js';

const { NavinumAPI } = window;
const debug = /[?&]debug\b/.test(window.location.search);
export const api = new NavinumAPI({ debug });
export const { erreurs } = NavinumAPI;
/** Racine de la page : chaque écran la remplace. */
export const app = document.getElementById('app');

const parametres = new URLSearchParams(window.location.search);
const preference = (requete) => window.matchMedia?.(requete).matches ?? false;

export const etatLocal = {
    nom: document.title.split(' — ')[0],
    config: null,
    /** Identifiant de l'interactif (manifeste) : parties des missions (#392). */
    interactif: null,
    /** Appareil tactile (téléphone, tablette, borne) : qualité « basse » au départ, 30 i/s au plus, joystick. */
    mobile: preference('(pointer: coarse)'),
    /** Mouvements réduits demandés par l'appareil : le menu « Réduire les mouvements » est alors coché d'office. */
    reduit: preference('(prefers-reduced-motion: reduce)'),
    /** `?qualite=haute|moyenne|basse|minimale` (essais, mesures #520) : l'emporte sur le réglage du menu. */
    qualite: ['haute', 'moyenne', 'basse', 'minimale'].includes(parametres.get('qualite')) ? parametres.get('qualite') : 'auto',
    /** `?lointain=1|0` (essais, #683) : quartiers éloignés en détail, quel que soit le cran ; null : celui du cran (qualite.js), si l'appareil le permet (#715). */
    lointain: { 1: true, 0: false }[parametres.get('lointain')] ?? (lointainPermis(preference('(pointer: coarse)'), window.navigator) ? null : false),
    /** `?ips` : affiche les images par seconde et le cran de qualité (mesures du lot 1). */
    afficherIps: parametres.has('ips'),
    /** `?perf=1` (#520) : outil de mesure (images par seconde, 1 % lent, temps processeur et carte, appels de dessin,
     *  triangles, textures), src/scene/perf.js ; absent sans ce paramètre. */
    perf: parametres.get('perf') === '1',
    /** `?ambiance=<nom>` (recette, #520) : ambiance de lumière déclarée par le plan de la scène (src/logique/ambiance.js),
     *  à la place de celle par défaut ; absent en temps normal. */
    ambiance: parametres.get('ambiance'),
    /** `?sansvie` (essais, #494) : sans la vie de la ville (passants, bateaux qui tanguent…), pour mesurer son coût. */
    sansVie: parametres.has('sansvie'),
    /** `?scene=<id>` (essais, #387) : ouvre cette scène du catalogue (src/scenes/) au lieu du marché. */
    scene: parametres.get('scene'),
    /**
     * `?niveau=<id>` (essais, #555, #573) : fixe le niveau de difficulté d'un voyage seul (src/logique/niveaux.js), sans
     * l'écran de choix (#574) ; absent ou inconnu : le joueur choisit. Sans effet à plusieurs (niveau de la partie).
     */
    niveau: parametres.get('niveau'),
    /**
     * `?avatar=<modèle>` (essais, #519) : un avatar du catalogue (`boussole`, `vague`, `etoile`, `soleil`, `feuille`,
     * `couronne`) pour le joueur qui n'en a pas (invité du bac à sable), pour voir la tête de l'avatar en 3D.
     */
    avatarEssai: parametres.get('avatar'),
    /**
     * `?tutoriel` (essais, #581) : montre tous les écrans du tutoriel, même déjà vus, « seul », ou « plusieurs »
     * (`?tutoriel=plusieurs`, avec ceux d'une partie à plusieurs) ; « non » (`?tutoriel=non`, mesures) : aucun ; null sans ce
     * paramètre : ceux que le joueur n'a pas encore vus.
     */
    tutoriel: !parametres.has('tutoriel') ? null : ['plusieurs', 'non'].includes(parametres.get('tutoriel')) ? parametres.get('tutoriel') : 'seul',
    /** `?suivre` (essai, #781) : à plusieurs, si je suis le leader, les autres me suivent ; éteint sans ce paramètre. */
    suivre: parametres.has('suivre'),
    /** `?debug` : journal de la librairie, éléments de la configuration ignorés, état du jeu dans la console. */
    debug,
};
