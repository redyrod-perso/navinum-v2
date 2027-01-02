"""
Fontaine de la place Saint-Jean, à Lyon (#861) : petit temple de René Dardel, 1844, qui abrite le Baptême du Christ de Bonnassieux, en bronze.

Place et forme carrée à quatre arcs : photographie aérienne et photographies de la place (regardées, non copiées). Dessin plausible : hauteurs, moulures, bassin.
Le groupe regarde la cathédrale. Repère : u vers la cathédrale, v vers le sud.
"""
import formes as f
import gothique as go
import ordonnance as o
import pierre_de_lyon as pl

TEXTURES = pl.TEXTURES
PIERRE, MOULURE, BRONZE, EAU = '#fff2da', '#e0d3b8', '#5d7466', '#6f8288'


def construire(a):
    c = pl.plan(a, PIERRE, MOULURE)
    bronze = a.rgb(BRONZE)
    x, z = c.xz(0, 0)
    n = 8 if c.detail else 6

    def rond(r, bas, haut, couleur=None, couvrir=True):
        f.prisme(c.a, 'couleurs', couleur or c.claire, f.cercle(x, z, r, n), c.g + bas, c.g + haut, couvrir)
    rond(3.1, c.bas, 0.25, go.ombrer(c.claire, 0.85))
    rond(2.7, 0.25, 0.95)
    f.dessus(c.a, 'couleurs', a.rgb(EAU), f.cercle(x, z, 2.45, n), c.g + 0.97)
    c.boite(-1.3, 1.3, -1.3, 1.3, 0.25, 1.5)
    c.boite(-1.15, 1.15, -1.15, 1.15, 1.5, 2.3, couvrir=False)
    c.boite(-1.35, 1.35, -1.35, 1.35, 2.3, 2.5, 'couleurs', c.claire)
    for m in c.tour(-1.15, 1.15, -1.15, 1.15):              # quatre arcs sur quatre piliers
        m.perce(m.lg / 2, 0.72, 4.0, 0.72, 2.5, 5.0, 0, m.lg, cotes=4 if c.detail else 2)
        if c.detail:
            for u in (0.21, m.lg - 0.21):
                m.barre(c.claire, u - 0.14, u + 0.14, 2.6, 4.7, 0.07)
            m.pan(c.ombre, [(m.lg / 2 - 0.16, 1.05, 0.25), (m.lg / 2 + 0.16, 1.05, 0.25), (m.lg / 2, 1.4, 0.25)], (0, 0, 1))      # mufles de lion, simplifiés
    for u, v in ((-0.95, -0.95), (-0.95, 0.95), (0.95, -0.95), (0.95, 0.95)):  # dedans des piliers
        c.boite(u - 0.18, u + 0.18, v - 0.18, v + 0.18, 2.5, 4.6, 'couleurs', go.ombrer(c.claire, 0.8), False)
    c.a.ajouter('couleurs', go.ombrer(c.claire, 0.6), [c.pt(u, v, 4.75) for u, v in ((-1.1, -1.1), (-1.1, 1.1), (1.1, 1.1), (1.1, -1.1))], [(0, 1, 2, 3), (3, 2, 1, 0)], None)
    c.boite(-1.3, 1.3, -1.3, 1.3, 5.0, 5.35, 'couleurs', c.claire)
    c.boite(-1.5, 1.5, -1.5, 1.5, 5.35, 5.6, 'couleurs', c.claire)
    f.cone(c.a, 'couleurs', c.claire, c.poly([(-1.25, -1.25), (1.25, -1.25), (1.25, 1.25), (-1.25, 1.25)]), c.g + 5.6, (x, c.g + 6.9, z))
    if c.detail:
        o.revolution(c.a, 'couleurs', c.claire, x, z, [(0.16, c.g + 6.5), (0.24, c.g + 6.95), (0.1, c.g + 7.1), (0.0, c.g + 7.4)], 6)
        cap = c.cap(1, 0)
        for v, haut, bras in ((-0.35, 1.7, 'tendu'), (0.38, 1.55, 'plie')):
            sx, sz = c.xz(0.1, v)
            o.statue(c.a, bronze, sx, sz, c.g + 2.5, haut, cap, bras)
