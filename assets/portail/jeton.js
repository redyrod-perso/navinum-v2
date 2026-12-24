/*
 * Jeton d'un visiteur (#600) : son avatar sur une petite toile, prêt à être dessiné sur le chemin animé. Même choix que
 * `pastille()` : avatar dessiné (#404), sinon avatar de la galerie, sinon l'initiale du pseudo.
 */
const COTE = 128;

/** Avatar en image ; `taille` est écrite dans le SVG : sans elle, Firefox ne sait pas le poser sur une toile. */
function adresseAvatar({ avatar, avatarReglages }) {
    if (avatarReglages) {
        return `data:image/svg+xml,${encodeURIComponent(window.NavinumAPI.avatar.dessinerAvatar(avatarReglages, { taille: COTE }))}`;
    }
    return avatar ? `/theme/avatars/${encodeURIComponent(avatar)}.svg` : null;
}

async function charger(adresse) {
    const image = new Image(COTE, COTE);
    image.src = adresse;
    await image.decode();
    return image;
}

/**
 * @param {{pseudo: ?string, avatar: ?string, avatarReglages: ?Object}} visiteur
 * @returns {Promise<HTMLCanvasElement>} toile carrée ; l'initiale si l'image de l'avatar manque
 */
export async function dessinerJeton(visiteur) {
    const toile = Object.assign(document.createElement('canvas'), { width: COTE, height: COTE });
    const ctx = toile.getContext('2d');
    const style = getComputedStyle(document.body);
    ctx.fillStyle = style.getPropertyValue('--nv-joueur-1');
    ctx.fillRect(0, 0, COTE, COTE);
    const adresse = adresseAvatar(visiteur);
    const image = adresse && await charger(adresse).catch(() => null);
    if (image) {
        ctx.drawImage(image, 0, 0, COTE, COTE);
        return toile;
    }
    ctx.fillStyle = style.getPropertyValue('--nv-fond');
    ctx.font = `800 ${COTE * 0.55}px ${style.fontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(([...(visiteur.pseudo || '?')][0]).toUpperCase(), COTE / 2, COTE * 0.54);
    return toile;
}
