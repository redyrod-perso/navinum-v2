// Photo souvenir à plusieurs, sur une borne et sans animation (#656).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    ATTENTE_DEPART, ATTENTE_EQUIPE, AVANCE_DEPART, attendus, bougerSurLaPhoto, creerTemps, departDeLaPhoto, ecritLeDepart, lirePhotoCommune, pretPourLaPhoto,
} from '../src/logique/photo-equipe.js';
import { RienAEcrire, lireVoyageCommun, membresDeLEquipe, partirEnsemble, suivreStatuts } from '../src/logique/equipe.js';
import { CLES_TEXTES, enumerer, lirePhoto, quiPose, texteDeLaPhoto } from '../src/logique/photo.js';
import { CONSIGNE, PLANS, imageFixe, sequenceA, texteConsigne, texteDuPlan } from '../src/logique/sequence.js';
import PHOTOGRAPHE from '../src/photographe1880.json' with { type: 'json' };

const { gestes } = PHOTOGRAPHE;
const presents = ['Ada', 'Bruno', 'Chloé'];
const pret = (brut, moi, maintenant, autres = {}) => pretPourLaPhoto(brut, { rang: 2, moi, presents, maintenant, ...autres });
const lue = (brut) => lirePhotoCommune(brut, 2);

test('qui pose : moi et les présents, y compris un joueur revenu après une coupure ; pas un joueur parti', () => {
    const joueurs = [{ nom: 'Ada', moi: true }, { nom: 'Bruno' }, { nom: 'Chloé' }];
    let statuts = suivreStatuts(new Map(), { joueurs, presents: ['Ada', 'Bruno', 'Chloé'] }).statuts;
    ({ statuts } = suivreStatuts(statuts, { joueurs, presents: ['Ada'] }));
    ({ statuts } = suivreStatuts(statuts, { joueurs, presents: ['Ada', 'Bruno'] }));
    assert.equal(statuts.get('Bruno'), 'revenu');
    const membres = membresDeLEquipe({ joueurs }, statuts, { Bruno: { v: 1 } });
    assert.deepEqual(quiPose(membres, { Bruno: 'jupe' }), [
        { nom: 'Ada', moi: true, avatar: null, tenue: null }, { nom: 'Bruno', moi: false, avatar: { v: 1 }, tenue: 'jupe' },
    ]);
});

test('départ : donné par le dernier prêt, un peu plus tard, le même pour tous ; le reste de l’état partagé ne bouge pas', () => {
    let brut = pret({ destination: 1, vie: 5 }, 'Bruno', 1000);
    assert.deepEqual(attendus(lue(brut), presents), ['Ada', 'Chloé']);
    brut = pret(brut, 'Ada', 3000);
    assert.equal(lue(brut).depart, null);
    assert.throws(() => pret(brut, 'Ada', 3500), RienAEcrire);
    brut = pret(brut, 'Chloé', 4000);
    assert.deepEqual(lue(brut), { depuis: 1000, prets: ['Bruno', 'Ada', 'Chloé'], depart: 4000 + AVANCE_DEPART, bouges: [] });
    assert.deepEqual([brut.destination, brut.vie], [1, 5]);
    assert.equal(lireVoyageCommun(brut, 3).destination, 1);
    assert.equal(partirEnsemble(brut, 1, 3).destination, 2);
});

test('un joueur parti ou trop lent n’est plus attendu ; en retard ou revenu, il ne change pas le départ', () => {
    const brut = pret(pret(null, 'Bruno', 1000), 'Ada', 2000);
    const tente = (qui, maintenant) => departDeLaPhoto(brut, { rang: 2, presents: qui, maintenant });
    assert.throws(() => tente(presents, 3000), RienAEcrire);
    assert.equal(lue(tente(['Ada', 'Bruno'], 3000)).depart, 3000 + AVANCE_DEPART, 'Chloé est partie');
    const parti = tente(presents, 1000 + ATTENTE_EQUIPE);
    assert.equal(lue(parti).depart, 1000 + ATTENTE_EQUIPE + AVANCE_DEPART, 'Chloé lit encore');
    assert.throws(() => departDeLaPhoto(parti, { rang: 2, presents, maintenant: 99999 }), RienAEcrire);
    assert.equal(lue(pret(parti, 'Chloé', 20000)).depart, lue(parti).depart);
    assert.throws(() => departDeLaPhoto(null, { rang: 2, presents, maintenant: 1 }), RienAEcrire, 'personne n’est prêt');
});

test('un seul écrit le départ : le premier prêt encore là, un autre s’il ne le fait pas', () => {
    const photo = lue(pret(pret(null, 'Bruno', 1000), 'Ada', 2000));
    const a = 1000 + ATTENTE_EQUIPE;
    const qui = (maintenant, la = presents) => presents.filter((moi) => ecritLeDepart(photo, { moi, presents: la, maintenant }));
    assert.deepEqual(qui(3000), []);
    assert.deepEqual(qui(a), ['Bruno']);
    assert.deepEqual(qui(3000, ['Ada']), ['Ada'], 'Bruno, premier prêt, a quitté');
    assert.deepEqual(qui(a + 3000), presents);
    assert.equal(ecritLeDepart({ ...photo, depart: 5 }, { moi: 'Bruno', presents, maintenant: a }), false);
});

test('qui a bougé : une fois chacun ; la photo d’une autre mission ne compte pas, une plus récente n’est pas écrasée', () => {
    let brut = bougerSurLaPhoto(pret(null, 'Ada', 1000), { rang: 2, moi: 'Bruno' });
    assert.throws(() => bougerSurLaPhoto(brut, { rang: 2, moi: 'Bruno' }), RienAEcrire);
    brut = bougerSurLaPhoto(brut, { rang: 2, moi: 'Ada' });
    assert.deepEqual([lue(brut).bouges, lue(brut).prets], [['Bruno', 'Ada'], ['Ada']]);
    assert.deepEqual(lirePhotoCommune(brut, 3), { depuis: null, prets: [], depart: null, bouges: [] });
    assert.deepEqual(lirePhotoCommune(pretPourLaPhoto(brut, { rang: 3, moi: 'Ada', presents, maintenant: 9 }), 3).bouges, []);
    assert.throws(() => bougerSurLaPhoto(brut, { rang: 1, moi: 'Chloé' }), RienAEcrire);
    for (const photo of [null, 4, [], { rang: 2, prets: 'Ada', bouges: [3, '', 'x'.repeat(61)], depart: 'demain', depuis: null }]) {
        assert.deepEqual(lirePhotoCommune({ photo }, 2), { depuis: null, prets: [], depart: null, bouges: [] });
    }
});

test('temps commun : figé avant le départ, le même chez un retardataire ; sans réponse, chacun de son côté', () => {
    let photo = { depart: null };
    let ici = 500;
    let commune = 100000;
    const temps = creerTemps({ lire: () => photo, commune: () => commune, ici: () => ici });
    assert.equal(temps(), -1);
    photo = { depart: 101000 };
    assert.equal(temps(), -1);
    commune = 104000;
    assert.equal(temps(), 3);
    assert.equal(creerTemps({ lire: () => photo, commune: () => commune, ici: () => 0 })(), 3, 'arrivé après le départ');
    photo = null; // groupe quitté : la séquence continue où elle en était
    ici = 700;
    assert.equal(temps(), 3);
    ici = 1700;
    assert.equal(temps(), 4);
    photo = { depart: null };
    ici = 0;
    const seul = creerTemps({ lire: () => photo, commune: () => commune, ici: () => ici });
    ici = ATTENTE_DEPART - 1;
    assert.equal(seul(), -1);
    ici = ATTENTE_DEPART;
    assert.equal(seul(), 0);
    ici += 2000;
    assert.equal(seul(), 2);
    assert.equal(creerTemps({ lire: () => ({ depart: 9e12 }), commune: () => commune, ici: () => ici })(), 0, 'heure aberrante');
});

test('mouvements réduits : la même image tout au long d’un plan, les mêmes textes et la même pose', () => {
    for (const [i, p] of PLANS.entries()) {
        assert.ok(p.fixe > 0 && p.fixe < gestes[p.geste].duree, p.geste);
        const debut = PLANS.slice(0, i).reduce((n, q) => n + gestes[q.geste].duree, 0);
        const vues = [0, 0.4, 0.9].map((k) => sequenceA(debut + k * gestes[p.geste].duree, gestes));
        for (const e of vues) assert.deepEqual([imageFixe(e).plan, imageFixe(e).instant, imageFixe(e).part, imageFixe(e).ouvert], [p, p.fixe, 0, e.ouvert]);
    }
});

test('configuration : séquence désactivable, textes remplacés un par un, téléchargement sur une borne à activer', () => {
    const plan = { photo: { ville: 'Ville', annee: '1880' } };
    const r = lirePhoto({ sequence: false, textes: { pose: ' Pose longue. ', consigne: 'Souriez !', bouchon: 3, inconnu: 'x', voile: 'v'.repeat(300) }, telechargerSurPoste: true }, plan);
    assert.deepEqual([r.sequence, r.telechargerSurPoste, Object.keys(r.textes), r.textes.voile.length], [false, true, ['voile', 'pose', 'consigne'], 120]);
    assert.equal(texteDuPlan(PLANS[4], r.textes), 'Pose longue.');
    assert.equal(texteDuPlan(PLANS[2], r.textes), PLANS[2].texte);
    assert.equal(texteConsigne(r.textes), 'Souriez !');
    assert.deepEqual([texteConsigne(), texteDuPlan(PLANS[0])], [CONSIGNE, PLANS[0].texte]);
    for (const textes of [null, [], 'x']) assert.deepEqual(lirePhoto({ textes }, plan).textes, {});
    // Le manifeste propose exactement ces champs, et montre les textes du jeu
    const { configSchema } = JSON.parse(readFileSync(new URL('../public/navinum.json', import.meta.url), 'utf8'));
    const { properties } = configSchema.properties.destinations.items.properties.photo;
    assert.deepEqual(Object.keys(properties.textes.properties), CLES_TEXTES);
    for (const p of PLANS) assert.ok(properties.textes.properties[p.geste].description.endsWith(p.texte), p.geste);
    assert.ok(properties.textes.properties.consigne.description.endsWith(CONSIGNE));
    assert.deepEqual([properties.sequence.default, properties.telechargerSurPoste.default], [true, false]);
});

test('texte de remplacement : qui est sur la photo, où, et qui est flou', () => {
    const carton = { lieu: 'Quai', legende: 'Ville, 1880' };
    assert.equal(enumerer(['a', 'b', 'c']), 'a, b et c');
    assert.equal(texteDeLaPhoto([{ moi: true }], { lieu: '', legende: 'Ville, 1880' }), 'Photo sépia : toi, en costume d’époque. Ville, 1880.');
    assert.equal(texteDeLaPhoto([{ nom: 'Ada', flou: true }, { nom: 'Bruno', moi: true, flou: true }], carton),
        'Photo sépia : toi et Ada, en costume d’époque. Quai, Ville, 1880. Tu as bougé : ton image est un peu floue. Ada a bougé : son image est un peu floue.');
    assert.match(texteDeLaPhoto([{ moi: true }, { nom: 'Ada', flou: true }, { nom: 'Léo', flou: true }], carton), /Ada et Léo ont bougé/);
});
