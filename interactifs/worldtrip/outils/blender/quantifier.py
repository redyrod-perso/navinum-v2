"""
Compression d'un .glb sans perte visible, lisible sans wasm (la CSP des interactifs interdit le décodeur Draco) :
extension KHR_mesh_quantization (#487).

    quantifier('ressources/modeles/marseille-q1.glb')     (appelé par outils/blender/marseille.py)

- Positions en entiers 16 bits non signés : chaque maillage est ramené à sa boîte englobante, et un nœud enfant porte
  la translation et l'échelle qui le remettent en place (un maillage partagé par plusieurs nœuds, une instance, garde
  un seul jeu de données). Pas = plus grand côté de la boîte / 65 535 (4 mm pour 250 m), le même sur les trois axes : une
  échelle par axe fausserait les normales, que glTF multiplie par l'inverse de l'échelle (une arche du pont de pierre, seule
  dans une boîte étroite, était deux fois trop sombre, #683).
- Normales en 8 bits signés normalisés ; couleurs par sommet en 8 bits normalisés ; indices en 16 bits si possible.
- Coordonnées de texture et autres attributs inchangés ; images recopiées telles quelles (partagées par les matières).

Python 3 et numpy (fournis avec Blender) ; aucun accès réseau. Même entrée → mêmes octets.
"""
import json
import struct

import numpy as np

TYPES = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
CODES = {np.dtype(v): k for k, v in TYPES.items()}
COMPOSANTES = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
EXTENSION = 'KHR_mesh_quantization'


def lire_glb(chemin):
    with open(chemin, 'rb') as f:
        octets = f.read()
    magie, version, _ = struct.unpack_from('<4sII', octets, 0)
    if magie != b'glTF' or version != 2:
        raise ValueError(f'{chemin} : pas un glb 2.0')
    lg_json, _ = struct.unpack_from('<II', octets, 12)
    gltf = json.loads(octets[20:20 + lg_json])
    debut = 20 + lg_json
    lg_bin, _ = struct.unpack_from('<II', octets, debut)
    return gltf, octets[debut + 8:debut + 8 + lg_bin]


def ecrire_glb(chemin, gltf, binaire):
    texte = json.dumps(gltf, separators=(',', ':'), ensure_ascii=False).encode('utf-8')
    texte += b' ' * (-len(texte) % 4)
    binaire = bytes(binaire) + b'\0' * (-len(binaire) % 4)
    total = 12 + 8 + len(texte) + 8 + len(binaire)
    with open(chemin, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, total))
        f.write(struct.pack('<I4s', len(texte), b'JSON') + texte)
        f.write(struct.pack('<I4s', len(binaire), b'BIN\0') + binaire)


class Glb:
    def __init__(self, gltf, binaire):
        self.gltf = gltf
        self.ancien = binaire
        self.binaire = bytearray()
        self.vues = []
        self.accesseurs = []

    def lire(self, i):
        """Valeurs d'un accesseur : tableau (nombre, composantes) de son type d'origine."""
        a = self.gltf['accessors'][i]
        v = self.gltf['bufferViews'][a['bufferView']]
        dtype = np.dtype(TYPES[a['componentType']])
        n = COMPOSANTES[a['type']]
        pas = v.get('byteStride') or dtype.itemsize * n
        debut = v.get('byteOffset', 0) + a.get('byteOffset', 0)
        brut = np.frombuffer(self.ancien, dtype=np.uint8, count=pas * (a['count'] - 1) + dtype.itemsize * n,
                             offset=debut) if a['count'] else np.zeros(0, np.uint8)
        if not a['count']:
            return np.zeros((0, n), dtype)
        lignes = np.lib.stride_tricks.as_strided(brut, shape=(a['count'], dtype.itemsize * n), strides=(pas, 1))
        return np.ascontiguousarray(lignes).view(dtype).reshape(a['count'], n)

    def vue(self, octets, pas=None, cible=None):
        self.binaire += b'\0' * (-len(self.binaire) % 4)
        v = {'buffer': 0, 'byteOffset': len(self.binaire), 'byteLength': len(octets)}
        if pas:
            v['byteStride'] = pas
        if cible:
            v['target'] = cible
        self.binaire += octets
        self.vues.append(v)
        return len(self.vues) - 1

    def accesseur(self, valeurs, type_, normalise=False, cible=None, bornes=False):
        """Ajoute les valeurs (nombre, composantes) ; sommets alignés sur 4 octets comme l'exige glTF."""
        n = valeurs.shape[1]
        taille = valeurs.dtype.itemsize * n
        pas = None
        if cible == 34962:
            pas = taille + (-taille % 4)
            lignes = np.zeros((valeurs.shape[0], pas), np.uint8)
            lignes[:, :taille] = valeurs.view(np.uint8).reshape(valeurs.shape[0], taille)
            octets = lignes.tobytes()
            if pas == taille:
                pas = None
        else:
            octets = valeurs.tobytes()
        a = {'bufferView': self.vue(octets, pas, cible), 'componentType': CODES[valeurs.dtype], 'count': valeurs.shape[0],
             'type': type_}
        if normalise:
            a['normalized'] = True
        if bornes:
            a['min'] = valeurs.min(axis=0).tolist()
            a['max'] = valeurs.max(axis=0).tolist()
        self.accesseurs.append(a)
        return len(self.accesseurs) - 1

    def copie(self, i, cible=None):
        a = self.gltf['accessors'][i]
        return self.accesseur(self.lire(i), a['type'], a.get('normalized', False), cible, 'min' in a)


def quantifier(chemin):
    gltf, ancien = lire_glb(chemin)
    g = Glb(gltf, ancien)
    for image in gltf.get('images', []):
        if 'bufferView' in image:
            v = gltf['bufferViews'][image['bufferView']]
            debut = v.get('byteOffset', 0)
            image['bufferView'] = g.vue(ancien[debut:debut + v['byteLength']])

    remise = {}  # maillage → (translation, échelle)
    deja = {}
    for m, maillage in enumerate(gltf.get('meshes', [])):
        positions = [g.lire(p['attributes']['POSITION']) for p in maillage['primitives'] if 'POSITION' in p['attributes']]
        if not positions:
            continue
        tout = np.concatenate(positions).astype(np.float64)
        bas, haut = tout.min(axis=0), tout.max(axis=0)
        echelle = np.full(3, (haut - bas).max() / 65535.0 or 1.0)
        remise[m] = (bas, echelle)
        for p in maillage['primitives']:
            attributs = {}
            for nom, i in p['attributes'].items():
                cle = (i, nom, m)
                if cle not in deja:
                    if nom == 'POSITION':
                        q = np.rint((g.lire(i).astype(np.float64) - bas) / echelle)
                        deja[cle] = g.accesseur(np.clip(q, 0, 65535).astype(np.uint16), 'VEC3', cible=34962, bornes=True)
                    elif nom == 'NORMAL':
                        q = np.rint(np.clip(g.lire(i), -1, 1) * 127).astype(np.int8)
                        deja[cle] = g.accesseur(q, 'VEC3', normalise=True, cible=34962)
                    elif nom.startswith('COLOR_'):
                        a = gltf['accessors'][i]
                        v = g.lire(i).astype(np.float64)
                        if a['componentType'] != 5126:
                            v = v / np.iinfo(TYPES[a['componentType']]).max
                        q = np.rint(np.clip(v, 0, 1) * 255).astype(np.uint8)
                        deja[cle] = g.accesseur(q, a['type'], normalise=True, cible=34962)
                    else:
                        deja[cle] = g.copie(i, 34962)
                attributs[nom] = deja[cle]
            p['attributes'] = attributs
            if 'indices' in p:
                cle = (p['indices'], 'indices', m)
                if cle not in deja:
                    v = g.lire(p['indices'])
                    if v.size and v.max() < 65536:
                        v = v.astype(np.uint16)
                    deja[cle] = g.accesseur(v.reshape(-1, 1), 'SCALAR', cible=34963)
                p['indices'] = deja[cle]

    # Nœuds : le maillage passe dans un enfant qui le remet à l'échelle (les instances partagent le maillage)
    noeuds = gltf.get('nodes', [])
    for noeud in list(noeuds):
        m = noeud.get('mesh')
        if m not in remise:
            continue
        bas, echelle = remise[m]
        del noeud['mesh']
        noeuds.append({'name': noeud.get('name', ''), 'mesh': m, 'translation': bas.tolist(), 'scale': echelle.tolist()})
        noeud.setdefault('children', []).append(len(noeuds) - 1)

    gltf['accessors'] = g.accesseurs
    gltf['bufferViews'] = g.vues
    gltf['buffers'] = [{'byteLength': len(g.binaire)}]
    for cle in ('extensionsUsed', 'extensionsRequired'):
        gltf[cle] = sorted(set(gltf.get(cle, [])) | {EXTENSION})
    ecrire_glb(chemin, gltf, g.binaire)
