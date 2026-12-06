/*
 * Essai local du bot (#334) : un bot seul contre les ennemis d'un niveau par défaut (`?bot=moyen`), ou plusieurs bots
 * face à face (`?bots=difficile,facile`), dessinés par le vrai plateau du jeu, sans Navinum (ni librairie, ni
 * configuration de l'admin). Pour juger à l'œil si le bot a l'air naturel.
 */
import manifeste from '../public/navinum.json';
import { normaliserNiveaux } from '../src/logique/niveaux.js';
import { creerNiveau, pas, pourcentageDe } from '../src/logique/moteur.js';
import { creerBot, decider } from '../src/logique/bot.js';
import { Plateau } from '../src/affichage/plateau.js';

const parametres = new URLSearchParams(window.location.search);
const nomsBots = (parametres.get('bots') ?? parametres.get('bot') ?? 'moyen').split(',');
const niveaux = normaliserNiveaux(manifeste.configSchema.properties.niveaux.default);
const rang = Math.max(1, Math.min(niveaux.length, Number(parametres.get('niveau') ?? 1)));
const graine = Number(parametres.get('graine') ?? 1);
const acceleration = Math.max(0.25, Math.min(8, Number(parametres.get('vitesse') ?? 1)));
const IMAGE = 1 / 60;

const niveau = niveaux[rang - 1];
const etat = creerNiveau(niveau, { joueurs: nomsBots.length, vies: 3, graine });
const bots = nomsBots.map((nom, k) => creerBot(nom, graine + 1000 * k));
const plateau = new Plateau(document.getElementById('plateau'), {
    palette: 'nuit', joueurs: nomsBots.map((nom) => ({ initiale: nom[0].toUpperCase(), bot: true })),
});
const infos = document.getElementById('infos');
window.essai = { etat, bots };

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
            for (const e of pas(etat, IMAGE, bots.map((bot, k) => decider(bot, etat, k, IMAGE)))) {
                if (e.type === 'capture') plateau.capture(etat, e);
                if (e.type === 'vie-perdue') plateau.viePerdue(etat);
            }
        }
        if (etat.fini && !window.essai.fin) {
            window.essai.fin = etat.fini;
            plateau.toutDevoiler();
        }
        const joueurs = etat.joueurs.map((j, k) => `${nomsBots[k]} ${Math.floor(pourcentageDe(etat, j))} % ${j.vies} vie(s) ${bots[k].etat}`);
        infos.textContent = `Niveau ${rang} (objectif ${niveau.objectif} %) · ${joueurs.join(' · ')} · ${Math.round(etat.temps)} s`
            + `${etat.fini ? ` · fini (${etat.fini})` : ''}`;
        plateau.dessiner(etat, dt, total);
        requestAnimationFrame(boucle);
    };
    requestAnimationFrame(boucle);
});
