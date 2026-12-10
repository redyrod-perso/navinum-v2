/** Tutoriel (#323, #370) : cartes des étapes et cibles ; la logique des étapes est dans `src/interface/tutoriel.js`. */
import { annoncer, el, remplacer } from '../affichage/dom.js';
import { api, avecCoequipiers, etat } from '../etat.js';
import { avecTutorielVu, etapesTutoriel, parcours, tutorielVu } from '../interface/tutoriel.js';

/** À la première partie, propose le tutoriel une seule fois (mémoire du joueur) ; ensuite, bouton « ? ». */
export async function proposerTutoriel() {
    if (!etat.tutoriel.proposer || etat.finie) return;
    let memoire;
    try {
        memoire = await api.memoire?.lire?.();
    } catch (err) {
        return; // mémoire illisible : on ne propose rien (le bouton « ? » reste là)
    }
    if (tutorielVu(memoire) || etat.finie || etat.tuto || !etat.vues?.tuto?.isConnected) return;
    Promise.resolve(api.memoire?.ecrire?.(avecTutorielVu(memoire))).catch(() => {});
    const t = etat.tutoriel;
    afficherCarteTuto({
        titre: 'Tutoriel',
        textes: [t.proposition, avecCoequipiers() ? t.avertissement : null],
        boutons: [['Voir le tutoriel (1 min)', lancerTutoriel, true], ['Passer', () => fermerTutoriel()]],
        annonce: `${t.proposition}${avecCoequipiers() ? ` ${t.avertissement}` : ''} Voir le tutoriel, ou Passer (Échap).`,
    });
}

/** Lance le tutoriel depuis la première étape (proposition acceptée, ou bouton « ? »). */
export function lancerTutoriel() {
    if (etat.finie || !etat.vues?.tuto) return;
    etat.tuto = parcours(etapesTutoriel(etat.tutoriel, {
        equipe: etat.multi,
        voix: avecCoequipiers() && typeof api.voix?.pour === 'function',
        enigmes: etat.enigmes.length > 0,
        portes: etat.salles.length > 1,
    }));
    rendreEtapeTuto();
}

function rendreEtapeTuto() {
    const p = etat.tuto;
    if (!p || p.fini) {
        fermerTutoriel();
        return;
    }
    const e = p.etape;
    const rang = `${p.index + 1} / ${p.total}`;
    const aller = (sens) => () => {
        if (sens < 0) p.precedent(); else p.suivant();
        rendreEtapeTuto();
    };
    afficherCarteTuto({
        titre: e.titre,
        rang,
        textes: [e.texte, p.premiere && avecCoequipiers() ? etat.tutoriel.avertissement : null],
        boutons: [
            p.premiere ? null : ['Précédent', aller(-1)],
            [p.derniere ? 'Terminer' : 'Suivant', aller(1), true],
            ['Passer', () => fermerTutoriel()],
        ].filter(Boolean),
        annonce: `Tutoriel, étape ${p.index + 1} sur ${p.total} : ${e.titre}. ${e.texte}`,
    });
    marquerCibleTuto(e.cibles);
}

/** Remplit la carte du tutoriel et y met le focus (bouton principal). */
function afficherCarteTuto({ titre, rang = null, textes, boutons, annonce }) {
    const carte = etat.vues?.tuto;
    if (!carte) return;
    marquerCibleTuto(null);
    remplacer(carte,
        el('h2', { id: 'ao-tuto-titre' }, titre, rang ? el('span', { class: 'ao-tuto__rang' }, ` · étape ${rang}`) : null),
        textes.filter(Boolean).map((t) => el('p', {}, t)),
        el('div', { class: 'ao-tuto__boutons' }, boutons.map(([libelle, action, principal]) => el('button', {
            type: 'button', class: `nv-bouton${principal ? ' nv-bouton--principal' : ''}`, onclick: action,
        }, libelle))));
    carte.hidden = false;
    annoncer(annonce);
    carte.querySelector('.nv-bouton--principal')?.focus();
}

/** Met en évidence l'élément dont parle l'étape (le premier visible de la liste), ou rien. */
function marquerCibleTuto(cibles) {
    for (const n of document.querySelectorAll('.ao-tuto-cible')) n.classList.remove('ao-tuto-cible');
    const cible = (cibles ?? []).map((c) => etat.vues?.[c]).find((n) => n?.getClientRects?.().length);
    cible?.classList.add('ao-tuto-cible');
}

/** Ferme la carte (Passer, Terminer, Échap, fin de partie) ; le focus passe au « ? » (les flèches déplacent toujours). */
export function fermerTutoriel({ annonce = true } = {}) {
    const carte = etat.vues?.tuto;
    etat.tuto = null;
    marquerCibleTuto(null);
    if (!carte || carte.hidden) return;
    const avaitFocus = carte.contains(document.activeElement);
    carte.hidden = true;
    carte.replaceChildren();
    if (annonce) annoncer('Tutoriel fermé. Le bouton « ? » le rouvre.');
    if (avaitFocus) etat.vues.aideTuto?.focus();
}

let echapTutorielEcoute = false;
/** Échap ferme le tutoriel (sauf quand un panneau est ouvert : Échap ferme alors le panneau). */
export function ecouterEchapTutoriel() {
    if (echapTutorielEcoute) return;
    echapTutorielEcoute = true;
    document.addEventListener('keydown', (ev) => {
        if (ev.key !== 'Escape' || etat.vues?.tuto?.hidden !== false || document.querySelector('dialog[open]')) return;
        ev.preventDefault();
        fermerTutoriel();
    });
}
