/*
 * Tutoriel (#581, maquette de #531) : un dialogue modal par-dessus l'écran de chargement, ou en jeu depuis le menu (#582), un écran à la fois (quatre
 * modèles : src/logique/tutoriel.js), « Passer », « Précédent », « Suivant ». Clavier : flèches et Entrée, Échap passe.
 * Textes de la configuration : `api.texte`, jamais de HTML inséré. Les images sont décoratives (le texte dit tout),
 * chargées un écran d'avance (src/affichage/images.js).
 */
import { el } from '../affichage/dom.js';
import { annoncer } from '../affichage/annonce.js';
import { icone } from '../affichage/icones.js';
import { RATIO_PAR_DEFAUT, chargerImage, imageConnue, placeDansLeCadre, prechargerDansLOrdre } from '../affichage/images.js';
import { api } from '../etat.js';
import { gesteClavier, rangAutreAppareil } from '../logique/tutoriel.js';
import { ouvrirPanneau } from './panneau.js';

const LIEN = { clavier: 'Commandes au doigt', toucher: 'Commandes au clavier' };
const AUTRE = { clavier: 'toucher', toucher: 'clavier' };
/** Segments dessinés dans le zoom sur la progression, quand la destination n'a pas de mission (ou trop pour la vignette). */
const SEGMENTS = { min: 3, max: 6 };

/**
 * Image d'un écran dans `cadre`, avec son `contenu` posé dessus (repères) : cachés tant qu'elle n'est pas là (#622). Le cadre
 * disparaît si elle ne se charge pas ; null si on sait déjà qu'elle a échoué. `surPrete(image)` : elle est là.
 */
function poserImage(adresse, { cadre, support, contenu = [], surPrete = () => {} }) {
    if (!adresse || imageConnue(adresse)?.etat === 'erreur') return null;
    const image = chargerImage(adresse);
    support.append(image.noeud, ...contenu);
    if (image.etat === 'prete') surPrete(image);
    else {
        cadre.classList.add('wt-tutoriel--attente');
        image.fin.then((la) => {
            if (!la) {
                cadre.remove();
                return;
            }
            surPrete(image);
            cadre.classList.remove('wt-tutoriel--attente');
        });
    }
    return cadre;
}

/** Portrait : par-dessus le dessin du personnage, qui reste visible en attendant. */
function photo(adresse) {
    const cadre = el('div', { class: 'wt-tutoriel__photo' });
    return poserImage(adresse, { cadre, support: cadre });
}

/**
 * Illustration : sa place est réservée avant qu'elle arrive, et ne change plus ensuite (le texte ne bouge pas). Aux
 * proportions de l'image si elle est déjà chargée, sinon à celles par défaut : elle s'y place alors entière. Le support
 * épouse l'image : les repères sont placés en % de celle-ci.
 */
function illustration(adresse, reperes = []) {
    const { largeur = 0, hauteur = 0 } = imageConnue(adresse) ?? {};
    const ratio = largeur > 0 && hauteur > 0 ? largeur / hauteur : RATIO_PAR_DEFAUT;
    const support = el('div', { class: 'wt-tutoriel__image' });
    const cadre = el('div', { class: 'wt-tutoriel__cadre', style: `--wt-ratio: ${ratio}${largeur > 0 ? `; --wt-large: ${largeur}px` : ''}` }, support);
    const placer = (image) => {
        const place = placeDansLeCadre(ratio, image);
        // Jamais agrandie au-delà de sa taille
        support.setAttribute('style', `width: ${image.largeur > 0 ? `min(${place.largeur}%, ${image.largeur}px)` : `${place.largeur}%`}; aspect-ratio: ${place.ratio}`);
    };
    return poserImage(adresse, { cadre, support, contenu: reperes, surPrete: placer });
}

function vignette({ element, legende }, missions) {
    const segments = Math.min(SEGMENTS.max, missions || SEGMENTS.min);
    const dessin = element === 'progression'
        ? el('span', { class: 'wt-tutoriel__segments', 'aria-hidden': 'true' }, Array.from({ length: segments }, () => el('span')))
        : icone(element, 'wt-tutoriel__halo');
    return el('li', { class: `wt-tutoriel__zoom wt-tutoriel__zoom--${element}` }, dessin, el('span', {}, legende));
}

/**
 * Ouvre le tutoriel. `ecrans` : { clavier: [...], toucher: [...] } (ecransDuTutoriel()) ; `appareil` : celui du joueur ;
 * `destination` : son titre ; `personnage` : le nom de celui qui accueille ; `missions` : leur nombre ; `reduit` : mouvements
 * réduits ; `enJeu` : sans l'avancement du chargement ; `apercu` (admin, #580) : { rang, medias }, ouvert à cet écran, sans
 * prendre le focus, images des textes données ; `surEcran({ ecran, total }, { ecran, zone })` : écran montré (dès 1), puis ce qu'il contient et où ; `surFermer({ lu, vu })` : « Terminer » (lu), « Passer » (vu), ou
 * fermé par le jeu (ni l'un ni l'autre). Rend { avancement({ fraction, texte, equipe }), fermer() }.
 */
export function ouvrirTutoriel({ ecrans, appareil, destination, personnage, missions = 0, reduit = false, enJeu = false, apercu = null, surEcran, surFermer }) {
    const etat = { appareil, rang: 0, lu: false, interrompu: false, tour: 0 };
    const options = { variables: { destination, ...(personnage ? { personnage } : {}) }, ...(apercu ? { medias: apercu.medias } : {}) };
    const segments = el('div', { class: 'wt-tutoriel__etapes', 'aria-hidden': 'true' });
    const rang = el('p', { class: 'wt-tutoriel__rang nv-doux', id: 'wt-tutoriel-rang' });
    const zone = el('div', { class: 'wt-tutoriel__ecran' });
    const barre = el('progress', { class: 'wt-chargement__barre wt-tutoriel__barre', max: '100', value: '0', 'aria-label': 'Chargement de la destination' });
    const chargement = el('p', { class: 'wt-tutoriel__chargement nv-doux' });
    const precedent = el('button', { type: 'button', class: 'nv-bouton', onclick: () => aller(etat.rang - 1) }, 'Précédent');
    const suivant = el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal', onclick: () => avancer() });
    let panneau = null;

    const liste = () => ecrans[etat.appareil];
    const texteDe = (ecran) => el('div', { class: 'wt-tutoriel__texte' },
        api.texte.rendre(ecran.texte, options), ecran.texteVoix ? api.texte.rendre(ecran.texteVoix, options) : null);

    /** « Commandes au clavier » / « au doigt », sur un écran propre à un appareil. */
    function lien() {
        const autre = AUTRE[etat.appareil];
        const la = rangAutreAppareil(liste(), etat.rang, ecrans[autre]);
        return la === null ? null : el('button', {
            type: 'button', class: 'wt-tutoriel__lien',
            onclick: () => {
                etat.appareil = autre;
                aller(la);
                (zone.querySelector('.wt-tutoriel__lien') ?? suivant).focus();
            },
        }, LIEN[etat.appareil]);
    }

    function contenu(ecran) {
        if (ecran.modele === 'portrait') {
            const { personnage: p } = ecran;
            const rond = el('div', { class: 'wt-tutoriel__portrait' }, icone('personnage'), photo(ecran.image));
            return [
                el('div', { class: 'wt-tutoriel__personnage' }, rond,
                    p ? el('p', {}, el('strong', {}, p.nom), p.metier ? el('span', { class: 'nv-doux' }, p.metier) : null) : null),
                el('div', { class: 'wt-tutoriel__parole' }, texteDe(ecran), lien()),
                ecran.zooms.length ? el('ul', { class: 'wt-tutoriel__zooms' }, ecran.zooms.map((z) => vignette(z, missions))) : null,
            ];
        }
        const reperes = ecran.modele === 'zoom' ? ecran.reperes.map(({ x, y }, i) => el('span', {
            class: 'wt-tutoriel__repere', style: `left: ${x}%; top: ${y}%; --wt-n: ${i}`, 'aria-hidden': 'true',
        }, i + 1)) : [];
        return [illustration(ecran.image, reperes), el('div', { class: 'wt-tutoriel__parole' }, texteDe(ecran), lien())];
    }

    function aller(n) {
        const total = liste().length;
        etat.rang = Math.max(0, Math.min(total - 1, n));
        const ecran = liste()[etat.rang];
        const position = `Écran ${etat.rang + 1} sur ${total}`;
        segments.replaceChildren(...Array.from({ length: total }, (_, i) => el('span', { class: i <= etat.rang ? 'wt-tutoriel__etape--faite' : null })));
        rang.textContent = `${destination} · ${position}`;
        zone.className = `wt-tutoriel__ecran wt-tutoriel__ecran--${ecran.modele}`;
        const focusDansZone = zone.contains(document.activeElement);
        zone.replaceChildren(...contenu(ecran).filter(Boolean));
        // Pendant la lecture, les images des écrans suivants (#622) ; plus rien une fois ailleurs, ou le tutoriel fermé
        const tour = ++etat.tour;
        prechargerDansLOrdre(liste().slice(etat.rang).map((e) => e.image), () => etat.tour === tour);
        // Le lien qui avait le focus vient de disparaître : sans cela, plus aucune touche n'arriverait au dialogue
        if (focusDansZone) suivant.focus();
        zone.scrollTop = 0;
        suivant.textContent = etat.rang === total - 1 ? 'Terminer' : 'Suivant';
        if (etat.rang === 0 && document.activeElement === precedent) suivant.focus();
        precedent.hidden = etat.rang === 0;
        surEcran?.({ ecran: etat.rang + 1, total }, { ecran, zone });
        if (!panneau) return ecran.titre;
        panneau.racine.querySelector('.wt-panneau__titre').textContent = ecran.titre;
        annoncer(`${position} : ${ecran.titre}.`);
        return ecran.titre;
    }

    function avancer() {
        if (etat.rang < liste().length - 1) {
            aller(etat.rang + 1);
            return;
        }
        etat.lu = true;
        panneau.fermer();
    }

    panneau = ouvrirPanneau({
        titre: aller(apercu?.rang ?? 0),
        classe: `wt-panneau--grand wt-panneau--tutoriel${reduit ? ' wt-panneau--tutoriel-fixe' : ''}`,
        contenu: [
            el('div', { class: 'wt-tutoriel__tete' }, segments,
                el('button', { type: 'button', class: 'nv-bouton nv-bouton--discret wt-tutoriel__passer', onclick: () => panneau.fermer() }, 'Passer')),
            rang,
            zone,
            el('div', { class: 'wt-tutoriel__pied' },
                el('div', { class: 'wt-tutoriel__avancement' }, enJeu ? null : [chargement, barre]), precedent, suivant),
        ],
        decrit: rang.id,
        focus: suivant,
        croix: false, // « Passer » est à cette place
        modal: !apercu,
        surFermer: () => {
            etat.tour += 1;
            surFermer({ lu: etat.lu, vu: !etat.interrompu });
        },
    });
    panneau.racine.tabIndex = -1; // un clic sur le texte garde le focus dans le dialogue, donc les touches
    panneau.racine.addEventListener('keydown', (e) => {
        const geste = gesteClavier({
            key: e.key, repeat: e.repeat, modifiee: e.altKey || e.ctrlKey || e.metaKey || e.shiftKey, surBouton: Boolean(e.target.closest('button')),
        }, etat.rang, liste().length);
        if (!geste) return;
        e.preventDefault();
        if (geste === 'suivant') avancer();
        if (geste === 'precedent') aller(etat.rang - 1);
    });
    return {
        avancement({ fraction, texte, equipe }) {
            barre.value = String(Math.round(fraction * 100));
            chargement.textContent = [texte, equipe].filter(Boolean).join(' · ');
        },
        fermer() {
            etat.interrompu = true;
            panneau.fermer();
        },
    };
}
