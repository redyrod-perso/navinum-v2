/*
 * Sons courts, synthétisés dans le navigateur (Web Audio) : aucun fichier ni ressource en ligne. Coupés par défaut,
 * un bouton les active.
 */
const NOTES = {
    capture: [[523, 0.08], [659, 0.08], [784, 0.14]],
    vie: [[330, 0.12], [247, 0.12], [196, 0.25]],
    objet: [[880, 0.06], [1175, 0.1]],
    piege: [[220, 0.12], [185, 0.16]],
    gagne: [[523, 0.1], [659, 0.1], [784, 0.1], [1047, 0.3]],
    perdu: [[294, 0.18], [262, 0.18], [196, 0.4]],
};

export class Sons {
    constructor() {
        this.actif = false;
        this.contexte = null;
    }

    basculer() {
        this.actif = !this.actif;
        if (this.actif && !this.contexte && typeof AudioContext === 'function') this.contexte = new AudioContext();
        this.contexte?.resume?.();
        return this.actif;
    }

    jouer(nom) {
        if (!this.actif || !this.contexte || !NOTES[nom]) return;
        let t = this.contexte.currentTime;
        for (const [frequence, duree] of NOTES[nom]) {
            const oscillateur = this.contexte.createOscillator();
            const volume = this.contexte.createGain();
            oscillateur.type = 'triangle';
            oscillateur.frequency.value = frequence;
            volume.gain.setValueAtTime(0.12, t);
            volume.gain.exponentialRampToValueAtTime(0.001, t + duree);
            oscillateur.connect(volume).connect(this.contexte.destination);
            oscillateur.start(t);
            oscillateur.stop(t + duree);
            t += duree * 0.9;
        }
    }
}
