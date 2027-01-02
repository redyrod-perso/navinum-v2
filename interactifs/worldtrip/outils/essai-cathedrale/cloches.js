/*
 * Le quart sonne (#883) : deux coups de cloche fabriqués par le navigateur (sommes de sons purs, aucune ressource). Le son n'est permis
 * qu'après un premier geste du joueur : avant, rien ne sonne, et rien n'est gardé pour plus tard.
 */
let contexte = null;
const reveiller = () => {
    contexte ??= new AudioContext();
    contexte.resume().catch(() => {});
};
for (const type of ['pointerup', 'keydown']) window.addEventListener(type, reveiller);

/** Partiels d'une cloche (rapport à la note, force, durée en s) : bourdon, fondamentale, tierce mineure, quinte, octave… */
const PARTIELS = [[0.5, 0.5, 7], [1, 0.8, 5], [1.19, 0.5, 3.5], [1.5, 0.25, 2.5], [2, 0.5, 2.2], [2.74, 0.2, 1.2], [4.1, 0.1, 0.6]];

function coup(note, quand, volume) {
    for (const [rapport, force, duree] of PARTIELS) {
        const o = contexte.createOscillator();
        const g = contexte.createGain();
        o.frequency.value = note * rapport;
        g.gain.setValueAtTime(0, quand);
        g.gain.linearRampToValueAtTime(force * volume, quand + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, quand + duree);
        o.connect(g).connect(contexte.destination);
        o.start(quand);
        o.stop(quand + duree);
    }
}

export function sonnerLeQuart() {
    if (contexte?.state !== 'running') return;
    coup(262, contexte.currentTime + 0.3, 0.09);
    coup(208, contexte.currentTime + 1.7, 0.09);
}
