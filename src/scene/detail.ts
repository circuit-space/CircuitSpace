/**
 * The pictures on the home page are drawn from the same models as the app, but at many times the size.
 * While they are being drawn, curves get more segments and printed textures get more pixels.
 */
export const FINE = import.meta.env.DEV && typeof location !== 'undefined' && location.hash === '#shots';
export const seg = (n: number) => (FINE ? n * 4 : n);
export const TEXTURE_SCALE = FINE ? 4 : 1;
