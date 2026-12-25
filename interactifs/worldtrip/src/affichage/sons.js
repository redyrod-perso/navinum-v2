/*
 * Sons du jeu : fichiers du build, lus par un élément <audio> (jamais de `fetch`). Un navigateur qui refuse la lecture, ou
 * un appareil sans son, ne change rien au jeu.
 */
const FICHIERS = { elan: new URL('../sons/elan.mp3', import.meta.url).href };
const VOLUME = 0.5;
/** Fondu (ms) d'un son coupé avant sa fin : pas de claquement. */
const FONDU = 200;

export function creerSons({ actif = () => true, creer = (url) => new Audio(url) } = {}) {
    const lecteurs = new Map();
    const fondus = new Map();
    return {
        jouer(nom) {
            if (!actif()) return;
            clearInterval(fondus.get(nom));
            if (!lecteurs.has(nom)) lecteurs.set(nom, creer(FICHIERS[nom]));
            const son = lecteurs.get(nom);
            son.volume = VOLUME;
            son.currentTime = 0;
            son.play()?.catch?.(() => {});
        },
        couper(nom) {
            const son = lecteurs.get(nom);
            if (!son || son.paused) return;
            clearInterval(fondus.get(nom));
            fondus.set(nom, setInterval(() => {
                son.volume = Math.max(0, son.volume - VOLUME / 5);
                if (son.volume > 0.01) return;
                clearInterval(fondus.get(nom));
                son.pause();
            }, FONDU / 5));
        },
    };
}
