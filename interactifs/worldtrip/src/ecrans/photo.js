/*
 * Photo souvenir (#653) : le tirage, « Télécharger la photo » et « Continuer ». Le panneau peut s'ouvrir avant que la photo
 * soit prête : « Continuer » n'arrive qu'avec elle (#848), sinon on partait sans l'avoir vue. Une photo ratée ou en retard ne
 * bloque rien : il arrive alors sans elle. La croix et Échap marchent toujours.
 */
import { el } from '../affichage/dom.js';
import { ouvrirPanneau } from './panneau.js';

/** Appareil partagé (#656) : la photo s'efface d'elle-même après ce temps (ms). */
export const EFFACER_APRES = 60 * 1000;

/**
 * Attente la plus longue (ms) de « Continuer » sans photo. Le tirage net est prêt d'avance ; celui d'un joueur qui a bougé se
 * refait en 2 s environ sur un appareil lent : 4 s lui laissent le double. Au-delà, un écran sans bouton semble en panne.
 */
export const ATTENTE_CONTINUER = 4000;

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
    let attente = null;
    let demande = 0;
    const statut = el('p', { class: 'wt-photo__statut', id: 'wt-photo-statut', role: 'status' }, 'Le photographe développe la plaque…');
    const image = el('img', { class: 'wt-photo__tirage', hidden: true, alt: '' });
    const lien = el('a', { class: 'nv-bouton', hidden: true }, 'Télécharger la photo');
    const cadre = el('div', { class: 'wt-photo' }, image, statut);
    const continuer = el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal', hidden: true, onclick: () => panneau.fermer() }, 'Continuer');
    const oublier = () => {
        ferme = true;
        clearTimeout(minuteur);
        clearTimeout(attente);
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
        focus: 'titre', // pas la croix : une touche pressée trop tôt fermerait la photo avant de l'avoir vue
        decrit: 'wt-photo-statut', // déjà là à l'ouverture : lu avec le titre, la suite est annoncée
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
    /** « Continuer » arrive, une fois. Le focus l'y attend, sauf si le joueur l'a déjà mis ailleurs (la croix). */
    const permettre = () => {
        if (ferme || !continuer.hidden) return;
        clearTimeout(attente);
        continuer.hidden = false;
        panneau.garder(); // un toucher parti avant qu'il n'arrive ne compte pas
        if (panneau.titreActif()) continuer.focus();
    };
    attente = setTimeout(permettre, ATTENTE_CONTINUER);
    const montrer = async (promesse) => {
        demande += 1;
        const la = demande;
        const p = await promesse;
        if (ferme || la !== demande) return;
        if (!p) {
            if (!adresse) {
                permettre();
                statut.textContent = 'La plaque est voilée : pas de photo cette fois. Ton voyage continue !';
            }
            return;
        }
        const avant = adresse;
        const mienne = URL.createObjectURL(p.fichier);
        adresse = mienne;
        Object.assign(image, { src: mienne, alt: p.texte });
        Object.assign(lien, { href: mienne, download: p.nom });
        if (avant) URL.revokeObjectURL(avant);
        // Décodée avant d'être montrée : « Continuer » n'arrive pas devant un cadre vide
        await image.decode?.().catch(() => {});
        if (ferme || adresse !== mienne) return;
        image.hidden = false;
        lien.hidden = false;
        permettre();
        // Reste pour les lecteurs d'écran, hors de vue : la photo vient d'arriver, ou de changer
        statut.classList.add('wt-photo__statut--lu');
        statut.textContent = avant ? `La photo a changé. ${p.texte}` : `La photo est prête. ${p.texte}`;
    };
    montrer(photo);
    return { changer: montrer };
}
