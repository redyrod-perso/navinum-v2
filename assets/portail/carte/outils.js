/* Petites fonctions de calcul, communes à tous les modules. */
export const borner = (x, a, b) => Math.min(b, Math.max(a, x));
export const melanger = (a, b, t) => a + (b - a) * t;
export const lisser = (t, a = 0, b = 1) => { const x = borner((t - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
export const DEGRE = Math.PI / 180;
/** Écart d'angle ramené entre -π et π. */
export const ecartAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
