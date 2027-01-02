/*
 * Le lion fin montré à la réussite, à la place des grandes cases du motif par défaut : 80 × 96 fils, une lettre par couleur, précédée du nombre de fils
 * (`12f` : douze fils du fond). `CLIN` : les seules lignes qui changent quand il cligne de l'œil.
 */
/** Couleurs du lion ; le fond et la soie sont ceux des réglages. */
const TEINTES = { c: '#ffdc7a', d: '#c98524', o: '#b5531f', e: '#2a1710', r: '#e4705a', b: '#fbf0d0' };

const OUVERT = `
    80f 80f 80f 4f2d8f2d8f2d8f2d8f2d8f2d8f2d8f2d4f 3f4d6f4d6f4d6f4d6f4d6f4d6f4d6f4d3f 3f4d6f4d6f4d6f4d6f4d6f4d6f4d6f4d3f
    4f2d8f2d8f2d8f2d8f2d8f2d8f2d8f2d4f 80f 80f 80f 80f 80f 80f 80f 39f2o39f 36f7o37f 35f10o35f 26f7of11o2f7o26f 25f30o25f 24f32o24f
    24f11o4d17o24f 23f10o8d6o2d8o23f 20f2of10o9d2o7d6of2o20f 17f15o20d11o17f 16f9o5d2o21d11o16f 15f8o30d12o15f 15f7o32d11o15f
    15f7o32do3d7o15f 14f8o4d2s24d2s6d6o14f 14f7o3d6s20d6s5d5o14f 15f6o2d8s5d8s5d8s5d3o15f 13f9o4s2o4sd14sd4s2o4s4d5o13f
    11f7o4d3s4o22s4o3s4d7o11f 10f6o5d3s5o7s8c6s6o2s4d8o10f 9f6o6d3s5o5s12c5s4o3s4d9o9f 9f6o7d3s3o5s14c5s3o3s4d9o9f
    9f6o7d10s16c10s4d9o9f 9f5o9d9s16c9s7d7o9f 9f6o9d4s9d6c9d4s10d5o9f 9f6o10d6s6d6c6d6s11d5o9f 9f6o9d9s14c8s12d4o9f
    10f6o8d7s3e12c3e7s11d3o10f 9f6o9d6seb3e2s6c2seb3e6s11d3o10f 8f6o9d7se2b2e10se2b2e6s11d5o8f 7f6o10d7s5e10s5e7s10d5o8f
    7f5o11d7s5e10s5e7s10d6o7f 7f5o11d7s5e10s5e7s9d7o7f 6f6o11d9se14se9s8d8o7f 6f6o11d14s6e14s8d8o7f 7f5o11d13s8e13s9d7o7f
    7f6o3d3b4d13s8e13s3d3b4d6o7f 8f5o6d5b9s4b6e4b9s5b6d5o8f 8f6o9d4b4s7b4e7b3s5b10d5o8f 10f6o8d3s11b3e12b3s11d3o10f
    10f6o8d5s21b6s11d3o10f 9f6o10d4s22b4s12d4o9f 9f6od23be23b3d5o9f 9f6o11d4s9b2e9b4s11d6o9f 9f5o12d4s3b3eb5e2b3e3b4s10d7o9f
    9f6o11d8b5e2r5e8b8d9o9f 9f6o7d5bd5s4b6r4b5sd4b5d9o9f 9f6o3d5b6d8s6r8s6d4bd9o9f 10f6o3b11d7s6r7s11d2b7o10f 11f7o13d7s4r6s14d7o11f
    13f9o11d14s15d5o13f 15f6o15d8s18d3o15f 14f7o40d5o14f 14f8o38d6o14f 15f7o32d2od8o15f 15f8o31d11o15f 15f8o30d12o15f
    16f9o5d2o21d11o16f 17f15o20d11o17f 20f2of10o9d2o7d6of2o20f 23f11o7d6od9o23f 24f11o4d17o24f 24f32o24f 25f30o25f 26f7o2f10o2f7o26f
    35f10o35f 37f6o37f 80f 80f 80f 80f 80f 80f 80f 4f2d8f2d8f2d8f2d8f2d8f2d8f2d8f2d4f 3f4d6f4d6f4d6f4d6f4d6f4d6f4d6f4d3f
    3f4d6f4d6f4d6f4d6f4d6f4d6f4d6f4d3f 4f2d8f2d8f2d8f2d8f2d8f2d8f2d8f2d4f 80f 80f 80f 80f`;
const DEBUT_CLIN = 41;
const CLIN = `
    10f6o8d7s3e12c10s11d3o10f 9f6o9d6seb3e2s6c3s3e7s11d3o10f 8f6o9d7se2b2e9s7e5s11d5o8f 7f6o10d7s5e8s3e3s3e5s10d5o8f
    7f5o11d7s5e8s2e5s2e5s10d6o7f 7f5o11d7s5e22s9d7o7f 6f6o11d9se24s8d8o7f`;

const derouler = (texte) => texte.trim().split(/\s+/).map((ligne) => ligne.replace(/(\d+)([a-z])/g, (_, n, lettre) => lettre.repeat(Number(n))));

/** Les deux dessins, en lignes de lettres : { ouvert, clin } ; clin : null sans œil qui cligne dans les réglages (0). */
export function lignesDuLion({ oeilLigne, oeilCase }) {
    const ouvert = derouler(OUVERT);
    const ferme = derouler(CLIN);
    return { ouvert, clin: oeilLigne && oeilCase ? ouvert.map((ligne, y) => ferme[y - DEBUT_CLIN] ?? ligne) : null };
}

export const paletteDuLion = ({ soie, fond }) => ({ ...TEINTES, f: fond, s: soie });
