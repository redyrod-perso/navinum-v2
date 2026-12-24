/**
 * Charge du PC qui joue (#449) : processeur, mémoire, carte graphique et retard de la boucle d'événements de Node. Un PC
 * saturé retarde ses propres joueurs : sans ces chiffres, on accuserait le serveur.
 */
import fs from 'node:fs';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { serie } from './mesures.js';

/**
 * Au-delà, les délais mesurés ne disent plus rien du serveur : processeur à plus de 85 % pendant plus d'un quart du temps
 * (le chargement des jeux, bref, n'est pas compté comme une surcharge), Node en retard de 50 ms, mémoire libre sous 2 Go.
 */
export const LIMITES_PC = { cpu: 85, part: 0.25, retard: 50, memoireLibre: 2 };

const temps = () => os.cpus().reduce((s, { times: t }) => ({ total: s.total + t.user + t.nice + t.sys + t.irq + t.idle, inactif: s.inactif + t.idle }), { total: 0, inactif: 0 });

/**
 * Temps de processeur (s) pris par un processus et ses descendants, d'après les lignes de `/proc/<pid>/stat` : l'essai
 * (lanceur, navigateurs), le reste venant des autres programmes du PC.
 */
export function tempsDeLArbre(lignes, racine) {
    const processus = lignes.map((l) => {
        const champs = l.slice(l.lastIndexOf(')') + 2).split(' '); // le nom, entre parenthèses, peut contenir des espaces
        return { pid: parseInt(l, 10), parent: Number(champs[1]), temps: (Number(champs[11]) + Number(champs[12])) / 100 };
    });
    const enfants = Map.groupBy(processus, (p) => p.parent);
    const total = (p) => p.temps + (enfants.get(p.pid) ?? []).reduce((s, e) => s + total(e), 0);
    return processus.filter((p) => p.pid === racine).reduce((s, p) => s + total(p), 0);
}

/** Temps de processeur (s) de l'essai ; null hors de Linux. */
function tempsEssai() {
    try {
        return tempsDeLArbre(fs.readdirSync('/proc').filter((n) => /^\d+$/.test(n)).flatMap((n) => {
            try { return [fs.readFileSync(`/proc/${n}/stat`, 'utf8')]; } catch { return []; } // processus fini entre-temps
        }), process.pid);
    } catch { return null; }
}

/** Utilisation (%) et mémoire (Mo) de la carte NVIDIA ; null sans carte ni pilote. */
const carte = () => new Promise((resolve) => {
    execFile('nvidia-smi', ['--query-gpu=utilization.gpu,memory.used', '--format=csv,noheader,nounits'], { timeout: 3_000 }, (e, sortie) => {
        const [usage, memoire] = e ? [] : sortie.split('\n')[0].split(',').map(Number);
        resolve(Number.isFinite(usage) ? { usage, memoire } : null);
    });
});

/** Mesure la charge toutes les `intervalle` ms ; `releve()` rend le résumé depuis le dernier relevé. */
export function surveillerPc(intervalle = 2_000) {
    const boucle = monitorEventLoopDelay({ resolution: 10 });
    boucle.enable();
    let avant = temps();
    let essaiAvant = tempsEssai();
    let mesures = [];
    const mesurer = async () => {
        const maintenant = temps();
        const total = maintenant.total - avant.total;
        const cpu = total > 0 ? 100 * (1 - (maintenant.inactif - avant.inactif) / total) : 0;
        avant = maintenant;
        const essai = tempsEssai();
        // `total` : ms de tous les cœurs. Un navigateur fermé entre deux mesures emporte son temps : jamais sous zéro
        const part = essai === null || total <= 0 ? null : Math.min(cpu, Math.max(0, (100_000 * (essai - essaiAvant)) / total));
        essaiAvant = essai;
        const mesure = { cpu, autres: part === null ? null : cpu - part, libre: os.freemem() / 1024 ** 3, gpu: null };
        mesures.push(mesure);
        mesure.gpu = await carte();
    };
    const minuteur = setInterval(mesurer, intervalle);
    return {
        releve() {
            const gpus = mesures.map((m) => m.gpu).filter(Boolean);
            const r = {
                cpu: serie(mesures.map((m) => m.cpu)),
                autres: serie(mesures.map((m) => m.autres).filter((v) => v !== null)),
                charge: mesures.length ? mesures.filter((m) => m.cpu > LIMITES_PC.cpu).length / mesures.length : 0,
                memoireLibre: mesures.length ? Math.round(Math.min(...mesures.map((m) => m.libre)) * 10) / 10 : null,
                gpu: gpus.length ? { usage: serie(gpus.map((g) => g.usage)), memoire: Math.max(...gpus.map((g) => g.memoire)) } : null,
                retard: Math.max(0, Math.round(boucle.percentile(95) / 1e6) - 10), // la résolution (10 ms) est comprise dans la mesure
                coeurs: os.cpus().length,
            };
            mesures = [];
            boucle.reset();
            return r;
        },
        arreter() {
            clearInterval(minuteur);
            boucle.disable();
        },
    };
}

/** Le PC est-il trop chargé pour que les délais mesurés parlent du serveur ? */
export const pcSature = (r) => r.charge > LIMITES_PC.part || r.retard > LIMITES_PC.retard || (r.memoireLibre !== null && r.memoireLibre < LIMITES_PC.memoireLibre);

/** Une ligne de rapport. */
export function textePc(r) {
    const gpu = r.gpu ? ` ; carte graphique ${r.gpu.usage.mediane} % (max ${r.gpu.usage.max} %), ${r.gpu.memoire} Mo` : '';
    return `${pcSature(r) ? '⚠️ PC trop chargé, délais non fiables : ' : ''}processeur ${r.cpu.mediane ?? '—'} % (95e centile ${r.cpu.p95 ?? '—'} %, au-dessus de ${LIMITES_PC.cpu} % pendant ${Math.round(100 * r.charge)} % du temps, ${r.coeurs} cœurs ; autres programmes ${r.autres?.mediane ?? '—'} %, max ${r.autres?.max ?? '—'} %), mémoire libre ${r.memoireLibre ?? '—'} Go au plus bas${gpu} ; retard de Node ${r.retard} ms`;
}
