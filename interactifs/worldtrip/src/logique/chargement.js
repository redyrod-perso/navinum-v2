/*
 * Progression du chargement des modèles, sans DOM ni moteur 3D (testé par `npm test`).
 *
 * Quand le serveur donne la taille de chaque fichier (Content-Length), la barre suit les octets reçus. Un fichier
 * compressé à la volée (zstd, brotli, gzip : les .glb depuis #385) arrive sans taille : la barre avance alors d'un pas
 * par fichier terminé, sans jamais reculer quand une taille apparaît ou disparaît.
 */

/** `fichiers` = [{ recus, total, termine }] (total 0 : inconnu) → fraction de 0 à 1. */
export function progresModeles(fichiers) {
    if (fichiers.length === 0) return 1;
    const termines = fichiers.filter((f) => f.termine).length / fichiers.length;
    if (fichiers.every((f) => f.total > 0)) {
        const total = fichiers.reduce((s, f) => s + f.total, 0);
        const recus = fichiers.reduce((s, f) => s + Math.min(f.recus, f.total), 0);
        return Math.max(termines, recus / total);
    }
    return termines;
}
