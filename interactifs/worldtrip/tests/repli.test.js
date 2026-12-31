/* Repli du bloc « À faire » quand le joueur marche (#766), et une seule épaisseur de bordure (src/logique/repli.js, src/styles.css). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parcours, trajetsDe } from './aide-parcours.js';
import './faux-dom-images.js';
import { ligneAFaire } from '../src/ecrans/a-faire.js';
import { DUREE_EN_MARCHE, repliEnMarche, suiviOuverture } from '../src/logique/repli.js';

/** Joueur qui avance de `v` m/s pendant `duree` ms, à 60 images par seconde ; rend l'instant du premier repli demandé, ou null. */
function partie() {
    const repli = repliEnMarche();
    const j = { x: 0, z: 0, t: 0 };
    repli.pas(j, 0);
    return {
        repli,
        j,
        avancer(v, duree) {
            let replie = null;
            for (const fin = j.t + duree; j.t < fin;) {
                j.t += 1000 / 60;
                j.x += v / 60;
                if (repli.pas(j, j.t)) replie ??= j.t;
            }
            return replie;
        },
    };
}

test('étape nouvelle, joueur arrêté : ouvert tant qu’il ne bouge pas, replié dès qu’il marche', () => {
    const { repli, j, avancer } = partie();
    repli.ouvrir(j.t, { seul: true });
    assert.equal(avancer(0, 60000), null);
    assert.equal(avancer(0.2, 2000), null, 'une glissade n’est pas un départ');
    const depart = j.t;
    const replie = avancer(2, 1000);
    assert.ok(replie !== null && replie - depart <= 500, `${replie - depart} ms`);
});

test('étape nouvelle pendant la marche : le temps de la voir, puis repliée', () => {
    const { repli, j, avancer } = partie();
    avancer(3, 1000);
    const ouverture = j.t;
    repli.ouvrir(ouverture, { seul: true });
    const replie = avancer(3, 6000);
    assert.ok(replie - ouverture >= DUREE_EN_MARCHE && replie - ouverture < DUREE_EN_MARCHE + 500);
});

test('rouvert d’un toucher en marchant : gardé jusqu’au départ suivant', () => {
    const { repli, j, avancer } = partie();
    avancer(3, 1000);
    repli.ouvrir(j.t, { seul: false });
    assert.equal(avancer(3, 20000), null);
    assert.equal(avancer(0, 1000), null);
    assert.notEqual(avancer(3, 1000), null);
});

test('voyage rapide : un saut n’est pas de la marche', () => {
    const { repli, j, avancer } = partie();
    repli.ouvrir(j.t, { seul: true });
    j.x += 300;
    assert.equal(avancer(0, 1000), null);
});

test('styles : blocs, panneaux et bulles ont tous la même bordure', () => {
    const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
    assert.match(css, /--wt-bordure: 3px;/);
    for (const bloc of ['wt-mission', 'wt-panneau', 'wt-bulle', 'wt-etape__bulle', 'wt-conseil', 'wt-lou', 'wt-avis']) {
        const regles = [...css.matchAll(new RegExp(`^\\.${bloc} \\{([^}]*)\\}`, 'gm'))].map((m) => m[1]).join(' ');
        assert.match(regles, /border: var\(--wt-bordure\) solid/, bloc);
    }
    assert.match(css.match(/^\.wt-panneau__tete \{([^}]*)\}/m)[1], /border-bottom: var\(--wt-bordure\) solid/, 'trait sous le titre');
});

test('ouverture (#828), toutes les villes : une fois par mission, à son début, jamais aux étapes suivantes ni aux monuments', () => {
    for (const { nom, d, equipe, niveau } of parcours) {
        if (equipe) continue;
        const ouverture = suiviOuverture();
        const ouvertes = trajetsDe({ d, niveau }).map((t) => t.objectif).filter((o) => ouverture.pas(o));
        assert.deepEqual(ouvertes.map((o) => o.mission.id), d.missions.map((m) => m.id), nom);
        assert.ok(ouvertes.every((o) => o.rang === 0), nom);
    }
});

test('ouverture : une mission reprise (page rechargée) reste repliée ; rejouée, elle s’ouvre à nouveau', () => {
    const mission = { id: 'm' };
    const ouverture = suiviOuverture();
    assert.equal(ouverture.pas({ mission, rang: 1 }), false);
    assert.equal(ouverture.pas({ mission, rang: 2 }), false);
    assert.equal(ouverture.pas({ mission }), false, 'proposée seulement');
    assert.equal(ouverture.pas({ mission, rang: 0 }), true);
});

test('le bloc (#828) : un nouvel objectif s’anime et est annoncé, replié ; au début d’une mission il se déplie ; le toucher l’ouvre toujours', () => {
    const bloc = ligneAFaire({ quitter() {} });
    bloc.annoncer('À faire : va voir Jules.');
    assert.equal(bloc.ouvert, false);
    assert.equal(bloc.annonce.textContent, 'À faire : va voir Jules.');
    assert.match(bloc.noeud.className ?? '', /wt-mission--nouveau/);
    bloc.annoncer('À faire : trouve le billet.', { ouvrir: true });
    assert.equal(bloc.ouvert, true);
    bloc.ligne.ecoutes.click ? bloc.ligne.ecoutes.click() : bloc.ligne.onclick();
    assert.equal(bloc.ouvert, false);
    bloc.ligne.ecoutes.click ? bloc.ligne.ecoutes.click() : bloc.ligne.onclick();
    assert.equal(bloc.ouvert, true);
    assert.match(readFileSync(new URL('../src/main.js', import.meta.url), 'utf8'), /\{ ouvrir: jeu\.ouverture\.pas\(o\) \}/);
});
