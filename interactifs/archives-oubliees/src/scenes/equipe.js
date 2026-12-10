/*
 * Les coéquipiers dans la scène Phaser (#370) : autres joueurs (personnage, manteau, étiquette, interpolation), qui
 * parle (#293), signaux prédéfinis posés dans la salle. Ce sont des méthodes de `SalleScene` (`src/scenes/salle.js`),
 * rangées ici pour que la scène reste lisible et ajoutées à sa classe par `Object.assign(SalleScene.prototype, …)` :
 * `this` est la scène.
 */
import { animationDe, IMAGE } from '../monde/animation.js';
import { PROFONDEUR_SOL, profondeurPoint } from '../monde/profondeur.js';
import { versEcran } from '../monde/projection.js';
import { TEINTES } from '../reseau/equipe.js';
import { creerSuivi } from '../reseau/interpolation.js';
import { libelleJoueur, libelleMoi } from '../reseau/voix.js';

/** Origine des sprites du personnage : ses pieds (src/monde/animation.js) ; hauteur de l'étiquette au-dessus. */
export const ORIGINE_Y = IMAGE.pieds / IMAGE.hauteur;
export const HAUT_ETIQUETTE = 48;

export const methodesEquipe = {
    creerEtiquette(texte, moi = false) {
        // Libellé du joueur (jamais un nom réel) ; texte Phaser : aucun HTML interprété
        return this.add.text(0, 0, texte, {
            fontFamily: 'system-ui, sans-serif', fontSize: '11px', color: moi ? '#fff6c8' : '#ffffff',
            stroke: '#1b1b24', strokeThickness: 3, resolution: 2,
        }).setOrigin(0.5, 1).setDepth(Number.MAX_SAFE_INTEGER - 1);
    },

    /**
     * Met à jour les autres joueurs : [{ nom, avatar, present }]. Un joueur déconnecté est estompé (il peut revenir) ;
     * un joueur absent de la liste est retiré.
     */
    majEquipe(liste) {
        if (!this.monde) return;
        const noms = new Set(liste.map((j) => j.nom));
        for (const [nom, a] of this.autres) {
            if (!noms.has(nom)) {
                a.sprite.destroy();
                a.vetement?.destroy();
                a.etiquette.destroy();
                this.autres.delete(nom);
                this.effacerSignaux(this.fileSignaux.retirerJoueur(nom));
            }
        }
        for (const j of liste) {
            let a = this.autres.get(j.nom);
            if (!a) {
                const sprite = this.add.sprite(0, 0, 'personnage', 0).setOrigin(0.5, ORIGINE_Y).setVisible(false);
                a = { sprite, etiquette: this.creerEtiquette(j.nom).setVisible(false), suivi: creerSuivi({ delai: this.options.delaiInterpolation }), orient: 'so' };
                this.autres.set(j.nom, a);
            }
            if (a.avatar !== (j.avatar ?? 0)) { // manteau à la couleur de son rang (#276), refait si le rang change
                a.avatar = j.avatar ?? 0;
                a.vetement?.destroy();
                a.vetement = this.creerVetement(a.avatar);
            }
            a.present = j.present;
            a.sprite.setAlpha(j.present ? 1 : 0.4);
            a.etiquette.setText(libelleJoueur(j.nom, { present: j.present, parle: this.parole.qui === j.nom })).setAlpha(j.present ? 1 : 0.6);
        }
    },

    /**
     * Messages vocaux (#293) : indique au-dessus des personnages qui parle (`qui` : coéquipier qu'on entend, ou null) et
     * si le joueur de cette page enregistre (`moi`).
     */
    majParole(qui, moi) {
        this.parole = { qui: qui ?? null, moi: Boolean(moi) };
        if (!this.monde) return;
        for (const [nom, a] of this.autres) a.etiquette.setText(libelleJoueur(nom, { present: a.present !== false, parle: this.parole.qui === nom }));
        if (this.etiquette && this.options.libelle) this.etiquette.setText(libelleMoi(this.options.libelle, { enregistre: this.parole.moi }));
    },

    /** Position reçue d'un autre joueur (déjà lue et bornée par src/reseau/positions.js). */
    positionDistante(nom, position) {
        this.autres.get(nom)?.suivi.recevoir(position, performance.now());
    },

    /** Affiche un signal (déjà lu par src/reseau/signaux.js) au point qu'il désigne, pendant quelques secondes. */
    afficherSignal(joueur, signal, avatar = 0) {
        if (!this.monde) return;
        const { cle, remplace, retires } = this.fileSignaux.ajouter(joueur, signal, performance.now());
        this.effacerSignaux([remplace, ...retires].filter(Boolean));
        const e = versEcran(signal.x, signal.y);
        const teinte = TEINTES[avatar] ?? 0xffffff;
        const sol = this.add.graphics().setDepth(PROFONDEUR_SOL + 2);
        sol.lineStyle(3, teinte, 1).strokeEllipse(e.x, e.y, 40, 20);
        const bulle = this.add.text(e.x, e.y - 58, `${signal.icone} ${signal.libelle}\n${joueur}`, {
            fontFamily: 'system-ui, sans-serif', fontSize: '12px', align: 'center', color: '#1b1b24',
            backgroundColor: '#fffbea', padding: { x: 6, y: 3 }, resolution: 2,
        }).setOrigin(0.5, 1).setDepth(Number.MAX_SAFE_INTEGER - 2);
        if (!this.options.reduit) this.tweens.add({ targets: sol, alpha: 0.3, duration: 500, yoyo: true, repeat: -1 });
        this.dessinsSignaux.set(cle, [sol, bulle]);
    },

    effacerSignaux(cles) {
        for (const cle of cles) {
            for (const o of this.dessinsSignaux.get(cle) || []) {
                this.tweens.killTweensOf(o);
                o.destroy();
            }
            this.dessinsSignaux.delete(cle);
        }
    },

    dessinerAutres() {
        const t = performance.now();
        for (const a of this.autres.values()) {
            const p = a.suivi.position(t);
            if (!p) continue;
            const e = versEcran(p.x, p.y);
            a.sprite.setVisible(true).setPosition(e.x, e.y).setDepth(profondeurPoint(p.x, p.y));
            a.etiquette.setVisible(true).setPosition(e.x, e.y - HAUT_ETIQUETTE);
            a.sprite.play(animationDe({ bouge: p.bouge && a.present, orient: p.orient, victoire: this.victoire }), true);
            this.habiller(a.sprite, a.vetement);
        }
        this.effacerSignaux(this.fileSignaux.expirer(t));
    },
};
