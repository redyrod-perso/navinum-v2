/* Dessin en relief (#876) avec le WebGL 2 du navigateur, sans librairie : le strict nécessaire. Aucun moteur si l'appareil n'en a pas. */
export function creerMoteur(toile) {
    const gl = toile.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
    if (!gl) return null;
    const TAILLES = { position: 3, normal: 3, couleur: 3, base: 4 }, NOMS = Object.keys(TAILLES);
    gl.enable(gl.DEPTH_TEST);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE);
    const compiler = (type, code) => {
        const s = gl.createShader(type); gl.shaderSource(s, code); gl.compileShader(s);
        return s;
    };
    return {
        texture(source, { repete = false } = {}) {
            const t = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, t);
            gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
            if (source.pixels) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, source.largeur, source.hauteur, 0, gl.RGBA, gl.UNSIGNED_BYTE, source.pixels);
            else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
            gl.generateMipmap(gl.TEXTURE_2D);
            const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
            if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
            for (const sens of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, sens, repete ? gl.REPEAT : gl.CLAMP_TO_EDGE);
            return t;
        },
        /** Préparé par la carte graphique pendant que la page fait autre chose : rien n'est demandé au programme avant `verifier()`. */
        programme(vs, fs, uniformes) {
            const p = gl.createProgram(), codes = [compiler(gl.VERTEX_SHADER, vs), compiler(gl.FRAGMENT_SHADER, fs)];
            codes.forEach((s) => gl.attachShader(p, s));
            NOMS.forEach((n, i) => gl.bindAttribLocation(p, i, n));
            gl.linkProgram(p);
            return { p, codes, uniformes, textures: {}, places: {} };
        },
        verifier(programme) {
            const { p, codes, uniformes, textures } = programme;
            if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error([gl.getProgramInfoLog(p), ...codes.map((s) => gl.getShaderInfoLog(s))].filter(Boolean).join('\n'));
            programme.places = Object.fromEntries([...uniformes, ...Object.keys(textures)].map((n) => [n, gl.getUniformLocation(p, n)]));
        },
        objet({ indices, ...attributs }, programme, { transparent = false } = {}) {
            const vao = gl.createVertexArray();
            gl.bindVertexArray(vao);
            for (const [n, donnees] of Object.entries(attributs)) {
                const i = NOMS.indexOf(n);
                gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, donnees, gl.STATIC_DRAW);
                gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, TAILLES[n], gl.FLOAT, false, 0, 0);
            }
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
            gl.bindVertexArray(null);
            return { vao, nombre: indices.length, programme, transparent };
        },
        /** Rend la mémoire de la carte graphique. */
        arreter() { gl.getExtension('WEBGL_lose_context')?.loseContext(); },
        taille(l, h) { toile.width = l; toile.height = h; },
        dessiner(objets, valeurs) {
            gl.viewport(0, 0, toile.width, toile.height);
            gl.clearColor(...valeurs.uFond, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            for (const o of objets) {
                const { p, places, textures } = o.programme;
                gl.useProgram(p);
                Object.entries(textures).forEach(([n, t], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(places[n], i); });
                for (const [n, v] of Object.entries(valeurs)) {
                    const ou = places[n];
                    if (!ou) continue;
                    if (typeof v === 'number') gl.uniform1f(ou, v);
                    else if (['uLeves', 'uGros'].includes(n)) gl.uniform1fv(ou, v);
                    else if (v.length === 16) gl.uniformMatrix4fv(ou, false, v);
                    else if (v.length === 4) gl.uniform4fv(ou, v);
                    else gl.uniform3fv(ou, v);
                }
                gl[o.transparent ? 'enable' : 'disable'](gl.BLEND); gl.depthMask(!o.transparent);
                gl.bindVertexArray(o.vao); gl.drawElements(gl.TRIANGLES, o.nombre, gl.UNSIGNED_INT, 0);
            }
            gl.depthMask(true); gl.bindVertexArray(null);
        },
    };
}
