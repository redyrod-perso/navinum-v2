/** Orientation (#321, #370) : « Tournez votre téléphone » en portrait sur un petit écran tactile. */
import { api, etat } from '../etat.js';

/** Téléphone tenu en portrait (écran tactile étroit) : c'est là qu'on propose de tourner l'appareil. */
const portraitTelephone = window.matchMedia?.('(orientation: portrait) and (pointer: coarse) and (max-width: 700px)') ?? null;

/** Montre « Tournez votre téléphone » en portrait sur téléphone, tant que le joueur n'a pas choisi de jouer quand même. */
export function majTourner() {
    const tourner = etat.vues?.tourner;
    if (!tourner?.isConnected) return;
    const montrer = Boolean(portraitTelephone?.matches) && !etat.portraitAccepte && !etat.finie;
    if (tourner.hidden === !montrer) return;
    tourner.hidden = !montrer;
    // Panneau modal : le focus y reste (Tab ne sort pas vers la salle cachée) et revient où il était ensuite (#454)
    etat.libererTourner?.();
    etat.libererTourner = montrer ? (globalThis.NavinumAPI?.accessibilite?.pieger(tourner) ?? null) : null;
    if (montrer && !etat.libererTourner) tourner.querySelector('button').focus();
}

/**
 * Pendant la partie : suit l'orientation (écran « Tournez votre téléphone ») et, en plein écran, verrouille le paysage
 * si l'appareil le permet (Android ; rien sur iPhone ni sur ordinateur, sans erreur), par la librairie.
 */
export function suivreOrientation() {
    etat.arretOrientation?.();
    const verrouiller = (actif) => { if (actif) api.pleinEcran?.verrouillerOrientation?.('landscape'); };
    const arretPleinEcran = api.pleinEcran?.onChange?.(verrouiller) ?? (() => {});
    verrouiller(api.pleinEcran?.actif?.());
    portraitTelephone?.addEventListener?.('change', majTourner);
    etat.arretOrientation = () => {
        arretPleinEcran();
        etat.libererTourner?.();
        etat.libererTourner = null;
        portraitTelephone?.removeEventListener?.('change', majTourner);
    };
    majTourner();
}
