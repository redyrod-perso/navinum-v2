/**
 * Badges simulés (#619), pour développer sans matériel : trois boutons en bas à gauche de la page. Montrés seulement dans
 * « Aperçu » de l'admin ({@link LaunchContext} `apercu`, dit par le serveur), et tant qu'un jeu écoute les badges.
 * Styles : composant `nv-simulateur` du thème.
 * @private
 */
export class Simulateur {
    /**
     * @param {Document} doc
     * @param {function(string): void} passer - Reçoit le numéro inventé du badge passé
     */
    constructor(doc, passer) {
        let nouveaux = 0;
        const creer = (balise, parent, texte = '') => {
            const el = doc.createElement(balise);
            el.textContent = texte;
            parent?.append(el);
            return el;
        };
        this.panneau = creer('details', null);
        this.panneau.className = 'nv nv-simulateur';
        creer('summary', this.panneau, 'Simuler un badge');
        const boutons = creer('div', this.panneau);
        boutons.className = 'nv-simulateur__boutons';
        const bouton = (texte, numero) => {
            const b = creer('button', boutons, texte);
            b.type = 'button';
            b.className = 'nv-bouton';
            b.addEventListener('click', () => passer(numero()));
        };
        bouton('Badge A', () => 'simule-a');
        bouton('Badge B', () => 'simule-b');
        bouton('Nouveau badge', () => { nouveaux += 1; return `simule-${nouveaux}`; });
        doc.body.append(this.panneau);
    }

    retirer() {
        this.panneau.remove();
    }
}

export default Simulateur;
