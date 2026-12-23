/**
 * Vraies étapes du portail (#449) : où trouver chaque jeu dans le catalogue, sans jeu de données de test. Les titres
 * changent d'un Navinum à l'autre : une étape se reconnaît à son interactif (identifiant du manifeste), puis au libellé
 * du parcours ou au titre quand il y en a plusieurs.
 */
export const JEUX = {
    quiz: { interactif: '01a1ff1a-e2c7-7a84-a105-14bce90f8e06' },
    devoilement: { interactif: '579aa144-dca7-4ed9-bb5a-c82d218a5154' },
    'sept-differences': { interactif: '01a2240c-0aaa-7209-9a74-ca602ee32fd1', titre: /course/i },
    malle: { interactif: '61e70d90-0753-4ad6-933e-b3f9317c8944' },
    archives: { interactif: '2c8cd72a-9b69-4b47-a1aa-27bd0aaaba65' },
    marseille: { interactif: '321b5d33-b5da-446b-9b93-089f113df25a', parcours: /marseille/i, scene3d: true },
    bordeaux: { interactif: '321b5d33-b5da-446b-9b93-089f113df25a', parcours: /bordeaux/i, scene3d: true },
};

/** Étapes d'un jeu de données de test : jamais prises pour de vraies étapes. */
const DE_TEST = /\b(de test|\(test\))/i;

/**
 * Étape d'un jeu dans le catalogue du portail (`GET /api/portail/catalogue`).
 * @returns {{id: string, titre: string, parcours: string}|null}
 */
export function trouverEtape(catalogue, jeu) {
    const { interactif, parcours, titre } = JEUX[jeu];
    const etapes = (catalogue.expositions ?? []).flatMap((e) => (e.parcours ?? []).flatMap((p) => (p.etapes ?? [])
        .filter((s) => s.interactif?.id === interactif && ![e.libelle, p.libelle, s.titre].some((l) => DE_TEST.test(l ?? '')))
        .map((s) => ({ id: s.id, titre: s.titre, parcours: p.libelle }))));
    if (parcours) return etapes.find((e) => parcours.test(e.parcours)) ?? null;
    return etapes.find((e) => titre?.test(e.titre)) ?? etapes[0] ?? null;
}
