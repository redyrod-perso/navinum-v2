// Écran de connexion (#688) : page où revenir, et invité d'un jeu gardé pendant l'aller-retour chez un fournisseur.
import assert from 'node:assert/strict';
import test from 'node:test';
import { cheminDeRetour, estInteractif, garderInvite, inviteGarde, oublierInvite } from '../../assets/portail/connexion.js';

const origines = { site: 'https://musee.test', interactifs: 'https://jeux.musee.test/' };
const JEU = 'https://jeux.musee.test/interactifs/x/index.html?nv=abc&nvgroupe=K7P2#salle';
const vers = (retour) => cheminDeRetour(retour, origines);
const connexion = (retour, reste = '') => `/connexion?retour=${encodeURIComponent(retour)}${reste}`;

test('un chemin de ce site ou un interactif, sinon l’accueil', () => {
    assert.equal(vers('/profil?a=1#etre-vu'), '/profil?a=1#etre-vu');
    assert.equal(vers(JEU), JEU);
    for (const non of [null, '', 'https://ailleurs.test/x', '//ailleurs.test', '/.//ailleurs.test/x', 'javascript:alert(1)', 'http://[', 'http://musee.test/profil']) {
        assert.equal(vers(non), '/', String(non));
    }
    assert.equal(cheminDeRetour(JEU, { ...origines, interactifs: '' }), '/', 'sans sous-domaine d’interactifs');
    assert.equal(estInteractif('/profil', origines.interactifs), false);
});

test('un retour vers l’écran de connexion est remplacé par le sien, une ou plusieurs fois', () => {
    assert.equal(vers(connexion(JEU, '&invite=1')), JEU);
    assert.equal(vers(connexion(connexion(connexion(JEU), '&invite=1'))), JEU);
    assert.equal(vers(`/connexion/mot-de-passe-oublie?email=a%40b.test&retour=${encodeURIComponent(JEU)}`), JEU);
    assert.equal(vers(`https://musee.test${connexion('/profil')}`), '/profil');
    for (const non of ['/connexion', '/connexion?retour=', connexion('https://ailleurs.test/x'), connexion(connexion('//ailleurs.test'))]) assert.equal(vers(non), '/', non);
    assert.equal(vers('/connexions'), '/connexions');
});

test('l’invité est gardé pour son lancement seulement, puis oublié', () => {
    const contenu = new Map();
    const stockage = { getItem: (c) => contenu.get(c) ?? null, setItem: (c, v) => contenu.set(c, v), removeItem: (c) => contenu.delete(c) };
    const joueur = { id: 'v1', token: 'x' };
    assert.equal(inviteGarde('nv1', stockage), null);
    assert.equal(garderInvite('nv1', joueur, stockage), joueur);
    assert.deepEqual(inviteGarde('nv1', stockage), joueur);
    assert.equal(inviteGarde('nv2', stockage), null);
    oublierInvite(stockage);
    assert.equal(contenu.size, 0);
    assert.equal(garderInvite('nv1', joueur, null), joueur, 'rangement refusé : la connexion continue');
    assert.equal(inviteGarde('nv1', null), null);
    oublierInvite(null);
});
