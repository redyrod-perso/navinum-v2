/**
 * Invités réutilisés d'un lancement à l'autre (#449) : le serveur en accepte un nombre limité par heure et par adresse, et
 * tous les joueurs de l'essai sortent de la même. Chaque pseudo a son fichier (`resultats/invites/<hôte>/`, hors git), au
 * format du stockage de la librairie, qui vérifie sa session et la reprend elle-même.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

/** La librairie telle que les jeux la chargent : bundle publié (`public/build`). */
export const NavinumAPI = createRequire(import.meta.url)('../../../public/build/navinum-api.js');

/** Début du pseudo de tous les joueurs de l'essai : retrouve les données créées. */
export const PREFIXE = 'Charge';

const DOSSIER = fileURLToPath(new URL('../resultats/invites/', import.meta.url));

/** Stockage (interface `Storage`) d'un joueur, dans un fichier ; seul le visiteur est gardé, pas la partie en cours. */
export function stockage(navinum, pseudo, dossier = DOSSIER) {
    const fichier = path.join(dossier, new URL(navinum).host.replace(/[^\w.-]/g, '_'), `${pseudo.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`);
    let donnees = {};
    try { donnees = JSON.parse(fs.readFileSync(fichier, 'utf8')); } catch { /* premier passage */ }
    const garder = () => {
        const { 'navinum.visiteur': visiteur } = donnees;
        fs.mkdirSync(path.dirname(fichier), { recursive: true });
        fs.writeFileSync(fichier, JSON.stringify(visiteur ? { 'navinum.visiteur': visiteur } : {}), { mode: 0o600 });
    };
    return {
        getItem: (cle) => donnees[cle] ?? null,
        setItem: (cle, valeur) => { donnees[cle] = String(valeur); if (cle === 'navinum.visiteur') garder(); },
        removeItem: (cle) => { delete donnees[cle]; if (cle === 'navinum.visiteur') garder(); },
    };
}

/** Joueur invité de ce pseudo : celui du dernier essai s'il est encore connu du serveur, sinon un nouveau. */
export async function invite(navinum, pseudo) {
    const api = new NavinumAPI({ baseURL: navinum, storage: stockage(navinum, pseudo), verrous: null, journalTempsReel: false, incidents: false, presence: false });
    return api.auth.connecter({ pseudo });
}
