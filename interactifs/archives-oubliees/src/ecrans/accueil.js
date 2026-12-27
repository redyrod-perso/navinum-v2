/** Accueil (#370) : pseudo (borne), puis les écrans communs d'entrée en partie (#426). */
import { el } from '../affichage/dom.js';
import { api, app, etat } from '../etat.js';
import { afficher, aide, erreurBloquante } from './commun.js';
import { demarrerPartie } from './salon.js';
import { entrer } from './salle.js';

export function ecranPseudo() {
    const formulaire = el('form', {
        class: 'nv-panneau nv-pile',
        onsubmit: async (e) => {
            e.preventDefault();
            const pseudo = String(new FormData(e.target).get('pseudo') || '').trim();
            if (!pseudo) return;
            try {
                await api.boutons.occuper(formulaire.querySelector('button'), async () => {
                    // Borne : joueur créé sur place, rien n'est conservé sur l'appareil
                    etat.joueur = await api.auth.connecter({ pseudo, memoriser: false });
                    apresIdentification();
                }, { texte: 'Connexion…' });
            } catch (err) {
                erreurBloquante(err);
            }
        },
    },
    el('label', { class: 'nv-champ' }, el('span', {}, 'Ton nom'),
        el('input', { class: 'nv-saisie', name: 'pseudo', required: true, maxlength: '40', autocomplete: 'off' })),
    el('button', { class: 'nv-bouton nv-bouton--principal nv-bouton--large' }, 'Jouer'));
    afficher(formulaire);
    formulaire.querySelector('input').focus();
}

/** Écrans communs d'entrée en partie (#426), créés une fois pour la partie du jeu. */
function entree() {
    etat.entree ??= api.multijoueur.entree(etat.partie, {
        nom: nomDuJoueur,
        jeu: etat.nom,
        lancer: () => demarrerPartie(),
        seulChoisi: () => sEntrainer(),
    });
    return etat.entree;
}

/**
 * Accueil hors partie (#370) : présentation de la mission sous les écrans communs d'entrée en partie (créer une équipe,
 * la rejoindre par son code ou le lien, s'entraîner seul, salle d'attente et lancement). Ils suivent seuls la salle
 * d'attente, puis se masquent au départ.
 */
export function ecranAccueil(message = null) {
    const intro = el('section', { class: 'nv-panneau nv-pile' },
        etat.enigmes.length ? el('h2', {}, `Mission : ${etat.mission.titre}`) : null,
        el('p', {}, etat.enigmes.length
            ? `2049. Les Archives ont fermé leurs portes il y a dix ans. Entre en équipe : ${etat.enigmes.length} énigmes se cachent dans les objets de ses ${etat.salles.length} salles, et les portes ne s’ouvrent qu’au fil des énigmes. Chaque coéquipier détient une partie des indices : partage les tiens !`
            : '2049. Les Archives ont fermé leurs portes il y a dix ans. Entre en équipe dans les archives : des objets y attendent quelqu’un pour raconter leur histoire.'),
        aide());
    const zone = el('div', { class: 'ao-entree' });
    // Les écrans communs occupent la page (ni titre ni marges du jeu au-dessus) ; la mission suit, sous le choix
    app.className = 'ao-accueil';
    app.replaceChildren(...[message ? el('p', { class: 'nv-alerte ao-accueil__message', role: 'status' }, message) : null, zone, intro].filter(Boolean));
    etat.retirerEntree?.();
    const commun = entree();
    const retirerVue = commun.afficher(zone);
    const suivre = (modele) => { intro.hidden = modele.ecran !== 'choix'; };
    const arret = commun.onChange(suivre);
    suivre(commun.modele());
    etat.zoneEntree = zone;
    etat.retirerEntree = () => { retirerVue(); arret(); };
    zone.querySelector('button')?.focus();
}

/** Écrans communs affichés dans la page (salle d'attente retrouvée après un rechargement : à afficher). */
export function entreeAffichee() {
    return Boolean(etat.zoneEntree && app.contains(etat.zoneEntree));
}

/**
 * Entraînement en solo (q32) : avec des énigmes, une partie à un seul joueur, lancée tout de suite (le serveur vérifie
 * les réponses ; un mécanisme à deux se fait en deux temps) ; sans énigme, la salle seule, hors ligne (phase 1).
 */
async function sEntrainer() {
    if (!etat.enigmes.length) return entrer();
    etat.entrainement = true;
    afficher(el('p', { role: 'status' }, 'Préparation de l’entraînement…'));
    try {
        await etat.partie.creer(nomDuJoueur()); // surPartie lance la partie dès le salon
    } catch (err) {
        etat.entrainement = false;
        erreurBloquante(err);
    }
    return undefined;
}

/** Joueur identifié : l'accueil, et ouvert par un lien d'invitation, directement dans l'équipe. */
export async function apresIdentification() {
    ecranAccueil();
    await entree().demarrer();
}

function nomDuJoueur() {
    // Libellé du joueur (son pseudo Navinum), jamais son nom réel
    return etat.joueur?.pseudo || 'Archiviste';
}
