/** Messages vocaux de l'équipe (#293, #370, `api.voix`) et touches des signaux ; logique dans `src/reseau/voix.js`. */
import { annoncer, el } from '../affichage/dom.js';
import { journal } from '../ecrans/commun.js';
import { ouvrirIndices } from '../ecrans/enigmes.js';
import { api, erreurs, etat } from '../etat.js';
import { appliquerAttention } from '../interface/attention.js';
import { SIGNAUX } from '../reseau/signaux.js';
import {
    boutonParler, debutParole, dernierMessage, dureeLisible, messageErreurVoix, phraseMessageMuet, phraseParole,
    TOUCHE_PARLER,
} from '../reseau/voix.js';
import { basculerRepere, envoyerSignal } from './partie.js';

/** Branche la voix de la partie : rien si la librairie ne l'offre pas (le jeu reste jouable sans). */
export function brancherVoix() {
    fermerVoix();
    if (typeof api.voix?.pour !== 'function' || etat.entrainement) return;
    const voix = api.voix.pour(etat.partie);
    etat.voix = voix;
    etat.dernierVocal = null;
    const { boutonParler: bouton, boutonSon, boutonEcouter, voix: groupe } = etat.vues;
    let parle = null;
    const arrets = [
        voix.brancher(bouton),
        voix.onEtat((v) => {
            const b = boutonParler(v, { multi: etat.multi, entrainement: etat.entrainement });
            bouton.hidden = !b.visible;
            bouton.title = b.titre;
            bouton.textContent = `🎙 ${b.texte}`;
            boutonSon.hidden = !b.visible && !v.sonCoupe;
            boutonSon.setAttribute('aria-pressed', String(v.sonCoupe));
            boutonSon.textContent = v.sonCoupe ? '🔊 Remettre le son' : '🔇 Couper le son';
            boutonEcouter.hidden = !v.lectureBloquee || v.sonCoupe;
            groupe.hidden = bouton.hidden && boutonSon.hidden && boutonEcouter.hidden && etat.vues.dernierVocal.hidden;
            const nouveau = debutParole(parle, v.parle);
            parle = v.parle;
            etat.scene?.majParole(v.parle, v.enregistre);
            if (v.enregistre) { // on parle : l'appel de « Parler » (#322) s'éteint
                etat.attention.parler.agi();
                appliquerAttention(bouton, { appel: false, nouvelle: false });
            }
            if (nouveau) journal(phraseParole(nouveau));
        }),
        voix.onMessageVocal((m) => {
            if (m.moi) return;
            etat.dernierVocal = dernierMessage(etat.dernierVocal, m);
            majDernierVocal();
            // Premier message reçu (#322) : « Parler » se signale une fois, jusqu'à ce qu'on réponde
            if (!bouton.hidden) appliquerAttention(bouton, etat.attention.parler.occasion('premier-message'));
            if (voix.etat().sonCoupe) journal(phraseMessageMuet(m.joueur));
        }),
        voix.onErreur(erreurVoix),
    ];
    etat.arretsVoix = arrets;
    // Relâcher la touche V (où que soit le focus) arrête et envoie
    const relacher = (ev) => { if (ev.key?.toLowerCase() === TOUCHE_PARLER) voix.arreter().catch(erreurVoix); };
    document.addEventListener('keyup', relacher);
    arrets.push(() => document.removeEventListener('keyup', relacher));
}

export function fermerVoix() {
    etat.voix?.annuler(); // un enregistrement en cours est abandonné, pas envoyé (fin de partie, sortie)
    for (const arret of etat.arretsVoix ?? []) arret();
    etat.arretsVoix = [];
    etat.voix?.fermer();
    etat.voix = null;
    etat.dernierVocal = null;
    etat.scene?.majParole(null, false);
    const v = etat.vues;
    if (v?.voix) {
        v.voix.hidden = true;
        v.dernierVocal.hidden = true;
    }
}

function erreurVoix(err) {
    const info = err?.code && err?.titre ? err : erreurs.decrire(err);
    journal(messageErreurVoix(info));
}

export function basculerSonVoix() {
    const voix = etat.voix;
    if (!voix) return;
    voix.couperSon(!voix.etat().sonCoupe);
    annoncer(voix.etat().sonCoupe ? 'Son des messages vocaux coupé.' : 'Son des messages vocaux rétabli.');
}

/** Dernier message reçu d'un coéquipier, avec « Signaler » (contenu déplacé, journalisé pour l'organisateur). */
function majDernierVocal() {
    const zone = etat.vues?.dernierVocal;
    const m = etat.dernierVocal;
    if (!zone) return;
    zone.hidden = !m;
    if (!m) return;
    const signaler = async () => {
        m.confirmer = false;
        try {
            await etat.voix?.signaler(m);
            m.signale = true;
            annoncer('Message signalé à l’organisateur.');
        } catch (err) {
            annoncer(erreurs.decrire(err).message);
        }
        majDernierVocal();
    };
    // Signaler se confirme (#322) : un appui involontaire sur téléphone n'envoie rien
    const confirmer = (oui) => () => {
        m.confirmer = oui;
        majDernierVocal();
        zone.querySelector('button')?.focus();
    };
    const libelle = el('span', {}, `Message de ${m.joueur}${m.duree ? ` (${dureeLisible(m.duree)})` : ''}`);
    zone.replaceChildren(...(m.confirmer && !m.signale
        ? [el('span', {}, `Signaler ce message de ${m.joueur} à l’organisateur ?`),
            el('button', { type: 'button', class: 'nv-bouton ao-signaler ao-signaler--confirmer', onclick: signaler }, 'Oui, signaler'),
            el('button', { type: 'button', class: 'nv-bouton ao-signaler', onclick: confirmer(false) }, 'Annuler')]
        : [libelle, ' ',
            el('button', { type: 'button', class: 'nv-bouton ao-signaler', disabled: m.signale, onclick: confirmer(true) }, m.signale ? 'Signalé' : 'Signaler…')]));
    etat.vues.voix.hidden = false;
}

let touchesSignauxEcoutees = false;
/** Touches 1 à 4 : signaux ; I : indices ; V : parler (#293) ; Échap : annule le repère. Hors des champs de saisie et des panneaux. */
export function ecouterTouchesSignaux() {
    if (touchesSignauxEcoutees) return;
    touchesSignauxEcoutees = true;
    const types = Object.keys(SIGNAUX);
    document.addEventListener('keydown', (ev) => {
        if (!etat.multi || etat.panneau || etat.finie || ev.ctrlKey || ev.metaKey || ev.altKey) return;
        if (ev.target instanceof HTMLElement && ev.target.closest('input, textarea, select, dialog')) return;
        if (ev.key === 'Escape' && etat.repere) {
            basculerRepere(false);
            return;
        }
        if (ev.key === 'i' || ev.key === 'I') {
            ev.preventDefault();
            ouvrirIndices();
            return;
        }
        if (ev.key.toLowerCase() === TOUCHE_PARLER) { // maintenir pour parler (#293)
            ev.preventDefault();
            if (!ev.repeat && etat.voix?.disponible()) etat.voix.commencer().catch(erreurVoix);
            return;
        }
        const type = types[Number(ev.key) - 1];
        if (!type) return;
        ev.preventDefault();
        if (type === 'repere') basculerRepere();
        else envoyerSignal(type);
    });
}
