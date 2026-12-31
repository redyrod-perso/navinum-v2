/*
 * Sons faits en code (aucun fichier), coupés au départ : le contexte audio n'est créé qu'au premier appui sur « Son ».
 * Un jeu se joue toujours sans eux.
 */
export function creerSons() {
    let contexte = null;
    let actif = false;
    const pret = () => actif && contexte !== null;

    const sons = {
        get actif() { return actif; },
        activer(valeur) {
            actif = valeur;
            if (!valeur) return;
            try {
                contexte ??= new (window.AudioContext ?? window.webkitAudioContext)();
                contexte.resume();
            } catch { contexte = null; }
            sons.suite([523, 659, 784], { pas: 0.07 });
        },
        /** Une note : fréquence, puis durée, timbre, volume, retard (secondes) et glissement (Hz). */
        note(frequence, { duree = 0.09, onde = 'square', volume = 0.05, retard = 0, glisse = 0 } = {}) {
            if (!pret()) return;
            const oscillateur = contexte.createOscillator();
            const gain = contexte.createGain();
            const debut = contexte.currentTime + retard;
            oscillateur.type = onde;
            oscillateur.frequency.setValueAtTime(frequence, debut);
            if (glisse) oscillateur.frequency.exponentialRampToValueAtTime(Math.max(30, frequence + glisse), debut + duree);
            gain.gain.setValueAtTime(volume, debut);
            gain.gain.exponentialRampToValueAtTime(0.0001, debut + duree);
            oscillateur.connect(gain).connect(contexte.destination);
            oscillateur.start(debut);
            oscillateur.stop(debut + duree);
        },
        /** Un souffle : choc, applaudissement. */
        bruit({ duree = 0.2, volume = 0.06, frequence = 1200, retard = 0 } = {}) {
            if (!pret()) return;
            const tampon = contexte.createBuffer(1, Math.ceil(contexte.sampleRate * duree), contexte.sampleRate);
            const donnees = tampon.getChannelData(0);
            for (let i = 0; i < donnees.length; i++) donnees[i] = (Math.random() * 2 - 1) * (1 - i / donnees.length);
            const source = contexte.createBufferSource();
            const filtre = contexte.createBiquadFilter();
            const gain = contexte.createGain();
            source.buffer = tampon;
            filtre.type = 'bandpass';
            filtre.frequency.value = frequence;
            gain.gain.value = volume;
            source.connect(filtre).connect(gain).connect(contexte.destination);
            source.start(contexte.currentTime + retard);
        },
        /** Des notes à la suite ; 0 : un silence. */
        suite(notes, { pas = 0.09, onde = 'square', volume = 0.05 } = {}) {
            notes.forEach((f, i) => { if (f) sons.note(f, { duree: pas * 1.6, onde, volume, retard: i * pas }); });
        },
        arreter() {
            actif = false;
            contexte?.close().catch(() => {});
            contexte = null;
        },
    };
    return sons;
}
