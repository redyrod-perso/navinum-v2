/*
 * Suivre un lead (#781, essai `?suivre`), sans DOM ni Babylon.js : testé par `npm test`.
 *
 * Le personnage marche dans les pas du lead : sa trace est faite de points où il est passé, donc sans mur entre eux. Chacun
 * garde sa place dans la file. Là où marcher ne suffit pas (voyage rapide, descente d'un véhicule, coincé, trop loin), le jeu le
 * pose près du lead. La caméra n'est jamais tournée : elle reste au joueur.
 */
import { VITESSE_COURSE } from './deplacement.js';
import { distance } from './proximite.js';
import { commandeVers } from './trajet.js';

export const SUITE = Object.freeze({
    ecart: 1.5, // du lead au premier de la file (m)
    file: 1.1, // entre deux joueurs de la file
    pas: 0.4, // entre deux points de la trace
    atteint: 0.5, // un point de la trace est passé
    visee: 0.8, // on vise un peu plus loin dans la trace : marche sans à-coups
    depart: 0.6, // il repart quand le lead s'est éloigné d'autant
    saut: 6, // au-delà, entre deux images, le lead n'a pas marché (sauf en ligne libre : une image en retard)
    loin: 25, // trop loin pour être rattrapé en marchant
    elan: 2.2, // m/s par mètre de retard
    vitesse: 13, // un peu plus que la super course du lead
    coince: 1500, // ms sans avancer
    pause: 1200, // ms sans bouger après un saut près du lead, ou une descente : sa position affichée a un peu de retard
});

/** Silence du lead (ms) au bout duquel il ne guide plus personne : même arrêté, il redit sa position toutes les 3 s. */
export const SILENCE = 10000;

/** L'équipe suit-elle son leader ? (état partagé, lu sans confiance) */
export const suiteActive = (brut) => brut?.suivre === true;

/** État partagé avec le suivi activé. */
export const avecSuite = (brut) => ({ ...(brut ?? {}), suivre: true });

/**
 * Lead que je suis, ou null (pas de suivi, je suis le lead, ou il n'est plus là : je me déplace librement) :
 * { nom, rang (1 : juste derrière lui) }. `membres` : membresDeLEquipe() ; `silence` : ms depuis sa dernière position (null : aucune encore).
 */
export function leadDe(brut, membres, silence = null) {
    if (!suiteActive(brut)) return null;
    const lead = membres.find((m) => m.leader);
    if (!lead || lead.moi || lead.statut === 'parti' || silence > SILENCE) return null;
    const file = membres.filter((m) => !m.leader && m.statut !== 'parti');
    return { nom: lead.nom, rang: Math.max(0, file.findIndex((m) => m.moi)) + 1 };
}

/** Écart (m) derrière le lead du joueur de rang `rang` dans la file. */
export const ecartDuRang = (rang) => SUITE.ecart + (rang - 1) * SUITE.file;

export function creerSuite() {
    let trace = [];
    let marche = false;
    let ancre = null;
    let vu = -Infinity;
    let attente = -Infinity;
    const oublier = (maintenant) => {
        trace = [];
        marche = false;
        ancre = null;
        attente = maintenant + SUITE.pause;
    };
    const rejoindre = (maintenant) => {
        oublier(maintenant);
        return { rejoindre: true };
    };
    return {
        /** Le personnage vient d'être posé quelque part, ou est à bord : la trace ne vaut plus. */
        oublier,
        /**
         * Une image. `moi`, `lead` : { x, z } ; `rang` (leadDe()) ; `occupe` : il lit, la trace seule avance ; `degage(a, b)` : ligne libre.
         * Rend { rejoindre: true } (à poser près du lead), ou { commande, vitesse } (vers le point visé, commandeVers() ; vitesse 0 : sur place).
         */
        pas({ moi, lead, rang = 1, maintenant, occupe = false, degage }) {
            const surPlace = { commande: { x: 0, y: 0, intensite: 0 }, vitesse: 0 };
            if (maintenant < attente) return surPlace;
            const dernier = trace.at(-1) ?? moi;
            const saut = distance(dernier, lead);
            // Première position, ou grand écart d'une image à l'autre : seule une ligne libre se marche
            if ((!trace.length || saut > SUITE.saut) && (saut > SUITE.loin || !degage(dernier, lead))) return rejoindre(maintenant);
            if (!trace.length || saut >= SUITE.pas) trace.push({ x: lead.x, z: lead.z });
            if (occupe) {
                ancre = null;
                return surPlace;
            }
            const ecart = ecartDuRang(rang);
            const direct = distance(moi, lead);
            if (direct > SUITE.loin) return rejoindre(maintenant);
            // Le lead est revenu tout près : on l'attend, sans refaire son tour
            if (direct <= ecart && degage(moi, lead)) {
                trace = [{ x: lead.x, z: lead.z }];
                marche = false;
                ancre = null;
                return surPlace;
            }
            const passe = trace.slice(0, 10).findLastIndex((p) => distance(moi, p) < SUITE.atteint);
            if (passe >= 0) trace.splice(0, Math.min(passe + 1, trace.length - 1));
            let reste = distance(moi, trace[0]) + distance(trace.at(-1), lead);
            for (let i = 1; i < trace.length; i++) reste += distance(trace[i - 1], trace[i]);
            const retard = reste - ecart;
            marche = retard > (marche ? 0.05 : SUITE.depart);
            if (!marche) {
                ancre = null;
                return surPlace;
            }
            if (!ancre || maintenant - vu > 500 || distance(moi, ancre) > 0.3) ancre = { x: moi.x, z: moi.z, t: maintenant };
            vu = maintenant;
            if (maintenant - ancre.t > SUITE.coince) return rejoindre(maintenant);
            const but = trace.find((p) => distance(moi, p) >= SUITE.visee) ?? lead;
            return { commande: commandeVers(moi, but), vitesse: Math.min(SUITE.vitesse, retard * SUITE.elan) };
        },
    };
}

/** Allure de pasPersonnage() pour avancer à `vitesse` m/s. */
export const allureDeSuite = ({ commande, vitesse }) => ({
    commande: { ...commande, intensite: commande.intensite * Math.min(1, vitesse / VITESSE_COURSE) },
    lacet: 0, course: true, elan: Math.max(1, vitesse / VITESSE_COURSE),
});
