"""
Escaliers et galeries où l'on marche (`rampes` de 1880.json, #665), partagés par les scripts de ce dossier : repère d'une rampe,
marches, murets. Python pur, mêmes conventions que formes.py.

Dans le jeu, le sol suit le `profil` en ligne droite d'un point à l'autre ; les marches dessinées passent par cette ligne en
leur milieu : le pied n'est jamais à plus d'une demi-marche de la pierre.
"""
import math

import formes as f

MARCHE = 0.16  # m


class Rampe:
    """Repère d'une rampe : t m depuis `de`, v m à droite de l'axe (côté (-uz, ux)), y l'altitude."""

    def __init__(self, a):
        self.a, r = a, a.rampe
        self.lg = math.dist(r['de'], r['a'])
        self.x, self.z = r['de']
        self.ux, self.uz = (r['a'][0] - self.x) / self.lg, (r['a'][1] - self.z) / self.lg
        self.demi, self.profil = r['largeur'] / 2, r['profil']
        self.angle = math.atan2(self.uz, self.ux)

    def xz(self, t, v=0.0):
        return self.x + self.ux * t - self.uz * v, self.z + self.uz * t + self.ux * v

    def pt(self, t, v, y):
        x, z = self.xz(t, v)
        return x, y, z

    def sol(self, t):
        return self.a.terrain.niveau_tablier(self.a.rampe, t)

    def bloc(self, matiere, couleur, t0, t1, v0, v1, bas, haut):
        """Volume droit entre t0 et t1, v0 et v1."""
        f.prisme(self.a, matiere, couleur, f.orienter([self.xz(t0, v0), self.xz(t1, v0), self.xz(t1, v1), self.xz(t0, v1)]), bas, haut)

    def pan(self, matiere, couleur, v0, v1, t0, y0, t1, y1, envers=False):
        """Bande inclinée de (t0, y0) à (t1, y1), entre v0 et v1, vue de dessus (`envers` : des deux côtés)."""
        s = [self.pt(t0, v0, y0), self.pt(t0, v1, y0), self.pt(t1, v1, y1), self.pt(t1, v0, y1)]
        face = (0, 1, 2, 3)
        lg = math.hypot(t1 - t0, y1 - y0)
        uv = [(v0 / f.MOTIF, 0), (v1 / f.MOTIF, 0), (v1 / f.MOTIF, lg / f.MOTIF), (v0 / f.MOTIF, lg / f.MOTIF)]
        self.a.ajouter(matiere, couleur, s, [face] + ([face[::-1]] if envers else []), [uv] + ([uv[::-1]] if envers else []))

    def segments(self):
        """(t0, y0, t1, y1, en volée ?) de chaque morceau du profil ; une pente douce n'a pas de marches."""
        return [(t0, y0, t1, y1, abs(y1 - y0) > 0.2 * (t1 - t0)) for (t0, y0), (t1, y1) in zip(self.profil, self.profil[1:])]

    def marches(self, matiere, dalle, nez, v0, v1):
        """Paliers et marches de la rampe ; `nez` : couleur des contremarches."""
        for t0, y0, t1, y1, volee in self.segments():
            if not volee or not self.a.detail:
                self.pan(matiere, dalle, v0, v1, t0, y0, t1, y1)
                continue
            n = max(1, round(abs(y1 - y0) / MARCHE))
            for k in range(n):
                ta, tb = t0 + (t1 - t0) * k / n, t0 + (t1 - t0) * (k + 1) / n
                y = y0 + (y1 - y0) * (k + 0.5) / n
                self.pan(matiere, dalle, v0, v1, ta, y, tb, y)
                avant = y0 if k == 0 else y0 + (y1 - y0) * (k - 0.5) / n
                self.contremarche(nez, v0, v1, ta, min(avant, y), max(avant, y), avant > y)
            self.contremarche(nez, v0, v1, t1, min(y1, y), max(y1, y), y > y1)

    def contremarche(self, couleur, v0, v1, t, bas, haut, descend):
        s = [self.pt(t, v0, bas), self.pt(t, v1, bas), self.pt(t, v1, haut), self.pt(t, v0, haut)]
        self.a.ajouter('couleurs', couleur, s, [(3, 2, 1, 0) if descend else (0, 1, 2, 3)], None)

    def muret(self, matiere, couleur, chaperon, v0, v1, haut, profond, t0=0.0, t1=None):
        """Mur qui suit le profil, de `profond` m sous le sol à `haut` m au-dessus, entre v0 et v1."""
        t1 = self.lg if t1 is None else t1
        ts = sorted({t0, t1, *(t for t, _ in self.profil if t0 < t < t1)})
        for ta, tb in zip(ts, ts[1:]):
            ya, yb = self.sol(ta) + haut, self.sol(tb) + haut
            for (p, q), (yp, yq) in ((((ta, v1), (tb, v1)), (ya, yb)), (((tb, v0), (ta, v0)), (yb, ya))):
                f.paroi(self.a, matiere, couleur, self.xz(*q), self.xz(*p), (yq - haut - profond, yp - haut - profond), (yq, yp))
            self.pan('couleurs', chaperon, min(v0, v1) - 0.06, max(v0, v1) + 0.06, ta, ya + 0.02, tb, yb + 0.02)
        for t, sens in ((t0, 1), (t1, -1)):
            p, q = self.xz(t, v0), self.xz(t, v1)
            f.paroi(self.a, matiere, couleur, *((q, p) if sens > 0 else (p, q)), self.sol(t) - profond, self.sol(t) + haut)
