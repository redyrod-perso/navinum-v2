// Tailles des caisses et des dockers (#366) : ils restent dans leur case. Un padding, une marge ou un inset en
// pourcentage sur .en-caisse ou .en-docker se calcule sur la largeur du plateau entier (leur bloc conteneur), pas sur
// celle de la case : avec `padding: 8%`, une caisse de 32 px en faisait 45. Le personnage du docker ne dépasse que de
// 10 % vers le haut et reste dans sa colonne. La mise en page se vérifie au navigateur ; ce test garde les règles.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');

/** Règles CSS les plus internes (celles des @media comprises) : [{ selecteurs, declarations }]. */
function regles(texte) {
    const sansCommentaires = texte.replace(/\/\*[\s\S]*?\*\//g, '');
    return [...sansCommentaires.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, sel, corps]) => ({
        selecteurs: sel.split(',').map(s => s.trim()).filter(Boolean),
        declarations: corps.split(';').map(d => d.split(':')).filter(d => d.length >= 2)
            .map(([p, ...v]) => [p.trim(), v.join(':').trim()]),
    }));
}

/** Sélecteur qui vise la boîte d'une caisse ou d'un docker elle-même (avec ses variantes), pas un de ses enfants. */
const boite = s => /^(\.en-(caisse|docker)(--[a-z-]+)?)+$/.test(s);

/** Déclarations fautives : padding, marge ou inset en pourcentage sur une caisse ou un docker. */
function fautesDeTaille(texte) {
    const fautes = [];
    for (const r of regles(texte)) {
        if (!r.selecteurs.some(boite)) continue;
        for (const [p, v] of r.declarations) {
            if (/^(padding|margin|inset)/.test(p) && v.includes('%')) fautes.push(`${r.selecteurs.join(', ')} { ${p}: ${v} }`);
        }
    }
    return fautes;
}

test('#366 : aucun padding, marge ni inset en pourcentage sur une caisse ou un docker', () => {
    assert.deepEqual(fautesDeTaille(css), []);
    // Le test refuse bien l'ancienne règle (bug de #361) et ses variantes
    assert.equal(fautesDeTaille('.en-caisse {\n    padding: 8%;\n    border: 2px solid;\n}').length, 1);
    assert.equal(fautesDeTaille('@media (max-height: 500px) { .en-docker--partage { inset: 0 10%; } }').length, 1);
    assert.equal(fautesDeTaille('.en-caisse, .en-docker { margin-top: -5%; }').length, 1);
    // Un enfant (dessin, étiquette) se place en % de la caisse elle-même : permis
    assert.deepEqual(fautesDeTaille('.en-caisse__dessin { position: absolute; inset: 9%; }'), []);
    assert.deepEqual(fautesDeTaille('.en-caisse { padding: 1cqw; }'), []);
});

test('#366 : caisses et dockers en border-box, à la taille d\'une case', () => {
    const r = regles(css).find(k => k.selecteurs.includes('.en-caisse') && k.selecteurs.includes('.en-docker'));
    const d = Object.fromEntries(r.declarations);
    assert.equal(d['box-sizing'], 'border-box');
    assert.equal(d.width, 'calc(100% / 8)');
    assert.equal(d.height, 'calc(100% / 11)');
});

test('#366 : le personnage du docker reste dans sa colonne et ne dépasse que de 10 % vers le haut', () => {
    const persos = regles(css).filter(k => k.selecteurs.some(s => s.endsWith('.en-docker__perso')));
    assert.ok(persos.length >= 2);
    for (const r of persos) {
        const d = Object.fromEntries(r.declarations);
        if (!d.height) continue;
        const haut = parseFloat(d.height);
        assert.ok(d.height.endsWith('%') && haut <= 110, `${r.selecteurs} : hauteur ${d.height}`);
        // Largeur tirée du dessin (24 × 32) : jamais plus large que la case
        assert.ok(haut * 24 / 32 <= 100, `${r.selecteurs} : largeur ${haut * 24 / 32} %`);
    }
    const base = Object.fromEntries(persos.find(k => k.selecteurs.includes('.en-docker__perso')).declarations);
    assert.equal(base.position, 'absolute');
    assert.equal(base.bottom, '0');
    assert.equal(base['aspect-ratio'], '24 / 32');
});

test('#366 : deux dockers sur une case restent côte à côte dans la colonne', () => {
    const decl = sel => Object.fromEntries(regles(css).find(k => k.selecteurs.includes(sel)).declarations);
    const gauche = decl('.en-docker--partage .en-docker__perso');
    const droite = decl('.en-docker--partage.en-docker--decale .en-docker__perso');
    const largeur = parseFloat(gauche.height) * 24 / 32; // en % de la case (case carrée)
    // Base : left 50 % ; translate en % de la largeur du personnage
    for (const t of [gauche.translate, droite.translate]) {
        const bordGauche = 50 + parseFloat(t) * largeur / 100;
        assert.ok(bordGauche >= -0.5 && bordGauche + largeur <= 100.5, `translate ${t} : de ${bordGauche} à ${bordGauche + largeur} %`);
    }
});
