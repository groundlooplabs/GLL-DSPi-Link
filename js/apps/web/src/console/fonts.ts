/*
 * Saira by Omnibus-Type, under the SIL Open Font License (font/OFL.txt), cut
 * down to one width, weights 400 to 700 and the letters of European languages.
 * It travels inside the script, so a hub needs to serve no extra file for it.
 */

import latinExt from "./font/saira-latin-ext.woff2?inline";
import latin from "./font/saira-latin.woff2?inline";

const face = (url: string, range: string) =>
  `@font-face{font-family:Saira;font-weight:400 700;font-display:block;src:url(${url}) format("woff2");unicode-range:${range}}`;

export const fontCss =
  face(latin, "U+20-7E,U+A0-FF,U+2013-2014,U+2018-2019,U+201C-201D,U+2026,U+2212") +
  face(latinExt, "U+100-17F,U+218-21B");
