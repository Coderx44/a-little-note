/* The cake, in real 3D, made after the photo he picked: white buttercream
 * combed into ridges, a purple blueberry mirror glaze running down in even
 * drips, blueberries and blackberries, white chocolate discs drizzled with
 * dark chocolate (her name piped on the middle one), a dark chocolate sail,
 * a gold board on a white marble table, tall gold spiral candles and a mirror-gold 24 topper.
 *
 * Same contract as cake.js (the flat fallback for a device without WebGL):
 *   createCake(room, hooks) -> { start, stop, listen, hold, setName, blowAll, setParty, lookUp, litCount }
 *   hooks.onLit()      every candle is burning and the camera has arrived (only then does a breath count)
 *   hooks.onAllOut()   the last flame went out
 *   hooks.onNoMic()    no microphone; tapping a flame still works
 *
 * The camera moves like a short film: it starts high above the cake while
 * the candles are lit round the ring, sweeps down to her eye level, sways
 * round the cake once the party starts, and tilts up to the sky as she leaves.
 *
 * Everything is made here, in code: no models or images to download.
 */
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/RoomEnvironment.js";
import { mergeGeometries } from "three/addons/BufferGeometryUtils.js";

const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
// dev only: ?dev&timescale=6 runs the cake's clock six times slower, to check its shots frame by frame
const QS = new URLSearchParams(location.search);
const SLOW = QS.has("dev") && +QS.get("timescale") > 0 ? +QS.get("timescale") : 1;
function clock() { return performance.now() / SLOW; }

// the "2" and the "4" for the topper, from the page's own DM Serif Display, in font units
const GLYPHS = {
  "2": "M69 466 76 608Q106 625 150.5 637.0Q195 649 251 649Q331 649 380.0 626.5Q429 604 452.0 565.0Q475 526 475 477Q475 408 408.0 342.5Q341 277 225 198Q203 182 173.0 159.0Q143 136 117 114H492V0H52V84Q88 119 122.5 153.5Q157 188 188 219Q260 293 295.5 350.5Q331 408 331 474Q331 543 306.0 585.5Q281 628 231 628Q200 628 173.5 612.5Q147 597 127 559L79 466Z",
  "4": "M287 0V162H24V219L317 642H415V236H510V162H415V0ZM68 236H287V551Z"
};

// ---------- sizes, in "cake units" ----------
const R = 1.2;            // cake radius: wide and not too tall, like the photo
const Y0 = 0.032;         // the cake sits on its gold board
const H = 0.9;            // cake height
const TOP = Y0 + H;
const BOARD = R + 0.2;
const CANDLE = 0.5;       // how tall the gold spiral candles stand (holder to tip)
const SPAN_LOW = 0, SPAN_HIGH = TOP + CANDLE + 0.16, WIDE = BOARD * 2 + 0.12;
const INTRO = 3600;       // the opening shot, in ms

const V2 = THREE.Vector2, V3 = THREE.Vector3;
function seeded(seed) { return function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; }
function canvas(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
function easeInOut(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

/* ---------- textures drawn on canvases ---------- */
function normalMap(w, h, height, strength) {
  const c = canvas(w, h), g = c.getContext("2d"), img = g.createImageData(w, h), d = img.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const l = height((x - 1 + w) % w, y), r = height((x + 1) % w, y), u = height(x, (y - 1 + h) % h), dn = height(x, (y + 1) % h);
    let nx = (l - r) * strength, ny = (dn - u) * strength, nz = 1;
    const len = Math.hypot(nx, ny, nz); nx /= len; ny /= len; nz /= len;
    const i = (y * w + x) * 4;
    d[i] = (nx * 0.5 + 0.5) * 255; d[i + 1] = (ny * 0.5 + 0.5) * 255; d[i + 2] = (nz * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function glitterNormals() {
  const rnd = seeded(31), W = 128, cells = new Float32Array(W * W);
  for (let i = 0; i < cells.length; i++) cells[i] = rnd();
  return normalMap(W, W, function (x, y) { return cells[(y >> 1) * W + (x >> 1)] * 2.2; }, 2.4);
}
// a candle flame: a teardrop, white-hot in the middle, blue at the root
function flameTexture() {
  const c = canvas(64, 160), g = c.getContext("2d");
  function drop(cx, base, w, h) {
    g.beginPath(); g.moveTo(cx, base - h);
    g.bezierCurveTo(cx + w * 0.62, base - h * 0.5, cx + w * 0.58, base, cx, base);
    g.bezierCurveTo(cx - w * 0.58, base, cx - w * 0.62, base - h * 0.5, cx, base - h);
  }
  let gr = g.createLinearGradient(0, 8, 0, 150);
  gr.addColorStop(0, "rgba(255,110,20,0)"); gr.addColorStop(0.3, "rgba(255,140,40,.75)"); gr.addColorStop(0.75, "rgba(255,196,90,.95)"); gr.addColorStop(1, "rgba(255,160,70,.5)");
  g.fillStyle = gr; drop(32, 150, 46, 142); g.fill();
  gr = g.createLinearGradient(0, 50, 0, 150);
  gr.addColorStop(0, "rgba(255,250,225,0)"); gr.addColorStop(0.45, "rgba(255,252,236,.97)"); gr.addColorStop(1, "rgba(255,238,200,.9)");
  g.fillStyle = gr; drop(32, 146, 24, 92); g.fill();
  g.fillStyle = "rgba(70,110,255,.55)"; g.beginPath(); g.ellipse(32, 146, 7, 8, 0, 0, Math.PI * 2); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function radialTexture(stops, size) {
  const c = canvas(size, size), g = c.getContext("2d"), gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(function (s) { gr.addColorStop(s[0], s[1]); });
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// white marble with soft grey veins
function marbleTexture() {
  const W = 512, c = canvas(W, W), g = c.getContext("2d"), img = g.createImageData(W, W), d = img.data, rnd = seeded(9);
  const N = 64, grid = new Float32Array(N * N);
  for (let i = 0; i < grid.length; i++) grid[i] = rnd();
  function noise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const sx = xf * xf * (3 - 2 * xf), sy = yf * yf * (3 - 2 * yf);
    const a = grid[((yi % N + N) % N) * N + ((xi % N + N) % N)], b = grid[((yi % N + N) % N) * N + (((xi + 1) % N + N) % N)];
    const c2 = grid[(((yi + 1) % N + N) % N) * N + ((xi % N + N) % N)], e = grid[(((yi + 1) % N + N) % N) * N + (((xi + 1) % N + N) % N)];
    return (a + (b - a) * sx) + ((c2 + (e - c2) * sx) - (a + (b - a) * sx)) * sy;
  }
  function fbm(x, y) { let v = 0, a = 0.5, f = 1; for (let o = 0; o < 5; o++) { v += a * noise(x * f, y * f); a *= 0.5; f *= 2; } return v; }
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const u = x / W * 8, v = y / W * 8, t = fbm(u, v);
    const s = Math.abs(Math.sin((u * 0.9 + v * 0.5) * 2.2 + t * 7.5));
    const s2 = Math.abs(Math.sin((u * 0.3 - v * 0.8) * 3.1 + t * 9.0 + 1.7));
    // soft, wispy grey veins, never dark cracks
    const vein = Math.pow(1 - s, 16) * 0.16 + Math.pow(1 - s, 4) * 0.05 + Math.pow(1 - s2, 22) * 0.09;
    const base = 0.9 + (fbm(u * 3, v * 3) - 0.5) * 0.06 - vein;
    const i = (y * W + x) * 4;
    d[i] = 238 * base; d[i + 1] = 235 * base; d[i + 2] = 232 * base; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const tx = new THREE.CanvasTexture(c);
  tx.colorSpace = THREE.SRGBColorSpace; tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.repeat.set(1.6, 1.6); tx.anisotropy = 8;
  return tx;
}
// white chocolate with dark chocolate drizzled across it
function discCanvas(rnd, name) {
  const c = canvas(512, 512), g = c.getContext("2d");
  g.fillStyle = "#f4eee2"; g.fillRect(0, 0, 512, 512);
  const sheen = g.createRadialGradient(200, 170, 10, 256, 256, 300);
  sheen.addColorStop(0, "rgba(255,255,255,.55)"); sheen.addColorStop(1, "rgba(220,205,180,.25)");
  g.fillStyle = sheen; g.fillRect(0, 0, 512, 512);
  g.strokeStyle = "#3b1d12"; g.lineCap = "round";
  const lines = name ? 5 : 11;
  for (let i = 0; i < lines; i++) {
    const a = rnd() * Math.PI, cx = 256 + (rnd() - 0.5) * 220, cy = 256 + (rnd() - 0.5) * 220, len = 520;
    g.lineWidth = name ? 2 + rnd() * 2 : 3 + rnd() * 4;
    g.globalAlpha = name ? 0.45 : 0.95;
    g.beginPath();
    g.moveTo(cx - Math.cos(a) * len / 2, cy - Math.sin(a) * len / 2);
    g.quadraticCurveTo(cx + (rnd() - 0.5) * 60, cy + (rnd() - 0.5) * 60, cx + Math.cos(a) * len / 2, cy + Math.sin(a) * len / 2);
    g.stroke();
  }
  g.globalAlpha = 1;
  return c;
}

/* ---------- shapes ---------- */
function glyphGeometry(ch, height) {
  const sp = new THREE.ShapePath(), tok = GLYPHS[ch].match(/[MLHVQCZ]|-?\d*\.?\d+/g);
  let i = 0, cmd = "M", x = 0, y = 0;
  const n = function () { return parseFloat(tok[i++]); };
  while (i < tok.length) {
    if (/[A-Z]/.test(tok[i])) { cmd = tok[i++]; if (cmd === "Z") continue; }
    if (cmd === "M") { x = n(); y = n(); sp.moveTo(x, y); cmd = "L"; }
    else if (cmd === "L") { x = n(); y = n(); sp.lineTo(x, y); }
    else if (cmd === "H") { x = n(); sp.lineTo(x, y); }
    else if (cmd === "V") { y = n(); sp.lineTo(x, y); }
    else if (cmd === "Q") { const cx = n(), cy = n(); x = n(); y = n(); sp.quadraticCurveTo(cx, cy, x, y); }
    else if (cmd === "C") { const a = n(), b = n(), c = n(), d = n(); x = n(); y = n(); sp.bezierCurveTo(a, b, c, d, x, y); }
    else i++;
  }
  // thin and crisp, like a laser-cut acrylic topper: a hair of bevel to catch the light on the edge
  const geo = new THREE.ExtrudeGeometry(sp.toShapes(false), { depth: 36, bevelEnabled: true, bevelThickness: 5, bevelSize: 4, bevelSegments: 2, curveSegments: 14 });
  geo.computeBoundingBox();
  const bb = geo.boundingBox, s = height / (bb.max.y - bb.min.y);
  geo.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
  geo.scale(s, s, s);
  geo.computeVertexNormals();
  return geo;
}

// the buttercream combed into fine horizontal ridges, the top edge softly rounded
function bodyGeometry() {
  const pts = [new V2(0.0001, Y0), new V2(R - 0.004, Y0)];
  const n = 170, side = H - 0.035;
  for (let i = 1; i <= n; i++) {
    const y = Y0 + side * i / n;
    const ph = (y - Y0) / 0.042 * Math.PI * 2;
    pts.push(new V2(R + 0.0011 * Math.sin(ph + 0.4 * Math.sin(ph * 0.13)) + 0.0004 * Math.sin(ph * 0.5 + 1.3), y));
  }
  for (let a = 1; a <= 7; a++) { const t = a / 7 * Math.PI / 2; pts.push(new V2(R - 0.035 + Math.cos(t) * 0.035, TOP - 0.035 + Math.sin(t) * 0.035)); }
  pts.push(new V2(0.0001, TOP));
  return new THREE.LatheGeometry(pts, 220);
}

// the mirror glaze, as one sheet the way it really pours: a glossy cap over the
// top and its rounded edge, then a single skin wrapped round the side. The band
// and the drips are one shape: each drip runs out of the band through a soft
// fillet, lies flat against the cake with rounded edges, narrows a little, and
// gathers into a bead. Nothing is stuck on, so there are no seams.
function glazeGeometry(rnd) {
  const cap = [];
  cap.push(new V2(0.0001, TOP + 0.022), new V2(R - 0.06, TOP + 0.025));
  for (let a = 0; a <= 10; a++) {
    const t = Math.PI / 2 - (a / 10) * (Math.PI * 0.62);
    cap.push(new V2(R - 0.035 + Math.cos(t) * 0.052, TOP - 0.012 + Math.sin(t) * 0.036));
  }
  cap.push(new V2(R + 0.0146, TOP - 0.045), new V2(R - 0.01, TOP - 0.05));   // tucks in under the skin
  const capGeo = new THREE.LatheGeometry(cap.reverse(), 220);               // profiles run upwards, so faces point out

  // the drips, in the side "unrolled": x is the distance round the cake, y the height
  const C = 2 * Math.PI * R, BAND = TOP - 0.092, START = TOP - 0.07, count = 44, drips = [];
  for (let k = 0; k < count; k++) {
    const r = rnd(), w = 0.025 + rnd() * 0.01;
    const L = r < 0.18 ? 0.1 + rnd() * 0.12 : r < 0.85 ? 0.3 + rnd() * 0.22 : 0.52 + rnd() * 0.12;
    drips.push({ x: (k + (rnd() - 0.5) * 0.35) / count * C, w: w, end: BAND - L });
  }
  function smin(a, b, k) { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }
  // signed distance to the edge of the glaze (negative inside), and how close to a bead
  function field(x, y) {
    let d = BAND - y + 0.004 * Math.sin(x * 7.3) + 0.003 * Math.sin(x * 17.1 + 1.1);   // the band's edge isn't ruler-straight
    let bead = 0;
    for (const dr of drips) {
      let dx = x - dr.x; dx -= C * Math.round(dx / C);
      if (Math.abs(dx) > 0.16) continue;
      const yc = Math.min(START, Math.max(dr.end, y));
      const waist = 1 - 0.1 * Math.sin(clamp01((START - yc) / (START - dr.end)) * Math.PI);
      const dc = Math.hypot(dx, y - yc) - dr.w * waist;
      const db = Math.hypot(dx, y - dr.end) - dr.w * 1.1;
      d = smin(d, smin(dc, db, 0.03), 0.036);  // the fillets: band into drip, drip into bead
      const by = y - dr.end;
      bead = Math.max(bead, Math.exp(-(dx * dx + by * by) / (dr.w * dr.w * 1.6)));
    }
    return [d, bead];
  }
  const NU = 1440, DY = 0.0045, T = 0.013, EDGE = 0.02, BASE = R + 0.0018;
  const top = TOP - 0.04, bottom = Math.min.apply(null, drips.map(function (d) { return d.end; })) - 0.05;
  const NV = Math.ceil((top - bottom) / DY);
  const pos = new Float32Array(NU * (NV + 1) * 3), inside = new Float32Array(NU * (NV + 1)), idx = [];
  for (let j = 0; j <= NV; j++) {
    const y = top - j * DY;
    for (let i = 0; i < NU; i++) {
      const th = i / NU * Math.PI * 2, f = field(th * R, y), d = f[0];
      // inside: thickness rises from nothing at the edge in a rounded profile, fuller in the bead;
      // outside: the sheet tucks under the buttercream, so its edge is where the two surfaces meet
      let rho;
      if (d < 0) { const sEdge = Math.min(1, -d / EDGE); rho = T * Math.sqrt(1 - (1 - sEdge) * (1 - sEdge)) * (1 + 0.45 * f[1]); }
      else rho = -Math.min(d * 2.2, 0.006);   // continuous across the edge, so the edge is a smooth line, not the grid
      const rr = BASE + rho, n = j * NU + i;
      pos[n * 3] = Math.sin(th) * rr; pos[n * 3 + 1] = y; pos[n * 3 + 2] = Math.cos(th) * rr;
      inside[n] = d;
    }
  }
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
    const a = j * NU + i, b = j * NU + (i + 1) % NU, c = (j + 1) * NU + i, e = (j + 1) * NU + (i + 1) % NU;
    if (Math.min(inside[a], inside[b], inside[c], inside[e]) > 0.004) continue;   // nothing here but buttercream
    idx.push(a, c, b, b, c, e);
  }
  const skin = new THREE.BufferGeometry();
  skin.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  skin.setIndex(idx);
  skin.computeVertexNormals();
  capGeo.deleteAttribute("uv");
  return mergeGeometries([capGeo, skin], false);
}

// a blackberry: a cluster of glossy little drupelets on an oval
function blackberryGeometry() {
  const parts = [], n = 44, ga = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / (n - 1)) * 2, r = Math.sqrt(1 - y * y), th = ga * i;
    const s = new THREE.SphereGeometry(0.33, 9, 7);
    s.translate(Math.cos(th) * r * 0.92, y * 1.12, Math.sin(th) * r * 0.92);
    parts.push(s);
  }
  return mergeGeometries(parts, false);
}

// tileable value noise (wraps every `period` cells), for textures that go round a sphere
function fbmTiled(seed, period) {
  const rnd = seeded(seed), N = 64, grid = new Float32Array(N * N);
  for (let i = 0; i < grid.length; i++) grid[i] = rnd();
  function noise(x, y, per) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, sx = xf * xf * (3 - 2 * xf), sy = yf * yf * (3 - 2 * yf);
    const at = function (a, b) { return grid[(((b % per) + per) % per % N) * N + (((a % per) + per) % per % N)]; };
    const t = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * sx, b = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * sx;
    return t + (b - t) * sy;
  }
  return function (u, v) { let s = 0, a = 0.5, f = 1; for (let o = 0; o < 4; o++) { s += a * noise(u * period * f, v * period * f, period * f); a *= 0.5; f *= 2; } return s; };
}
// the bloom: a powdery silver-blue dust, rubbed off here and there to the glossy dark skin
function bloomTextures() {
  const W = 256, cm = canvas(W, W), cr = canvas(W, W), gm = cm.getContext("2d"), gr = cr.getContext("2d");
  const im = gm.createImageData(W, W), ir = gr.createImageData(W, W), fbm = fbmTiled(41, 5), fine = fbmTiled(7, 24), rnd = seeded(3);
  const dark = [12, 15, 44], dust = [96, 108, 156];
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const u = x / W, v = y / W, n = fbm(u, v) * 0.8 + fine(u, v) * 0.35;
    let d = Math.min(1, Math.max(0, (n - 0.36) / 0.34)); d = d * d * (3 - 2 * d);
    const speck = rnd() < 0.02 ? 0.25 : 0;
    const k = Math.min(1, d * 0.72 + speck), i = (y * W + x) * 4;
    for (let c = 0; c < 3; c++) im.data[i + c] = dark[c] + (dust[c] - dark[c]) * k;
    im.data[i + 3] = 255;
    const rough = 0.3 + 0.62 * k;   // the dust is matte, the rubbed skin shines
    ir.data[i] = ir.data[i + 1] = ir.data[i + 2] = rough * 255; ir.data[i + 3] = 255;
  }
  gm.putImageData(im, 0, 0); gr.putImageData(ir, 0, 0);
  const map = new THREE.CanvasTexture(cm), rough = new THREE.CanvasTexture(cr);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = rough.wrapS = THREE.RepeatWrapping;
  return { map: map, rough: rough };
}
// not a perfect ball: a little lumpy and squat, with a shallow crater on top ringed by five sepals,
// dark and dry inside the crown
function blueberryGeometry() {
  const g = new THREE.SphereGeometry(1, 48, 36), p = g.attributes.position, cols = [], v = new V3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const polar = Math.acos(Math.max(-1, Math.min(1, v.y))), az = Math.atan2(v.z, v.x);
    let r = 1 + 0.025 * Math.sin(v.x * 5.1 + v.z * 3.3) + 0.02 * Math.sin(v.y * 6.7 + v.x * 2.1) + 0.012 * Math.sin(v.z * 9.3 - v.y * 4);
    const crater = polar < 0.38 ? Math.pow(1 - polar / 0.38, 1.6) : 0;
    r -= 0.17 * crater;
    r += 0.045 * Math.exp(-Math.pow((polar - 0.33) / 0.05, 2)) * (0.45 + 0.55 * Math.pow(0.5 + 0.5 * Math.cos(az * 5), 2));
    let y = v.y * r * 0.88;
    if (v.y < -0.85) y += (-0.85 - v.y) * 0.15;
    p.setXYZ(i, v.x * r, y, v.z * r);
    const k = 1 - Math.min(0.82, Math.max(crater * 1.4, Math.exp(-Math.pow((polar - 0.3) / 0.07, 2)) * 0.55));
    cols.push(k, k * 0.9, k * 0.92);
  }
  g.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
  g.computeVertexNormals();
  return g;
}

// a tall curved sail of dark chocolate, wide at the foot, curling to a point
function sailGeometry() {
  const U = 12, V = 44, pos = [], idx = [], height = 0.66;
  for (let j = 0; j <= V; j++) {
    const v = j / V, cx = 0.2 * v * v, w = 0.2 * Math.pow(1 - v, 0.8) * (1 + 0.7 * Math.sin(v * Math.PI));
    for (let i = 0; i <= U; i++) {
      const u = i / U - 0.5;
      pos.push(cx + u * w, v * height, 0.08 * (1 - 4 * u * u) * (0.3 + v) - 0.1 * v * v);
    }
  }
  for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) {
    const a = j * (U + 1) + i, b = a + 1, c = a + U + 1, d = c + 1;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/* =================================================================== */
export function createCake(room, hooks) {
  hooks = hooks || {};
  const cv = room.querySelector(".cake3d");
  const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.NeutralToneMapping;   // ACES dulled the purples and greyed the cream
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.12;
  const rnd = seeded(24);

  // ---------- materials ----------
  const M = {
    cream: new THREE.MeshPhysicalMaterial({ color: new THREE.Color("#f8f4ed"), roughness: 0.42, sheen: 0.85, sheenRoughness: 0.32, sheenColor: new THREE.Color("#ffffff"), clearcoat: 0.12, clearcoatRoughness: 0.4 }),
    glaze: new THREE.MeshPhysicalMaterial({ color: new THREE.Color("#4a0a4f"), roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.02 }),
    // the dusty bloom, under a thin shine (fresh, just-rinsed berries on a cake catch little glints)
    berry: (function () { const b = bloomTextures(); return new THREE.MeshPhysicalMaterial({ map: b.map, roughnessMap: b.rough, roughness: 1, vertexColors: true, sheen: 0.4, sheenRoughness: 0.7, sheenColor: new THREE.Color("#8d98c8"), clearcoat: 0.55, clearcoatRoughness: 0.1 }); })(),
    blackberry: new THREE.MeshPhysicalMaterial({ color: new THREE.Color("#1a0a1c"), roughness: 0.18, clearcoat: 0.9, clearcoatRoughness: 0.08, sheen: 0.4, sheenColor: new THREE.Color("#7a2f78") }),
    choc: new THREE.MeshPhysicalMaterial({ color: new THREE.Color("#2a120b"), roughness: 0.26, clearcoat: 0.6, clearcoatRoughness: 0.15, side: THREE.DoubleSide }),
    white: new THREE.MeshPhysicalMaterial({ color: new THREE.Color("#f1eadc"), roughness: 0.45, sheen: 0.3 }),
    gold: new THREE.MeshPhysicalMaterial({ color: new THREE.Color("#e2b45c"), metalness: 1, roughness: 0.32 }),
    wick: new THREE.MeshStandardMaterial({ color: new THREE.Color("#1d1512"), roughness: 0.9 }),
    candleGold: new THREE.MeshPhysicalMaterial({ color: new THREE.Color("#d9a440"), metalness: 1, roughness: 0.2 }),
    mirrorGold: new THREE.MeshPhysicalMaterial({ color: new THREE.Color("#e2b052"), metalness: 1, roughness: 0.08 }),
    holder: new THREE.MeshPhysicalMaterial({ color: new THREE.Color("#f6f5f2"), roughness: 0.32, clearcoat: 0.4, clearcoatRoughness: 0.3 })
  };
  // the shiny things get their own reflections, strong enough to glint even by candlelight
  // (they dim with the room: by candlelight they keep only a little of it, so the glints come from the flames)
  const SHINY = [[M.candleGold, 1.5], [M.mirrorGold, 1.9], [M.glaze, 1.0], [M.berry, 0.55], [M.blackberry, 1.2]];
  SHINY.forEach(function (m) { m[0].envMap = scene.environment; });
  function shine() { const k = Math.max(0.22, scene.environmentIntensity / 0.56); SHINY.forEach(function (m) { m[0].envMapIntensity = m[1] * k; }); }
  shine();
  M.gold.normalMap = glitterNormals(); M.gold.normalMap.repeat.set(12, 12); M.gold.normalScale = new V2(0.12, 0.12); M.gold.envMapIntensity = 2;

  const cake = new THREE.Group();
  scene.add(cake);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new V3();

  // ---------- the cake ----------
  const body = new THREE.Mesh(bodyGeometry(), M.cream);
  body.castShadow = true; body.receiveShadow = true;
  const glaze = new THREE.Mesh(glazeGeometry(rnd), M.glaze);
  glaze.castShadow = true; glaze.receiveShadow = true;
  cake.add(body, glaze);

  // ---------- candles: tall metallic gold spirals in little white holders, round the edge; the front is
  // left clear for the 24 topper ----------
  const candles = [], N_CANDLES = 12, HOLD = 0.055, AMP = 0.024, WAVES = 4.25;   // 4.25 waves: the top ends on a crest, pointing straight up
  const spiralGeo = (function () {
    const pts = [];
    for (let i = 0; i <= 90; i++) { const u = i / 90; pts.push(new V3(AMP * Math.sin(u * Math.PI * 2 * WAVES), HOLD - 0.01 + u * (CANDLE - HOLD - 0.02), 0)); }
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 220, 0.0105, 12, false);
  })();
  const tipGeo = new THREE.ConeGeometry(0.0105, 0.032, 12); tipGeo.translate(AMP, CANDLE - 0.015, 0);   // the wax tapers to a point
  const holderGeo = new THREE.CylinderGeometry(0.016, 0.013, HOLD, 16); holderGeo.translate(0, HOLD / 2, 0);
  const rimGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.006, 16); rimGeo.translate(0, HOLD - 0.003, 0);
  const wickGeo = new THREE.CylinderGeometry(0.0032, 0.0036, 0.026, 8);
  const GAP = 0.5;
  for (let i = 0; i < N_CANDLES; i++) {
    const a = GAP + (Math.PI * 2 - GAP * 2) * (i / (N_CANDLES - 1)), rr = 0.98;
    const c = new THREE.Group();
    const spiral = new THREE.Mesh(spiralGeo, M.candleGold), tip = new THREE.Mesh(tipGeo, M.candleGold);
    const holder = new THREE.Mesh(holderGeo, M.holder), rim = new THREE.Mesh(rimGeo, M.holder);
    spiral.castShadow = tip.castShadow = holder.castShadow = true;
    c.add(spiral, tip, holder, rim);
    c.position.set(Math.sin(a) * rr, TOP - 0.012, Math.cos(a) * rr);
    c.rotation.set((rnd() - 0.5) * 0.05, rnd() * 6.28, (rnd() - 0.5) * 0.05);   // each one's wave turned its own way
    const w = new THREE.Mesh(wickGeo, M.wick); w.position.set(AMP, CANDLE + 0.012, 0); c.add(w);
    cake.add(c); c.updateMatrixWorld(true);
    candles.push({ big: false, ring: i, tip: new V3(AMP, CANDLE + 0.028, 0).applyMatrix4(c.matrixWorld) });
  }
  // ---------- the topper: "24" in mirror-gold acrylic, standing on two slim gold sticks ----------
  (function () {
    const topper = new THREE.Group(), H24 = 0.3;
    [["2", -0.118], ["4", 0.122]].forEach(function (nn) {
      const g = new THREE.Mesh(glyphGeometry(nn[0], H24), M.mirrorGold);
      g.position.x = nn[1]; g.castShadow = true;
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.17, 10), M.mirrorGold);
      stick.position.set(nn[1], -0.07, 0); stick.castShadow = true;
      topper.add(g, stick);
    });
    topper.position.set(0, TOP + 0.085, 0.7);
    cake.add(topper);
  })();

  // ---------- white chocolate discs, her name on the middle one; a dark chocolate sail ----------
  const discs = [
    { x: -0.66, z: -0.1, r: 0.21, ry: 0.6, name: false },
    { x: -0.12, z: -0.42, r: 0.29, ry: 0.08, name: true },
    { x: 0.66, z: -0.16, r: 0.21, ry: -0.62, name: false }
  ];
  let nameCanvas = null, nameTex = null, nameBump = null;
  discs.forEach(function (d) {
    const cnv = discCanvas(rnd, d.name), tex = new THREE.CanvasTexture(cnv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const face = new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.42, sheen: 0.3 });
    const g = new THREE.Group();
    const front = new THREE.Mesh(new THREE.CircleGeometry(d.r, 48), face); front.position.z = 0.009;
    const back = new THREE.Mesh(new THREE.CircleGeometry(d.r, 48), face); back.position.z = -0.009; back.rotation.y = Math.PI;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(d.r, d.r, 0.018, 48, 1, true), M.white); rim.rotation.x = Math.PI / 2;
    g.add(front, back, rim);
    g.position.set(d.x, TOP + d.r * 0.78, d.z);
    g.rotation.set(-0.12, d.ry, 0);
    g.traverse(function (o) { o.castShadow = true; });
    cake.add(g);
    if (d.name) { nameCanvas = cnv; nameTex = tex; nameBump = new THREE.CanvasTexture(cnv); face.bumpMap = nameBump; face.bumpScale = 2; nameCanvas.base = cnv.getContext("2d").getImageData(0, 0, 512, 512); }
  });
  const sail = new THREE.Mesh(sailGeometry(), M.choc);
  sail.position.set(0.16, TOP - 0.02, -0.56); sail.rotation.y = -0.5; sail.castShadow = true;
  cake.add(sail);
  function drawName(txt) {
    const g = nameCanvas.getContext("2d");
    g.putImageData(nameCanvas.base, 0, 0);
    if (txt) {
      let size = 150;
      g.font = size + 'px "Great Vibes", "Snell Roundhand", cursive';
      while (g.measureText(txt).width > 380 && size > 50) { size -= 6; g.font = size + 'px "Great Vibes", "Snell Roundhand", cursive'; }
      g.textAlign = "center"; g.textBaseline = "middle";
      g.fillStyle = "rgba(255,255,255,.5)"; g.fillText(txt, 256, 270);   // a highlight under the piping
      g.fillStyle = "#3b1d12"; g.fillText(txt, 256, 266);
    }
    nameTex.needsUpdate = nameBump.needsUpdate = true;
  }

  // ---------- berries: blueberries and blackberries piled through the middle ----------
  const spots = [];
  const keepOut = [[-0.17, 0.72, 0.2, 0.08], [0.17, 0.72, 0.2, 0.08]];   // the 2 and the 4
  discs.forEach(function (d) { keepOut.push([d.x, d.z, d.r * 0.9, 0.06]); });
  keepOut.push([0.24, -0.56, 0.16, 0.12]);   // the sail
  function free(x, z, r) {
    if (Math.hypot(x, z) > 0.86) return false;
    for (const k of keepOut) if (Math.abs(x - k[0]) < k[2] + r && Math.abs(z - k[1]) < k[3] + r) return false;
    for (const s of spots) if (Math.hypot(s.p.x - x, s.p.z - z) < (s.r + r) * 0.95) return false;
    return true;
  }
  // mostly in a band across the middle, thinning out towards the edge
  for (let tries = 0; tries < 4000 && spots.length < 44; tries++) {
    const x = (rnd() - 0.5) * 1.6, z = (rnd() - 0.5) * 0.9 + 0.05;
    const black = rnd() < 0.28, r = black ? 0.07 + rnd() * 0.012 : 0.05 + rnd() * 0.014;
    if (Math.abs(z - 0.05) > 0.5 * (1 - Math.abs(x) / 1.1) + 0.15) continue;
    if (free(x, z, r)) spots.push({ p: new V3(x, TOP + 0.024 + r * (black ? 1.02 : 0.84), z), r: r, black: black });
  }
  const blue = spots.filter(function (s) { return !s.black; }), dark = spots.filter(function (s) { return s.black; });
  // a few more blueberries resting on the pile
  for (let tries = 0, extra = 0; tries < 800 && extra < 8; tries++) {
    const x = (rnd() - 0.5) * 0.9, z = (rnd() - 0.5) * 0.4, r = 0.05;
    let near = 0;
    for (const s of spots) if (Math.hypot(s.p.x - x, s.p.z - z) < (s.r + r) * 1.1) near++;
    if (near >= 2 && blue.every(function (b) { return Math.hypot(b.p.x - x, b.p.z - z) > r * 1.6 || b.p.y < TOP + 0.1; })) {
      blue.push({ p: new V3(x, TOP + 0.024 + r * 2.4, z), r: r }); extra++;
    }
  }
  const berries = new THREE.InstancedMesh(blueberryGeometry(), M.berry, blue.length);
  // no two quite alike: a little bluer, a little more purple, more or less dusty
  const tints = ["#ffffff", "#efe6ff", "#e4ecff", "#ffffff", "#dde2f4", "#f6eeff"], tint = new THREE.Color();
  blue.forEach(function (s, i) {
    const tilt = new THREE.Quaternion().setFromEuler(new THREE.Euler((rnd() - 0.5) * 1.6, rnd() * 6.28, (rnd() - 0.5) * 1.6));
    const sq = s.r * (0.94 + rnd() * 0.12);
    m4.compose(s.p, tilt, sc.set(sq, s.r, sq)); berries.setMatrixAt(i, m4);
    tint.set(tints[i % tints.length]).multiplyScalar(0.86 + rnd() * 0.2); berries.setColorAt(i, tint);
  });
  const bbs = new THREE.InstancedMesh(blackberryGeometry(), M.blackberry, dark.length);
  dark.forEach(function (s, i) {
    m4.compose(s.p, new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2 + (rnd() - 0.5) * 0.6, rnd() * 6.28, rnd() * 6.28)), sc.set(s.r * 0.78, s.r * 0.78, s.r * 0.78));
    bbs.setMatrixAt(i, m4);
  });
  berries.castShadow = bbs.castShadow = true;
  cake.add(berries, bbs);

  // ---------- the gold board, the marble table ----------
  const board = new THREE.Mesh(new THREE.CylinderGeometry(BOARD, BOARD, 0.03, 140), M.gold);
  board.position.y = 0.015; board.receiveShadow = true;
  scene.add(board);
  const fade = canvas(256, 256), fg = fade.getContext("2d"), fgr = fg.createRadialGradient(128, 120, 20, 128, 128, 128);
  fgr.addColorStop(0, "#fff"); fgr.addColorStop(0.5, "#fff"); fgr.addColorStop(1, "#000");
  fg.fillStyle = fgr; fg.fillRect(0, 0, 256, 256);
  const table = new THREE.Mesh(new THREE.PlaneGeometry(14, 10), new THREE.MeshPhysicalMaterial({
    map: marbleTexture(), color: new THREE.Color("#d9d4d0"), roughness: 0.24, clearcoat: 0.35, clearcoatRoughness: 0.2, transparent: true, alphaMap: new THREE.CanvasTexture(fade), depthWrite: false
  }));
  table.rotation.x = -Math.PI / 2; table.position.set(0, 0, -1.3);
  table.receiveShadow = true;
  scene.add(table);
  const contact = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.4), new THREE.MeshBasicMaterial({
    map: radialTexture([[0, "rgba(0,0,0,.55)"], [0.4, "rgba(0,0,0,.3)"], [1, "rgba(0,0,0,0)"]], 128), transparent: true, depthWrite: false
  }));
  contact.rotation.x = -Math.PI / 2; contact.position.y = 0.002;
  scene.add(contact);

  // ---------- light ----------
  const candleLight = new THREE.PointLight(0xffb878, 0, 0, 2); candleLight.position.set(0, TOP + 0.6, 0.05);
  const candleFill = new THREE.PointLight(0xffb070, 0, 0, 2); candleFill.position.set(0, TOP + 0.9, 2.8);
  const nearLight = new THREE.PointLight(0xffc28a, 0, 1.6, 2); nearLight.position.set(0, TOP + 0.28, 1.15);
  const night = new THREE.HemisphereLight(0x6a58a8, 0x140c14, 0.1);
  const key = new THREE.DirectionalLight(0xfff0e0, 0);
  key.position.set(-3, 5.5, 4.5);
  key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -2.4; key.shadow.camera.right = 2.4; key.shadow.camera.top = 2.4; key.shadow.camera.bottom = -1.6;
  key.shadow.camera.near = 1; key.shadow.camera.far = 14;
  key.shadow.bias = -0.0006; key.shadow.normalBias = 0.02; key.shadow.radius = 4;
  const rimLight = new THREE.DirectionalLight(0xc9b6ff, 0); rimLight.position.set(3.5, 3, -3);
  const party = new THREE.HemisphereLight(0xf1e6ff, 0x3a2433, 0);
  scene.add(candleLight, candleFill, nearLight, night, key, rimLight, party);

  // ---------- flames, their glow, their smoke ----------
  const flameTex = flameTexture();
  const haloTex = radialTexture([[0, "rgba(255,206,130,1)"], [0.25, "rgba(255,160,70,.35)"], [1, "rgba(255,120,40,0)"]], 128);
  const puffTex = radialTexture([[0, "rgba(255,255,255,1)"], [1, "rgba(255,255,255,0)"]], 64);
  const flames = candles.map(function (c) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, transparent: true, depthWrite: false }));
    s.center.set(0.5, 0.06); s.position.copy(c.tip); s.renderOrder = 2;
    const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    h.position.copy(c.tip).add(new V3(0, 0.03, 0)); h.renderOrder = 3;
    s.visible = h.visible = false;
    scene.add(s, h);
    return { tip: c.tip, big: c.big, ring: c.ring, sprite: s, halo: h, on: true, ig: 0, at: 0, ph: Math.random() * 100, lean: 0, flick: 1, dying: 0, depth: c.tip.z };
  });
  const smoke = [];
  for (let i = 0; i < 160; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex, color: 0xd9d4e4, transparent: true, depthWrite: false, opacity: 0 }));
    s.visible = false; s.renderOrder = 4; scene.add(s);
    smoke.push({ s: s, life: 0 });
  }

  // ---------- camera: anchored so the cake sits in the room's .scene box ----------
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 60);
  const target = new V3(0, (SPAN_LOW + SPAN_HIGH) / 2, 0), aim = new V3();
  let dist = 8, vw = 1, vh = 1;
  function size() {
    const r = room.getBoundingClientRect(), box = room.querySelector(".scene").getBoundingClientRect();
    vw = Math.max(1, r.width); vh = Math.max(1, r.height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, vw < 700 ? 2 : 1.6));
    renderer.setSize(vw, vh, false);
    camera.aspect = vw / vh;
    const cx = box.left - r.left + box.width / 2, cy = box.top - r.top + box.height * 0.53;
    camera.setViewOffset(vw, vh, vw / 2 - cx, vh / 2 - cy, vw, vh);
    // far enough back that the whole cake (table to flame-tips, board edge to edge) fits the box
    const k = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    dist = Math.max((SPAN_HIGH - SPAN_LOW) * vh / (0.8 * box.height * k), WIDE * vh / (0.94 * box.width * k));
    camera.updateProjectionMatrix();
  }

  // she can look at it from a little to the side: it follows the pointer
  const look = { x: 0, y: 0, tx: 0, ty: 0 };
  room.addEventListener("pointermove", function (e) {
    if (e.pointerType !== "mouse" || reduce) return;
    look.tx = (e.clientX / vw - 0.5) * 2; look.ty = (e.clientY / vh - 0.5) * 2;
  });

  /* ---------- lighting them, one after another ---------- */
  const IGNITE = 420;
  let lighting = 0, lit = flames.length, ready = false, told = false, done = false;
  function lightFrom(t0) {
    let t = t0;
    flames.slice().sort(function (a, b) { return a.ring - b.ring; }).forEach(function (f, i) {
      if (i) t += 130 - i * 3;
      f.at = t;
    });
    lighting = t0;
  }

  let blowing = 0, wind = 0, holding = 0, mic = null;
  let running = false, lastT = 0, startT = 0, partyK = 0, partyT0 = 0, leaveT0 = 0, light = 0;

  function blowOut(f) {
    if (!f.on || done) return;
    f.on = false; f.dying = clock(); lit--;
    let n = 0;
    for (const p of smoke) {
      if (p.life > 0) continue;
      p.life = 1; p.decay = 0.006 + Math.random() * 0.006; p.delay = n * 3;
      p.x = f.tip.x; p.y = f.tip.y + 0.01; p.z = f.tip.z;
      p.vx = (Math.random() - 0.5) * 0.0006 - wind * 0.0012; p.vy = 0.0028 + Math.random() * 0.0016; p.ph = Math.random() * 6.28;
      p.size = 0.018 + Math.random() * 0.012;
      if (++n >= 10) break;
    }
    if (lit === 0) { done = true; stopMic(); if (hooks.onAllOut) hooks.onAllOut(); }
  }

  // tapping a flame (or near it) puts it out too
  const tmp = new V3(), up = new V3(0, 0.04, 0);
  cv.addEventListener("pointerdown", function (e) {
    if (!ready) return;
    const r = cv.getBoundingClientRect();
    let best = null, bd = 34;
    flames.forEach(function (f) {
      if (!f.on) return;
      tmp.copy(f.tip).add(up).project(camera);
      const d = Math.hypot(e.clientX - r.left - (tmp.x * 0.5 + 0.5) * r.width, e.clientY - r.top - (-tmp.y * 0.5 + 0.5) * r.height);
      if (d < bd) { bd = d; best = f; }
    });
    if (best) blowOut(best);
    if (mic && mic.ac.state === "suspended") mic.ac.resume();
  });

  /* ---------- her breath ---------- */
  function listen(ac) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { if (hooks.onNoMic) hooks.onNoMic(); return; }
    navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }).then(function (stream) {
      if (done) { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
      const ctx = ac || new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === "suspended") ctx.resume();
      const an = ctx.createAnalyser(); an.fftSize = 1024;
      const src = ctx.createMediaStreamSource(stream); src.connect(an);
      mic = { stream: stream, ac: ctx, an: an, src: src, own: !ac, buf: new Uint8Array(an.frequencyBinCount), base: null, t0: performance.now(), samples: [] };
    }).catch(function () { if (hooks.onNoMic) hooks.onNoMic(); });
  }
  function stopMic() {
    if (!mic) return;
    mic.stream.getTracks().forEach(function (t) { t.stop(); });
    try { mic.src.disconnect(); } catch (e) {}
    if (mic.own) mic.ac.close();
    mic = null;
  }
  function micStrength() {
    if (!mic) return 0;
    mic.an.getByteFrequencyData(mic.buf);
    let lo = 0; const n = Math.floor(mic.buf.length * 0.12);
    for (let i = 1; i < n; i++) lo += mic.buf[i];
    lo /= n - 1;
    if (performance.now() - mic.t0 < 700) { mic.samples.push(lo); return 0; }
    if (mic.base === null) { mic.samples.sort(function (a, b) { return a - b; }); mic.base = mic.samples[Math.floor(mic.samples.length * 0.8)] || 20; }
    const thr = Math.max(mic.base * 1.35, mic.base + 14, 30);
    return Math.max(0, Math.min(1, (lo - thr) / 42));
  }

  /* ---------- the camera, shot by shot ---------- */
  function shoot(now, t, k) {
    look.x += (look.tx - look.x) * (1 - Math.pow(0.94, k));
    look.y += (look.ty - look.y) * (1 - Math.pow(0.94, k));
    // 1. high above the cake while the ring is lit, sweeping down to her eye level
    const e = reduce ? 1 : easeInOut(clamp01((now - startT) / INTRO));
    let el = 64 + (12 - 64) * e, az = -42 * (1 - e), d = dist * (0.9 + 0.1 * e);
    // 2. the party: up a little, back a little, swaying slowly round it
    if (partyK > 0) {
      const p = easeInOut(clamp01((now - partyT0) / 2600));
      el += 5 * p; d *= 1 + 0.07 * p;
      az += (reduce ? 0 : Math.sin((now - partyT0) / 1000 * 0.32) * 20) * p;
    }
    az += look.x * 7 + Math.sin(t * 0.21) * 2 * e;
    el += -look.y * 3;
    const elr = THREE.MathUtils.degToRad(el), azr = THREE.MathUtils.degToRad(az);
    camera.position.set(Math.sin(azr) * Math.cos(elr) * d, target.y + Math.sin(elr) * d, Math.cos(azr) * Math.cos(elr) * d);
    aim.copy(target);
    // 3. leaving: she looks up, past the candles, towards the sky
    if (leaveT0) aim.y += easeInOut(clamp01((now - leaveT0) / 1700)) * d * 0.9;
    camera.lookAt(aim);
    return e;
  }

  /* ---------- each frame ---------- */
  function frame() {
    const now = clock();
    const k = lastT ? Math.min(now - lastT, 50) / 16.667 : 1;
    lastT = now;
    const t = now / 1000;
    if (!lighting) lightFrom(now + (reduce ? 0 : 450));
    const arrived = shoot(now, t, k) >= 1;

    let caught = 0;
    flames.forEach(function (f) {
      f.ig = reduce || ready ? 1 : clamp01((now - f.at) / IGNITE);
      if (f.on) caught += f.ig;
    });
    if (!ready && flames.every(function (f) { return f.ig >= 1; })) ready = true;
    // the wish is asked for once they're all burning and the camera has come down to her
    if (ready && arrived && !told) { told = true; if (hooks.onLit) hooks.onLit(); }

    // a breath is sustained: a beep, a clap or a laugh is over before 150ms has passed
    const heard = micStrength();
    blowing = heard > 0 ? blowing + k * 16.667 : 0;
    const s = Math.max(holding, blowing >= 150 ? heard : 0);
    wind += ((told ? s : 0) - wind) * (1 - Math.pow(0.75, k));
    if (told && wind > 0.1 && lit > 0) {
      flames.forEach(function (f) {   // the nearest go first; a firm breath takes several at once
        if (f.on && Math.random() < (wind - 0.06) * 0.09 * k * (0.55 + (f.depth + 1) * 0.5)) blowOut(f);
      });
    }

    let flick = 0, burning = 0;
    flames.forEach(function (f) {
      const die = f.on ? 0 : Math.min(1, (now - f.dying) / 200);
      const visible = (f.on || die < 1) && f.ig > 0;
      f.sprite.visible = f.halo.visible = visible;
      if (!visible) return;
      const n1 = Math.sin(t * 7.1 + f.ph) * 0.5 + Math.sin(t * 13.3 + f.ph * 2) * 0.3 + Math.sin(t * 3.7 + f.ph) * 0.2;
      const gust = wind * (0.75 + 0.5 * Math.sin(f.ph));
      const tgt = die ? -0.6 - wind * 0.5 : -gust * 0.9 + n1 * 0.06;
      f.lean += (tgt - f.lean) * (1 - Math.pow(0.75, k));
      f.flick = 1 + n1 * 0.07 + gust * 0.35;
      const grow = 1 - Math.pow(1 - f.ig, 3), flare = Math.sin(f.ig * Math.PI), sink = Math.pow(1 - die, 1.6);
      f.sprite.scale.set((f.big ? 0.044 : 0.037) * (1 - gust * 0.25) * (0.4 + 0.6 * grow) * (1 - die * 0.45), (f.big ? 0.115 : 0.096) * f.flick * grow * (1 + flare * 0.3) * sink, 1);
      f.sprite.material.rotation = f.lean;
      f.sprite.material.opacity = 1 - die;
      const hs = (f.big ? 0.5 : 0.42) * (0.85 + 0.15 * f.flick) * grow;
      f.halo.scale.set(hs, hs, 1);
      f.halo.material.opacity = (0.3 * grow + flare * 0.35) * (1 - die);
      if (f.on) { flick += f.flick * f.ig; burning++; }
    });

    smoke.forEach(function (p) {
      if (p.life <= 0) return;
      if (p.delay > 0) { p.delay -= k; p.s.visible = false; return; }
      p.ph += 0.06 * k;
      p.x += (p.vx + Math.sin(p.ph) * 0.0009) * k; p.y += p.vy * k; p.vy *= Math.pow(0.996, k);
      p.size += 0.0009 * k; p.life -= p.decay * k;
      p.s.visible = p.life > 0;
      p.s.position.set(p.x, p.y, p.z); p.s.scale.set(p.size, p.size, 1);
      p.s.material.opacity = Math.max(0, p.life) * 0.16;
    });

    light = lit ? (caught / flames.length) * (burning ? flick / burning : 1) : 0;
    candleLight.intensity = 4.6 * light;
    candleFill.intensity = 2.4 * light;
    nearLight.intensity = 0.9 * light;
    const glow = room.querySelector(".cake-glow");
    if (glow) glow.style.opacity = Math.min(1, light).toFixed(3);

    renderer.render(scene, camera);
  }

  function setParty(kp) {
    if (kp > 0 && !partyT0) partyT0 = clock();
    partyK = kp;
    key.intensity = 2.6 * kp; rimLight.intensity = 1.2 * kp; party.intensity = 0.9 * kp;
    night.intensity = 0.1 + 0.06 * kp;
    scene.environmentIntensity = 0.12 + 0.44 * kp;
    shine();
    const wash = room.querySelector(".cake-wash"), bokeh = room.querySelector(".bokeh");
    if (wash) wash.style.opacity = kp.toFixed(3);
    if (bokeh) bokeh.style.opacity = (0.35 + kp * 0.65).toFixed(3);
  }

  window.addEventListener("resize", function () { if (running) size(); });
  room.classList.add("is-3d");
  size();
  renderer.compile(scene, camera);   // compile now, so the first lit frame doesn't stutter

  return {
    start: function () {
      if (running) return;
      running = true; lastT = 0;
      if (!startT) startT = clock();
      size();
      renderer.setAnimationLoop(frame);
    },
    stop: function () { running = false; renderer.setAnimationLoop(null); stopMic(); },
    dispose: function () { running = false; renderer.setAnimationLoop(null); stopMic(); renderer.dispose(); renderer.forceContextLoss(); },
    listen: listen,
    hold: function (on) { holding = on ? 0.8 : 0; },
    setName: function (txt) {
      const go = function () { drawName(txt || ""); };
      if (document.fonts && document.fonts.load) document.fonts.load('150px "Great Vibes"').then(go, go); else go();
    },
    setParty: setParty,
    // she's leaving: the camera tilts up towards the sky (keeps rendering until stop())
    lookUp: function () { if (!leaveT0) leaveT0 = clock(); },
    blowAll: function () { flames.forEach(blowOut); },
    litCount: function () { return lit; }
  };
}
