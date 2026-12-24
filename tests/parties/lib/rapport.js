/**
 * Rapport des parties automatiques (#456) : un tableau par jeu (réussi ou non, et les mesures) dans
 * `resultats/rapport-<date>.md` (hors git). Une mesure hors seuil est signalée (⚠️), sans faire échouer la partie.
 *
 * Chaque test joint ses mesures (`mesurer()` ci-dessous) ; ce reporter les rassemble à la fin du lancement.
 */
import fs from 'node:fs';
import path from 'node:path';

/**
 * Joint une mesure au test en cours. `seuil` (facultatif) : au-delà, la mesure est signalée dans le rapport.
 * @param {import('@playwright/test').TestInfo} testInfo
 */
export async function mesurer(testInfo, nom, valeur, { unite = 'ms', seuil = null } = {}) {
    await testInfo.attach('mesure', { body: JSON.stringify({ nom, valeur, unite, seuil }), contentType: 'application/json' });
}

/** Joint au test ce qu'a vécu un joueur sur son appareil : une ligne du tableau « Par appareil ». */
export async function noterAppareil(testInfo, ligne) {
    await testInfo.attach('appareil', { body: JSON.stringify(ligne), contentType: 'application/json' });
}

/** Tableau « Par appareil » : un appareil et un jeu par ligne, les mêmes appareils à la suite. */
export function tableAppareils(lignes) {
    if (!lignes.length) return [];
    return ['## Par appareil', '', 'Modèles simulés dans Chrome.', '', '| Appareil | Jeu | Chargement | Images par seconde | Réception (95e centile) | Erreurs | Boutons hors de l\'écran |', '|---|---|---|---|---|---|---|',
        ...[...lignes].sort((a, b) => a.appareil.localeCompare(b.appareil, 'fr') || a.jeu.localeCompare(b.jeu, 'fr'))
            .map((l) => `| ${l.appareil} | ${l.jeu} | ${l.chargement ?? '—'} ms | ${l.images ?? '—'} | ${l.reception ?? '—'} ms | ${l.erreurs} | ${l.boutons.join(', ') || 'aucun'} |`), ''];
}

export default class Rapport {
    constructor() {
        this.jeux = new Map();
        this.appareils = [];
    }

    onTestEnd(test, result) {
        const jeu = path.basename(test.location.file).replace(/\.spec\.js$/, '');
        const mesures = result.attachments.filter((a) => a.name === 'mesure' && a.body).map((a) => JSON.parse(a.body.toString()));
        this.appareils.push(...result.attachments.filter((a) => a.name === 'appareil' && a.body).map((a) => JSON.parse(a.body.toString())));
        if (!this.jeux.has(jeu)) this.jeux.set(jeu, []);
        const attendu = test.expectedStatus === 'failed' ? (test.annotations.find((a) => a.type === 'fail')?.description ?? 'oui') : null;
        this.jeux.get(jeu).push({ attendu, titre: test.title, statut: result.status, duree: result.duration, mesures, erreur: result.error?.message?.replace(/\x1b\[[0-9;]*m/g, '').split('\n')[0] ?? null });
    }

    onEnd() {
        if (this.jeux.size === 0) return;
        const d = new Date();
        const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}h${String(d.getMinutes()).padStart(2, '0')}`;
        const lignes = [`# ${process.env.NAVINUM_RAPPORT_TITRE ?? 'Parties automatiques à 2 joueurs'}, ${new Date().toLocaleString('fr-FR')}`, ''];
        for (const [jeu, tests] of this.jeux) {
            lignes.push(`## ${jeu}`, '', '| Partie | Résultat | Mesures |', '|---|---|---|');
            for (const t of tests) {
                const mesures = t.mesures.map((m) => {
                    const hors = m.seuil !== null && m.valeur !== null && m.valeur > m.seuil;
                    return `${hors ? '⚠️ ' : ''}${m.nom} : ${m.valeur ?? '—'} ${m.unite}${m.seuil !== null ? ` (seuil ${m.seuil})` : ''}`;
                }).join('<br>');
                // Échec attendu (`test.fail`, ticket en attente) : signalé comme tel ; s'il réussit, retirer la marque
                const resultat = t.attendu
                    ? (t.statut === 'failed' ? `🟡 échec attendu (${t.attendu})` : `⚠️ réussit maintenant : retirer la marque (${t.attendu})`)
                    : t.statut === 'passed' ? '✅ réussie' : t.statut === 'skipped' ? '⏭️ attendue' : `❌ ${t.statut}${t.erreur ? ` : ${t.erreur.replace(/\|/g, '/')}` : ''}`;
                lignes.push(`| ${t.titre} | ${resultat} | ${mesures || '—'} |`);
            }
            lignes.push('');
        }
        lignes.push(...tableAppareils(this.appareils));
        const fichier = process.env.NAVINUM_RAPPORT ?? path.join(process.cwd(), 'resultats', `rapport-${date}.md`);
        fs.mkdirSync(path.dirname(fichier), { recursive: true });
        fs.writeFileSync(fichier, lignes.join('\n'));
        console.log(`\nRapport : ${fichier}`);
    }
}
