/*
 * Invitation au ferry-boat à plusieurs (#535) : pas d'invitation sous un panneau ouvert, retour visible au toucher
 * (« Embarquement… », « Vous êtes à bord », raison d'un refus, « Réessayer » après un échec), attente au passeur.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    ATTENTE_DEPART, DUREE_ECHEC, DUREE_REFUS, PASSAGERS_MAX, attenteAuPasseur, bulleFerry, choixEmbarquement,
    embarquementEnCours, embarquementRefuse, embarquerCommun, issueEmbarquement, lireFerry, lireFerryCommun, vueFerry,
} from '../src/logique/ferry.js';

const plan = JSON.parse(readFileSync(new URL('../src/scenes/marseille/plan.json', import.meta.url)));
const ferry = lireFerry(plan);
const [nord, sud] = ferry.embarcaderes;
const T0 = 1_000_000;
const D = 0;
const pres = { x: nord.passeur.x + 2, z: nord.passeur.z };

/** Bateau lancé par Léa au quai nord à T0 (départ à T0 + ATTENTE_DEPART s). */
const bateau = (passagers = ['Léa']) => {
    let b = null;
    passagers.forEach((moi, i) => { b = embarquerCommun(b, { ferry, depuis: nord.id, moi, maintenant: T0 + i, destination: D }); });
    return lireFerryCommun(b, ferry, D);
};
const invitation = (fc, maintenant = T0 + 2000) => vueFerry(fc, { ferry, moi: 'Tom', maintenant, position: pres });

test('panneau ouvert : pas d’invitation dans la bulle (le dialogue modal rend le bouton inerte), elle revient à la fermeture', () => {
    const vue = invitation(bateau());
    assert.equal(vue.role, 'invite');
    assert.equal(bulleFerry(vue, { ferry, panneauOuvert: true, maintenant: T0 + 2000 }), null);
    const bulle = bulleFerry(vue, { ferry, panneauOuvert: false, maintenant: T0 + 2000 });
    assert.equal(bulle.bouton, 'Monter à bord');
    assert.equal(bulle.action, 'monter');
    assert.equal(bulle.actif, true);
});

test('panneau ouvert : les retours d’embarquement attendent aussi la fermeture ; à bord, la bulle du passager reste', () => {
    const t = T0 + 2000;
    assert.equal(bulleFerry(invitation(bateau()), { ferry, panneauOuvert: true, embarquement: embarquementEnCours(nord.id, t), maintenant: t }), null);
    const passager = vueFerry(bateau(['Léa', 'Tom']), { ferry, moi: 'Tom', maintenant: t });
    assert.equal(bulleFerry(passager, { ferry, panneauOuvert: true, maintenant: t }).role, 'passager');
});

test('au toucher : bouton désactivé, « Embarquement… » jusqu’à la réponse, même sans invitation (bateau lancé au passeur)', () => {
    const t = T0 + 2000;
    const e = embarquementEnCours(nord.id, t);
    const bulle = bulleFerry(invitation(bateau()), { ferry, embarquement: e, maintenant: t + 500 });
    assert.equal(bulle.bouton, 'Embarquement…');
    assert.equal(bulle.actif, false);
    assert.match(bulle.texte, /Léa part en ferry-boat/);
    const lance = bulleFerry(null, { ferry, embarquement: e, maintenant: t + 500 });
    assert.equal(lance.bouton, 'Embarquement…');
    assert.equal(lance.actif, false);
    // Pas de réponse au bout du délai : la bulle revient, le bouton redevient actif
    assert.equal(bulleFerry(invitation(bateau()), { ferry, embarquement: e, maintenant: e.jusqua }).actif, true);
});

test('réussite : la bulle dit « Vous êtes à bord · départ dans N s »', () => {
    assert.equal(issueEmbarquement('ecrit', { choix: 'deja', depuis: nord.id, maintenant: T0 }), null);
    const t = T0 + 3000;
    const vue = vueFerry(bateau(['Léa', 'Tom']), { ferry, moi: 'Tom', maintenant: t });
    const bulle = bulleFerry(vue, { ferry, embarquement: null, maintenant: t });
    assert.match(bulle.texte, new RegExp(`^Vous êtes à bord · départ dans ${ATTENTE_DEPART - 3} s vers ${sud.nom}`));
    assert.equal(bulle.action, null, 'seul le lanceur fait partir le bateau');
});

test('refus (déjà parti, complet) : la raison est affichée dans la bulle, sans bouton, puis s’efface', () => {
    const t = T0 + 9000;
    const parti = embarquementRefuse('parti', nord.id, t);
    const b1 = bulleFerry(null, { ferry, embarquement: parti, maintenant: t + 1000 });
    assert.match(b1.texte, /^Trop tard : le ferry-boat est déjà parti/);
    assert.equal(b1.bouton, null);
    assert.equal(bulleFerry(null, { ferry, embarquement: parti, maintenant: t + DUREE_REFUS }), null);
    // L'état a changé pendant l'écriture (RienAEcrire) : la raison est relue après coup
    const plein = Array.from({ length: PASSAGERS_MAX }, (_, i) => `J${i}`);
    const choix = choixEmbarquement(bateau(plein), { depuis: nord.id, moi: 'Tom', maintenant: T0 + 2000 });
    const complet = issueEmbarquement('rien', { choix, depuis: nord.id, maintenant: t });
    assert.match(bulleFerry(null, { ferry, embarquement: complet, maintenant: t }).texte, /^Pas de place : le ferry-boat est complet/);
    // Déjà à bord (un double toucher) : pas de refus, la bulle du passager suffit
    assert.equal(issueEmbarquement('rien', { choix: 'deja', depuis: nord.id, maintenant: t }), null);
});

test('échec d’écriture : affiché dans la bulle avec « Réessayer » (actif), qui renvoie l’embarquement', () => {
    const t = T0 + 2000;
    const e = issueEmbarquement('echec', { choix: 'rejoindre', depuis: nord.id, maintenant: t });
    assert.equal(e.depuis, nord.id, 'on réessaie depuis le même quai');
    const bulle = bulleFerry(invitation(bateau()), { ferry, embarquement: e, maintenant: t + 1000 });
    assert.match(bulle.texte, /non enregistré/);
    assert.equal(bulle.bouton, 'Réessayer');
    assert.equal(bulle.action, 'monter');
    assert.equal(bulle.actif, true);
    assert.equal(bulleFerry(null, { ferry, embarquement: e, maintenant: t + DUREE_ECHEC }), null, 'puis l’invitation revient seule');
});

test('panneau du passeur : l’attente du bateau de l’équipe à ce quai, mise à jour, ou « complet », « parti »', () => {
    const fc = bateau();
    assert.match(attenteAuPasseur(fc, { ferry, depuis: nord.id, moi: 'Tom', maintenant: T0 + 2000 }), /Léa attend à quai : départ dans 6 s/);
    assert.match(attenteAuPasseur(fc, { ferry, depuis: nord.id, moi: 'Tom', maintenant: T0 + 5000 }), /départ dans 3 s/);
    assert.match(attenteAuPasseur(fc, { ferry, depuis: sud.id, moi: 'Tom', maintenant: T0 + 2000 }), /Léa est parti avec le ferry-boat/);
    assert.equal(attenteAuPasseur(fc, { ferry, depuis: nord.id, moi: 'Léa', maintenant: T0 + 2000 }), null, 'déjà à bord');
    assert.equal(attenteAuPasseur(null, { ferry, depuis: nord.id, moi: 'Tom', maintenant: T0 }), null, 'pas de bateau en cours');
    const plein = bateau(Array.from({ length: PASSAGERS_MAX }, (_, i) => `J${i}`));
    assert.match(attenteAuPasseur(plein, { ferry, depuis: nord.id, moi: 'Tom', maintenant: T0 + 2000 }), /complet/);
});
