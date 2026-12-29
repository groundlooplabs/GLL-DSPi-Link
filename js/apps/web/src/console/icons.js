/*
 * The console's own icons, drawn on a 24 by 24 grid with one line width.
 * Filter icons show the shape of the filter itself.
 */

const svg = (d, c = "") => `<svg viewBox="0 0 24 24" aria-hidden="true" class="ic${c}">${d}</svg>`;
const p = (d) => `<path d="${d}"/>`;
const o = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}"/>`;
const b = (x, y, w, h, r = 2) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/>`;

const knob = o(12, 13.5, 5.5) + p("M12 13.5V9.500M4.600 18.500a9.300 9.300 0 1 1 14.800 0");
const cabinet = b(6, 2.5, 12, 19) + o(12, 14.5, 3.8) + o(12, 6.8, 1.3);
const waves = p("M4 10a11.500 11.500 0 0 1 16 0M7.200 13.500a7 7 0 0 1 9.600 0") + o(12, 17.5, 1);
const lamp = p("M8.500 16v-5a3.500 3.500 0 0 1 7 0v5zM10.500 16v5M13.500 16v5M12 2.500V4M5 5.500l1.200 1.200M19 5.500l-1.200 1.200");

const SHAPES = {
  /* Pages */
  play: p("M4 14v-4M8 18V6M12 15V9M16 20V4M20 14v-4"),
  presets: p("M6 3.500h12v17l-6-4.500-6 4.500z"),
  eq: p("M2.500 15c4 0 4-9 8-9s3 12 6 12 2.500-5 5-5"),
  routing: p("M3 6h3.500c5.500 0 5.500 12 11 12H21M3 18h3.500c5.500 0 5.500-12 11-12H21"),
  levels: p("M6 3.500v7M6 15v5.500M12 3.500V5M12 9.500v11M18 3.500v10M18 18v2.500M3.500 12.800h5M9.500 7.200h5M15.500 15.800h5"),
  fx: p("M2.500 12h3L8 6l3 12 2.800-9 2 5 1.500-2h4.200"),
  outputs: cabinet,
  controls: knob,
  system: b(7, 7, 10, 10, 1.5) + p("M10 7V3.500M14 7V3.500M10 20.500V17M14 20.500V17M7 10H3.500M7 14H3.500M20.500 10H17M20.500 14H17"),
  test: o(12, 12, 9) + p("M6.500 12c1.800-5.500 3.700-5.500 5.500 0s3.700 5.500 5.500 0"),
  more: b(4, 4, 6, 6, 1.5) + b(14, 4, 6, 6, 1.5) + b(4, 14, 6, 6, 1.5) + b(14, 14, 6, 6, 1.5),
  /* Actions */
  on: p("M3.500 9.500v5h3.500l5 4v-13l-5 4zM15.500 9.300q2 2.700 0 5.400M18.200 6.800q3.800 5.200 0 10.400"),
  off: p("M3.500 9.500v5h3.500l5 4v-13l-5 4zM16 9.500l5 5M21 9.500l-5 5"),
  undo: p("M8.500 6.500l-4.500 4.500 4.500 4.500M4.500 11H15a4.500 4.500 0 0 1 0 9h-3"),
  save: p("M4.500 4.500h11.500l3.500 3.500v11.500h-15zM8 4.500v5h7v-5M8 19.500v-6h8v6"),
  copy: b(9, 9, 11.5, 11.5) + p("M15 9V5.500a2 2 0 0 0-2-2H5.500a2 2 0 0 0-2 2V13a2 2 0 0 0 2 2H9"),
  paste: b(5, 5, 14, 16) + p("M9 5V3h6v2M9 11.500h6M9 15.500h4"),
  del: p("M4 7h16M9 7V4h6v3M6.500 7l1 13.500h9l1-13.500M10.300 11v5.500M13.700 11v5.500"),
  add: p("M12 5v14M5 12h14"),
  less: p("M5 12h14"),
  edit: p("M4 20l1-4.500L16 4.500l3.500 3.500L8.500 19zM13.500 7l3.500 3.500"),
  load: p("M12 3.500v11M7.500 10.500l4.500 4.500 4.500-4.500M4.500 19.500h15"),
  reset: p("M4.500 12a7.500 7.500 0 1 0 2.400-5.500M4.500 4v5h5"),
  up: p("M12 19.500v-15M6 10.500l6-6 6 6"),
  run: p("M7 4.500l12.500 7.500L7 19.500z"),
  stop: b(6.5, 6.5, 11, 11, 1.5),
  back: p("M14.500 5l-7 7 7 7"),
  link: p("M10 14a4 4 0 0 0 5.700.4l3-3a4 4 0 0 0-5.700-5.700l-1.200 1.200M14 10a4 4 0 0 0-5.700-.4l-3 3A4 4 0 0 0 11 18.300l1.200-1.200"),
  warn: p("M12 3.500L2.500 20h19zM12 10v4.500M12 17.200v.1"),
  flip: o(12, 12, 6.5) + p("M5.500 18.500l13-13"),
  macro: p("M4 6h9M4 12h9M4 18h6M16 13.500l5 3-5 3z"),
  /* Test signals */
  pink: p("M3 13v-2M6 16V8M9 14v-4M12 19V5M15 15V9M18 17V7M21 13.500v-3"),
  sweep: p("M2 12c1.500-7 4.500-7 6 0s3.300 7 4.500 0 2.300-7 3.300 0 1.700 7 2.500 0 1.300-7 2 0 .800 4 1.200 2"),
  sine: p("M2 12c3.300-9 6.700-9 10 0s6.700 9 10 0"),
  check: o(5, 12, 1.6) + o(11, 12, 1.6) + o(17, 12, 1.6) + p("M20 7.500q3 4.500 0 9"),
  /* Inputs */
  usb: p("M12 18.500V4M9.800 6.500L12 3.500l2.200 3M12 15.500l-5-3v-2.200M12 12.800l5-3V8.500") + o(12, 20, 1.5) + o(7, 9, 1.3) + b(15.7, 5.5, 2.6, 2.6, .3),
  spdif: o(12, 12, 8.5) + o(12, 12, 4) + o(12, 12, .6),
  i2s: p("M2 16.500h3v-9h4.500v9H14v-9h4.500v9H22"),
  bt: p("M7 7.500l10 9-5 4.500V3l5 4.500-10 9"),
  waves,
  input: p("M3.500 12h11M10.500 8l4 4-4 4M19.500 4.500v15"),
  /* Speakers */
  speaker: cabinet,
  woofer: o(12, 12, 9) + o(12, 12, 5.5) + o(12, 12, 1.8),
  mid: o(12, 12, 7.5) + o(12, 12, 2.5),
  tweeter: b(4.5, 4.5, 15, 15, 3) + o(12, 12, 3.2) + p("M7.500 7.500v.1M16.500 7.500v.1M7.500 16.500v.1M16.500 16.500v.1"),
  sub: b(2.5, 4, 19, 16) + o(12, 12, 5.5) + o(12, 12, 1.6),
  phones: p("M4 15v-3a8 8 0 0 1 16 0v3") + b(3, 14, 4.5, 6.5, 1.5) + b(16.5, 14, 4.5, 6.5, 1.5),
  /* Effects */
  tone: p("M3.500 7.500h9M18 7.500h2.500M3.500 16.500H6M11.500 16.500h9") + o(15.3, 7.5, 2.7) + o(8.7, 16.5, 2.7),
  loud: p("M3 8.500v7h3l5 4v-15l-5 4zM14.500 9.500q1.800 2.500 0 5M17 7q3.700 5 0 10M19.500 4.500q5.500 7.500 0 15"),
  lev: p("M3.500 12h17M12 2.500V8M9.300 5.500L12 8.200l2.700-2.700M12 21.500V16M9.300 18.500l2.700-2.700 2.700 2.700"),
  subh: p("M2 12c3.300-10 6.700-10 10 0s6.700 10 10 0"),
  psy: p("M2.500 8.500C4 4.500 5.500 4.500 7 8.500s3 4 4.500 0 3-4 4.500 0 3 4 4.500 0M3 18.500h2M8 18.500h2M13 18.500h2M18 18.500h2"),
  tube: p("M7.500 16.500V8a4.500 4.500 0 0 1 9 0v8.500zM5.500 16.500h13M9 16.500V21M12 16.500V21M15 16.500V21M10 12.500h4M12 12.500V8.500"),
  cross: "",
  spat: p("M12 4.500v15M8.500 8L4 12l4.500 4M15.500 8l4.500 4-4.500 4"),
  up5: o(12, 13, 2) + o(12, 4, 1.6) + o(4.5, 7.5, 1.6) + o(19.5, 7.5, 1.6) + o(6, 18.5, 1.6) + o(18, 18.5, 1.6),
  /* Parts wired to the board */
  enc: knob,
  pot: knob,
  btn: o(12, 12, 8.5) + o(12, 12, 4.5),
  sw: b(2.5, 6.5, 19, 11, 5.5) + o(8, 12, 2.6),
  led: lamp,
  pwm: lamp,
  ir: b(7.5, 2.5, 9, 19, 2.5) + o(12, 7.5, 1.8) + p("M10.500 12.500h3M10.500 15.500h3"),
  disp: b(2.5, 5, 19, 14) + p("M6.500 10h7M6.500 14h10"),
  aux: p("M12 3v8.500M7.300 6.300a7.500 7.500 0 1 0 9.400 0"),
  dim: o(12, 12, 4) + p("M12 3v2.500M12 18.500V21M3 12h2.500M18.500 12H21M5.600 5.600l1.800 1.800M16.600 16.600l1.800 1.800M5.600 18.400l1.800-1.800M16.600 7.400l1.800-1.800"),
};
SHAPES.cross = SHAPES.phones;

/** Every icon by name, as markup. */
export const ICON = Object.fromEntries(Object.entries(SHAPES).map(([k, d]) => [k, svg(d)]));

const HALF = "M2 8h9c5 0 6.500 4 8.500 11", RISE = "M22 8h-9c-5 0-6.500 4-8.500 11";
const FILTERS = {
  pk: "M2 17h4c3.500 0 3-11 6-11s2.500 11 6 11h4",
  no: "M2 7h5.500C11 7 10.500 19 12 19s1-12 4.500-12H22",
  ls: "M2 7h4c5 0 5 9 10 9h6",
  hs: "M22 7h-4c-5 0-5 9-10 9H2",
  lp: HALF, hp: RISE,
  ls1: "M2 8c8 0 11 8 20 8", hs1: "M22 8c-8 0-11 8-20 8",
  lp1: "M2 8c9 0 13 4 19 10", hp1: "M22 8C13 8 9 12 3 18",
  ap: "M2 12h20M8 6.500C15 6.500 9 17.500 16 17.500", ap1: "M2 12h20M7 7.500c6 0 5 9 11 9",
  lt: "M2 18c5-1 5-10 10-10h10M8 18c4 0 5-3 6-6",
};
/** The icon of a filter type. */
export const filterIcon = (t) => svg(p(FILTERS[t]), " fi");

/** The icon of an input, by DSPi's source number. */
export const sourceIcon = (n) => ICON[["usb", "spdif", "i2s", "spdif", "spdif", "spdif", "spdif", "bt", "waves", "waves"][n] ?? "input"];

/** The icon of an output, from what it was named. */
export const speakerIcon = (name) =>
  ICON[/sub/i.test(name) ? "sub" : /woof|bass|low/i.test(name) ? "woofer" : /tweet|high|treb/i.test(name) ? "tweeter" : /mid/i.test(name) ? "mid" : /head|phone/i.test(name) ? "phones" : "speaker"];

/**
 * A loudspeaker set drawn as cabinets.
 *
 * @param drivers The radii of the main cabinet's drivers, from the top.
 * @param sub Whether a subwoofer stands beside it.
 */
export function cabinets(drivers, sub) {
  let y = 7, d = "";
  for (const r of drivers) {
    y += r;
    d += o(17, y, r) + o(17, y, r / 3);
    y += r + 4;
  }
  const h = y - 1;
  d = b(4, 3, 26, h, 3) + d;
  if (sub) d += b(36, h - 25, 28, 28, 3) + o(50, h - 11, 9) + o(50, h - 11, 3);
  return `<svg viewBox="0 0 ${sub ? 68 : 34} ${h + 6}" height="${h + 6}" aria-hidden="true" class="cab">${d}</svg>`;
}
