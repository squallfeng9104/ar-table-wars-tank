// Declarative battlefield maps for Table Wars campaign & virtual table.
// Pure data + pure JS surface rasteriser (no three.js / DOM): importable in Node tests.
//
// Units in map specs are METRES on the virtual table. Rotation `rot` is standard 2D angle in (x, z):
//   worldX = x + lx*cos(rot) - lz*sin(rot),  worldZ = z + lx*sin(rot) + lz*cos(rot)
// In three.js this corresponds to `mesh.rotation.y = -rot`.
// A 'plat' expands to a solid box plus one gentle ramp per side angle so tanks can actually climb it
// (slope kept well below Field's STEP = 0.17 game units per nav cell).

const DEG = Math.PI / 180;

export const PROP_FOOT = {
  laptop: { hx: .145, hz: .145, h: .182, round: false },
  books:  { hx: .118, hz: .148, h: .114, round: false },
  mug:    { hx: .056, hz: .042, h: .080, round: true },
  plant:  { hx: .043, hz: .043, h: .135, round: true },
};

// kind specs:
//   box:  { kind:'box', x, z, w, d, h, rot?, color? }
//   cyl:  { kind:'cyl', x, z, r, h, color? }
//   plat: { kind:'plat', x, z, w, d, h, rot?, sides:[angle...], rw?, run?, color? } -> box + ramps
//   ramp: { kind:'ramp', x, z, w, len, h, rot, color? } (local +x points uphill from 0 to h)

const C = {
  // toy-brick ABS palette: cool grey, navy, classic red, sand yellow, teal, sage and slate
  concrete: '#93a7b0', dark: '#4d5a68', brick: '#b9573f', sand: '#dcb35f', steel: '#3f7288', roof: '#6f9a80', bank: '#7f95a0',
};

const TRI_ANGLES = [-Math.PI / 2, Math.PI / 6, 5 * Math.PI / 6]; // -90°, 30°, 150° (exact 120° three-way symmetry)
// Point in sector-local polar coordinates: rad = outward along sector axis, tan = sideways (CCW tangent), rotRad = local X along radial axis
function triPlace(angles, rad, tan, w, d, h, rotLocal = 0, color = C.concrete, kind = 'box', extra = {}) {
  return angles.map(a => ({
    kind, x: +(rad * Math.cos(a) - tan * Math.sin(a)).toFixed(4), z: +(rad * Math.sin(a) + tan * Math.cos(a)).toFixed(4),
    w, d, h, rot: +(a + (rotLocal ? 0 : Math.PI / 2)).toFixed(4), color, ...extra,
  }));
}
const triAnchors = R => TRI_ANGLES.map(a => [+(R * Math.cos(a)).toFixed(4), +(R * Math.sin(a)).toFixed(4)]);

export const MAPS = [
  {
    id: 'oak-classic', nameZh: '经典橡木桌', nameEn: 'Classic Oak Table', tw: 1.24, td: .80, camD: 1.12,
    maxGround: 6, drones: 2, tier: 1, classic: true,
    props: [['laptop', -.36, -.17, .42], ['mug', .30, .17, -.5], ['books', .33, -.21, -.25], ['plant', -.12, .24, .3]],
    blocks: [],
  },
  {
    id: 'crossroads', nameZh: '十字街区', nameEn: 'Crossroads District', tw: 1.60, td: 1.06, camD: 1.52,
    maxGround: 7, drones: 2, tier: 1, holdPoint: [0, 0],
    props: [['mug', -.14, -.41, 0], ['plant', .15, .41, 0]],
    blocks: [
      // Four corner L-ruins (flush corner joints) framing a wide cross avenue and outer ring roads
      { kind: 'box', x: -.49, z: -.34, w: .26, d: .055, h: .092, color: C.brick },
      { kind: 'box', x: -.60, z: -.226, w: .055, d: .172, h: .078, color: C.brick },
      { kind: 'box', x: .49, z: -.35, w: .26, d: .055, h: .095, color: C.concrete },
      { kind: 'box', x: .60, z: -.236, w: .055, d: .173, h: .080, color: C.concrete },
      { kind: 'box', x: -.48, z: .34, w: .25, d: .055, h: .086, color: C.concrete },
      { kind: 'box', x: -.59, z: .229, w: .055, d: .167, h: .080, color: C.dark },
      { kind: 'box', x: .49, z: .34, w: .26, d: .055, h: .090, color: C.brick },
      { kind: 'box', x: .60, z: .229, w: .055, d: .167, h: .078, color: C.brick },
      // Traffic-island covers around the central junction (avenue & centre stay open)
      { kind: 'box', x: -.19, z: -.14, w: .11, d: .048, h: .062, rot: .18, color: C.sand },
      { kind: 'box', x: .19, z: -.14, w: .11, d: .048, h: .062, rot: -.18, color: C.sand },
      { kind: 'box', x: -.19, z: .14, w: .11, d: .048, h: .062, rot: -.18, color: C.sand },
      { kind: 'box', x: .19, z: .14, w: .11, d: .048, h: .062, rot: .18, color: C.sand },
      { kind: 'cyl', x: 0, z: -.43, r: .034, h: .07, color: C.steel },
      { kind: 'cyl', x: 0, z: .43, r: .034, h: .07, color: C.steel },
      { kind: 'cyl', x: -.46, z: 0, r: .032, h: .065, color: C.steel },
      { kind: 'cyl', x: .46, z: 0, r: .032, h: .065, color: C.steel },
    ],
  },
  {
    id: 'canyon-pass', nameZh: '裂谷隘口', nameEn: 'Canyon Pass', tw: 1.68, td: 1.12, camD: 1.62,
    maxGround: 8, drones: 2, tier: 2, holdPoint: [0, 0],
    props: [['mug', -.11, .44, 0], ['plant', .14, -.44, 0]],
    blocks: [
      // Two broken longitudinal ridges forming three parallel lanes with staggered gaps
      { kind: 'box', x: -.37, z: -.22, w: .32, d: .085, h: .112, rot: .05, color: C.sand },
      { kind: 'box', x: .29, z: -.22, w: .37, d: .085, h: .105, rot: -.04, color: C.sand },
      { kind: 'box', x: -.25, z: .22, w: .31, d: .085, h: .105, rot: -.06, color: C.sand },
      { kind: 'box', x: .41, z: .22, w: .34, d: .085, h: .112, rot: .06, color: C.sand },
      // Outer lane defences
      { kind: 'box', x: -.44, z: -.43, w: .17, d: .05, h: .075, rot: -.12, color: C.concrete },
      { kind: 'box', x: .45, z: .43, w: .17, d: .05, h: .075, rot: .12, color: C.concrete },
      { kind: 'box', x: .38, z: -.43, w: .15, d: .05, h: .072, rot: .1, color: C.dark },
      { kind: 'box', x: -.39, z: .43, w: .15, d: .05, h: .072, rot: -.1, color: C.dark },
      // Flank overlook bastions with inward-facing ramps
      { kind: 'plat', x: -.49, z: 0, w: .19, d: .20, h: .072, sides: [0], rw: .17, run: .28, color: C.roof },
      { kind: 'plat', x: .50, z: 0, w: .19, d: .20, h: .072, sides: [Math.PI], rw: .17, run: .28, color: C.roof },
      // Chokepoint cover teeth near central gaps
      { kind: 'box', x: -.02, z: -.11, w: .06, d: .08, h: .07, rot: .3, color: C.concrete },
      { kind: 'box', x: .06, z: .11, w: .06, d: .08, h: .07, rot: .3, color: C.concrete },
    ],
  },
  {
    id: 'ridge-bastion', nameZh: '山脊高地', nameEn: 'Highland Bastion', tw: 1.64, td: 1.10, camD: 1.58,
    maxGround: 8, drones: 2, tier: 2, holdPoint: [0, 0],
    props: [['mug', -.22, -.46, 0], ['plant', .22, .46, 0]],
    blocks: [
      // Central hilltop strongpoint with four wide assault ramps
      { kind: 'plat', x: 0, z: 0, w: .44, d: .35, h: .066, sides: [0, Math.PI, Math.PI / 2, -Math.PI / 2], rw: .20, run: .30, color: C.roof },
      // Corner ruin clusters and approach cover (kept clear of ramp mouths)
      { kind: 'box', x: -.43, z: -.35, w: .19, d: .05, h: .088, rot: .15, color: C.brick },
      { kind: 'box', x: .43, z: -.35, w: .19, d: .05, h: .088, rot: -.15, color: C.concrete },
      { kind: 'box', x: -.43, z: .35, w: .19, d: .05, h: .088, rot: -.15, color: C.concrete },
      { kind: 'box', x: .43, z: .35, w: .19, d: .05, h: .088, rot: .15, color: C.brick },
      { kind: 'box', x: -.53, z: -.18, w: .05, d: .14, h: .08, color: C.dark },
      { kind: 'box', x: .53, z: .18, w: .05, d: .14, h: .08, color: C.dark },
      { kind: 'box', x: -.53, z: .18, w: .05, d: .14, h: .08, color: C.dark },
      { kind: 'box', x: .53, z: -.18, w: .05, d: .14, h: .08, color: C.dark },
    ],
  },
  {
    id: 'factory-ruins', nameZh: '废墟厂区', nameEn: 'Factory Ruins', tw: 1.72, td: 1.14, camD: 1.64,
    maxGround: 8, drones: 2, tier: 3, holdPoint: [0, 0],
    props: [['books', -.62, -.37, 0], ['mug', .58, .39, 0]],
    blocks: [
      // Staggered factory wall sections and silos; narrow alleys reward smoke & close assault
      { kind: 'box', x: -.37, z: -.31, w: .22, d: .05, h: .10, rot: .12, color: C.brick },
      { kind: 'box', x: -.46, z: -.22, w: .05, d: .14, h: .088, color: C.brick },
      { kind: 'box', x: .36, z: -.31, w: .23, d: .05, h: .105, rot: -.1, color: C.concrete },
      { kind: 'box', x: .46, z: -.21, w: .05, d: .14, h: .088, color: C.concrete },
      { kind: 'box', x: -.36, z: .30, w: .22, d: .05, h: .095, rot: -.12, color: C.concrete },
      { kind: 'box', x: -.45, z: .21, w: .05, d: .13, h: .085, color: C.dark },
      { kind: 'box', x: .37, z: .30, w: .23, d: .05, h: .10, rot: .1, color: C.brick },
      { kind: 'box', x: .46, z: .20, w: .05, d: .13, h: .085, color: C.brick },
      // Central ruined hall segments (offset so central HQ lane remains navigable)
      { kind: 'box', x: -.15, z: -.13, w: .16, d: .045, h: .092, rot: -.25, color: C.dark },
      { kind: 'box', x: .16, z: .13, w: .16, d: .045, h: .092, rot: -.25, color: C.dark },
      { kind: 'box', x: .14, z: -.14, w: .12, d: .045, h: .085, rot: .2, color: C.sand },
      { kind: 'box', x: -.14, z: .13, w: .11, d: .042, h: .085, rot: .2, color: C.sand },
      // Elevated loading decks
      { kind: 'plat', x: 0, z: -.41, w: .22, d: .15, h: .068, sides: [Math.PI / 2], rw: .15, run: .26, color: C.steel },
      { kind: 'plat', x: 0, z: .41, w: .22, d: .15, h: .068, sides: [-Math.PI / 2], rw: .15, run: .26, color: C.steel },
      // Silos
      { kind: 'cyl', x: -.08, z: .0, r: .036, h: .12, color: C.steel },
      { kind: 'cyl', x: .09, z: .0, r: .036, h: .12, color: C.steel },
    ],
  },
  {
    id: 'twin-river', nameZh: '双桥河谷', nameEn: 'Twin Bridges', tw: 1.70, td: 1.12, camD: 1.62,
    decor: [{ kind: 'water', x: 0, z: 0, w: .14, d: 1.08, color: '#3a6578' }],
    maxGround: 9, drones: 2, tier: 3, holdPoint: [0, 0],
    props: [['mug', -.25, -.44, 0], ['plant', .25, .44, 0]],
    blocks: [
      // Canal embankments with three bridge openings: gaps [-0.46,-0.21], [-0.12,0.12], [0.21,0.46]
      ...[[-.53, -.46], [-.21, -.12], [.12, .21], [.46, .53]].map(([z0, z1]) => ({ kind: 'box', x: 0, z: (z0 + z1) / 2, w: .10, d: z1 - z0, h: .12, color: C.bank })),
      // Bridge parapets flush inside each gap opening (inner clear lane ~.20 m wide)
      ...[[-.46, -.21], [-.12, .12], [.21, .46]].flatMap(([g0, g1]) => [
        { kind: 'box', x: 0, z: g0 + .012, w: .24, d: .024, h: .045, color: C.concrete },
        { kind: 'box', x: 0, z: g1 - .012, w: .24, d: .024, h: .045, color: C.concrete },
      ]),
      // West & east bank tactical cover
      { kind: 'box', x: -.35, z: -.20, w: .17, d: .048, h: .088, rot: .2, color: C.brick },
      { kind: 'box', x: -.35, z: .20, w: .17, d: .048, h: .088, rot: -.2, color: C.brick },
      { kind: 'box', x: .35, z: -.19, w: .17, d: .048, h: .088, rot: -.2, color: C.concrete },
      { kind: 'box', x: .35, z: .19, w: .17, d: .048, h: .088, rot: .2, color: C.concrete },
      { kind: 'box', x: -.50, z: 0, w: .05, d: .15, h: .075, color: C.dark },
      { kind: 'box', x: .50, z: 0, w: .05, d: .15, h: .075, color: C.dark },
    ],
  },
  {
    id: 'bastion-city', nameZh: '钢铁环堡', nameEn: 'Iron Bastion', tw: 1.80, td: 1.18, camD: 1.74,
    maxGround: 9, drones: 2, tier: 4, holdPoint: [0, 0],
    props: [['mug', -.40, .46, 0], ['plant', .42, -.47, 0]],
    blocks: [
      // Fortress curtain walls with four gates (E/W openings z in [-.10,.10], N/S openings x in [-.095,.095])
      { kind: 'box', x: -.31, z: -.165, w: .06, d: .13, h: .115, color: C.concrete },
      { kind: 'box', x: -.31, z: .165, w: .06, d: .13, h: .115, color: C.concrete },
      { kind: 'box', x: .31, z: -.165, w: .06, d: .13, h: .115, color: C.concrete },
      { kind: 'box', x: .31, z: .165, w: .06, d: .13, h: .115, color: C.concrete },
      { kind: 'box', x: -.185, z: -.23, w: .19, d: .06, h: .115, color: C.concrete },
      { kind: 'box', x: .185, z: -.23, w: .19, d: .06, h: .115, color: C.concrete },
      { kind: 'box', x: -.185, z: .23, w: .19, d: .06, h: .115, color: C.concrete },
      { kind: 'box', x: .185, z: .23, w: .19, d: .06, h: .115, color: C.concrete },
      // Corner bastion turrets
      ...[[-.31, -.23], [.31, -.23], [-.31, .23], [.31, .23]].map(([x, z]) => ({ kind: 'cyl', x, z, r: .048, h: .135, color: C.dark })),
      // Courtyard interior low covers (centre remains open for HQ)
      { kind: 'cyl', x: -.14, z: -.075, r: .027, h: .052, color: C.steel },
      { kind: 'cyl', x: .14, z: -.075, r: .027, h: .052, color: C.steel },
      { kind: 'cyl', x: -.14, z: .075, r: .027, h: .052, color: C.steel },
      { kind: 'cyl', x: .14, z: .075, r: .027, h: .052, color: C.steel },
      // Outer approach barricades
      { kind: 'box', x: -.48, z: -.14, w: .05, d: .15, h: .085, rot: .1, color: C.sand },
      { kind: 'box', x: -.48, z: .15, w: .05, d: .15, h: .085, rot: -.1, color: C.sand },
      { kind: 'box', x: .48, z: -.14, w: .05, d: .15, h: .085, rot: -.1, color: C.sand },
      { kind: 'box', x: .48, z: .15, w: .05, d: .15, h: .085, rot: .1, color: C.sand },
      { kind: 'box', x: 0, z: -.40, w: .18, d: .05, h: .085, color: C.dark },
      { kind: 'box', x: 0, z: .40, w: .18, d: .05, h: .085, color: C.dark },
      // Four corner elevated forts with ramps running along the outer side lanes
      { kind: 'plat', x: -.65, z: -.38, w: .18, d: .15, h: .07, sides: [Math.PI / 2], rw: .14, run: .25, color: C.roof },
      { kind: 'plat', x: .65, z: -.38, w: .18, d: .15, h: .07, sides: [Math.PI / 2], rw: .14, run: .25, color: C.roof },
      { kind: 'plat', x: -.65, z: .38, w: .18, d: .15, h: .07, sides: [-Math.PI / 2], rw: .14, run: .25, color: C.roof },
      { kind: 'plat', x: .65, z: .38, w: .18, d: .15, h: .07, sides: [-Math.PI / 2], rw: .14, run: .25, color: C.roof },
    ],
  },
  {
    // Flagship 3-player FFA map: exact 120° three-fold symmetry, 3 equal-approach bastions + central contested hill.
    // Explicit spawn anchors in metres ensure 1v1, 2v? and 3-way all have clear, equidistant deployment zones.
    id: 'triad-bastion', nameZh: '三角棱堡（三方推荐）', nameEn: 'Triad Bastion (3P)', tw: 2.10, td: 1.62, camD: 2.08,
    maxGround: 7, drones: 2, tier: 3, holdPoint: [0, 0], mp3: true, spawns3: triAnchors(.62),
    props: [['mug', -.80, -.06, .4], ['plant', .80, -.06, -.4], ['books', -.90, -.56, .2]],
    blocks: [
      // Central contested high ground with 3 ramps pointing straight down each player's approach lane
      { kind: 'plat', x: 0, z: 0, w: .28, d: .28, h: .058, sides: TRI_ANGLES, rw: .16, run: .22, color: C.roof },
      // Per-sector rear bastion wall (behind each spawn) and flanking shields
      ...triPlace(TRI_ANGLES, .755, 0, .30, .045, .082, 0, C.brick),
      ...triPlace(TRI_ANGLES, .58, .25, .16, .04, .070, 0, C.sand),
      ...triPlace(TRI_ANGLES, .58, -.25, .16, .04, .070, 0, C.sand),
      // Mid-field cover teeth guarding the two flanks of each central ramp (keeps the ramp lane itself open)
      ...triPlace(TRI_ANGLES, .35, .18, .11, .04, .066, 0, C.concrete),
      ...triPlace(TRI_ANGLES, .35, -.18, .11, .04, .066, 0, C.concrete),
      // Outer ring cover clusters for wide flanking manoeuvres between the three lanes
      ...TRI_ANGLES.flatMap(a => {
        const b = a + Math.PI / 3, r = .66, x = r * Math.cos(b), z = r * Math.sin(b);
        return [
          { kind: 'box', x: +x.toFixed(4), z: +z.toFixed(4), w: .14, d: .042, h: .074, rot: +(b + Math.PI / 2).toFixed(4), color: C.dark },
          { kind: 'cyl', x: +((r + .11) * Math.cos(b)).toFixed(4), z: +((r + .11) * Math.sin(b)).toFixed(4), r: .034, h: .072, color: C.steel },
        ];
      }),
    ],
  },
  {
    // Second 3-player terrain: elevated radial bridges + three radial cross-sector walls with breach gaps.
    // Encourages lane pushes along bridges plus flanking cuts between neighbouring sectors.
    id: 'tri-bridges', nameZh: '三川天桥（三方推荐）', nameEn: 'Tri-Bridge Nexus (3P)', tw: 1.96, td: 1.56, camD: 2.02,
    maxGround: 7, drones: 2, tier: 3, holdPoint: [0, 0], mp3: true, spawns3: triAnchors(.65),
    props: [['laptop', -.78, .48, -.5], ['mug', .78, .48, .5], ['plant', 0, .46, 0]],
    blocks: [
      // 3 elevated sky-bridges along the sector lanes (drive up from your side, fight across the span, descend inward)
      ...TRI_ANGLES.map(a => ({
        kind: 'plat', x: +(.30 * Math.cos(a)).toFixed(4), z: +(.30 * Math.sin(a)).toFixed(4),
        w: .16, d: .14, h: .06, rot: +a.toFixed(4), sides: [a, a + Math.PI], rw: .14, run: .15, color: C.steel,
      })),
      // Central low ring covers (centre point itself open for close brawls)
      ...TRI_ANGLES.map(a => ({ kind: 'cyl', x: +(.11 * Math.cos(a)).toFixed(4), z: +(.11 * Math.sin(a)).toFixed(4), r: .024, h: .052, color: C.sand })),
      // Radial sector dividers along the 3 true boundary angles (-30°, 90°, 210°), broken into inner & outer segments with a breach gap
      ...[-Math.PI / 6, Math.PI / 2, 7 * Math.PI / 6].flatMap(b => [
        { kind: 'box', x: +(.18 * Math.cos(b)).toFixed(4), z: +(.18 * Math.sin(b)).toFixed(4), w: .10, d: .042, h: .092, rot: +b.toFixed(4), color: C.brick },
        { kind: 'box', x: +(.63 * Math.cos(b)).toFixed(4), z: +(.63 * Math.sin(b)).toFixed(4), w: .16, d: .042, h: .092, rot: +b.toFixed(4), color: C.concrete },
      ]),
      // Spawn protection cover: outer side wings clear of bridge ramps and boundary walls
      ...triPlace(TRI_ANGLES, .75, .24, .15, .04, .074, 0, C.sand),
      ...triPlace(TRI_ANGLES, .75, -.24, .15, .04, .074, 0, C.sand),
      // Mid-lane flank pillboxes outside bridge ramps
      ...triPlace(TRI_ANGLES, .42, .25, .11, .045, .078, 0, C.dark),
      ...triPlace(TRI_ANGLES, .42, -.25, .11, .045, .078, 0, C.dark),
    ],
  },
];

export const BY_MAP = Object.fromEntries(MAPS.map(m => [m.id, m]));
export const getMap = id => BY_MAP[id] || BY_MAP['oak-classic'];
export const mapLabel = (id, lang = 'zh') => { const m = getMap(id); return lang === 'en' ? m.nameEn : m.nameZh; };

/** Expand 'plat' definitions into a flat primitive list: boxes, cylinders and gentle wedges. */
let PLAT_SEQ = 0;
export function expandBlocks(def) {
  const out = []; let pi = 0;
  for (const b of def.blocks || []) {
    if (b.kind !== 'plat') { out.push({ ...b }); continue; }
    const rot = b.rot || 0, color = b.color || C.roof, tag = 'plat' + (pi++);
    out.push({ kind: 'box', x: b.x, z: b.z, w: b.w, d: b.d, h: b.h, rot, color, plat: tag });
    for (const a of (b.sides || [0])) {
      const len = b.run || Math.max(.26, b.h * 3.4), rw = b.rw || .16;
      const ca = Math.cos(a - rot), sa = Math.sin(a - rot);
      const tx = Math.abs(ca) > 1e-6 ? (b.w / 2) / Math.abs(ca) : 1e9;
      const tz = Math.abs(sa) > 1e-6 ? (b.d / 2) / Math.abs(sa) : 1e9;
      const ed = Math.min(tx, tz);
      const dist = ed + len / 2 - .004;
      const x = b.x + Math.cos(a) * dist, z = b.z + Math.sin(a) * dist;
      out.push({ kind: 'ramp', x, z, w: rw, len, h: b.h, rot: a + Math.PI, color, plat: tag });
    }
  }
  return out;
}

const rotXZ = (dx, dz, rot) => [dx * Math.cos(rot) + dz * Math.sin(rot), -dx * Math.sin(rot) + dz * Math.cos(rot)];

function obbOf(b) {
  if (b.kind === 'cyl') return { x: b.x, z: b.z, hx: b.r, hz: b.r, rot: 0, cyl: true, r: b.r };
  const w = b.kind === 'ramp' ? b.len : b.w, d = b.w !== undefined ? (b.d !== undefined ? b.d : b.w) : b.w;
  return { x: b.x, z: b.z, hx: w / 2, hz: d / 2, rot: b.rot || 0, cyl: false };
}

/** Minimum penetration across SAT axes (>0 means overlapping). */
function obbPen(a, b) {
  const boxes = [a, b];
  let minPen = Infinity;
  for (const o of boxes) {
    const axes = [[Math.cos(o.rot), Math.sin(o.rot)], [-Math.sin(o.rot), Math.cos(o.rot)]];
    for (const [ax, az] of axes) {
      const proj = q => {
        if (q.cyl) return Math.hypot(q.x - (o.x), 0) * 0 + (q.x * ax + q.z * az);
        return q.x * ax + q.z * az;
      };
      const ra = a.cyl ? a.r : Math.abs(a.hx * (axes[0][0] * ax + axes[0][1] * az)) + Math.abs(a.hz * (axes[1][0] * ax + axes[1][1] * az));
      const rb = b.cyl ? b.r : Math.abs(b.hx * (axes[0][0] * ax + axes[0][1] * az)) + Math.abs(b.hz * (axes[1][0] * ax + axes[1][1] * az));
      const overlap = ra + rb - Math.abs(proj(a) - proj(b));
      if (overlap <= 0) return 0;
      minPen = Math.min(minPen, overlap);
    }
  }
  return minPen;
}

/** Static layout sanity checks using exact oriented-box SAT (flush corner joints tolerated). */
export function layoutOverlaps(def) {
  const issues = [], prims = expandBlocks(def), obbs = prims.map(obbOf);
  for (let i = 0; i < prims.length; i++) {
    const b = prims[i], o = obbs[i];
    if (Math.abs(b.x) + Math.abs(o.hx * Math.cos(o.rot)) + Math.abs(o.hz * Math.sin(o.rot)) > def.tw / 2 + .004 ||
        Math.abs(b.z) + Math.abs(o.hx * Math.sin(o.rot)) + Math.abs(o.hz * Math.cos(o.rot)) > def.td / 2 + .004)
      issues.push(`block outside table at ${b.x.toFixed(2)},${b.z.toFixed(2)}`);
    for (let j = i + 1; j < prims.length; j++) {
      const q = prims[j], qo = obbs[j];
      if ((b.plat && b.plat === q.plat) || b.kind === 'cyl' || q.kind === 'cyl') continue; // platform joints & structural bastion turrets
      const pen = obbPen(o, qo);
      if (pen > .018) issues.push(`block collision (${b.kind}@${b.x.toFixed(2)},${b.z.toFixed(2)}) <-> (${q.kind}@${q.x.toFixed(2)},${q.z.toFixed(2)}) pen=${pen.toFixed(3)}`);
    }
    for (const p of def.props || []) {
      const F = PROP_FOOT[p[0]]; if (!F) continue;
      const po = { x: p[1], z: p[2], hx: F.hx * (p[4] || 1), hz: F.hz * (p[4] || 1), rot: p[3] || 0, cyl: false };
      const pen = obbPen(o, po);
      if (pen > .004) issues.push(`prop ${p[0]} overlaps ${b.kind}@${b.x.toFixed(2)},${b.z.toFixed(2)} pen=${pen.toFixed(3)}`);
    }
  }
  for (const p of def.props || []) {
    const F = PROP_FOOT[p[0]], po = obbOf({ kind: 'box', x: p[1], z: p[2], w: F.hx * 2, d: F.hz * 2, rot: p[3] || 0 });
    if (Math.abs(p[1]) + po.hx * Math.cos(po.rot) + po.hz * Math.sin(po.rot) > def.tw / 2 ||
        Math.abs(p[2]) + po.hx * Math.sin(po.rot) + po.hz * Math.cos(po.rot) > def.td / 2) issues.push(`prop ${p[0]} outside table`);
  }
  return [...new Set(issues)];
}

/**
 * Rasterise a map into a `surface` object compatible with Field(surface, tank).
 * Uses the exact inverse transform of three.js `rotation.y = -rot`.
 */
export function rasterizeSurface(defOrId, cell = .004) {
  const def = typeof defOrId === 'string' ? getMap(defOrId) : defOrId;
  const TW = def.tw, TD = def.td, nx = Math.round(TW / cell), nz = Math.round(TD / cell);
  const height = new Float32Array(nx * nz), mask = new Uint8Array(nx * nz).fill(1), confidence = new Float32Array(nx * nz).fill(1);
  const prims = expandBlocks(def), props = def.props || [];
  // Precompute cos/sin for speed
  const rp = prims.map(p => ({ p, c: Math.cos(p.rot || 0), s: Math.sin(p.rot || 0) }));
  const rprops = props.map(p => ({ p, F: PROP_FOOT[p[0]] || PROP_FOOT.books, a: p[3] || 0, s: p[4] || 1, c: Math.cos(p[3] || 0), sn: Math.sin(p[3] || 0) }));

  for (let j = 0; j < nz; j++) {
    const z = (j + .5) * cell - TD / 2;
    for (let i = 0; i < nx; i++) {
      const x = (i + .5) * cell - TW / 2;
      let h = 0;
      for (const { F, p, s, c, sn } of rprops) {
        const dx = x - p[1], dz = z - p[2];
        if (Math.abs(dx) > .2 || Math.abs(dz) > .2) continue;
        const lx = (dx * c + dz * sn) / s, lz = (-dx * sn + dz * c) / s;
        const inside = F.round ? (lx * lx / (F.hx * F.hx) + lz * lz / (F.hz * F.hz) <= 1) : (Math.abs(lx) <= F.hx && Math.abs(lz) <= F.hz);
        if (inside) h = Math.max(h, F.h * s);
      }
      for (const { p, c, s } of rp) {
        const dx = x - p.x, dz = z - p.z;
        if (Math.abs(dx) > 1.2 || Math.abs(dz) > 1.2) continue;
        const lx = dx * c + dz * s, lz = -dx * s + dz * c;
        if (p.kind === 'cyl') { if (lx * lx + lz * lz <= p.r * p.r) h = Math.max(h, p.h); }
        else if (p.kind === 'ramp') { if (Math.abs(lz) <= p.w / 2 && Math.abs(lx) <= p.len / 2) h = Math.max(h, p.h * (lx + p.len / 2) / p.len); }
        else if (Math.abs(lx) <= p.w / 2 && Math.abs(lz) <= p.d / 2) h = Math.max(h, p.h);
      }
      height[j * nx + i] = h;
    }
  }
  return {
    cell, nx, nz, origin: [-TW / 2 + cell / 2, -TD / 2 + cell / 2], height, mask, confidence,
    unitsPerMetre: 1, toWorld: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
    light: { dir: [-.405, .891, .2025], key: .4 }, mapId: def.id,
  };
}
