// Rendez-vous programmés (#501) : en quels mots, dans combien de temps, lequel est annoncé, et l'horloge sur la scène.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cadrer, placerCamera, projeter } from '../../assets/portail/chemin/camera.js';
import { tracerCarrefour } from '../../assets/portail/chemin/carrefour.js';
import { HORLOGE, anglesDesAiguilles, placerHorloge, placerPartie } from '../../assets/portail/chemin/partie.js';
import { ECART_TEXTE } from '../../assets/portail/chemin/etiquette.js';
import { tracerChemin } from '../../assets/portail/chemin/trace.js';
import { detailPartie, quiAttend, rendezVousDe, sansHote, texteParties } from '../../assets/portail/parties.js';
import { aiguilles, annonce, compteARebours, prochain, quand } from '../../assets/portail/rendez_vous.js';

const le = (date) => Date.parse(date);
const lisible = (texte) => texte.replaceAll('\u00a0', ' ');
const MIDI = le('2026-12-24T12:00:00+01:00'); // un jeudi

test('quand : aujourd\'hui, demain, un jour de la semaine, puis une date', () => {
    const dit = (heure, maintenant = MIDI) => lisible(quand(heure, maintenant));
    assert.equal(dit('2026-12-24T15:00:00+01:00'), 'À 15 h');
    assert.equal(dit('2026-12-24T15:05:00+01:00'), 'À 15 h 05');
    assert.equal(dit('2026-12-25T09:30:00+01:00'), 'Demain à 9 h 30');
    assert.equal(dit('2026-12-26T15:00:00+01:00'), 'Samedi à 15 h');
    assert.equal(dit('2026-12-30T15:00:00+01:00'), 'Mercredi à 15 h');
    assert.equal(dit('2026-12-31T15:00:00+01:00'), 'Le 31 décembre à 15 h', 'dans sept jours : « jeudi » serait ambigu');
    assert.equal(dit('2027-01-01T15:00:00+01:00'), 'Le 1er janvier à 15 h');
    assert.equal(dit('2026-12-24T12:00:00+01:00', MIDI + 60000), 'À 12 h', 'juste passé');
});

test('quand : à l\'heure du musée, quels que soient le fuseau de la date, l\'heure d\'été et minuit', () => {
    assert.equal(lisible(quand('2026-12-24T14:00:00Z', MIDI)), 'À 15 h');
    assert.equal(lisible(quand('2026-07-01T13:00:00Z', le('2026-07-01T08:00:00Z'))), 'À 15 h');
    const soir = le('2026-12-24T23:59:00+01:00');
    assert.equal(lisible(quand('2026-12-25T00:30:00+01:00', soir)), 'Demain à 0 h 30');
    assert.equal(lisible(quand('2026-12-25T00:30:00+01:00', soir + 60000)), 'À 0 h 30', 'le texte change à minuit');
    // Nuits de 23 et de 25 heures
    assert.equal(lisible(quand('2026-03-29T15:00:00+02:00', le('2026-03-28T23:30:00+01:00'))), 'Demain à 15 h');
    assert.equal(lisible(quand('2026-10-26T15:00:00+01:00', le('2026-10-25T00:10:00+02:00'))), 'Demain à 15 h');
    assert.deepEqual(aiguilles('2026-12-24T14:20:00Z'), { heures: 15, minutes: 20 });
});

test('compte à rebours : à la minute, puis à la seconde la dernière heure ; à la minute en mouvement réduit', () => {
    const heure = '2026-12-24T15:00:00+01:00';
    const avant = (secondes, precis) => lisible(compteARebours(heure, le(heure) - secondes * 1000, precis));
    assert.deepEqual([86400, 86399, 10800, 11100, 3601].map((s) => avant(s)), ['', 'dans 24 h', 'dans 3 h', 'dans 3 h 05', 'dans 1 h 01']);
    assert.deepEqual([3600, 3599.5, 3599, 754, 60, 59, 1, 0.2].map((s) => avant(s)), ['dans 1 h', 'dans 1 h', 'dans 59 min 59 s', 'dans 12 min 34 s', 'dans 1 min 00 s', 'dans 59 s', 'dans 1 s', 'dans 1 s']);
    assert.deepEqual([3600, 3599, 754, 61, 60, 5].map((s) => avant(s, false)), ['dans 1 h', 'dans 1 h', 'dans 13 min', 'dans 2 min', 'dans moins d\'une minute', 'dans moins d\'une minute']);
    assert.deepEqual([avant(0), avant(-5), compteARebours('illisible', MIDI)], ['', '', ''], 'heure passée ou illisible');
});

test('prochain : le plus proche, pas encore passé, et dont la partie attend encore quelqu\'un', () => {
    const rdv = (heure, etape = 'e1') => ({ etape, titre: heure, heure: `2026-12-${heure}:00:00+01:00`, ouverture: `2026-12-${heure.replace(/\d+$/, (h) => String(h - 1).padStart(2, '0'))}:50:00+01:00` });
    const [quinze, demain] = [rdv('24T15'), rdv('25T15')];
    const liste = [quinze, demain];
    const a = (heure) => le(`2026-12-24T${heure}+01:00`);
    assert.equal(prochain([], null, MIDI), undefined);
    assert.equal(prochain(liste, {}, a('14:49:59')), quinze, 'pas encore ouverte');
    assert.equal(prochain(liste, {}, a('14:51:00')), quinze, 'la tâche planifiée peut avoir un peu de retard');
    assert.equal(prochain(liste, { e1: 1 }, a('14:55:00')), quinze, 'ouverte, elle attend');
    assert.equal(prochain(liste, { e2: 1 }, a('14:55:00')), demain, 'complète, ou déjà lancée');
    assert.equal(prochain(liste, null, a('14:55:00')), quinze, 'parties pas encore lues');
    assert.equal(prochain(liste, { e1: 1 }, a('15:00:00')), demain, 'heure passée');
});

test('partie d\'un rendez-vous, en mots : son annonce, puis son hôte dès qu\'il est arrivé', () => {
    const partie = { titre: 'Autour du monde', jeu: 'Jeu', hote: { pseudo: 'un visiteur' }, joueurs: 0, max: 4, depuis: '2026-12-24T14:50:00+01:00', rendezVous: { titre: 'Tous ensemble', heure: '2026-12-24T15:00:00+01:00' } };
    const arrivee = { ...partie, hote: { pseudo: 'Tom' }, joueurs: 1 };
    assert.deepEqual([sansHote(partie), sansHote(arrivee), sansHote({ ...partie, rendezVous: null })], [true, false, false]);
    assert.equal(lisible(annonce(partie.rendezVous, MIDI)), 'À 15 h, Tous ensemble');
    assert.equal(lisible(quiAttend(partie, MIDI)), 'À 15 h, Tous ensemble');
    assert.equal(quiAttend(arrivee, MIDI), 'Tom attend un 2e joueur');
    assert.equal(detailPartie(partie, MIDI), 'Autour du monde · 0 joueur sur 4');
    assert.equal(lisible(detailPartie(arrivee, MIDI)), 'Autour du monde · 1 joueur sur 4 · rendez-vous à 15 h');
    assert.equal(lisible(rendezVousDe(partie.rendezVous, MIDI)), 'rendez-vous à 15 h');
    const { texte, jeu, action } = texteParties([partie], MIDI);
    assert.deepEqual([lisible(texte), jeu, action], ['À 15 h, Tous ensemble', 'Autour du monde', 'Rejoindre']);
});

test('horloge : aiguilles à la bonne heure, entière à l\'écran', () => {
    const proche = (a, b) => assert.ok(Math.abs(Math.cos(a) - Math.cos(b)) < 1e-9 && Math.abs(Math.sin(a) - Math.sin(b)) < 1e-9);
    const quinze = anglesDesAiguilles({ heures: 15, minutes: 0 });
    proche(quinze.heures, 0); // vers la droite
    proche(quinze.minutes, Math.PI / 2); // vers le fond
    proche(anglesDesAiguilles({ heures: 6, minutes: 30 }).minutes, -Math.PI / 2);
    proche(anglesDesAiguilles({ heures: 0, minutes: 0 }).heures, Math.PI / 2);
    for (const [largeur, hauteur] of [[320, 568], [375, 812], [390, 844], [640, 360], [812, 375], [844, 390], [1024, 960], [1440, 900]]) {
        const cadre = cadrer(largeur, hauteur);
        const plans = [tracerChemin(4, cadre).scenes, ...[1, 3, 5].map((n) => tracerCarrefour(Array.from({ length: n }, () => ({ jeux: 3, nomme: true })), cadre).scenes.slice(1))];
        for (const scene of plans.flat()) {
            const seule = placerHorloge(scene);
            if ((scene.texte?.place ?? 'cote') === 'cote') assert.ok(Math.abs(seule.x - scene.x) + HORLOGE / 2 < scene.rayon + ECART_TEXTE, 'ne touche pas le texte à côté');
            for (const { x, z } of [seule, placerPartie(scene).hote]) {
                const p = projeter(placerCamera(cadre, 0, scene.z), x, 0, z);
                assert.ok(p.x - (HORLOGE * p.k) / 2 >= 0 && p.x + (HORLOGE * p.k) / 2 <= largeur, `${largeur} × ${hauteur} : horloge à ${p.x.toFixed(0)} px`);
            }
        }
    }
});
