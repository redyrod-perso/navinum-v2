/*
 * Images de la fiche d'une ville (#724, #706) : vues prises dans le jeu, sans bouton ni panneau, avec les vrais habitants.
 *
 *   NAVINUM_URL=http://localhost:8013 node outils/vues/prendre.mjs la-rochelle [--vue mathurin] [--sortie /tmp/vues]
 *
 * Les vues d'une ville sont dans `outils/vues/<scène>.json` : { parcours (libellé au portail), vues: [{ nom, joueur: [x, z], oeil, cible, champ?, niveau?, attente? (s) }] }.
 * `joueur` : où le poser, hors champ (son quartier et ses voisins se chargent) ; `oeil` et `cible` : [x, hauteur au-dessus du sol du joueur, z] ;
 * `bord` : { de, vers (embarcadères), secondes } montre le véhicule arrêté à cet instant de sa traversée ;
 * `lueurs` : true allume toutes les lumières de la ville, comme pendant la photo souvenir (#869) ; sans lui, celles du jeu, autour de l'appareil ;
 * `habitant` : { nom, x, z, angle, y } place un habitant ailleurs que dans le jeu, le temps de la vue (`y` : hauteur au-dessus du sol du joueur, 0) ;
 * `debout` : { oeil, cible, champ } qui remplacent ceux de l'image couchée ; `champ` : angle de vue vertical, en radians (0,8). Chaque vue sort deux fois : `<scène>-<nom>.png` (1 600 × 1 000) et
 * `<scène>-<nom>-debout.png` (1 000 × 1 600). Heure et lumière : celles de la ville par défaut. À convertir ensuite, par exemple :
 *   python3 -c "from PIL import Image; Image.open('/tmp/vues/<scène>-<nom>.png').convert('RGB').save('public/fiche/<scène>-<nom>.webp', quality=82, method=6)"
 *
 * Navinum doit servir le build du jeu et ses ressources ; Playwright est celui des parties automatiques (tests/parties).
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { parseArgs } from 'node:util';

import { lireVehicule, traversee } from '../../src/logique/ferry.js';

const { chromium } = createRequire(new URL('../../../../tests/parties/', import.meta.url))('playwright');
const { values: o, positionals: [scene] } = parseArgs({
    allowPositionals: true,
    options: { vue: { type: 'string', default: '' }, sortie: { type: 'string', default: '/tmp/vues' }, chrome: { type: 'string', default: '/usr/bin/google-chrome' } },
});
const NAVINUM = process.env.NAVINUM_URL ?? 'http://localhost:8002';
const { parcours, vues } = JSON.parse(readFileSync(new URL(`${scene}.json`, import.meta.url)));
const plan = JSON.parse(readFileSync(new URL(`../../src/scenes/${scene}/plan.json`, import.meta.url)));
const trajet = ({ bord, niveau = 'explorateur' }) => (bord ? { tr: traversee(lireVehicule(plan, { niveau }), bord.de, bord.vers), ms: bord.secondes * 1000 } : null);
const FORMATS = [['', 1600, 1000], ['-debout', 1000, 1600]];
mkdirSync(o.sortie, { recursive: true });

/** Adresse du jeu, lancé par le portail comme un visiteur. */
async function lancer(ctx, niveau) {
    const { expositions } = await (await ctx.request.get(`${NAVINUM}/api/portail/catalogue`)).json();
    const etape = expositions.flatMap((e) => e.parcours).find((p) => p.libelle === parcours)?.etapes[0];
    if (!etape) throw new Error(`parcours « ${parcours} » absent du catalogue`);
    const url = new URL((await (await ctx.request.post(`${NAVINUM}/api/portail/etapes/${etape.id}/lancer`)).json()).url);
    for (const [cle, valeur] of Object.entries({ debug: '', tutoriel: 'non', qualite: 'haute', niveau })) url.searchParams.append(cle, valeur);
    return url.toString();
}

async function prendre(navigateur, niveau, [suffixe, width, height]) {
    const ctx = await navigateur.newContext({ viewport: { width, height }, locale: 'fr-FR' });
    const page = await ctx.newPage();
    await page.goto(await lancer(ctx, niveau));
    await page.waitForFunction(() => {
        if (window.worldtrip?.jeu?.monde) return true;
        const boutons = [...document.querySelectorAll('button')].filter((b) => b.offsetParent && !b.disabled);
        (boutons.find((b) => /^Jouer seul/.test(b.textContent)) ?? boutons.find((b) => b.textContent.trim() === 'Entrer'))?.click();
        return false;
    }, null, { timeout: 60000, polling: 400 });
    await page.evaluate(() => window.worldtrip.jeu.monde.passerTour());
    await page.addStyleTag({ content: 'body *:not(canvas):not(:has(canvas)){visibility:hidden!important}dialog::backdrop{display:none}' });
    for (const vue of vues.filter((v) => (v.niveau ?? 'explorateur') === niveau && v.nom.includes(o.vue))) {
        await page.evaluate(({ joueur: [x, z], oeil, cible, champ = 0.8, trajet, lueurs = false, habitant = null }) => {
            const { monde } = window.worldtrip.jeu;
            const { scene: s } = monde;
            monde.teleporter({ x, z, angle: 0 });
            if (window.__vue) s.onBeforeCameraRenderObservable.remove(window.__vue);
            const debut = () => performance.now() - trajet.ms;
            if (trajet) monde.traverser(trajet.tr, null, { debut: debut(), passager: false });
            const { voyage, destination } = window.worldtrip.jeu;
            const qui = habitant && voyage[destination].points.find((p) => p.donnees?.nom === habitant.nom);
            if (habitant && !qui) throw new Error(`habitant absent : ${habitant.nom}`);
            const debout = qui && s.rootNodes.find((n) => n.name.startsWith(`pnj-${qui.id}-`));
            window.__replacer?.(); // l'habitant déplacé par la vue d'avant retrouve sa place
            window.__replacer = null;
            if (debout) {
                const [place, angle] = [debout.position.clone(), debout.rotation.y];
                window.__replacer = () => { debout.position.copyFrom(place); debout.rotation.y = angle; };
            }
            window.__vue = s.onBeforeCameraRenderObservable.add((c) => {
                if (c !== s.activeCamera) return;
                if (trajet) monde.recalerTraversee(debut());
                const y = monde.etat.y ?? 0; // relu à chaque image : le sol du joueur change quand son quartier est chargé
                if (debout) {
                    debout.position.set(habitant.x, y + (habitant.y ?? 0), habitant.z);
                    debout.rotation.y = habitant.angle;
                }
                c.fov = champ;
                c.position.set(oeil[0], y + oeil[1], oeil[2]);
                c.setTarget(c.position.clone().set(cible[0], y + cible[1], cible[2]));
                c.computeWorldMatrix(true);
                c.getViewMatrix(true);
                s.updateTransformMatrix(true);
                monde.vie?.illuminer(lueurs);
            });
        }, { ...vue, ...(suffixe ? vue.debout : {}), trajet: trajet(vue) });
        await page.waitForTimeout(800);
        await page.waitForFunction(() => !window.worldtrip.jeu.quartierAttendu, null, { timeout: 20000 });
        await page.waitForTimeout(((suffixe && vue.debout?.attente) || vue.attente || 3.5) * 1000); // les passants marchent : `attente` (s) choisit l'instant
        await page.screenshot({ path: `${o.sortie}/${scene}-${vue.nom}${suffixe}.png` });
        console.log(`${scene}-${vue.nom}${suffixe}.png`);
    }
    await ctx.close();
}

const navigateur = await chromium.launch({ executablePath: o.chrome, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=gl'] });
try {
    const niveaux = [...new Set(vues.filter((v) => v.nom.includes(o.vue)).map((v) => v.niveau ?? 'explorateur'))];
    await Promise.all(niveaux.flatMap((niveau) => FORMATS.map((format) => prendre(navigateur, niveau, format))));
} finally {
    await navigateur.close();
}
