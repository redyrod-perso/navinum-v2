// « Mon badge » dans le profil (#5) : quand le proposer, et ses textes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { lectureProposee, texteBadge, texteEtape } from '../../assets/portail/badge.js';

test('activation proposée : NFC partout, lecteur USB seulement sur les écrans du musée', () => {
    assert.equal(lectureProposee(['nfc'], 'en_ligne'), true);
    assert.equal(lectureProposee(['usb'], 'en_ligne'), false, 'un ordinateur à la maison n’a pas de lecteur');
    assert.equal(lectureProposee(['usb'], 'sur_place'), true);
    assert.equal(lectureProposee([], 'sur_place'), false);
});

test('badge actif : date et heure du prêt ; date absente ou illisible', () => {
    assert.equal(texteBadge('2026-12-24T14:05:00'), 'Badge actif depuis le 24 décembre 2026 à\u00a014\u00a0h\u00a005.', 'l’heure ne se coupe pas en bout de ligne');
    assert.equal(texteBadge(null), 'Badge actif.');
    assert.equal(texteBadge('hier'), 'Badge actif.');
});

test('consignes : devant le lecteur, ou contre le téléphone sans lecteur', () => {
    assert.equal(texteEtape('attente', ['usb']), 'Passe ton badge devant le lecteur…');
    assert.equal(texteEtape('attente', ['nfc']), 'Passe ton badge contre le dos de ton téléphone…');
    for (const etape of ['illisible', 'envoi', 'ecriture']) assert.ok(texteEtape(etape, ['usb', 'nfc']), etape);
});
