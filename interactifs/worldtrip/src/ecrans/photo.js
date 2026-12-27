/*
 * Photo souvenir (#653) : le tirage, « Télécharger la photo » et « Continuer ». Le panneau peut s'ouvrir avant que la photo
 * soit prête : « Continuer » marche toujours, et une photo ratée le dit sans rien bloquer.
 */
import { el } from '../affichage/dom.js';
import { ouvrirPanneau } from './panneau.js';

/** Appareil partagé (#656) : la photo s'efface d'elle-même après ce temps (ms). */
export const EFFACER_APRES = 60 * 1000;

/**
 * `photo` : promesse de { fichier (Blob), nom, texte (texte de remplacement) }, ou de null (ratée). `telecharger` faux : pas de
 * bouton ni d'enregistrement par le menu de l'image. `ephemere` (appareil partagé) : refermée après EFFACER_APRES, et effacée
 * quand la page s'en va. `surFermer()` après la fermeture ; l'image est alors oubliée. Rend { changer(photo) } : un autre tirage
 * de la même photo (un coéquipier a bougé), gardé seulement s'il réussit.
 */
export function ouvrirPhoto(photo, { telecharger = true, ephemere = false, surFermer }) {
    let panneau = null;
    let adresse = null;
    let ferme = false;
    let minuteur = null;
    let demande = 0;
    const statut = el('p', { class: 'wt-photo__statut', role: 'status' }, 'Le photographe développe la plaque…');
    const image = el('img', { class: 'wt-photo__tirage', hidden: true, alt: '' });
    const lien = el('a', { class: 'nv-bouton', hidden: true }, 'Télécharger la photo');
    const cadre = el('div', { class: 'wt-photo' }, image, statut);
    const continuer = el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal', onclick: () => panneau.fermer() }, 'Continuer');
    const oublier = () => {
        ferme = true;
        clearTimeout(minuteur);
        window.removeEventListener('pagehide', oublier);
        image.remove();
        lien.remove();
        if (adresse) URL.revokeObjectURL(adresse);
        adresse = null;
    };
    if (!telecharger) image.addEventListener('contextmenu', (e) => e.preventDefault());
    panneau = ouvrirPanneau({
        titre: 'Photo souvenir',
        classe: 'wt-panneau--grand wt-panneau--photo',
        contenu: [cadre, el('div', { class: 'wt-panneau__actions' }, telecharger ? lien : null, continuer)],
        focus: continuer,
        surFermer: () => {
            oublier();
            surFermer();
        },
    });
    if (ephemere) {
        // « Précédent » du navigateur rendrait la page telle quelle : rien à y retrouver
        window.addEventListener('pagehide', oublier);
        minuteur = setTimeout(() => panneau.fermer(), EFFACER_APRES);
    }
    const montrer = async (promesse) => {
        demande += 1;
        const la = demande;
        const p = await promesse;
        if (ferme || la !== demande) return;
        if (!p) {
            if (!adresse) statut.textContent = 'La plaque est voilée : pas de photo cette fois. Ton voyage continue !';
            return;
        }
        const avant = adresse;
        adresse = URL.createObjectURL(p.fichier);
        Object.assign(image, { src: adresse, alt: p.texte, hidden: false });
        Object.assign(lien, { href: adresse, download: p.nom, hidden: false });
        if (avant) URL.revokeObjectURL(avant);
        // Reste pour les lecteurs d'écran, hors de vue : la photo vient d'arriver, ou de changer
        statut.classList.add('wt-photo__statut--lu');
        statut.textContent = avant ? `La photo a changé. ${p.texte}` : `La photo est prête. ${p.texte}`;
    };
    montrer(photo);
    return { changer: montrer };
}
