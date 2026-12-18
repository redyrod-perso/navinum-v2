/**
 * `test` des parties automatiques : celui de Playwright, plus le ménage après chaque partie. Les navigateurs des
 * joueurs sont fermés même quand la partie échoue (sinon ils continuent de jouer pendant les parties suivantes et
 * faussent leurs mesures).
 */
import { test as base, expect } from '@playwright/test';
import { fermerTout } from './navinum.js';

export const test = base.extend({
    menage: [async ({}, use) => {
        await use();
        await fermerTout();
    }, { auto: true }],
});

export { expect };
