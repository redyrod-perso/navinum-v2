"""
Escalier Sainte-Anne (#665), Henri Driollet, vers 1850 : 122 marches entre le quai et la butte, murets de moellons, paliers de
granit ; en haut, sainte Anne et la Vierge enfant (Amédée Ménard), face à la Loire, sur un haut piédestal à guirlandes.

On y marche (`rampes` de 1880.json). La partie basse de 1880, deux volées de part et d'autre du palier, a été refaite dans les
années 1970 : elle est ici une seule volée droite. Main courante et réverbères d'aujourd'hui non dessinés, faute de date.
"""
import math

import formes as f
import ordonnance as o
from rampes import Rampe

TEXTURES = {'pierre': f.dessin_pierre, 'taille': o.dessin_taille}
GRANIT, NEZ, MOELLON, CHAPERON, SOCLE, MARBRE = '#d2c9ba', '#8a8073', '#a59880', '#c2b8a6', '#c4a988', '#efeae0'
MURET = 0.4  # m


def statue(a, x, z, cap):
    """Piédestal à degrés, dé en fruit, guirlande ; sainte Anne, bras levé, et la Vierge enfant à sa gauche."""
    socle, marbre = a.rgb(SOCLE), a.rgb(MARBRE)
    angle = math.atan2(math.cos(cap), math.sin(cap))
    y = a.terrain.niveau_tablier(a.rampe, 4.0) - 0.05
    if not a.detail:
        f.boite(a, 'couleurs', socle, x, z, 1.8, 1.8, y, y + 3.7, angle)
        f.cylindre(a, 'couleurs', marbre, x, z, 0.5, y + 3.7, y + 6.4, 5)
        return
    for cote, h0, h1 in ((2.2, 0, 0.3), (1.95, 0.3, 0.65)):
        f.boite(a, 'taille', socle, x, z, cote, cote, y + h0, y + h1, angle)
    bas, haut = f.rectangle(x, z, 1.7, 1.7, angle), f.rectangle(x, z, 1.35, 1.35, angle)
    for i in range(4):
        j = (i + 1) % 4
        s = [(bas[i][0], y + 0.65, bas[i][1]), (bas[j][0], y + 0.65, bas[j][1]), (haut[j][0], y + 3.4, haut[j][1]), (haut[i][0], y + 3.4, haut[i][1])]
        a.ajouter('taille', socle, s, [(0, 1, 2, 3)], [[(0, 0), (0.85, 0), (0.75, 1.4), (0.1, 1.4)]])
        face = o.Face(a, bas[i], bas[j])
        for u0, y0, u1, y1 in ((0.05, 2.2, 0.45, 1.95), (0.45, 1.95, 1.25, 1.95), (1.25, 1.95, 1.65, 2.2)):
            f.poutre(a, 'couleurs', marbre, face.pt(u0, y + y0, 0.0), face.pt(u1, y + y1, 0.0), 0.16)
    f.boite(a, 'couleurs', socle, x, z, 1.65, 1.65, y + 3.4, y + 3.62, angle)
    f.boite(a, 'couleurs', marbre, x, z, 1.25, 1.25, y + 3.62, y + 3.75, angle)
    s, c = math.sin(cap), math.cos(cap)
    o.statue(a, marbre, x + c * 0.18, z - s * 0.18, y + 3.75, 2.45, cap, 'plie')
    o.statue(a, marbre, x - c * 0.42, z + s * 0.42, y + 3.75, 1.65, cap, 'baisses')
    # Bras levé, qui bénit le fleuve : la source décrit une figure tournée vers la Loire
    o.membre(a, marbre, (x + c * 0.4, y + 5.62, z - s * 0.4), (x + c * 0.78, y + 6.3, z - s * 0.78), 0.1, 0.06)


def construire(a):
    r = Rampe(a)
    demi = r.demi
    moellon, chaperon = a.rgb(MOELLON), a.rgb(CHAPERON)
    r.marches('pierre', a.rgb(GRANIT), a.rgb(NEZ), -demi - 0.05, demi + 0.05)
    for s in (-1, 1):
        r.muret('pierre', moellon, chaperon, *sorted((s * demi, s * (demi + MURET))), 0.85, 5.0 if a.detail else 3.0)
    x, z = a.monument['repere']['statue']
    statue(a, x, z, math.atan2(r.ux, r.uz))
