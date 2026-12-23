/**
 * Joueurs simulés (#449), lancés par `bin/parties-test --charge` ou `--historique` : montée en charge par paliers, puis
 * mise à l'épreuve de l'historique du hub. Rapport : `resultats/charge-<date>.md`. Voir README.md.
 */
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { adresses } from '../lib/adresses.js';
import { Garde } from '../lib/garde.js';
import { PREFIXE } from '../lib/invites.js';
import { JEUX, trouverEtape } from '../lib/jeux.js';
import { Etaleur, Reponses, serie, texteSerie } from '../lib/mesures.js';
import { pcSature, surveillerPc, textePc } from '../lib/pc.js';
import { Groupe, Joueur } from './joueur.js';
import { Reseau } from './reseau.js';

const { values: o } = parseArgs({
    options: {
        historique: { type: 'boolean', default: false },
        paliers: { type: 'string', default: '4,8,12,16' }, // joueurs présents à chaque palier (cumulés)
        duree: { type: 'string', default: '60' }, // secondes par palier
        'par-partie': { type: 'string', default: '4' },
        jeu: { type: 'string', default: 'marseille' }, // étape des parties à positions
        calme: { type: 'string', default: 'quiz' }, // étape des parties calmes
        bruit: { type: 'string', default: '12' }, // --historique : joueurs qui marchent
        coupures: { type: 'string', default: '20,120' }, // --historique : durées des coupures (s)
        'jusqu-au-bout': { type: 'boolean', default: false }, // continuer malgré un signe de saturation
    },
});
const nombres = (texte) => texte.split(',').map(Number).filter((n) => n > 0);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const heure = () => new Date().toLocaleTimeString('fr-FR');

/** Premier signe de saturation : la montée s'arrête, sans attendre que le serveur tombe. */
const SATURATION = { api: 1_000, reception: 1_000, perdus: 0.01 };

const { navinum, reel } = adresses();

// Un seul essai de joueurs simulés à la fois : mêmes invités, mêmes limites par adresse IP
const DOSSIER = fileURLToPath(new URL('../resultats/', import.meta.url));
const VERROU = `${DOSSIER}.charge.pid`;
fs.mkdirSync(DOSSIER, { recursive: true });
try {
    const autre = Number(fs.readFileSync(VERROU, 'utf8'));
    process.kill(autre, 0); // lève une erreur s'il ne tourne plus
    console.error(`Des joueurs simulés tournent déjà (processus ${autre}).`);
    process.exit(2);
} catch { /* aucun autre essai */ }
fs.writeFileSync(VERROU, String(process.pid));
process.on('exit', () => fs.rmSync(VERROU, { force: true }));

const garde = new Garde();
const reponses = new Reponses();
const reseau = new Reseau((methode, chemin, statut, duree) => {
    reponses.noter(methode, chemin, statut, duree);
    garde.reponse(statut);
});
const pc = surveillerPc();
// Limites du serveur par adresse IP (config/packages/rate_limiter.yaml) : 60 lancements et 60 codes par minute
const essai = { navinum, reseau, lancements: new Etaleur(50), codes: new Etaleur(50), joueurs: new Map() };
const groupes = [];
let rang = 0;
const lignes = [`# Joueurs simulés, ${new Date().toLocaleString('fr-FR')}`, '', `Serveur ${reel ? 'réel' : 'd\'essai'}. Séries : médiane / 95e centile / maximum.`, ''];
const donnees = { date: new Date().toISOString(), options: o, paliers: [], historique: [] };
const ecrire = (texte = '') => { lignes.push(texte); console.log(texte); };

const joueurs = () => groupes.flatMap((g) => g.joueurs);

async function etapes() {
    const catalogue = await (await fetch(`${navinum}/api/portail/catalogue`)).json();
    const trouver = (jeu) => {
        if (!JEUX[jeu]) throw new Error(`Jeu inconnu : ${jeu} (${Object.keys(JEUX).join(', ')})`);
        const etape = trouverEtape(catalogue, jeu);
        if (!etape) throw new Error(`Aucune étape de « ${jeu} » dans le catalogue de ce Navinum.`);
        return etape;
    };
    return { bruyante: trouver(o.jeu), calme: trouver(o.calme) };
}

/** Une partie de plus. Pseudos numérotés : les mêmes invités reviennent à chaque essai. */
async function ajouter(taille, etape, options) {
    const membres = Array.from({ length: taille }, () => new Joueur(essai, `${PREFIXE} ${String(++rang).padStart(3, '0')}`));
    const groupe = new Groupe(membres, options);
    groupes.push(groupe); // avant d'entrer : quittée proprement même si l'entrée échoue
    await groupe.commencer(etape);
    return groupe;
}

const DELAIS = ['pos', 'etat', 'depart'];
/** Délais mesurés depuis le dernier relevé, tous joueurs confondus. */
function releverDelais() {
    const parNature = {};
    for (const nature of DELAIS) parNature[nature] = serie(joueurs().flatMap((j) => j.delais[nature].splice(0)));
    return parNature;
}

async function palier(nombre, { bruyante, calme }) {
    const debutEntree = Date.now();
    const taille = Number(o['par-partie']);
    const nouveaux = [];
    while (joueurs().length < nombre && !garde.arret) {
        const estCalme = groupes.length % 4 === 1; // une partie sur quatre, dès la deuxième
        nouveaux.push(await ajouter(Math.min(taille, nombre - joueurs().length), estCalme ? calme : bruyante, { calme: estCalme }));
    }
    for (const g of nouveaux) g.jouer();
    if (garde.arret) return null;
    const entree = Math.round((Date.now() - debutEntree) / 1000);
    const natureEntree = reponses.natures();
    const departs = releverDelais().depart;
    // Mesures du régime établi seulement
    reponses.vider();
    pc.releve();
    const debut = Date.now();
    const fin = debut + Number(o.duree) * 1000;
    const coupe = groupes.at(-1).joueurs.at(-1);
    let reprise = null;
    const coupure = pause(Number(o.duree) * 300).then(async () => { if (!garde.arret) reprise = await coupe.couper(5_000); });
    while (Date.now() < fin && !garde.arret) await pause(250);
    await coupure;
    await pause(garde.arret ? 0 : 1_500); // derniers événements en route
    const bilan = groupes.map((g) => g.bilan(debut, fin - 500)).reduce((s, b) => Object.fromEntries(Object.keys(s).map((c) => [c, s[c] + b[c]])));
    const r = { joueurs: joueurs().length, parties: groupes.length, entree, natureEntree, departs, api: reponses.resume(), routes: reponses.parRoute(), delais: releverDelais(), bilan, reprise, reconnexions: [...reseau.lignes.values()].reduce((s, l) => s + Math.max(0, l.ouvertures - 1), 0), sonde: serie(garde.sondes.splice(0).filter((s) => s !== null)), pc: pc.releve(), echecs: joueurs().flatMap((j) => j.echecs.splice(0)) };
    for (const j of joueurs()) { j.publies = []; j.coupures = j.coupures.filter((c) => !c.fin); }
    r.signes = [
        r.api.p95 > SATURATION.api && `API : 95e centile ${r.api.p95} ms`,
        r.delais.pos.p95 > SATURATION.reception && `réception des positions : 95e centile ${r.delais.pos.p95} ms`,
        bilan.attendus && bilan.perdus / bilan.attendus > SATURATION.perdus && `${bilan.perdus} événements perdus sur ${bilan.attendus}`,
    ].filter(Boolean);
    return r;
}

function raconter(r) {
    const n = r.api.natures;
    ecrire(`## ${r.joueurs} joueurs, ${r.parties} parties`);
    ecrire();
    ecrire(`- API : ${texteSerie(r.api)}, ${r.api.parSeconde} appels par seconde`);
    ecrire(`- Réponses : ${n.ok} réussies, ${n.serveur} en 5xx, ${n['sans-reponse']} sans réponse, ${n.refus} autres 4xx, ${n.conflit} conflits d'écriture, ${n.limite} limites de débit (429 ; ${r.natureEntree.limite} à l'entrée)`);
    ecrire(`- Réception des positions : ${texteSerie(r.delais.pos)}`);
    ecrire(`- Réception de l'état partagé : ${texteSerie(r.delais.etat)}`);
    ecrire(`- Départ vu par les autres : ${texteSerie(r.departs)} ; entrées étalées sur ${r.entree} s`);
    ecrire(`- Événements : ${r.bilan.attendus} attendus, ${r.bilan.perdus} perdus`);
    ecrire(`- Coupure de 5 s : reprise en ${r.reprise ?? '—'} ms, ${r.bilan.retrouves} événements retrouvés sur ${r.bilan.coupure} ; ${r.reconnexions} reconnexions depuis le début`);
    ecrire(`- Page d'accueil (sonde) : ${texteSerie(r.sonde)}`);
    ecrire(`- PC : ${textePc(r.pc)}`);
    if (r.echecs.length) ecrire(`- Échecs vus par les joueurs : ${[...new Set(r.echecs)].join(' ; ')} (${r.echecs.length})`);
    if (r.signes.length) ecrire(`- ⚠️ Premier signe de saturation${pcSature(r.pc) ? ' (à confirmer : PC trop chargé)' : ''} : ${r.signes.join(' ; ')}`);
    lignes.push('', '| Appel | Nombre | Médiane | 95e centile | Max | Statuts |', '|---|---|---|---|---|---|',
        ...r.routes.map((x) => `| ${x.route} | ${x.n} | ${x.mediane} | ${x.p95} | ${x.max} | ${Object.entries(x.statuts).map(([s, q]) => `${s} × ${q}`).join(', ')} |`));
    ecrire();
}

async function monter(lieux) {
    for (const nombre of nombres(o.paliers)) {
        console.log(`[${heure()}] palier ${nombre} joueurs…`);
        const r = await palier(nombre, lieux);
        if (!r) break;
        donnees.paliers.push(r);
        raconter(r);
        if (garde.arret || (r.signes.length && !o['jusqu-au-bout'])) break;
    }
}

/**
 * Historique du hub, borné et commun à toutes les parties : B, d'une partie calme, est coupé ; A écrit cinq fois tout de
 * suite après, puis d'autres parties envoient des positions. Au retour, B retrouve-t-il ces écritures dans le flux ? Et
 * sinon, la relecture de l'état faite par la librairie suffit-elle ?
 */
async function historique({ bruyante, calme }) {
    const partie = await ajouter(2, calme, { calme: true });
    const [a, b] = partie.joueurs;
    const bruit = Number(o.bruit);
    for (let n = 0; n < bruit && !garde.arret; n += 4) (await ajouter(Math.min(4, bruit - n), bruyante, {})).jouer();
    ecrire(`## Historique du hub : une partie calme, ${bruit} joueurs qui marchent`);
    ecrire();
    ecrire('| Coupure | Événements publiés pendant | Écritures retrouvées dans le flux | Déjà reçus et renvoyés | État à jour ensuite | Reprise |');
    ecrire('|---|---|---|---|---|---|');
    for (const secondes of nombres(o.coupures)) {
        if (garde.arret) break;
        await a.ecrire();
        await pause(1_500);
        const doublons = b.doublons;
        const debut = Date.now();
        const versions = [];
        const reprise = await b.couper(secondes * 1000, async () => {
            await pause(500);
            for (let n = 0; n < 5; n++) versions.push(await a.ecrire());
        });
        const publies = joueurs().flatMap((j) => j.publies).filter((p) => p.t >= debut).length;
        await pause(4_000);
        const retrouves = versions.filter((v) => b.recus.has(`etat:${v}`)).length;
        const aJour = b.partie.etatPartage.actuel()?.version === versions.at(-1);
        const r = { secondes, publies, retrouves, sur: versions.length, doublons: b.doublons - doublons, aJour, reprise };
        donnees.historique.push(r);
        ecrire(`| ${secondes} s | ${publies} | ${retrouves} sur ${r.sur} | ${r.doublons} | ${aJour ? 'oui' : '**non**'} | ${reprise} ms |`);
    }
    ecrire();
    ecrire(`PC : ${textePc(pc.releve())}`);
    const n = reponses.natures();
    ecrire(`Réponses : ${n.ok} réussies, ${n.serveur} en 5xx, ${n['sans-reponse']} sans réponse, ${n.limite} limites de débit (429), ${n.conflit} conflits. API : ${texteSerie(reponses.resume())}`);
}

let termine = null;
/** Départ propre de tous les joueurs (jamais plus de 15 s), rapport écrit. */
function finir(code) {
    termine ??= (async () => {
        if (garde.arret) ecrire(`\n**Charge arrêtée** : ${garde.arret}.`);
        await Promise.race([Promise.all(joueurs().map((j) => j.partir().catch(() => {}))), pause(15_000)]);
        const d = new Date();
        const nom = `charge-${new Date(d - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 19).replace('T', '-').replace(/:/g, 'h')}`;
        fs.writeFileSync(`${DOSSIER}${nom}.md`, `${lignes.join('\n')}\n`);
        fs.writeFileSync(`${DOSSIER}${nom}.json`, JSON.stringify(donnees, null, 1));
        console.log(`\nRapport : ${DOSSIER}${nom}.md`);
        process.exit(garde.arret ? 3 : code);
    })();
    return termine;
}

garde.surArret((raison) => console.error(`[${heure()}] ARRÊT : ${raison}`));
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { garde.arreter('interrompue à la main'); finir(3); });
garde.surveiller(`${navinum}/`, reseau.vrai);
try {
    const lieux = await etapes();
    await (o.historique ? historique(lieux) : monter(lieux));
    await finir(0);
} catch (e) {
    ecrire(`\n**Essai interrompu** : ${e.message}`);
    await finir(1);
}
