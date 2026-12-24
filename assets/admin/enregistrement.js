/*
 * Barre « Enregistrer » de l'admin (#621) : toujours visible en bas des formulaires `data-enregistrer`
 * (templates/admin/_barre.html.twig), elle dit combien de champs sont modifiés et pas encore enregistrés, permet de les
 * annuler, et la page prévient avant d'être quittée. Ctrl+S enregistre. Rien n'est enregistré sans un geste de l'utilisateur ni
 * sans le contrôle du serveur : ce module ne fait qu'observer.
 *
 * `data-enregistrer` : "refuse" si le serveur vient de refuser la saisie (rien n'est enregistré, même sans nouvelle
 * modification) ; "annonce" si la page compte elle-même ses modifications (évènement `modifications`,
 * configuration.js) et prévient elle-même avant de quitter.
 */

/** État comparable d'un formulaire : nom de champ => valeurs. Un fichier compte par son nom et sa taille. */
export function etatDe(paires) {
    const etat = new Map();
    for (const [nom, valeur] of paires) {
        const texte = 'string' === typeof valeur ? valeur : (valeur?.size ? `${valeur.name} (${valeur.size})` : '');
        etat.set(nom, [...(etat.get(nom) ?? []), texte]);
    }
    return etat;
}

/** Nombre de champs différents entre deux états (ajoutés et retirés compris). */
export function differences(avant, apres) {
    let nombre = 0;
    for (const nom of new Set([...avant.keys(), ...apres.keys()])) {
        const [a, b] = [avant.get(nom) ?? [], apres.get(nom) ?? []];
        if (a.length !== b.length || a.some((v, i) => v !== b[i])) nombre += 1;
    }
    return nombre;
}

/** Phrase de la barre. */
export function phrase(nombre, refuse = false) {
    if (refuse) return 'Pas enregistré : corrigez les champs signalés';
    if (0 === nombre) return '';
    return 1 === nombre ? '1 modification pas encore enregistrée' : `${nombre} modifications pas encore enregistrées`;
}

export function surveiller(form) {
    const barre = form.querySelector('[data-barre]');
    if (!barre) return;
    const mode = form.dataset.enregistrer.split(' ');
    const refuse = mode.includes('refuse');
    const annonce = mode.includes('annonce');
    const etat = barre.querySelector('[data-barre-etat]');
    const annuler = barre.querySelector('[data-barre-annuler]');
    const texteAnnuler = annuler.textContent;
    let nombre = 0;
    let envoi = false;
    const montrer = () => {
        const modifie = refuse || nombre > 0;
        const texte = phrase(nombre, refuse);
        if (etat.textContent !== texte) etat.textContent = texte;
        barre.classList.toggle('adm-barre--modifiee', modifie);
        annuler.textContent = modifie ? 'Annuler les modifications' : texteAnnuler;
    };

    if (annonce) {
        form.addEventListener('modifications', (e) => { nombre = e.detail.nombre; montrer(); });
    } else {
        // État de départ lu au premier geste : certains champs (json-editor, sélecteurs) se remplissent après le chargement
        let depart = null;
        const lire = () => etatDe([...new FormData(form)].filter(([nom]) => !nom.startsWith('root['))); // champs de json-editor : comptés par leur JSON
        const figer = () => { depart ??= lire(); };
        for (const geste of ['pointerdown', 'keydown', 'beforeinput']) document.addEventListener(geste, figer, { capture: true });
        const compter = () => setTimeout(() => {
            if (null === depart) return;
            nombre = differences(depart, lire());
            montrer();
        }, 60); // json-editor écrit son JSON juste après le geste
        for (const geste of ['input', 'change', 'click']) document.addEventListener(geste, compter);
        window.addEventListener('beforeunload', (e) => {
            if (envoi || !(refuse || nombre > 0)) return;
            e.preventDefault();
            e.returnValue = '';
        });
        // Sur le document : après les contrôles de la page, qui peuvent retenir l'envoi
        document.addEventListener('submit', (e) => { if (e.target === form) envoi = !e.defaultPrevented; });
    }

    // Annuler : recharger rend exactement ce qui est enregistré (images, listes et aperçus compris), sans quitter la page
    annuler.addEventListener('click', (e) => {
        if (!refuse && 0 === nombre) return; // rien de modifié : le lien mène à la liste, comme avant
        e.preventDefault();
        if (!window.confirm('Annuler toutes les modifications non enregistrées de cette page ?')) return;
        envoi = true;
        form.dispatchEvent(new CustomEvent('abandon'));
        window.location.replace(window.location.href);
    });
    document.addEventListener('keydown', (e) => {
        if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || 's' !== e.key.toLowerCase()) return;
        if (document.querySelector('dialog[open], .modal.show')) return;
        e.preventDefault();
        form.requestSubmit(barre.querySelector('[data-barre-valider]'));
    });
    montrer();
}
