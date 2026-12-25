/** Réponse du joueur à l'énigme en cours, saisie ou donnée en passant un badge : vérifiée par le serveur. */
import { annoncer } from '../affichage/dom.js';
import { attendBadge, REPONSE_BADGE, suiteDuVerdict } from '../logique/enigmes.js';
import { repereVerdict } from '../logique/reperes.js';
import { api, etatLocal } from '../etat.js';
import { agir } from './actions.js';

/** Fait vérifier la réponse, puis passe à l'énigme suivante si elle est réglée. */
export function repondre(reponse) {
    const total = etatLocal.partie.etat().epreuve?.total ?? 0;
    return agir(async () => {
        const verdict = await etatLocal.partie.verifier(reponse, { element: etatLocal.enigme });
        repereVerdict(api, { enigme: etatLocal.enigme, juste: verdict.juste }); // journal temps réel (#440)
        const suite = suiteDuVerdict(verdict, { enigme: etatLocal.enigme, total });
        etatLocal.retour = suite.retour;
        etatLocal.enigme = suite.suivante;
        if (suite.terminer) etatLocal.partie.terminer();
        else annoncer(suite.retour.texte); // à la dernière énigme, c'est le titre de fin qui est annoncé
    });
}

/** Règle l'énigme à badge en cours, par un badge ou par le bouton « Continuer sans badge ». */
export function repondreAuBadge() {
    const enigme = (etatLocal.config.enigmes || [])[etatLocal.enigme];
    if (attendBadge(enigme) && !etatLocal.occupe) repondre(REPONSE_BADGE);
}

let arreterBadges = null;

/**
 * Écoute les badges pendant la partie (#619, `api.rfid.surBadge`), si une énigme en attend un : une seule écoute du début à
 * la fin, le téléphone ne redemande donc pas son accord pour le NFC à chaque énigme.
 */
export function suivreBadges(enPartie) {
    const actif = enPartie && (etatLocal.config.enigmes || []).some(attendBadge);
    if (actif && !arreterBadges) arreterBadges = api.rfid.surBadge(repondreAuBadge);
    if (actif || !arreterBadges) return;
    arreterBadges();
    arreterBadges = null;
    etatLocal.nfcOuvert = false;
}

/** Lecture NFC du téléphone : à appeler dans un clic. Refusée ou éteinte : message, et le bouton « sans badge » reste. */
export function ouvrirNfc() {
    // Appelé dès maintenant, et non après un rendu : le navigateur exige le geste du joueur
    const ouverture = api.rfid.ouvrirNfc();
    return agir(async () => {
        await ouverture;
        etatLocal.nfcOuvert = true;
    });
}
