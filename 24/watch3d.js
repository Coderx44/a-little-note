/* Her watch, in real 3D: rose gold, a scalloped bezel set with crystals, a
 * mother-of-pearl dial with a rose-gold lotus, slim hands and a pink second
 * hand with a heart on its tail, on a bracelet that curves away as if worn.
 *
 * createWatch(room) -> { start, stop, dispose, setTime(h, m, s), strike(), dive() }
 *   setTime: h in hours (0-12, fractional), m in minutes (fractional), s whole seconds
 *   strike:  midnight: it spins once and every crystal flashes
 *   dive:    the word was right: the camera falls into the dial
 *
 * The page keeps its CSS watch as an invisible box (.watch); this one is
 * drawn wherever that box is, so the page's own moves (the float, the
 * heartbeat, the settle) carry it along. The CSS watch is the fallback.
 */
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/RoomEnvironment.js";
import { mergeGeometries } from "three/addons/BufferGeometryUtils.js";

const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
// dev only: ?dev&timescale=6 runs the watch's clock six times slower, to check its moves frame by frame
const QS = new URLSearchParams(location.search);
const SLOW = QS.has("dev") && +QS.get("timescale") > 0 ? +QS.get("timescale") : 1;
function clock() { return performance.now() / SLOW; }
const V2 = THREE.Vector2, V3 = THREE.Vector3;
const ROSE = new THREE.Color("#e8a995"), ROSE_DEEP = new THREE.Color("#b9786a");
const CASE_R = 1.04;                 // the case's outer radius; the page's .watch box is this wide
const DIAL_R = 0.84;

function seeded(seed) { return function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; }
function canvas(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
function easeInOut(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
function easeOut(t) { return 1 - Math.pow(1 - t, 3); }

/* ---------- the dial: mother of pearl, printed with his words ---------- */
function pearlCanvas() {
  const W = 512, c = canvas(W, W), g = c.getContext("2d"), img = g.createImageData(W, W), d = img.data, rnd = seeded(17);
  const N = 48, grid = new Float32Array(N * N);
  for (let i = 0; i < grid.length; i++) grid[i] = rnd();
  function noise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, sx = xf * xf * (3 - 2 * xf), sy = yf * yf * (3 - 2 * yf);
    const at = function (a, b) { return grid[(((b % N) + N) % N) * N + (((a % N) + N) % N)]; };
    const top = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * sx, bot = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * sx;
    return top + (bot - top) * sy;
  }
  function fbm(x, y) { let v = 0, a = 0.5, f = 1; for (let o = 0; o < 4; o++) { v += a * noise(x * f, y * f); a *= 0.5; f *= 2; } return v; }
  const tints = [[255, 214, 230], [212, 232, 255], [230, 218, 255], [214, 246, 228], [255, 230, 210]];
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const u = x / W * 5, v = y / W * 5, n = fbm(u + fbm(u * 0.7, v * 0.7) * 2.2, v * 0.6);
    // silky waves running across the shell, with colour drifting through them
    const wave = 0.5 + 0.5 * Math.sin(n * 18 + v * 1.4);
    const ti = (n * 9) % tints.length, a = Math.floor(ti), b = (a + 1) % tints.length, f = ti - a;
    const i = (y * W + x) * 4, bright = 0.84 + wave * 0.16;
    for (let ch = 0; ch < 3; ch++) d[i + ch] = Math.min(255, (tints[a][ch] * (1 - f) + tints[b][ch] * f) * bright + Math.pow(wave, 6) * 30);
    d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const out = canvas(1024, 1024), o = out.getContext("2d");
  o.drawImage(c, 0, 0, 1024, 1024);
  // printed words, in a deep rose
  o.fillStyle = "#9a5c4f"; o.textAlign = "center"; o.textBaseline = "middle";
  o.font = '600 34px "Avenir Next", "Avenir", "Segoe UI", sans-serif';
  if (o.letterSpacing !== undefined) o.letterSpacing = "10px";
  o.fillText("BOO BOO", 512, 318);
  if (o.letterSpacing !== undefined) o.letterSpacing = "0px";
  o.font = '46px "Great Vibes", "Snell Roundhand", cursive';
  o.fillStyle = "#b07a6c"; o.fillText("since week two", 512, 372);
  // the date window: her day
  o.fillStyle = "#fffdfb"; roundRect(o, 812, 482, 88, 62, 8); o.fill();
  o.fillStyle = "#7a3f35"; o.font = '600 42px "Avenir Next", "Avenir", sans-serif'; o.fillText("4", 856, 515);
  return out;
}
function roundRect(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

/* ---------- the rose-gold applique: a lotus, the numerals, a few batons ---------- */
function lotusCanvas() {
  const c = canvas(1024, 1024), g = c.getContext("2d");
  g.strokeStyle = g.fillStyle = "#fff"; g.lineJoin = g.lineCap = "round";
  function petal(bx, by, tx, ty, w, vein) {
    const dx = tx - bx, dy = ty - by, L = Math.hypot(dx, dy), nx = -dy / L, ny = dx / L;
    g.beginPath(); g.moveTo(bx, by);
    g.bezierCurveTo(bx + dx * 0.3 + nx * w * 1.25, by + dy * 0.3 + ny * w * 1.25, bx + dx * 0.78 + nx * w * 0.75, by + dy * 0.78 + ny * w * 0.75, tx, ty);
    g.bezierCurveTo(bx + dx * 0.78 - nx * w * 0.75, by + dy * 0.78 - ny * w * 0.75, bx + dx * 0.3 - nx * w * 1.25, by + dy * 0.3 - ny * w * 1.25, bx, by);
    g.lineWidth = 9; g.stroke();
    if (vein !== false) {
      g.lineWidth = 4.5; g.beginPath();
      g.moveTo(bx + dx * 0.12, by + dy * 0.12); g.quadraticCurveTo(bx + dx * 0.5 + nx * w * 0.12, by + dy * 0.5 + ny * w * 0.12, bx + dx * 0.82, by + dy * 0.82); g.stroke();
      g.beginPath(); g.moveTo(bx + dx * 0.3 + nx * w * 0.35, by + dy * 0.3 + ny * w * 0.35); g.quadraticCurveTo(bx + dx * 0.55 + nx * w * 0.45, by + dy * 0.55 + ny * w * 0.45, bx + dx * 0.72 + nx * w * 0.2, by + dy * 0.72 + ny * w * 0.2); g.stroke();
      g.beginPath(); g.moveTo(bx + dx * 0.3 - nx * w * 0.35, by + dy * 0.3 - ny * w * 0.35); g.quadraticCurveTo(bx + dx * 0.55 - nx * w * 0.45, by + dy * 0.55 - ny * w * 0.45, bx + dx * 0.72 - nx * w * 0.2, by + dy * 0.72 - ny * w * 0.2); g.stroke();
    }
  }
  // the flower: back petals first, then the sides, then the middle one in front
  const bx = 470, by = 800;
  petal(bx - 10, by, 420, 560, 34, false); petal(bx + 10, by, 528, 560, 34, false);
  petal(bx - 30, by + 6, 180, 760, 60); petal(bx + 30, by + 6, 770, 752, 60);
  petal(bx - 20, by, 268, 630, 64); petal(bx + 20, by, 676, 628, 64);
  petal(bx - 8, by, 372, 548, 58); petal(bx + 8, by, 572, 552, 58);
  petal(bx, by + 4, 470, 500, 70);
  // lily pads underneath
  g.lineWidth = 9;
  g.beginPath(); g.ellipse(360, 880, 190, 46, -0.05, Math.PI * 0.05, Math.PI * 1.95); g.stroke();
  g.beginPath(); g.ellipse(640, 895, 170, 40, 0.06, Math.PI * 1.05, Math.PI * 2.9); g.stroke();
  g.lineWidth = 4;
  for (let k = -3; k <= 3; k++) { g.beginPath(); g.moveTo(360, 880); g.lineTo(360 + k * 52, 880 + (k % 2 ? 30 : 38)); g.stroke(); }
  // a bud on a curving stem, rising to the right
  g.lineWidth = 8; g.beginPath(); g.moveTo(560, 860); g.bezierCurveTo(700, 800, 720, 560, 760, 430); g.stroke();
  petal(760, 450, 790, 318, 34, false);
  petal(756, 452, 726, 360, 22, false); petal(764, 452, 836, 372, 20, false);
  // the numerals and the batons
  g.font = '150px "DM Serif Display", Georgia, serif'; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText("XII", 512, 165);
  g.font = '130px "DM Serif Display", Georgia, serif'; g.fillText("IX", 162, 512);
  [30, 60, 300, 330].forEach(function (deg) {
    const a = deg * Math.PI / 180;
    g.save(); g.translate(512 + Math.sin(a) * 400, 512 - Math.cos(a) * 400); g.rotate(a); roundRect(g, -8, -34, 16, 68, 6); g.fill(); g.restore();
  });
  // the date window's frame
  g.lineWidth = 7; roundRect(g, 808, 478, 96, 70, 10); g.stroke();
  return c;
}

/* ---------- the case back, engraved: she only sees it when the watch spins at twelve ---------- */
function engravingCanvas() {
  const c = canvas(1024, 1024), g = c.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, 1024, 1024);
  // dark rose where it's cut: multiplied into the gold, the letters sit deep in the metal
  g.strokeStyle = g.fillStyle = "#6e3f35"; g.textAlign = "center"; g.textBaseline = "middle";
  g.lineWidth = 6; g.beginPath(); g.arc(512, 512, 430, 0, Math.PI * 2); g.stroke();
  g.lineWidth = 2.5; g.beginPath(); g.arc(512, 512, 410, 0, Math.PI * 2); g.stroke();
  g.font = '128px "Great Vibes", "Snell Roundhand", cursive';
  g.fillText("kab 12", 512, 400);
  g.fillText("baj rahe hai?", 512, 540);
  g.font = '64px "Great Vibes", cursive'; g.fillText("\u2665", 512, 670);
  return c;
}

/* ---------- shapes ---------- */
// a brilliant-cut stone: a cone underneath, a crown with a flat table on top
function stoneGeometry() {
  const g = new THREE.LatheGeometry([new V2(0.0001, -0.03), new V2(0.03, 0), new V2(0.03, 0.004), new V2(0.019, 0.014), new V2(0.0001, 0.014)], 8);
  g.rotateX(Math.PI / 2);
  return g.toNonIndexed();
}
function rounded(w, h, depth, r) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2 + r, -h / 2); s.lineTo(w / 2 - r, -h / 2); s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
  s.lineTo(w / 2, h / 2 - r); s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2); s.lineTo(-w / 2 + r, h / 2);
  s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r); s.lineTo(-w / 2, -h / 2 + r); s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
  const g = new THREE.ExtrudeGeometry(s, { depth: depth, bevelEnabled: true, bevelThickness: depth * 0.35, bevelSize: Math.min(w, h) * 0.18, bevelSegments: 3, curveSegments: 4 });
  g.translate(0, 0, -depth / 2);
  return g;
}
function handShape(len, w, tail) {
  const s = new THREE.Shape();
  s.moveTo(0, -tail); s.lineTo(w * 0.5, 0); s.lineTo(w * 0.36, len * 0.55); s.lineTo(0, len); s.lineTo(-w * 0.36, len * 0.55); s.lineTo(-w * 0.5, 0); s.lineTo(0, -tail);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2 });
  return g;
}
function heartShape(size) {
  const s = new THREE.Shape(), k = size / 100;
  s.moveTo(0, -38 * k);
  s.bezierCurveTo(-30 * k, -16 * k, -46 * k, 0, -46 * k, 19 * k); s.bezierCurveTo(-46 * k, 33 * k, -35 * k, 43 * k, -22 * k, 43 * k);
  s.bezierCurveTo(-13 * k, 43 * k, -5 * k, 38 * k, 0, 30 * k); s.bezierCurveTo(5 * k, 38 * k, 13 * k, 43 * k, 22 * k, 43 * k);
  s.bezierCurveTo(35 * k, 43 * k, 46 * k, 33 * k, 46 * k, 19 * k); s.bezierCurveTo(46 * k, 0, 30 * k, -16 * k, 0, -38 * k);
  return new THREE.ExtrudeGeometry(s, { depth: 0.01, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 2 });
}
function sparkTexture() {
  const c = canvas(128, 128), g = c.getContext("2d");
  let gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.12, "rgba(255,245,250,.6)"); gr.addColorStop(1, "rgba(255,230,240,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  g.globalCompositeOperation = "lighter";
  [[1, 0.06], [0, 0.06]].forEach(function (d) {
    gr = d[0] ? g.createLinearGradient(0, 64, 128, 64) : g.createLinearGradient(64, 0, 64, 128);
    gr.addColorStop(0, "rgba(255,255,255,0)"); gr.addColorStop(0.5, "rgba(255,255,255,.95)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr;
    if (d[0]) g.fillRect(0, 61, 128, 6); else g.fillRect(61, 0, 6, 128);
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* =================================================================== */
export function createWatch(room) {
  // anchored to .watch3d (not .watch, which tilts in 3D and would wobble its box)
  const cv = room.querySelector(".watch-gl"), anchor = room.querySelector(".watch3d");
  const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
  scene.environmentIntensity = 0.85;
  const rnd = seeded(4);

  const M = {
    rose: new THREE.MeshPhysicalMaterial({ color: ROSE, metalness: 1, roughness: 0.2, clearcoat: 0.3, clearcoatRoughness: 0.1 }),
    roseSatin: new THREE.MeshPhysicalMaterial({ color: ROSE_DEEP, metalness: 1, roughness: 0.38 }),
    seat: new THREE.MeshStandardMaterial({ color: new THREE.Color("#b47463"), metalness: 1, roughness: 0.35 }),
    // a cool body, so the facets flash against it like real stones rather than reading as white beads
    stone: new THREE.MeshPhysicalMaterial({ color: new THREE.Color("#c3cae6"), metalness: 0.1, roughness: 0.02, ior: 2.4, specularIntensity: 1, envMapIntensity: 3.4, flatShading: true, iridescence: 0.7, iridescenceIOR: 1.8, clearcoat: 1 }),
    pink: new THREE.MeshPhysicalMaterial({ color: new THREE.Color("#e2457f"), roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.05 }),
    cabochon: new THREE.MeshPhysicalMaterial({ color: new THREE.Color("#ff5d9e"), roughness: 0.05, clearcoat: 1, ior: 1.77, sheen: 0.5, sheenColor: new THREE.Color("#ffd0e4") }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0, metalness: 0, transparent: true, opacity: 0.08, clearcoat: 1, depthWrite: false })
  };

  const watch = new THREE.Group();
  scene.add(watch);

  // ---------- the case ----------
  const caseGeo = new THREE.LatheGeometry([
    new V2(0.0001, -0.17), new V2(0.86, -0.17), new V2(0.98, -0.15), new V2(1.035, -0.09), new V2(CASE_R, -0.02),
    new V2(1.03, 0.05), new V2(0.99, 0.09), new V2(0.9, 0.095), new V2(0.0001, 0.095)
  ], 160);
  caseGeo.rotateX(Math.PI / 2);
  watch.add(new THREE.Mesh(caseGeo, M.rose));

  // ---------- the scalloped bezel, and the crystals set into it ----------
  const bez = new THREE.LatheGeometry([
    new V2(0.845, 0.09), new V2(0.85, 0.135), new V2(0.875, 0.16), new V2(0.93, 0.168), new V2(0.985, 0.158), new V2(1.012, 0.13), new V2(1.0, 0.09)
  ], 240);
  const bp = bez.attributes.position;
  for (let i = 0; i < bp.count; i++) {
    const x = bp.getX(i), z = bp.getZ(i), r = Math.hypot(x, z), th = Math.atan2(z, x);
    if (r > 0.9) { const k = (1 + 0.022 * Math.pow(0.5 + 0.5 * Math.cos(th * 16), 1.5) * (r - 0.9) / 0.11); bp.setX(i, x * k); bp.setZ(i, z * k); }
  }
  bez.computeVertexNormals();
  bez.rotateX(Math.PI / 2);
  watch.add(new THREE.Mesh(bez, M.rose));
  const seat = new THREE.Mesh(new THREE.RingGeometry(0.885, 0.97, 160), M.seat); seat.position.z = 0.166;
  watch.add(seat);
  const STONES = 32, stones = new THREE.InstancedMesh(stoneGeometry(), M.stone, STONES), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new V3();
  const stonePos = [];
  for (let i = 0; i < STONES; i++) {
    const a = i / STONES * Math.PI * 2, p = new V3(Math.cos(a) * 0.927, Math.sin(a) * 0.927, 0.17);
    m4.compose(p, q.setFromAxisAngle(new V3(0, 0, 1), rnd() * 6.28), sc.set(1.42, 1.42, 1.2));
    stones.setMatrixAt(i, m4); stonePos.push(p);
  }
  watch.add(stones);

  // ---------- the dial ----------
  const pearl = new THREE.CanvasTexture(pearlCanvas()); pearl.colorSpace = THREE.SRGBColorSpace; pearl.anisotropy = 8;
  const dial = new THREE.Mesh(new THREE.CircleGeometry(DIAL_R + 0.01, 96), new THREE.MeshPhysicalMaterial({
    map: pearl, roughness: 0.28, iridescence: 0.6, iridescenceIOR: 1.35, iridescenceThicknessRange: [180, 520], sheen: 0.4, sheenColor: new THREE.Color("#ffe6f0"), clearcoat: 0.4
  }));
  dial.position.z = 0.1;
  watch.add(dial);
  const art = lotusCanvas(), artTex = new THREE.CanvasTexture(art);
  const artBlur = canvas(1024, 1024), ab = artBlur.getContext("2d"); ab.filter = "blur(4px)"; ab.drawImage(art, 0, 0);
  const lotus = new THREE.Mesh(new THREE.CircleGeometry(DIAL_R + 0.01, 96), new THREE.MeshPhysicalMaterial({
    color: ROSE, metalness: 1, roughness: 0.26, alphaMap: artTex, transparent: true, alphaTest: 0.45, bumpMap: new THREE.CanvasTexture(artBlur), bumpScale: 3
  }));
  lotus.position.z = 0.106;
  watch.add(lotus);

  // ---------- hands ----------
  const hourHand = new THREE.Mesh(handShape(0.44, 0.07, 0.07), M.rose); hourHand.position.z = 0.115;
  const minHand = new THREE.Mesh(handShape(0.66, 0.055, 0.08), M.rose); minHand.position.z = 0.13;
  const secHand = new THREE.Group(); secHand.position.z = 0.145;
  const secBar = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.86, 0.008), M.pink); secBar.position.y = 0.26;
  const heart = new THREE.Mesh(heartShape(0.09), M.pink); heart.position.set(0, -0.2, 0); heart.rotation.z = Math.PI;
  secHand.add(secBar, heart);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 32), M.rose); cap.rotation.x = Math.PI / 2; cap.position.z = 0.15;
  watch.add(hourHand, minHand, secHand, cap);
  const glass = new THREE.Mesh(new THREE.CircleGeometry(0.87, 96), M.glass); glass.position.z = 0.168; glass.renderOrder = 5;
  watch.add(glass);

  const engr = engravingCanvas(), engrMap = new THREE.CanvasTexture(engr); engrMap.colorSpace = THREE.SRGBColorSpace; engrMap.anisotropy = 8;
  const back = new THREE.Mesh(new THREE.CircleGeometry(0.86, 96), new THREE.MeshPhysicalMaterial({
    color: new THREE.Color("#f0b7a4"), map: engrMap, metalness: 1, roughness: 0.3, bumpMap: new THREE.CanvasTexture(engr), bumpScale: 2
  }));
  back.position.z = -0.173; back.rotation.y = Math.PI;
  watch.add(back);

  // ---------- the crown, with a pink stone ----------
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.1, 24), M.roseSatin);
  crown.rotation.z = Math.PI / 2; crown.position.set(1.08, 0, -0.03);
  const cab = new THREE.Mesh(new THREE.SphereGeometry(0.06, 24, 16), M.cabochon); cab.scale.set(0.55, 1, 1); cab.position.set(1.14, 0, -0.03);
  watch.add(crown, cab);

  // ---------- the bracelet: three-piece links, crystals in some of the middle ones, curving back as if round her wrist ----------
  const outerGeo = rounded(0.21, 0.105, 0.06, 0.03), midGeo = rounded(0.17, 0.105, 0.07, 0.03), lugGeo = rounded(0.6, 0.16, 0.12, 0.05);
  // the top runs off into the dark; the bottom is short, so it never reaches the words below
  const links = [];
  [1, -1].forEach(function (side) {
    const lug = new THREE.Mesh(lugGeo, M.rose); lug.position.set(0, side * 1.02, -0.07); watch.add(lug);
    const rows = side > 0 ? 12 : 7;
    for (let i = 0; i < rows; i++) {
      // an arc that leaves the lug heading up (or down) and bends away behind the watch
      const phi = 0.06 + i * 0.13, R = 0.9;
      const y = side * (1.1 + Math.sin(phi) * R), z = -0.07 - (1 - Math.cos(phi)) * R;
      links.push({ y: y, z: z, rot: -side * phi, row: i, fade: side > 0 ? [3, 8] : [1, 5] });
    }
  });
  const outer = new THREE.InstancedMesh(outerGeo, M.rose, links.length * 2), mid = new THREE.InstancedMesh(midGeo, M.roseSatin, links.length);
  const pave = [], tone = new THREE.Color();
  // each row a little darker than the last, until the bracelet has gone into the night
  function shade(l) { const f = Math.pow(clamp01(1 - (l.row - l.fade[0]) / l.fade[1]), 1.6); return tone.setRGB(0.03 + 0.97 * f, 0.025 + 0.975 * f, 0.07 + 0.93 * f); }
  links.forEach(function (l, i) {
    const rot = new THREE.Quaternion().setFromAxisAngle(new V3(1, 0, 0), l.rot);
    m4.compose(new V3(-0.2, l.y, l.z), rot, sc.set(1, 1, 1)); outer.setMatrixAt(i * 2, m4);
    m4.compose(new V3(0.2, l.y, l.z), rot, sc.set(1, 1, 1)); outer.setMatrixAt(i * 2 + 1, m4);
    m4.compose(new V3(0, l.y, l.z), rot, sc.set(1, 1, 1)); mid.setMatrixAt(i, m4);
    outer.setColorAt(i * 2, shade(l)); outer.setColorAt(i * 2 + 1, shade(l)); mid.setColorAt(i, shade(l));
    if (l.row % 2 === 0) [-0.052, 0, 0.052].forEach(function (x) {   // pavé in every other middle link
      const off = new V3(x, 0, 0.055).applyQuaternion(rot);
      pave.push({ p: new V3(x, l.y, l.z).add(new V3(0, off.y, off.z)), rot: rot, l: l });
    });
  });
  const paveMesh = new THREE.InstancedMesh(stoneGeometry(), M.stone, pave.length);
  pave.forEach(function (s, i) { m4.compose(s.p, s.rot, sc.set(0.9, 0.9, 0.9)); paveMesh.setMatrixAt(i, m4); paveMesh.setColorAt(i, shade(s.l)); });
  watch.add(outer, mid, paveMesh);

  // ---------- light: soft studio light, plus one that sweeps across now and then ----------
  const key = new THREE.DirectionalLight(0xfff2ea, 1.6); key.position.set(-2, 3, 4);
  const fill = new THREE.DirectionalLight(0xcfc6ff, 0.6); fill.position.set(3, -1, 3);
  const sweep = new THREE.PointLight(0xffffff, 0, 6, 2);
  scene.add(key, fill, sweep);

  // ---------- sparkles on the crystals ----------
  const sparkTex = sparkTexture(), sparks = [];
  for (let i = 0; i < 9; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: sparkTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
    s.renderOrder = 6; watch.add(s);
    sparks.push({ s: s, at: 0, life: 0 });
  }
  function sparkle(now, all) {
    sparks.forEach(function (p, i) {
      if (!all && (p.life > 0 || rnd() > 0.02)) return;
      const src = stonePos[Math.floor(rnd() * stonePos.length)];
      p.s.position.copy(src).add(new V3(0, 0, 0.03)); p.at = now + (all ? i * 60 : 0); p.life = 1;
      p.size = all ? 0.32 + rnd() * 0.2 : 0.18 + rnd() * 0.16;
    });
  }

  // ---------- camera: drawn wherever the page's .watch box is ----------
  const camera = new THREE.PerspectiveCamera(22, 1, 0.1, 50);
  let vw = 1, vh = 1, lastW = 0, lastH = 0;
  function frameTo(zoom) {
    const r = room.getBoundingClientRect(), box = anchor.getBoundingClientRect();
    vw = Math.max(1, r.width); vh = Math.max(1, r.height);
    if (vw !== lastW || vh !== lastH) {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
      renderer.setSize(vw, vh, false);
      lastW = vw; lastH = vh;
    }
    camera.aspect = vw / vh;
    const cx = box.left - r.left + box.width / 2, cy = box.top - r.top + box.height / 2;
    camera.setViewOffset(vw, vh, vw / 2 - cx, vh / 2 - cy, vw, vh);
    const k = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const d = (CASE_R * 2) * vh / (Math.max(20, box.width * 0.92) * k);
    camera.position.set(0, 0, d / zoom);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
  }

  const look = { x: 0, y: 0, tx: 0, ty: 0 };
  room.addEventListener("pointermove", function (e) {
    if (reduce) return;
    look.tx = (e.clientX / vw - 0.5) * 2; look.ty = (e.clientY / vh - 0.5) * 2;
  });
  room.addEventListener("pointerleave", function () { look.tx = look.ty = 0; });

  // ---------- time ----------
  let hours = 0, minutes = 0, secTarget = null, secAngle = 0, secVel = 0, lastSec = -1;
  function setTime(h, m, s) {
    hours = h; minutes = m;
    if (s !== lastSec) {
      const step = lastSec < 0 ? 0 : ((s - lastSec + 60) % 60);
      secTarget = secTarget === null ? s * 6 : secTarget + step * 6;
      if (step !== 1) secAngle = secTarget;   // first write, or back from another tab: just go there
      lastSec = s;
    }
  }

  // ---------- the film: rising in, resting, the strike, the dive ----------
  let running = false, raf = 0, lastT = 0, startT = 0, strikeT = 0, diveT = 0, nextSweep = 0;
  function frame() {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    const now = clock();
    const k = lastT ? Math.min(now - lastT, 50) / 16.667 : 1, dt = k * 16.667 / 1000;
    lastT = now;
    const t = now / 1000;
    if (!startT) startT = now;

    // 1. it turns in out of the dark
    const intro = reduce ? 1 : easeOut(clamp01((now - startT - 150) / 2600));
    let ry = -0.26 + (1 - intro) * -1.5, rx = -0.08 + (1 - intro) * 0.55, s = 0.8 + 0.2 * intro;
    // resting: a slow breath of movement, and it leans towards her pointer
    look.x += (look.tx - look.x) * (1 - Math.pow(0.93, k)); look.y += (look.ty - look.y) * (1 - Math.pow(0.93, k));
    if (!reduce) { ry += Math.sin(t * 0.35) * 0.06 + look.x * 0.28; rx += Math.sin(t * 0.27) * 0.03 + look.y * 0.2; }
    // 2. twelve: one whole turn
    if (strikeT) { const p = easeInOut(clamp01((now - strikeT) / 1700)); ry += p * Math.PI * 2; }
    // 3. the dive: it squares up to her and the camera falls into the dial
    let zoom = 1;
    if (diveT) {
      const p = clamp01((now - diveT) / 1100), e = p * p * p;
      ry *= 1 - easeOut(p); rx *= 1 - easeOut(p);
      zoom = 1 + e * 9;
      cv.style.opacity = String(1 - clamp01((p - 0.6) / 0.4));
    }
    watch.rotation.set(rx, ry, 0);
    watch.scale.setScalar(s);
    frameTo(zoom);

    // hands: the hour and minute sweep, the second ticks with a little bounce
    hourHand.rotation.z = -hours / 12 * Math.PI * 2;
    minHand.rotation.z = -minutes / 60 * Math.PI * 2;
    if (secTarget !== null) {
      if (reduce) secAngle = secTarget;
      else { secVel += (secTarget - secAngle) * 900 * dt; secVel *= Math.pow(0.0006, dt); secAngle += secVel * dt; }
      secHand.rotation.z = -THREE.MathUtils.degToRad(secAngle);
    }

    // a sweep of light across the crystals every few seconds; sparkles now and then
    if (!reduce) {
      if (now > nextSweep) { nextSweep = now + 5200 + rnd() * 2500; sweep.userData.t0 = now; }
      const sp = sweep.userData.t0 ? clamp01((now - sweep.userData.t0) / 1400) : 1;
      sweep.intensity = sp < 1 ? Math.sin(sp * Math.PI) * 9 : 0;
      sweep.position.set(-2.2 + sp * 4.4, 1.2 - sp * 0.6, 1.6);
      sparkle(now, false);
    }
    sparks.forEach(function (p) {
      if (p.life <= 0) { p.s.visible = false; return; }
      const age = (now - p.at) / 700;
      if (age < 0) { p.s.visible = false; return; }
      if (age >= 1) { p.life = 0; p.s.visible = false; return; }
      p.s.visible = true;
      const a = Math.sin(age * Math.PI);
      p.s.material.opacity = a; p.s.material.rotation = age * 0.8;
      p.s.scale.setScalar(p.size * (0.5 + a * 0.5));
    });

    renderer.render(scene, camera);
  }

  function onResize() { lastW = lastH = 0; }
  window.addEventListener("resize", onResize);
  frameTo(1);
  renderer.compile(scene, camera);

  return {
    start: function () { if (running) return; running = true; lastT = 0; raf = requestAnimationFrame(frame); },
    stop: function () { running = false; cancelAnimationFrame(raf); },
    dispose: function () {
      running = false; cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      renderer.dispose(); renderer.forceContextLoss();
    },
    setTime: setTime,
    strike: function () {
      const now = clock();
      strikeT = reduce ? 0 : now;
      sparkle(now, true);
      if (!reduce) { sweep.userData.t0 = now + 200; nextSweep = now + 6000; }
    },
    dive: function () { diveT = clock(); }
  };
}
