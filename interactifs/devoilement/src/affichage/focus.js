/**
 * Focus à l'ouverture du cartel : son titre s'il pose une question (sinon la première réponse paraîtrait choisie, et
 * une touche Entrée ou Espace la validerait), le bouton suivant s'il n'en a pas.
 * @param {Element} cartel
 * @param {boolean} avecQuiz
 */
export function focusCartel(cartel, avecQuiz) {
    cartel.querySelector(avecQuiz ? 'h2' : 'button')?.focus({ preventScroll: avecQuiz });
}
