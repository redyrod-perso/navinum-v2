/*
 * Essai local du bot (#334) : un bot seul contre les ennemis d'un niveau par défaut, dessiné par le vrai plateau du
 * jeu, sans Navinum (ni librairie, ni configuration de l'admin). Pour juger à l'œil si le bot a l'air naturel.
 */
import manifeste from '../public/navinum.json';
import { normaliserNiveaux } from '../src/logique/niveaux.js';
import { creerNiveau, pas, pourcentageDe } from '../src/logique/moteur.js';
import { creerBot, decider } from '../src/logique/bot.js';
import { Plateau } from '../src/affichage/plateau.js';

const parametres = new URLSearchParams(window.location.search);
const nomBot = parametres.get('bot') ?? 'moyen';
const niveaux = normaliserNiveaux(manifeste.configSchema.properties.niveaux.default);
const rang = Math.max(1, Math.min(niveaux.length, Number(parametres.get('niveau') ?? 1)));
const graine = Number(parametres.get('graine') ?? 1);
const acceleration = Math.max(0.25, Math.min(8, Number(parametres.get('vitesse') ?? 1)));
const IMAGE = 1 / 60;

const niveau = niveaux[rang - 1];
const etat = creerNiveau(niveau, { joueurs: 1, vies: 3, graine });
const bot = creerBot(nomBot, graine);
const plateau = new Plateau(document.getElementById('plateau'), { palette: 'nuit' });
const infos = document.getElementById('infos');
window.essai = { etat, bot };

const image = new Image();
image.src = new URL(niveau.image, document.baseURI).href;
image.decode().catch(() => null).then(() => {
    plateau.preparer(etat, image.naturalWidth ? image : null);
    let precedent = performance.now();
    let total = 0;
    let reste = 0;
    const boucle = (maintenant) => {
        const dt = Math.min(0.1, (maintenant - precedent) / 1000) * acceleration;
        precedent = maintenant;
        total += dt;
        // Pas d'une image (1/60 s) : le bot décide à chaque pas, comme il le ferait à 60 images par seconde
        for (reste += dt; reste >= IMAGE && !etat.fini; reste -= IMAGE) {
            for (const e of pas(etat, IMAGE, [decider(bot, etat, 0, IMAGE)])) {
                if (e.type === 'capture') plateau.capture(etat, e);
                if (e.type === 'vie-perdue') plateau.viePerdue(etat);
            }
        }
        if (etat.fini && !window.essai.fin) {
            window.essai.fin = etat.fini;
            plateau.toutDevoiler();
        }
        const j = etat.joueurs[0];
        infos.textContent = `Bot ${nomBot} · niveau ${rang} · ${Math.floor(pourcentageDe(etat, j))} % / ${niveau.objectif} % · `
            + `${j.vies} vie(s) · ${Math.round(etat.temps)} s · ${etat.fini ? `fini (${etat.fini})` : bot.etat}`;
        plateau.dessiner(etat, dt, total);
        requestAnimationFrame(boucle);
    };
    requestAnimationFrame(boucle);
});
