/**
 * Énigmes (#262, #370) : panneau d'une énigme, validation par le serveur, indices progressifs et répartis. La logique
 * est dans `src/enigmes/`.
 */
import { annoncer, el } from '../affichage/dom.js';
import { listeEnigmesObjet, listeEquipe, listeMiens, vueEnigme } from '../enigmes/affichage.js';
import { indicesEquipe, indicesPour, mesIndices } from '../enigmes/indices.js';
import { debriefing, nouveautes, progression } from '../enigmes/mission.js';
import { encoderReponse, messageVerification } from '../enigmes/reponses.js';
import { api, epreuve, erreurs, etat, seul, titreObjet } from '../etat.js';
import { surPortee } from '../jeu/salle.js';
import { acces, dansLaPhrase } from '../monde/salles.js';
import { journal, redessiner } from './commun.js';
import { repereAttenteConjointe, repereNouveautes, repereVerdict } from '../reseau/reperes.js';

/** L'état de la partie a changé : annonces (énigme résolue, énigme ouverte), progression, panneaux ouverts. */
export function majEnigmes(e, avant) {
    if (!etat.enigmes.length || !e.epreuve) return;
    const { resolues, ouvertes } = nouveautes(avant?.epreuve, e.epreuve, etat.enigmes);
    repereNouveautes(api, { resolues, ouvertes, moi: e.moi });
    // Énigme à deux résolue : plus personne n'attend (#322)
    if (etat.attenteConjointe && resolues.some(({ enigme }) => enigme.rang === etat.attenteConjointe.rang)) {
        etat.attenteConjointe = null;
        if (etat.aPortee && !etat.aPortee.vers && etat.vues) surPortee(etat.aPortee);
    }
    // Une seule annonce pour tout ce qui vient de changer (sinon la dernière masquerait les autres)
    const phrases = resolues.filter(({ joueur }) => joueur && joueur !== e.moi)
        .map(({ enigme, joueur }) => `${joueur} a résolu « ${enigme.titre} » !`);
    for (const enigme of ouvertes) {
        phrases.push(`Nouvelle énigme accessible : « ${enigme.titre} » (${titreObjet(enigme.objet)}).`);
    }
    // Salles qui viennent de s'ouvrir (#263)
    for (const salle of etat.salles) {
        if (salle.requiert.length && avant?.epreuve && !acces(salle, etat.enigmes, avant.epreuve).ouverte && acces(salle, etat.enigmes, e.epreuve).ouverte) {
            phrases.push(`La porte vers ${dansLaPhrase(salle.titre)} est maintenant ouverte !`);
        }
    }
    if (phrases.length) journal(phrases.join(' '));
    majProgressionEnigmes();
    if (etat.panneau) rendrePanneau();
    if (etat.vues?.indices?.open) rendreIndices();
}

export function majProgressionEnigmes() {
    const zone = etat.vues?.enigmesHud;
    const ep = epreuve();
    if (!zone || !ep || !etat.enigmes.length) return;
    if (zone.hidden) {
        zone.hidden = false;
        etat.vues.boutonIndices.hidden = false;
        etat.vues.touches.textContent += ' · I : indices';
    }
    const { resolues, total } = progression(etat.enigmes, ep);
    zone.textContent = `Énigmes : ${resolues} / ${total}`;
    const bouton = etat.vues.boutonIndices;
    if (bouton) bouton.textContent = `Indices (${mesIndices(etat.part, etat.enigmes).length + indicesEquipe(etat.partie.etat(), etat.enigmes).length})`;
}

/** Panneau de l'objet examiné : sa fiche et ses énigmes, ou l'énigme ouverte. */
export function rendrePanneau() {
    const { panneau } = etat.vues;
    const fiche = etat.panneau;
    if (!fiche) return;
    const ep = epreuve();
    const enigme = etat.ouverte;
    if (enigme) {
        redessiner(panneau, ...vueEnigme({
            enigme,
            enigmes: etat.enigmes,
            epreuve: ep ?? null,
            saisie: etat.saisies.get(enigme.rang),
            maj: (valeur, redessinerAussi = true) => {
                etat.saisies.set(enigme.rang, valeur);
                if (redessinerAussi) rendrePanneau();
            },
            message: etat.messages.get(enigme.rang) ?? null,
            indices: indicesPour(enigme, etat.part, etat.partie?.etat(), etat.enigmes),
            actions: {
                valider: () => validerEnigme(enigme),
                indice: () => demanderIndice(enigme),
                partager: seul() ? null : partagerIndice, // seul : personne avec qui partager
                retour: () => ouvrirEnigme(null),
            },
        }));
        return;
    }
    redessiner(panneau,
        el('h2', { id: 'ao-panneau-titre' }, fiche.titre),
        fiche.image ? el('img', { class: 'ao-panneau__image', src: fiche.image, alt: fiche.legende || fiche.titre }) : null,
        el('p', {}, fiche.texte),
        fiche.legende ? el('p', { class: 'nv-doux ao-panneau__legende' }, fiche.legende) : null,
        ep ? listeEnigmesObjet(etat.enigmes, fiche.id, ep, ouvrirEnigme) : null,
        el('form', { method: 'dialog' }, el('button', { class: 'nv-bouton nv-bouton--principal', 'data-cle': 'fermer' }, 'Fermer')),
    );
}

/** Ouvre une énigme dans le panneau (null : retour à la fiche de l'objet), focus sur son titre. */
function ouvrirEnigme(enigme) {
    etat.ouverte = enigme;
    rendrePanneau();
    const cible = enigme
        ? etat.vues.panneau.querySelector('input, button[aria-pressed], select, button')
        : etat.vues.panneau.querySelector(`[data-cle="enigme-${etat.dernierOuverte}"]`) ?? etat.vues.panneau.querySelector('button');
    if (enigme) etat.dernierOuverte = enigme.rang;
    cible?.focus();
}

async function validerEnigme(enigme) {
    const r = encoderReponse(enigme, etat.saisies.get(enigme.rang));
    if (r.erreur) {
        etat.messages.set(enigme.rang, { ton: 'erreur', texte: r.erreur });
        rendrePanneau();
        annoncer(r.erreur);
        return;
    }
    try {
        const resultat = await etat.partie.verifier(r.reponse, { element: enigme.rang });
        const message = messageVerification(resultat, { seul: seul() });
        repereVerdict(api, { enigme: enigme.rang, ton: message.ton });
        etat.messages.set(enigme.rang, message);
        annoncer(message.texte);
        if (message.ton === 'succes') {
            const d = debriefing(enigme, epreuve());
            if (d?.explication) annoncer(`Énigme résolue ! ${d.explication}`);
        }
    } catch (err) {
        repereVerdict(api, { enigme: enigme.rang, code: err?.code ?? 'ERREUR' });
        const texte = erreurs.est(err, 'VERROUILLE') ? 'Cette énigme est encore fermée.' : erreurs.decrire(err).message;
        etat.messages.set(enigme.rang, { ton: 'erreur', texte });
        annoncer(texte);
    }
    rendrePanneau();
}

async function demanderIndice(enigme) {
    try {
        const indice = await etat.partie.indice(enigme.rang);
        const texte = indice?.texte ? `Indice ${indice.rang} : ${indice.texte}` : 'Indice reçu.';
        etat.messages.set(enigme.rang, { ton: 'indice', texte: indice?.reste === 0 ? `${texte} (c’était le dernier)` : texte });
        annoncer(texte);
    } catch (err) {
        const texte = erreurs.est(err, 'CONFLIT') ? 'Plus d’indice pour cette énigme : comptez sur l’équipe !' : erreurs.decrire(err).message;
        etat.messages.set(enigme.rang, { ton: 'erreur', texte });
        annoncer(texte);
    }
    rendrePanneau();
    majProgressionEnigmes();
}

async function partagerIndice(indice) {
    try {
        await etat.partie.partager(indice.element);
        annoncer('Indice partagé avec l’équipe.');
    } catch (err) {
        annoncer(erreurs.decrire(err).message);
    }
    if (etat.panneau) rendrePanneau();
    if (etat.vues?.indices?.open) rendreIndices();
    majProgressionEnigmes();
}

/** Un joueur a validé une énigme « à deux » : on prévient l'équipe qu'il attend un second joueur, et combien de temps. */
export function surAttente(a) {
    if (a.moi || a.prets >= a.requis) return;
    const enigme = etat.enigmes.find((e) => e.rang === a.index);
    if (!enigme) return;
    repereAttenteConjointe(api, { enigme: enigme.rang, prets: a.prets, requis: a.requis });
    const secondes = a.expire ? Math.max(1, Math.ceil(api.horloge.restant(a.expire) / 1000)) : null;
    journal(`${a.joueur ?? 'Un coéquipier'} a validé « ${enigme.titre} » : il faut un second joueur${secondes ? ` dans les ${secondes} s` : ''} !`);
    // Appel (#322) : si l'on est devant l'objet de l'énigme, « Examiner » se signale (sinon, dès qu'on y arrive)
    etat.attenteConjointe = { objet: enigme.objet, rang: enigme.rang, expire: a.expire ?? null };
    if (etat.aPortee && !etat.aPortee.vers && etat.vues) surPortee(etat.aPortee);
}

/** Mes indices répartis ont changé (démarrage, redistribution après un départ). */
export function surPart(part) {
    etat.part = part;
    majProgressionEnigmes();
    if (etat.panneau) rendrePanneau();
    if (etat.vues?.indices?.open) rendreIndices();
}

/** Panneau « Indices » : les miens (à partager) et ceux de l'équipe, toutes énigmes confondues. */
function rendreIndices() {
    const { indices } = etat.vues;
    const miens = mesIndices(etat.part, etat.enigmes, etat.partie.etat().partages);
    const equipe = indicesEquipe(etat.partie.etat(), etat.enigmes);
    redessiner(indices,
        el('h2', { id: 'ao-indices-titre' }, 'Indices'),
        el('h3', {}, 'Vos indices'),
        miens.length
            ? listeMiens(miens.map((i) => ({ ...i, texte: i.enigme ? `${i.enigme.titre} : ${i.texte}` : i.texte })), seul() ? null : partagerIndice)
            : el('p', { class: 'nv-doux' }, 'Vous n’avez pas d’indice en propre : vos coéquipiers en ont peut-être.'),
        el('h3', {}, 'Indices de l’équipe'),
        equipe.length ? listeEquipe(equipe) : el('p', { class: 'nv-doux' }, 'Aucun indice partagé pour l’instant.'),
        el('form', { method: 'dialog' }, el('button', { class: 'nv-bouton nv-bouton--principal', 'data-cle': 'fermer-indices' }, 'Fermer')));
}

export function ouvrirIndices() {
    const { indices } = etat.vues;
    if (!epreuve() || etat.finie || etat.panneau || indices.open) return;
    etat.scene?.figer(true);
    rendreIndices();
    indices.showModal();
    indices.querySelector('button')?.focus();
}
