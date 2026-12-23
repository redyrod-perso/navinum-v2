/*
 * Aperçu du tutoriel dans l'admin (#580, `x-navinum.apercu` du manifeste) : les vrais écrans du jeu (src/ecrans/tutoriel.js),
 * avec la configuration non enregistrée, à l'écran qu'on règle ; les repères d'un écran « zoom » se posent sur l'image.
 *
 * Ni partie, ni score, ni mémoire du joueur : cette page ne se sert que de `api.apercu` et de `api.texte`
 * (tests/apercu.test.js le vérifie). Elle est redessinée pendant que l'administrateur écrit dans le formulaire : elle ne
 * prend le focus que si elle l'avait déjà.
 */
import '../styles.css';
import { el } from '../affichage/dom.js';
import { api, app, etatLocal } from '../etat.js';
import { ouvrirTutoriel } from '../ecrans/tutoriel.js';
import { CIBLE, aideDesReperes, cibleDuChamp, ecransDeLApercu } from '../logique/apercu.js';
import { SCENES, SCENE_PAR_DEFAUT } from '../scenes/index.js';
import { reglerReperes } from './reperes.js';

const vue = {
    /** Dernier état reçu de l'admin, et celui arrivé pendant un glissement. */
    etat: null,
    enAttente: null,
    glisse: false,
    cible: CIBLE,
    /** Ce qui est affiché : inutile de redessiner la même chose. */
    dessin: '',
    /** Numéro du dessin : la fermeture d'un panneau remplacé ne compte pas. */
    numero: 0,
    /** Repère choisi (rang), ou null. */
    choisi: null,
    aide: null,
};

function aider(texte) {
    if (texte === vue.aide) return;
    vue.aide = texte;
    api.apercu.aide(texte).catch(() => {});
}

function recevoir(etat) {
    if (vue.glisse) {
        vue.enAttente = etat;
        return;
    }
    // Le champ seulement s'il a changé : l'administrateur a pu passer à un autre écran dans l'aperçu
    if (etat.champ !== vue.etat?.champ) vue.cible = cibleDuChamp(etat.champ, vue.cible);
    vue.etat = etat;
    dessiner();
}

/** Dessine l'écran de `vue.cible` ; `force` : même si rien n'a changé (écran quitté par « Terminer » ou « Passer »). */
function dessiner(force = false) {
    const { config, medias, format } = vue.etat;
    const { absent, ...ecrans } = ecransDeLApercu(config, vue.cible, format, SCENES, SCENE_PAR_DEFAUT);
    const dessin = JSON.stringify([absent, ecrans, medias, vue.cible.bulles]);
    if (dessin === vue.dessin && !force) return;
    vue.dessin = dessin;
    vue.numero += 1;
    const { numero } = vue;
    const focus = focusActuel();
    if (absent) {
        app.replaceChildren(el('p', { class: 'nv-panneau wt-apercu__absent' }, absent));
        aider('');
        return;
    }
    app.replaceChildren();
    let reglage = null;
    ouvrirTutoriel({
        ...ecrans,
        reduit: etatLocal.reduit,
        enJeu: true,
        apercu: { rang: ecrans.rang, medias },
        surEcran: (_, { ecran, zone }) => {
            vue.cible = { ...vue.cible, ecran: ecran.index ?? null };
            reglage = regler(ecran, zone);
        },
        surFermer: () => {
            if (numero === vue.numero) dessiner(true);
        },
    });
    if (focus === 'repere') reglage?.choisir(vue.choisi ?? 0);
    if (focus === 'bouton') app.querySelector('.wt-tutoriel__pied > .nv-bouton--principal')?.focus();
}

/** Où est le focus, s'il est dans cette page (jamais pendant une saisie dans l'admin) : « repere », « bouton » ou null. */
function focusActuel() {
    if (!document.hasFocus() || !app.contains(document.activeElement)) return null;
    return document.activeElement.classList.contains('wt-tutoriel__repere') ? 'repere' : 'bouton';
}

/** Repères de l'écran « zoom » affiché dans `zone`, réglables ; null sinon. */
function regler(ecran, zone) {
    const dire = (choisi) => aider(vue.cible.bulles
        ? 'Les bulles se montrent dans le jeu, à côté de l’élément dont elles parlent : cet aperçu ne montre que les écrans.' : aideDesReperes(ecran, choisi));
    const cadre = ecran.modele === 'zoom' ? zone.querySelector('.wt-tutoriel__image') : null;
    dire(cadre && focusActuel() === 'repere' ? vue.choisi : null);
    if (!cadre) return null;
    return reglerReperes(cadre, ecran.reperes, {
        surChoix: (n) => {
            if (n !== null) vue.choisi = n;
            dire(n);
        },
        surGlisse: (glisse) => {
            vue.glisse = glisse;
            if (glisse || !vue.enAttente) return;
            const etat = vue.enAttente;
            vue.enAttente = null;
            recevoir(etat);
        },
        surChange: (reperes, n) => {
            vue.choisi = n;
            api.apercu.changer(`tutoriel.ecrans.${ecran.index}.reperes`, reperes).catch((e) => aider(e.message));
        },
    });
}

api.apercu.suivre(recevoir).catch((e) => app.replaceChildren(el('p', { class: 'nv-panneau wt-apercu__absent' }, e.message)));
