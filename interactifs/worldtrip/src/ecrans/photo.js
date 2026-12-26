/*
 * Photo souvenir (#653) : le tirage, « Télécharger la photo » et « Continuer ». Le panneau peut s'ouvrir avant que la photo
 * soit prête : « Continuer » marche toujours, et une photo ratée le dit sans rien bloquer.
 */
import { el } from '../affichage/dom.js';
import { ouvrirPanneau } from './panneau.js';

/**
 * `photo` : promesse de { fichier (Blob), nom, texte (texte de remplacement) }, ou de null (ratée). `surFermer()` après la
 * fermeture ; l'image est alors oubliée.
 */
export function ouvrirPhoto(photo, { surFermer }) {
    let panneau = null;
    let adresse = null;
    let ferme = false;
    const statut = el('p', { class: 'wt-photo__statut', role: 'status' }, 'Le photographe développe la plaque…');
    const cadre = el('div', { class: 'wt-photo' }, statut);
    const continuer = el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal', onclick: () => panneau.fermer() }, 'Continuer');
    const actions = el('div', { class: 'wt-panneau__actions' }, continuer);
    panneau = ouvrirPanneau({
        titre: 'Photo souvenir',
        classe: 'wt-panneau--photo',
        contenu: [cadre, actions],
        focus: continuer,
        surFermer: () => {
            ferme = true;
            if (adresse) URL.revokeObjectURL(adresse);
            surFermer();
        },
    });
    photo.then((p) => {
        if (ferme) return;
        if (!p) {
            statut.textContent = 'La plaque est voilée : pas de photo cette fois. Ton voyage continue !';
            return;
        }
        adresse = URL.createObjectURL(p.fichier);
        cadre.replaceChildren(el('img', { class: 'wt-photo__tirage', src: adresse, alt: p.texte }));
        actions.prepend(el('a', { class: 'nv-bouton', href: adresse, download: p.nom }, 'Télécharger la photo'));
    });
    return panneau;
}
