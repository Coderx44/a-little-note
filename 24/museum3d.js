/* Sloth Bear at 24, Portrait of the Artist: her exhibition, in 3D.
 * (The room is still called "museum" in the code.)
 *
 * createMuseum(room, data, hooks) -> { start, stop, leave, dispose }
 *   data: { title, subtitle, curator, line, wings: [{ name, label, line, wall, works: [work] }], salon, door, finale }
 *   work: { photo, title, note, audio }
 *   hooks.photo(id) -> Promise<url>          a photo from the vault
 *   hooks.audio(id) -> Promise<url>          a voice note from the vault (the audio guide)
 *   hooks.unlock(word) -> Promise<{works}>   the private viewing, behind the second word
 *   hooks.onDone()                           she's leaving the exhibition
 *
 * A modern white gallery: one long space with the show's title on a panel
 * hung from the ceiling, three rooms (black lettering on the wall, a bench,
 * slim black frames with white mats, track lights), a salon-style hang on a
 * dark green accent wall, a doorway on the right held by a
 * velvet rope (the private viewing: a red room, gold frames), and at the far
 * end a mirror: Self-Portrait, which shows her own face if she lets it.
 *
 * She moves from stop to stop by tapping, swiping or with the arrow keys; the
 * camera walks between them. A label card for each stop is HTML, laid over
 * the canvas. The photos themselves are never lit: they show exactly as taken.
 */
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/RoomEnvironment.js";

const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const QS = new URLSearchParams(location.search);
const SLOW = QS.has("dev") && +QS.get("timescale") > 0 ? +QS.get("timescale") : 1;
function clock() { return performance.now() / SLOW; }
const V3 = THREE.Vector3;

const EYE = 1.6, HALF = 3.2, HALL_H = 4.4, STEP = 1.75;   // eye height, half the hall's width, its height, spacing between works
const ART_Y = 1.78;                                         // where pictures hang (centre)
const MAX_TEX = 900;                                        // the copy on the wall: photos are scaled down to this before they reach the GPU
const SHARP = 2048;                                         // the picture she's standing at (and its neighbours): full resolution
const WHITE_WALL = "#f3f2ef";                               // the gallery's walls
const INK = "#1c1a19";                                      // the lettering on them

function seeded(seed) { return function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; }
function canvas(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
function easeInOut(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

/* ---------- textures ---------- */
function noiseNormals(seed, size, strength, cell) {
  const rnd = seeded(seed), cells = new Float32Array(size * size), c = canvas(size, size), g = c.getContext("2d"), img = g.createImageData(size, size), d = img.data;
  for (let i = 0; i < cells.length; i++) cells[i] = rnd();
  const h = function (x, y) { return cells[((y / cell | 0) % (size / cell)) * size + ((x / cell | 0) % (size / cell))]; };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let nx = (h((x - 1 + size) % size, y) - h((x + 1) % size, y)) * strength, ny = (h(x, (y + 1) % size) - h(x, (y - 1 + size) % size)) * strength;
    const len = Math.hypot(nx, ny, 1), i = (y * size + x) * 4;
    d[i] = (nx / len * 0.5 + 0.5) * 255; d[i + 1] = (ny / len * 0.5 + 0.5) * 255; d[i + 2] = (1 / len * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
// pale polished concrete: soft mottling, fine aggregate, and a saw-cut joint at the tile's edge
function concrete() {
  const W = 1024, c = canvas(W, W), g = c.getContext("2d"), rnd = seeded(31);
  g.fillStyle = "#cbc7c1"; g.fillRect(0, 0, W, W);
  for (let i = 0; i < 1800; i++) {
    const x = rnd() * W, y = rnd() * W, r = 14 + rnd() * 80, a = 0.008 + rnd() * 0.02, light = rnd() > 0.5;   // gentle: polished, not blotchy
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, light ? "rgba(255,255,255," + a + ")" : "rgba(70,64,58," + a + ")"); gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  for (let i = 0; i < 9000; i++) { g.fillStyle = rnd() > 0.5 ? "rgba(255,255,255,.09)" : "rgba(50,46,42,.09)"; g.fillRect(rnd() * W, rnd() * W, 1 + rnd() * 1.5, 1 + rnd() * 1.5); }
  g.fillStyle = "rgba(96,90,84,.4)"; g.fillRect(0, 0, W, 2); g.fillRect(0, 0, 2, W);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}
// letters for the wall: white on black becomes the shape; the material does the rest
function letters(lines, w, h) {
  const c = canvas(w, h), g = c.getContext("2d");
  g.fillStyle = "#000"; g.fillRect(0, 0, w, h);
  g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle";
  lines.forEach(function (l) {
    g.font = l.font;
    if (l.track && g.letterSpacing !== undefined) g.letterSpacing = l.track; else if (g.letterSpacing !== undefined) g.letterSpacing = "0px";
    const tw = g.measureText(l.text).width;
    if (tw > w * 0.94) g.font = l.font.replace(/(\d+)px/, function (_, px) { return Math.floor(px * w * 0.94 / tw) + "px"; });   // too long: smaller, never cut
    g.fillText(l.text, w / 2, l.y);
  });
  return new THREE.CanvasTexture(c);
}
function radial(stops, size) {
  const c = canvas(size, size), g = c.getContext("2d"), gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(function (s) { gr.addColorStop(s[0], s[1]); });
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// a photo, scaled down so a whole museum of them stays light on a phone
function loadPhoto(url, max) {
  return new Promise(function (res, rej) {
    const im = new Image();
    im.onload = function () {
      const k = Math.min(1, (max || MAX_TEX) / Math.max(im.naturalWidth, im.naturalHeight));
      const c = canvas(Math.round(im.naturalWidth * k), Math.round(im.naturalHeight * k));
      c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
      res({ canvas: c, aspect: im.naturalWidth / im.naturalHeight });
    };
    im.onerror = rej;
    im.src = url;
  });
}

// a clip for a moving portrait: looping, ready to play (with its sound) when she stops in front of it
function loadVideo(url) {
  return new Promise(function (res, rej) {
    const v = document.createElement("video");
    v.muted = true; v.loop = true; v.playsInline = true; v.setAttribute("playsinline", ""); v.preload = "auto";
    v.addEventListener("loadeddata", function () { res({ video: v, aspect: v.videoWidth / Math.max(1, v.videoHeight) }); }, { once: true });
    v.addEventListener("error", rej, { once: true });
    v.src = url; v.load();
  });
}

/* =================================================================== */
export function createMuseum(room, data, hooks) {
  hooks = hooks || {};
  // { url, video } for an id; older hooks without media fall back to photos only
  function wrap(fn) { return fn ? function (id) { return fn(id).then(function (u) { return u ? { url: u, video: false } : null; }); } : null; }
  const mediaOf = hooks.media || wrap(hooks.photo), privateMediaOf = hooks.privateMedia || wrap(hooks.privatePhoto || hooks.photo);
  const cv = room.querySelector(".museum-gl");
  const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: "high-performance" });
  renderer.toneMapping = THREE.NeutralToneMapping;   // a gallery's whites stay white (ACES greys them)
  renderer.toneMappingExposure = 1.0;
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const SANS = '"Avenir Next", "Avenir", "Helvetica Neue", sans-serif', SERIF = '"DM Serif Display", Georgia, serif';
  const photoMats = [];   // every photo on every wall (unlit; they dim only at closing time)
  const scene = new THREE.Scene();
  const AIR = new THREE.Color("#e2dfda"), NIGHT = new THREE.Color("#0a0709");   // the air: light while it's open, dark at closing time
  scene.background = AIR.clone();
  scene.fog = new THREE.Fog(AIR.clone(), 16, 42);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const ENV = 0.5;
  scene.environmentIntensity = ENV;
  const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 80);
  const rnd = seeded(21);

  const goldNormal = noiseNormals(5, 128, 3, 2); goldNormal.repeat.set(4, 4);
  const M = {
    gold: new THREE.MeshPhysicalMaterial({ color: new THREE.Color("#d9a84e"), metalness: 1, roughness: 0.3, normalMap: goldNormal, normalScale: new THREE.Vector2(0.5, 0.5), envMapIntensity: 1.6 }),
    goldDark: new THREE.MeshPhysicalMaterial({ color: new THREE.Color("#8f6a2c"), metalness: 1, roughness: 0.45 }),
    mat: new THREE.MeshStandardMaterial({ color: new THREE.Color("#fafaf8"), roughness: 0.9 }),
    floor: new THREE.MeshPhysicalMaterial({ map: concrete(), roughness: 0.55, clearcoat: 0.25, clearcoatRoughness: 0.35 }),
    ceiling: new THREE.MeshStandardMaterial({ color: new THREE.Color("#eceae6"), roughness: 0.95 }),
    frameBlack: new THREE.MeshStandardMaterial({ color: new THREE.Color("#1b1a19"), roughness: 0.45 }),
    oak: new THREE.MeshStandardMaterial({ color: new THREE.Color("#b58c5e"), roughness: 0.55 }),
    frameWhite: new THREE.MeshStandardMaterial({ color: new THREE.Color("#f5f4f1"), roughness: 0.5 }),
    skirt: new THREE.MeshStandardMaterial({ color: new THREE.Color("#dedad4"), roughness: 0.7 }),
    plinth: new THREE.MeshStandardMaterial({ color: new THREE.Color("#f6f5f2"), roughness: 0.75 }),
    trim: new THREE.MeshStandardMaterial({ color: new THREE.Color("#1a1216"), roughness: 0.6 }),
    brass: new THREE.MeshPhysicalMaterial({ color: new THREE.Color("#c9a050"), metalness: 1, roughness: 0.22 }),
    velvet: new THREE.MeshPhysicalMaterial({ color: new THREE.Color("#7a0c22"), roughness: 0.85, sheen: 1, sheenRoughness: 0.5, sheenColor: new THREE.Color("#ff6a8a") }),
    leather: new THREE.MeshPhysicalMaterial({ color: new THREE.Color("#2a1a1e"), roughness: 0.55, clearcoat: 0.3 })
  };
  const pool = radial([[0, "rgba(255,252,247,.5)"], [0.45, "rgba(255,250,244,.15)"], [1, "rgba(255,248,240,0)"]], 256);
  // a frame's soft shadow on the wall: lit from above and in front, so it falls a little low
  const shadowTex = (function () {
    const c = canvas(256, 256), g = c.getContext("2d");
    g.shadowColor = "#000"; g.shadowBlur = 26; g.shadowOffsetX = 1024; g.fillStyle = "#000";
    g.fillRect(48 - 1024, 48, 160, 160);   // drawn off the canvas: only its blurred shadow lands on it
    return new THREE.CanvasTexture(c);
  })();
  const SHADOW_FILL = 160 / 256;   // how much of the texture the shadow's rectangle covers
  // soft shading where the walls meet the floor and the ceiling (as if light can't quite reach the corners)
  function gradTex(horizontal) {
    const c = canvas(horizontal ? 64 : 4, horizontal ? 4 : 64), g = c.getContext("2d");
    const gr = horizontal ? g.createLinearGradient(0, 0, 64, 0) : g.createLinearGradient(0, 64, 0, 0);
    gr.addColorStop(0, "rgba(0,0,0,1)"); gr.addColorStop(0.35, "rgba(0,0,0,.35)"); gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr; g.fillRect(0, 0, c.width, c.height);
    return new THREE.CanvasTexture(c);
  }
  const AO = { up: new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: null, map: gradTex(false), transparent: true, opacity: 0.16, depthWrite: false }),
               side: new THREE.MeshBasicMaterial({ color: 0x000000, map: gradTex(true), transparent: true, opacity: 0.14, depthWrite: false }) };
  AO.down = AO.up.clone(); AO.down.map = AO.up.map.clone(); AO.down.map.flipY = false; AO.down.map.needsUpdate = true;
  // a small wall label beside a work: its title, and a red dot (sold)
  function plaqueMesh(title) {
    const W = 400, H = 250, c = canvas(W, H), g = c.getContext("2d");
    g.fillStyle = "#fbfaf7"; g.fillRect(0, 0, W, H);
    g.fillStyle = INK; g.textBaseline = "top";
    let size = 40; g.font = "italic " + size + "px " + SERIF;
    const words = String(title || "Untitled").split(" "), lines = [];
    let cur = "";
    words.forEach(function (wd) { const tryL = cur ? cur + " " + wd : wd; if (g.measureText(tryL).width > W - 60 && cur) { lines.push(cur); cur = wd; } else cur = tryL; });
    if (cur) lines.push(cur);
    lines.slice(0, 3).forEach(function (l, i) { g.fillText(l, 30, 30 + i * (size + 8)); });
    g.fillStyle = "#d3271c"; g.beginPath(); g.arc(42, H - 40, 12, 0, Math.PI * 2); g.fill();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.125, 0.006), [M.plinth, M.plinth, M.plinth, M.plinth, new THREE.MeshStandardMaterial({ map: t, roughness: 0.8 }), M.plinth]);
    return m;
  }
  function wallMat(color) { return new THREE.MeshStandardMaterial({ color: new THREE.Color(color), roughness: 0.92 }); }
  // matte vinyl lettering, straight on the wall (black, or white on a dark wall)
  function vinyl(lines, w, h, worldW, color) {
    const t = letters(lines, w, h);
    return new THREE.Mesh(new THREE.PlaneGeometry(worldW, worldW * h / w), new THREE.MeshStandardMaterial({ color: new THREE.Color(color || INK), roughness: 0.85, alphaMap: t, transparent: true, alphaTest: 0.4 }));
  }


  /* ---------- the hall, laid out as we go; every stop the camera can rest at ---------- */
  const stops = [], works = [], wallSegs = [];
  const world = new THREE.Group(); scene.add(world);

  // the entrance: the show's title on a white panel, hung from the ceiling on two wires
  const banner = new THREE.Group();
  const cloth = new THREE.Mesh(new THREE.BoxGeometry(4.6, 1.5, 0.04), M.plinth);
  const title = vinyl([{ text: (data.title || "Sloth Bear at 24").toUpperCase(), font: "600 96px " + SANS, y: 118, track: "16px" },
                       { text: data.subtitle || "Portrait of the Artist", font: "64px " + SERIF, y: 212 },
                       { text: (data.curator || "").toUpperCase(), font: "500 24px " + SANS, y: 290, track: "8px" }], 1200, 330, 4.2);
  title.position.z = 0.021;
  banner.add(cloth, title);
  [-1.9, 1.9].forEach(function (x) { const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, HALL_H - 3.9, 6), M.trim); wire.position.set(x, 0.75 + (HALL_H - 3.9) / 2, 0); banner.add(wire); });
  banner.position.set(0, 3.15, -1.2);
  world.add(banner);
  stops.push({ kind: "entrance", pos: new V3(0, EYE, 4.2), look: new V3(0, 2.6, -4) });

  let z = -3.2;
  const wings = data.wings || [];
  wings.forEach(function (wing, wi) {
    const zStart = z + 1.6;
    // the wing's title, on the left wall
    const wt = vinyl([{ text: (wing.label || ("ROOM " + ["I", "II", "III", "IV"][wi])).toUpperCase(), font: "600 40px " + SANS, y: 70, track: "14px" },
                      { text: wing.name || "", font: "130px " + SERIF, y: 200 },
                      { text: wing.line || "", font: "30px " + SERIF, y: 330 }], 900, 380, 2.4);
    wt.position.set(-HALF + 0.02, 2.05, z); wt.rotation.y = Math.PI / 2;
    world.add(wt);
    stops.push({ kind: "wing", wing: wing, wi: wi, z: z, pos: new V3(-HALF + 3.0, EYE, z), look: new V3(-HALF, 2.1, z) });
    z -= 2.0;
    (wing.works || []).forEach(function (w, k) {
      const side = k % 2 ? 1 : -1;
      const art = { work: w, wing: wing, side: side, z: z, group: null, tex: null, aspect: 0.8, loaded: false };
      works.push(art);
      stops.push({ kind: "work", art: art, wing: wing, pos: null, look: new V3(side * HALF, ART_Y, z) });
      z -= STEP;
    });
    // a bench down the middle of the wing
    const bz = (zStart + z) / 2, bench = new THREE.Group();
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.07, 1.9), M.oak); seat.position.y = 0.44;
    const legA = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.4, 0.06), M.trim); legA.position.set(0, 0.2, 0.8);
    const legB = legA.clone(); legB.position.z = -0.8;
    bench.add(seat, legA, legB); bench.position.set(0, 0, bz);
    world.add(bench);
    // its colour starts where the last wing's ends (never under that wing's last picture), else just before its title
    const prevSeg = wallSegs[wallSegs.length - 1];
    wallSegs.push({ z0: prevSeg ? Math.min(zStart + 1.6, prevSeg.z1) : zStart + 1.6, z1: z + 0.4, color: wing.wall || WHITE_WALL });
    z -= 1.2;
  });

  // the salon: one wall hung floor to ceiling with everything else, Paris-salon style
  const salonData = data.salon && data.salon.photos && data.salon.photos.length ? data.salon : null;
  const salonArts = [], SAL_W = 7.6;
  let salonZ = 0, salonStop = null, salonAt = -1;
  if (salonData) {
    const z0 = z;
    salonZ = z - SAL_W / 2 - 0.3;
    const st = vinyl([{ text: (salonData.label || "SALON").toUpperCase(), font: "600 38px " + SANS, y: 52, track: "14px" },
                      { text: salonData.title || "The Archive", font: "100px " + SERIF, y: 158 }], 900, 230, 2.0, "#f1efeb");
    st.position.set(-HALF + 0.02, 4.06, salonZ); st.rotation.y = Math.PI / 2;
    world.add(st);
    salonData.photos.forEach(function (id, k) { salonArts.push({ work: { photo: id }, salon: true, k: k, aspect: 0.8 }); });
    salonStop = { kind: "salon", z: salonZ, pos: new V3(HALF - 0.6, EYE + 0.15, salonZ), look: new V3(-HALF, 2.15, salonZ) };
    stops.push(salonStop);
    wallSegs.push({ z0: z0 + 0.2, z1: salonZ - SAL_W / 2 - 0.5, color: salonData.wall || "#1d3a2d" });
    z = salonZ - SAL_W / 2 - 1.4;
  }

  z -= 1.2;   // a little wall before the door

  // the Private Collection: a doorway on the right, a velvet rope across it, a red room beyond
  const zDoor = z, DOOR_W = 1.9, DOOR_H = 2.9;
  const doorSign = vinyl([{ text: (data.door && data.door.title) || "Private Viewing", font: "92px " + SERIF, y: 90 },
                          { text: ((data.door && data.door.sign) || "By invitation only").toUpperCase(), font: "600 26px " + SANS, y: 178, track: "8px" }], 1000, 220, 2.1);
  doorSign.position.set(HALF - 0.02, DOOR_H + 0.55, zDoor); doorSign.rotation.y = -Math.PI / 2;
  world.add(doorSign);
  const rope = new THREE.Group(), posts = [];
  [-1, 1].forEach(function (s) {
    const post = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.95, 20), M.brass); pole.position.y = 0.48;
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.045, 20, 14), M.brass); knob.position.y = 0.97;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.04, 32), M.brass); base.position.y = 0.02;
    post.add(pole, knob, base);
    post.position.set(HALF - 0.35, 0, zDoor + s * (DOOR_W / 2 + 0.05));
    world.add(post); posts.push(post);
  });
  const ropeCurve = new THREE.QuadraticBezierCurve3(new V3(0, 0, 0), new V3(0, -0.32, -(DOOR_W / 2 + 0.05)), new V3(0, 0, -(DOOR_W + 0.1)));
  const ropeMesh = new THREE.Mesh(new THREE.TubeGeometry(ropeCurve, 40, 0.022, 10, false), M.velvet);
  rope.add(ropeMesh);
  rope.position.set(HALF - 0.35, 0.92, zDoor + DOOR_W / 2 + 0.05);
  world.add(rope);
  stops.push({ kind: "door", pos: new V3(-HALF + 0.9, EYE + 0.1, zDoor + 0.9), look: new V3(HALF, 2.05, zDoor) });
  // the red room
  const PR = { x0: HALF, x1: HALF + 6, z0: zDoor + 3, z1: zDoor - 3 };
  const privateWorks = [];   // filled when it's unlocked
  // the last frame: Untitled (You), on the far wall
  const zEnd = zDoor - 3.6;
  const mirror = { group: null, screen: null, video: null };
  stops.push({ kind: "finale", pos: new V3(0, EYE, zEnd + 4.0), look: new V3(0, 1.9, zEnd) });

  /* ---------- walls, floor, ceiling ---------- */
  const zFront = 10.5, hallLen = zFront - zEnd;   // room behind the entrance, so a phone can stand back far enough
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2 + 6.2, hallLen + 1), M.floor);
  floor.rotation.x = -Math.PI / 2; floor.position.set(3.1, 0, (zFront + zEnd) / 2);
  M.floor.map.repeat.set((HALF * 2 + 6.2) / 2.2, (hallLen + 1) / 2.2);
  world.add(floor);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2 + 6.2, hallLen + 1), M.ceiling);
  ceil.rotation.x = Math.PI / 2; ceil.position.set(3.1, HALL_H, (zFront + zEnd) / 2);
  world.add(ceil);
  function wall(x, z0, z1, color, face) {   // a wall along z at x; face +1 looks towards +x
    const w = new THREE.Mesh(new THREE.PlaneGeometry(Math.abs(z0 - z1), HALL_H), wallMat(color));
    w.position.set(x, HALL_H / 2, (z0 + z1) / 2); w.rotation.y = face > 0 ? Math.PI / 2 : -Math.PI / 2;
    world.add(w);
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, Math.abs(z0 - z1)), M.skirt); skirt.position.set(x + face * 0.02, 0.07, (z0 + z1) / 2);
    world.add(skirt);
    const len = Math.abs(z0 - z1), zc = (z0 + z1) / 2, ry = face > 0 ? Math.PI / 2 : -Math.PI / 2;
    const low = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.5), AO.up); low.position.set(x + face * 0.045, 0.39, zc); low.rotation.y = ry; world.add(low);
    const high = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.45), AO.down); high.position.set(x + face * 0.004, HALL_H - 0.225, zc); high.rotation.y = ry; world.add(high);
    const flr = new THREE.Mesh(new THREE.PlaneGeometry(0.55, len), AO.side); flr.rotation.x = -Math.PI / 2; flr.position.set(x + face * 0.3, 0.003, zc);
    if (face < 0) flr.rotation.z = Math.PI;   // dark at the wall's side
    world.add(flr);
  }
  // each wing paints both walls its own colour; the stretches between are a deep neutral
  let zCursor = zFront, paint = WHITE_WALL;
  const seams = [];
  function seam(zz) { if (!seams.some(function (q) { return Math.abs(q - zz) < 0.01; })) seams.push(zz); }
  wallSegs.forEach(function (s) {
    if (zCursor > s.z0) { wall(-HALF, zCursor, s.z0, WHITE_WALL, 1); wall(HALF, zCursor, s.z0, WHITE_WALL, -1); if (paint !== WHITE_WALL) seam(zCursor); paint = WHITE_WALL; }
    if (s.color !== paint) seam(s.z0);
    wall(-HALF, s.z0, s.z1, s.color, 1); wall(HALF, s.z0, s.z1, s.color, -1);
    zCursor = s.z1; paint = s.color;
  });
  if (paint !== WHITE_WALL) seam(zCursor);
  // a white wall return wherever the paint changes (the green salon wall), so the change reads as architecture
  const pilaster = new THREE.BoxGeometry(0.07, HALL_H, 0.16), pilMat = wallMat(WHITE_WALL);
  seams.forEach(function (zz) {
    [-1, 1].forEach(function (side) { const p = new THREE.Mesh(pilaster, pilMat); p.position.set(side * (HALF - 0.035), HALL_H / 2, zz); world.add(p); });
  });
  wall(-HALF, zCursor, zEnd, WHITE_WALL, 1);
  wall(HALF, zCursor, zDoor + DOOR_W / 2, WHITE_WALL, -1);
  wall(HALF, zDoor - DOOR_W / 2, zEnd, WHITE_WALL, -1);
  const lintel = new THREE.Mesh(new THREE.PlaneGeometry(DOOR_W, HALL_H - DOOR_H), wallMat(WHITE_WALL));
  lintel.position.set(HALF, DOOR_H + (HALL_H - DOOR_H) / 2, zDoor); lintel.rotation.y = -Math.PI / 2;
  world.add(lintel);
  const lintelShade = new THREE.Mesh(new THREE.PlaneGeometry(DOOR_W, 0.45), AO.down);   // the same soft shade under the ceiling as the walls either side
  lintelShade.position.set(HALF - 0.004, HALL_H - 0.225, zDoor); lintelShade.rotation.y = -Math.PI / 2; world.add(lintelShade);
  const endWall = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, HALL_H), wallMat(WHITE_WALL));
  endWall.position.set(0, HALL_H / 2, zEnd);
  world.add(endWall);
  [[AO.up, 0.5, 0.39, 0.045], [AO.down, 0.45, HALL_H - 0.225, 0.004]].forEach(function (a) {   // its corners shaded like the others
    const m = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, a[1]), a[0]); m.position.set(0, a[2], zEnd + a[3]); world.add(m);
  });
  const endFloor = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, 0.55), AO.down); endFloor.rotation.x = -Math.PI / 2; endFloor.position.set(0, 0.003, zEnd + 0.3); world.add(endFloor);
  const front = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, HALL_H), wallMat(WHITE_WALL)); front.position.set(0, HALL_H / 2, zFront); front.rotation.y = Math.PI;
  world.add(front);
  // the red room's walls
  const red = "#5c0d1f";
  wall(PR.x1, PR.z0, PR.z1, red, -1);
  // and a deep velvet carpet: no polished floor in here to catch the light
  const carpet = new THREE.Mesh(new THREE.PlaneGeometry(PR.x1 - PR.x0, PR.z0 - PR.z1),
    new THREE.MeshPhysicalMaterial({ color: new THREE.Color("#3d0a17"), roughness: 0.95, sheen: 1, sheenRoughness: 0.45, sheenColor: new THREE.Color("#b03a55") }));
  carpet.rotation.x = -Math.PI / 2; carpet.position.set((PR.x0 + PR.x1) / 2, 0.004, zDoor);
  world.add(carpet);
  [[PR.z0, Math.PI], [PR.z1, 0]].forEach(function (p) {
    // starts just behind the hall's wall, so its edge never shows through on the hall side
    const w = new THREE.Mesh(new THREE.PlaneGeometry(PR.x1 - PR.x0 - 0.012, HALL_H), wallMat(red));
    w.position.set((PR.x0 + 0.012 + PR.x1) / 2, HALL_H / 2, p[0]); w.rotation.y = p[1];
    world.add(w);
  });
  const backOfRight = new THREE.Mesh(new THREE.PlaneGeometry(PR.z0 - PR.z1, HALL_H), wallMat(red));   // the room's side of the hall wall
  backOfRight.position.set(HALF + 0.01, HALL_H / 2, zDoor); backOfRight.rotation.y = Math.PI / 2;
  world.add(backOfRight);
  // a skylight diffuser down the middle of the ceiling, in panels
  const skyTex = (function () {
    const c = canvas(256, 256), g = c.getContext("2d");
    g.fillStyle = "#ffffff"; g.fillRect(0, 0, 256, 256);
    g.fillStyle = "rgba(120,118,114,.35)"; g.fillRect(0, 0, 256, 3); g.fillRect(0, 0, 3, 256); g.fillRect(126, 0, 3, 256);
    const tx = new THREE.CanvasTexture(c); tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.repeat.set(1, hallLen / 1.9); tx.anisotropy = 8;
    return tx;
  })();
  const skylight = new THREE.Mesh(new THREE.PlaneGeometry(1.9, hallLen), new THREE.MeshBasicMaterial({ map: skyTex, toneMapped: false }));
  skylight.rotation.x = Math.PI / 2; skylight.position.set(0, HALL_H - 0.004, (zFront + zEnd) / 2);
  world.add(skylight);
  // ceiling rails with track-light heads, each one angled at its wall
  for (let x of [-1.3, 1.3]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, hallLen), M.trim); rail.position.set(x, HALL_H - 0.05, (zFront + zEnd) / 2);
    world.add(rail);
  }
  (function () {
    const head = new THREE.CylinderGeometry(0.035, 0.05, 0.16, 16); head.translate(0, -0.08, 0);   // hangs from the rail
    const n = Math.floor((zFront - zEnd) / 1.75), heads = new THREE.InstancedMesh(head, M.trim, n * 2);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new V3(1, 1, 1);
    let k = 0;
    [-1, 1].forEach(function (sx) {
      for (let i = 0; i < n; i++) { e.set(0, 0, sx * 0.75); q.setFromEuler(e); m4.compose(new V3(sx * 1.3, HALL_H - 0.07, zFront - 0.9 - i * 1.75), q, one); heads.setMatrixAt(k++, m4); }
    });
    world.add(heads);
  })();

  /* ---------- light ---------- */
  const HEMI = 1.1, hemi = new THREE.HemisphereLight(0xffffff, 0xcfcac2, HEMI);
  scene.add(hemi);
  const fills = [];
  for (let zz = 1; zz > zEnd; zz -= 7.5) { const l = new THREE.PointLight(0xfffbf6, 9, 12, 2); l.position.set(0, HALL_H - 0.4, zz); scene.add(l); fills.push(l); }
  if (salonData) [-2.2, 2.2].forEach(function (dz) { const l = new THREE.PointLight(0xffe2c0, 7, 7, 2); l.position.set(-HALF + 1.6, HALL_H - 0.35, salonZ + dz); scene.add(l); });
  const redLight = new THREE.PointLight(0xff9aa8, 5, 8, 2); redLight.position.set((PR.x0 + PR.x1) / 2, HALL_H - 0.5, zDoor); scene.add(redLight);
  const spot = new THREE.SpotLight(0xfffdf9, 45, 9, 0.42, 0.55, 1.6);
  spot.position.set(0, HALL_H - 0.2, 0); scene.add(spot); scene.add(spot.target);

  /* ---------- an artwork: gilded frame, liner, mat, photo, and a pool of light on the wall ---------- */
  function frameShape(w, h, b) {
    const s = new THREE.Shape();
    s.moveTo(-w / 2 - b, -h / 2 - b); s.lineTo(w / 2 + b, -h / 2 - b); s.lineTo(w / 2 + b, h / 2 + b); s.lineTo(-w / 2 - b, h / 2 + b); s.lineTo(-w / 2 - b, -h / 2 - b);
    const hole = new THREE.Path();
    hole.moveTo(-w / 2, -h / 2); hole.lineTo(-w / 2, h / 2); hole.lineTo(w / 2, h / 2); hole.lineTo(w / 2, -h / 2); hole.lineTo(-w / 2, -h / 2);
    s.holes.push(hole);
    return s;
  }
  function buildFrame(w, h, opts) {
    const ornate = opts.metal === M.gold;   // gilded, only in the private viewing; everywhere else a slim modern frame
    const g = new THREE.Group(), b = opts.border || (ornate ? 0.11 : 0.045), matW = opts.mat == null ? (ornate ? 0.12 : 0.14) : opts.mat;
    const fw = w + matW * 2, fh = h + matW * 2;
    const frame = new THREE.Mesh(new THREE.ExtrudeGeometry(frameShape(fw, fh, b), ornate ? { depth: 0.06, bevelEnabled: true, bevelThickness: 0.035, bevelSize: b * 0.42, bevelSegments: 4, curveSegments: 1 }
                                                                                    : { depth: 0.05, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 1, curveSegments: 1 }), opts.metal || M.frameBlack);
    frame.castShadow = false;
    const liner = ornate ? new THREE.Mesh(new THREE.ExtrudeGeometry(frameShape(fw - 0.01, fh - 0.01, 0.025), { depth: 0.03, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 2 }), M.goldDark) : new THREE.Group();
    liner.position.z = 0.02;
    const back = new THREE.Mesh(new THREE.PlaneGeometry(fw, fh), matW > 0 ? M.mat : M.trim); back.position.z = 0.012;
    // the photo itself is never lit or tone-mapped: exactly its own colours, whatever the spotlight is doing
    const photo = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: 0x777777, toneMapped: false }));
    photoMats.push(photo.material);
    photo.position.z = 0.016;
    g.add(frame, liner, back, photo);
    const gap = opts.gap || 0.07;   // how far in front of the wall the frame hangs
    const fullW = fw + 2 * b, fullH = fh + 2 * b;
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry((fullW + 0.05) / SHADOW_FILL, (fullH + 0.05) / SHADOW_FILL),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: opts.noPool ? 0.3 : 0.36, depthWrite: false }));
    shadow.position.set(0, -0.035, -gap + 0.004);
    g.add(shadow);
    if (opts.plaque) {
      const pl = plaqueMesh(opts.plaque);
      pl.position.set(fullW / 2 + 0.26, 1.42 - (opts.cy || ART_Y), -gap + 0.003);
      g.add(pl);
    }
    if (!opts.noPool) {
      // a pool of light on the wall around it, as if a spot were on it (the wall is 0.07 behind)
      const light = new THREE.Mesh(new THREE.PlaneGeometry(fw * 2.2, fh * 2.0), new THREE.MeshBasicMaterial({ map: pool, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: ornate ? 0.55 : 0.3 }));
      light.position.set(0, fh * 0.18, -0.06);
      g.add(light);
    }
    g.userData.photo = photo;
    return g;
  }
  // size a picture to the wall: portraits ~1.45 tall, landscapes ~1.75 wide
  function artSize(aspect, big, scale) {
    const k = (big ? 1.35 : 1) * (scale || 1);
    return aspect >= 1 ? [1.75 * k, 1.75 * k / aspect] : [1.45 * k * aspect, 1.45 * k];
  }
  function hang(art, x, y, z, rotY, opts) {
    const s = artSize(art.aspect, opts && opts.big, opts && opts.scale);
    const g = buildFrame(s[0], s[1], Object.assign({ cy: y }, opts || {}));
    g.position.set(x, y, z); g.rotation.y = rotY;
    world.add(g);
    art.group = g; art.size = s;
    if (art.tex) applyTex(art);
  }
  function applyTex(art) {
    if (!art.group) return;
    const m = art.group.userData.photo.material;
    m.map = art.hiTex || art.tex; m.color.set(0xffffff); m.needsUpdate = true;
  }
  // the pictures she's at (and the ones either side, so they're ready) get their full-resolution photo;
  // everything else on the walls keeps a smaller copy, to spare a phone's memory
  let sharp = [];
  function sharpen(list) {
    list = list.filter(function (a, i) { return a && a.url && !a.video && list.indexOf(a) === i; });
    sharp.forEach(function (a) {
      if (list.indexOf(a) >= 0) return;
      a.hiToken = null;
      if (a.hiTex) { const t = a.hiTex; a.hiTex = null; applyTex(a); t.dispose(); }
    });
    sharp = list;
    list.forEach(function (a) {
      if (a.hiTex || a.hiToken) return;
      const token = a.hiToken = {};
      loadPhoto(a.url, SHARP).then(function (p) {
        if (a.hiToken !== token) return;
        const t = new THREE.CanvasTexture(p.canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso;
        a.hiTex = t; applyTex(a);
      }).catch(function () { if (a.hiToken === token) a.hiToken = null; });
    });
  }
  function sharpenAround(n) { sharpen([n - 1, n, n + 1].map(function (i) { return stops[i] && stops[i].art; })); }
  // every artwork's photo (or clip) arrives in the background; the frame waits to know its shape
  function fetchArt(art, fn, max) {
    if (!art.work.photo || !fn) return Promise.resolve();
    return fn(art.work.photo).then(function (m) {
      if (!m) return null;
      if (m.video) return loadVideo(m.url).then(function (v) {
        art.video = v.video; art.aspect = v.aspect;
        art.tex = new THREE.VideoTexture(v.video); art.tex.colorSpace = THREE.SRGBColorSpace;
      });
      return loadPhoto(m.url, max).then(function (p) {
        art.aspect = p.aspect; art.url = m.url;
        art.tex = new THREE.CanvasTexture(p.canvas); art.tex.colorSpace = THREE.SRGBColorSpace; art.tex.anisotropy = maxAniso;
      });
    }).catch(function () {});
  }
  // moving portraits play, with their sound, only while she's in front of them
  function playing(art) {
    works.concat(privateWorks, salonArts).forEach(function (a) {
      if (!a.video) return;
      if (a !== art) { a.video.pause(); return; }
      const v = a.video;
      v.currentTime = 0; v.muted = false;
      v.play().catch(function () {   // a browser that won't start sound by itself: play it silently and offer the sound
        v.muted = true; v.play().catch(function () {});
        const here = (stops[at] && stops[at].art === a) || salonArts[salonAt] === a;
        const box = card.lastElementChild;
        if (!here || !box || box.querySelector(".mu-sound")) return;
        const b = el("button", "mu-listen mu-sound", "🔊 sound"); b.type = "button";
        b.addEventListener("click", function (e) { e.stopPropagation(); v.muted = false; v.play().catch(function () {}); b.remove(); });
        box.appendChild(b);
      });
    });
  }
  // the salon, laid out in justified rows that fill the wall (biggest rows that still fit)
  function layoutSalon() {
    if (!salonArts.length) return;
    const H = 3.15, top = 3.74, gap = 0.1, bd = 0.045;
    let best = null;
    for (let rh = 1.1; rh > 0.2 && !best; rh -= 0.02) {
      const rows = [[]]; let w = 0;
      salonArts.forEach(function (a) {
        const iw = a.aspect * rh + 2 * bd, row = rows[rows.length - 1];
        if (row.length && w + gap + iw > SAL_W) { rows.push([a]); w = iw; } else { w += (row.length ? gap : 0) + iw; row.push(a); }
      });
      let total = 0;
      const laid = rows.map(function (row, ri) {
        const nat = row.reduce(function (t, a) { return t + a.aspect * rh + 2 * bd; }, 0) + gap * (row.length - 1);
        const k = ri === rows.length - 1 ? Math.min(1, SAL_W / nat) : SAL_W / nat, h = rh * k;
        total += h + 2 * bd + (ri ? gap : 0);
        return { row: row, h: h };
      });
      if (total <= H) best = { laid: laid, total: total };
    }
    if (!best) return;
    let y = top - (H - best.total) / 2;
    best.laid.forEach(function (L) {
      const rowW = L.row.reduce(function (t, a) { return t + a.aspect * L.h + 2 * bd; }, 0) + gap * (L.row.length - 1);
      let zz = salonZ + rowW / 2;   // her left, looking at the wall, is the +z end
      const cy = y - bd - L.h / 2;
      L.row.forEach(function (a) {
        const w = a.aspect * L.h, fw = w + 2 * bd;
        const g = buildFrame(w, L.h, { mat: 0, border: bd, noPool: true, gap: 0.05, metal: [M.frameBlack, M.oak, M.frameWhite][(a.k * 7) % 3] });
        g.position.set(-HALF + 0.05, cy, zz - fw / 2); g.rotation.y = Math.PI / 2;
        world.add(g);
        a.group = g; a.size = [w, L.h]; a.center = new V3(-HALF + 0.05, cy, zz - fw / 2);
        g.userData.photo.userData.salon = a;
        if (a.tex) applyTex(a);
        zz -= fw + gap;
      });
      y -= L.h + 2 * bd + gap;
    });
  }
  function placeHall(art) {
    const x = art.side * (HALF - 0.07);
    hang(art, x, ART_Y, art.z, art.side > 0 ? -Math.PI / 2 : Math.PI / 2, { plaque: art.work.title || "Untitled" });
  }
  // the camera stands back far enough that the frame fills a comfortable part of the view
  function standOff(size) {
    const vFov = THREE.MathUtils.degToRad(camera.fov), hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect);
    const needH = (size[1] + 0.5) / (2 * Math.tan(vFov / 2) * 0.62), needW = (size[0] + 0.5) / (2 * Math.tan(hFov / 2) * 0.86);
    return Math.max(1.8, Math.min(5.2, Math.max(needH, needW)));
  }
  function poseStops() {
    const tall = camera.aspect < 0.8;   // a phone held upright: things wide on the wall need more distance
    stops.forEach(function (s) {
      if (s.kind === "entrance") s.pos.set(0, EYE, tall ? 9.6 : 4.2);
      if (s.kind === "wing") s.pos.set(tall ? HALF - 0.8 : -HALF + 3.0, EYE, tall ? s.z + 2.6 : s.z);
      if (s.kind === "salon") {   // a phone sees the whole wall at an angle, down its length
        if (tall) { s.pos.set(HALF - 0.5, EYE + 0.1, s.z + 5.4); s.look.set(-HALF, 2.2, s.z + 0.4); }
        else { s.pos.set(HALF - 0.6, EYE + 0.15, s.z); s.look.set(-HALF, 2.15, s.z); }
      }
      if (s.kind === "work") {
        const a = s.art, d = standOff(a.size || artSize(a.aspect));
        if (a.room) { s.pos = a.standAt(d); }
        else s.pos = new V3(a.side * (HALF - d), EYE, a.z);
        s.look = a.room ? a.lookAt.clone() : new V3(a.side * HALF, ART_Y, a.z);
      }
    });
  }

  Promise.all(works.map(function (a) { return fetchArt(a, mediaOf); })
    .concat(salonArts.map(function (a) { return fetchArt(a, mediaOf, 384); }))).then(function () {   // salon prints are small: small textures
    works.forEach(placeHall);
    layoutSalon();
    poseStops();
    if (at >= 0) { goTo(at, true); sharpenAround(at); }
  });
  // the last frame: a mirror, until she lets it be one
  (function () {
    const fin = data.finale || {};
    const art = { aspect: 0.8, work: { photo: fin.photo } };
    const s = artSize(0.8, true);
    const g = buildFrame(s[0], s[1], { mat: 0, border: 0.06, cy: 1.95, plaque: fin.title || "Self-Portrait" });
    g.position.set(0, 1.95, zEnd + 0.07);
    world.add(g);
    mirror.group = g; mirror.screen = g.userData.photo;
    const sheen = canvas(256, 320), sg = sheen.getContext("2d"), gr = sg.createLinearGradient(0, 0, 256, 320);
    gr.addColorStop(0, "#cfd3dc"); gr.addColorStop(0.45, "#8a909c"); gr.addColorStop(0.55, "#b9bec9"); gr.addColorStop(1, "#5d626e");
    sg.fillStyle = gr; sg.fillRect(0, 0, 256, 320);
    const mt = new THREE.CanvasTexture(sheen); mt.colorSpace = THREE.SRGBColorSpace;
    mirror.screen.material = new THREE.MeshPhysicalMaterial({ map: mt, metalness: 0.6, roughness: 0.08, clearcoat: 1 });
    if (fin.photo && mediaOf) fetchArt(art, mediaOf, SHARP).then(function () { mirror.fallback = art.tex; });
  })();
  function useCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return Promise.reject(new Error("no camera"));
    return navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 1600 } }, audio: false }).then(function (stream) {
      const v = document.createElement("video");
      v.muted = true; v.playsInline = true; v.srcObject = stream;
      return v.play().then(function () {
        mirror.video = v; mirror.stream = stream;
        const t = new THREE.VideoTexture(v); t.colorSpace = THREE.SRGBColorSpace;
        // a mirror shows you the right way round; fit the video to the frame like object-fit: cover
        const va = v.videoWidth / Math.max(1, v.videoHeight), fa = 0.8;
        if (va > fa) { t.repeat.set(-fa / va, 1); t.offset.set((1 + fa / va) / 2, 0); } else { t.repeat.set(-1, va / fa); t.offset.set(1, (1 - va / fa) / 2); }
        mirror.screen.material = new THREE.MeshBasicMaterial({ map: t, toneMapped: false });
      });
    });
  }
  function useFallback() {
    if (mirror.fallback) { mirror.screen.material = new THREE.MeshBasicMaterial({ map: mirror.fallback, toneMapped: false }); }
  }

  /* ---------- the private room, once she has the word ---------- */
  function openPrivate(list) {
    const made = list.slice(0, 6).map(function (w) {
      return { work: w, wing: { name: (data.door && data.door.title) || "Private Viewing" }, room: true, aspect: 0.8 };
    });
    return Promise.all(made.map(function (a) { return fetchArt(a, privateMediaOf); })).then(function () {
      // walking in, a sweep from her left to her right (-z is her left): the left wall (nearest the door
      // first), across the far wall, then the right wall (deep end first). One or two: just the far wall;
      // three to five: one on each side wall; six: two on every wall, so none has to shrink.
      const n = made.length, perSide = n >= 6 ? 2 : n >= 3 ? 1 : 0;
      const left = made.slice(0, perSide), right = made.slice(n - perSide), far = made.slice(perSide, n - perSide), m = far.length;
      const D = m === 2 ? 2.7 : m > 2 ? Math.min(1.95, 4.2 / (m - 1)) : 0, FRAME = 0.46;   // centre to centre; a frame's border and mat
      // the far wall's pictures shrink together, only as much as they must to sit apart and clear the corners
      let k = 1;
      far.forEach(function (a, i) {
        const w = artSize(a.aspect)[0], zc = Math.abs((i - (m - 1) / 2) * D);
        k = Math.min(k, (2 * (2.85 - zc) - FRAME) / w);
        if (i) k = Math.min(k, (D - FRAME - 0.3) / ((w + artSize(far[i - 1].aspect)[0]) / 2));
      });
      function spot(a, pos, rot, normal, scale) {
        a.lookAt = new V3(pos[0], pos[1], pos[2]);
        a.standAt = function (d) { return new V3(pos[0] + normal[0] * d, EYE, pos[2] + normal[2] * d); };
        hang(a, pos[0], pos[1], pos[2], rot, { metal: M.gold, scale: scale });
      }
      const sideX = perSide === 2 ? [PR.x0 + 1.9, PR.x0 + 4.3] : [(PR.x0 + PR.x1) / 2 + 0.6];
      let ks = 1;   // two to a side wall: shrink only if a landscape pair wouldn't sit apart
      if (perSide === 2) [left, right].forEach(function (pair) { ks = Math.min(ks, (2.4 - FRAME - 0.3) / ((artSize(pair[0].aspect)[0] + artSize(pair[1].aspect)[0]) / 2)); });
      left.forEach(function (a, i) { spot(a, [sideX[i], ART_Y, PR.z1 + 0.07], 0, [0, 0, 1], ks); });
      far.forEach(function (a, i) { spot(a, [PR.x1 - 0.07, ART_Y, zDoor + (i - (m - 1) / 2) * D], -Math.PI / 2, [-1, 0, 0], k); });
      right.forEach(function (a, i) { spot(a, [sideX[sideX.length - 1 - i], ART_Y, PR.z0 - 0.07], Math.PI, [0, 0, -1], ks); });
      const at0 = stops.findIndex(function (s) { return s.kind === "door"; }) + 1;
      made.forEach(function (a, i) { stops.splice(at0 + i, 0, { kind: "work", art: a, wing: a.wing, private: true, pos: null, look: a.lookAt.clone() }); });
      poseStops();
      privateWorks.push.apply(privateWorks, made);
    });
  }
  let ropeDrop = 0;

  /* ---------- the label card, the arrows ---------- */
  const ui = room.querySelector(".mu-ui"), card = ui.querySelector(".mu-card"), prev = ui.querySelector(".mu-prev"), next = ui.querySelector(".mu-next");
  let audioEl = null;
  function stopAudio() { if (audioEl) { audioEl.pause(); audioEl = null; } card.querySelectorAll(".mu-listen").forEach(function (b) { b.classList.remove("is-playing"); }); }
  function label(s) {
    stopAudio();
    const box = el("div", "mu-label mu-label--" + s.kind + (s.private ? " is-private" : ""));
    if (s.kind === "entrance") {
      box.appendChild(el("p", "mu-kicker", data.kicker || "Now showing"));
      box.appendChild(el("h2", "mu-title", data.title || "Sloth Bear at 24"));
      if (data.line) box.appendChild(el("p", "mu-note", data.line));
    } else if (s.kind === "wing") {
      box.appendChild(el("p", "mu-kicker", s.wing.label || ("Room " + ["I", "II", "III", "IV"][s.wi])));
      box.appendChild(el("h2", "mu-title", s.wing.name || ""));
      if (s.wing.line) box.appendChild(el("p", "mu-note", s.wing.line));
    } else if (s.kind === "work") {
      const w = s.art.work;
      box.appendChild(el("p", "mu-kicker", s.private ? ((data.door && data.door.title) || "Private Viewing") : (s.wing.name || "")));
      box.appendChild(el("h2", "mu-title mu-title--work", w.title || "Untitled"));   // just the title and his note: no year, place or medium lines
      if (w.note) box.appendChild(el("p", "mu-note", w.note));
      if (w.audio && hooks.audio) {
        const b = el("button", "mu-listen", "🎧 listen"); b.type = "button";
        b.addEventListener("click", function (e) {
          e.stopPropagation();
          if (audioEl) { stopAudio(); return; }
          hooks.audio(w.audio).then(function (u) {
            audioEl = new Audio(u); b.classList.add("is-playing");
            audioEl.addEventListener("ended", stopAudio);
            audioEl.play().catch(stopAudio);
          });
        });
        box.appendChild(b);
      }
    } else if (s.kind === "salon") {
      box.appendChild(el("p", "mu-kicker", salonData.label || "Salon"));
      box.appendChild(el("h2", "mu-title", salonData.title || "The Archive"));
      if (salonData.line) box.appendChild(el("p", "mu-note", salonData.line));
      box.appendChild(el("p", "mu-meta", salonData.hint || "tap any frame to look closer"));
    } else if (s.kind === "salonClose") {
      box.appendChild(el("p", "mu-kicker", salonData.title || "The Archive"));
      box.appendChild(el("h2", "mu-title mu-title--work", "No. " + (s.k + 1)));
      box.appendChild(el("p", "mu-meta", (s.k + 1) + " of " + salonArts.length));
      const wallBtn = el("button", "mu-skip", "back to the wall"); wallBtn.type = "button";
      wallBtn.addEventListener("click", function (e) { e.stopPropagation(); salonClose(-1); });
      box.appendChild(wallBtn);
    } else if (s.kind === "door") {
      const dd = data.door || {};
      box.appendChild(el("p", "mu-kicker", dd.sign || "By invitation only"));
      box.appendChild(el("h2", "mu-title", dd.title || "Private Viewing"));
      if (privateWorks.length) {
        box.appendChild(el("p", "mu-note", dd.open || "Come in."));
      } else {
        if (dd.line) box.appendChild(el("p", "mu-note", dd.line));
        const form = el("form", "mu-form"); form.autocomplete = "off";
        const input = el("input", "card__field mu-field"); input.type = "text"; input.placeholder = "the other word";
        input.setAttribute("autocomplete", "off"); input.setAttribute("autocapitalize", "off"); input.setAttribute("spellcheck", "false");
        input.setAttribute("data-lpignore", "true"); input.setAttribute("data-1p-ignore", "");
        const go = el("button", "btn btn--solid", "open ✦"); go.type = "submit";
        const msg = el("p", "card__msg");
        form.append(input, go, msg);
        form.addEventListener("submit", function (e) {
          e.preventDefault();
          if (!input.value.trim() || !hooks.unlock) return;
          form.classList.add("is-busy"); msg.textContent = "…";
          hooks.unlock(input.value).then(function (pv) { return openPrivate((pv && pv.works) || []); }).then(function () {
            msg.textContent = "";
            ropeDrop = clock();
            setTimeout(function () { show(at + 1); }, reduce ? 0 : 1100);
          }, function () {
            form.classList.remove("is-busy"); msg.textContent = "Not that one.";
            form.classList.remove("is-wrong"); void form.offsetWidth; form.classList.add("is-wrong");
          });
        });
        ["pointerdown", "pointerup", "click", "keydown"].forEach(function (ev) { form.addEventListener(ev, function (e) { e.stopPropagation(); }); });
        box.appendChild(form);
        const skip = el("button", "mu-skip", dd.skip || "not tonight"); skip.type = "button";
        skip.addEventListener("click", function (e) { e.stopPropagation(); show(stops.findIndex(function (x) { return x.kind === "finale"; })); });
        box.appendChild(skip);
      }
    } else if (s.kind === "finale") {
      const f = data.finale || {};
      box.appendChild(el("p", "mu-kicker", f.kicker || "The last piece"));
      box.appendChild(el("h2", "mu-title mu-title--work", f.title || "Untitled (You)"));
      if (f.meta) box.appendChild(el("p", "mu-meta", f.meta));
      if (f.note) box.appendChild(el("p", "mu-note", f.note));
      const row = el("div", "mu-row");
      if (!mirror.video) {
        const look = el("button", "btn", f.look || "look closer"); look.type = "button";
        look.addEventListener("click", function (e) {
          e.stopPropagation(); look.disabled = true;
          useCamera().catch(useFallback).then(function () { look.remove(); });
        });
        row.appendChild(look);
      }
      const out = el("button", "btn btn--solid", f.next || "one last thing ✦"); out.type = "button";
      out.addEventListener("click", function (e) { e.stopPropagation(); if (hooks.onDone) hooks.onDone(); });
      row.appendChild(out);
      box.appendChild(row);
    }
    // every card already there leaves (a quick run of taps can leave more than one)
    Array.prototype.forEach.call(card.children, function (old) {
      if (old.classList.contains("is-leaving")) return;
      old.classList.add("is-leaving"); setTimeout(function () { old.remove(); }, 260);
    });
    card.appendChild(box);
    requestAnimationFrame(function () { requestAnimationFrame(function () { box.classList.add("is-in"); }); });
    prev.disabled = at === 0;
    next.disabled = at === stops.length - 1 || (s.kind === "door" && !privateWorks.length) || s.kind === "finale";
    ui.dataset.kind = s.kind;
  }

  /* ---------- walking: from one stop to the next along the hall ---------- */
  let at = -1, walk = null;
  const camPos = new V3(), camLook = new V3();
  function hallPoint(s) {
    if (s.art && s.art.room) return new V3(HALF + 1.6, EYE, zDoor);   // inside the red room, through the doorway
    return new V3(0, EYE, s.pos.z);
  }
  function goTo(n, instant) {
    const s = stops[n];
    if (!s || !s.pos) return;
    if (instant || reduce || at < 0) { walk = null; camPos.copy(s.pos); camLook.copy(s.look); return; }
    const a = camPos.clone(), b = s.pos.clone(), pts = [a];
    const ha = hallPoint(stops[at] || s), hb = hallPoint(s);
    const via = [];
    if (a.distanceTo(ha) > 0.4) via.push(ha);
    if ((stops[at] && stops[at].art && stops[at].art.room) !== (s.art && s.art.room)) via.push(new V3(HALF - 0.6, EYE, zDoor));   // through the door
    if (hb.distanceTo(via.length ? via[via.length - 1] : a) > 0.4 && b.distanceTo(hb) > 0.4) via.push(hb);
    pts.push.apply(pts, via); pts.push(b);
    const curve = new THREE.CatmullRomCurve3(pts, false, "centripetal");
    const len = curve.getLength();
    walk = { curve: curve, t0: clock(), dur: Math.min(3600, Math.max(1300, len * 420)), from: camLook.clone(), to: s.look.clone() };
  }
  // up close to one frame on the salon wall (k = -1: back to the whole wall)
  function salonClose(k) {
    salonAt = k;
    let pos, look;
    if (k < 0) { pos = salonStop.pos; look = salonStop.look; label(salonStop); playing(null); sharpen([]); }
    else {
      const a = salonArts[k], c = a.center, vFov = THREE.MathUtils.degToRad(camera.fov);
      const d = Math.max(0.95, (Math.max(a.size[1], a.size[0] / camera.aspect) + 0.3) / (2 * Math.tan(vFov / 2) * 0.62));
      pos = new V3(c.x + d, Math.max(1.1, Math.min(2.7, c.y)), c.z); look = c.clone();
      label({ kind: "salonClose", k: k });
      playing(a);
      sharpen([salonArts[k - 1], a, salonArts[k + 1]]);
    }
    walk = { curve: new THREE.CatmullRomCurve3([camPos.clone(), pos.clone()]), t0: clock(), dur: k < 0 ? 1100 : 900, from: camLook.clone(), to: look.clone(), direct: true };
    spot.userData.to = look.clone(); spot.userData.from = spot.target.position.clone(); spot.userData.t0 = clock();
  }
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function pickSalon(e) {
    const r = cv.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(salonArts.filter(function (a) { return a.group; }).map(function (a) { return a.group.userData.photo; }), false)[0];
    return hit ? hit.object.userData.salon : null;
  }

  function show(n) {
    if (n < 0 || n >= stops.length || n === at) return;
    salonAt = -1;
    goTo(n);
    at = n;
    label(stops[n]);
    playing(stops[n].art || null);
    sharpenAround(n);
    // the spotlight moves to whatever she's looking at
    const s = stops[n];
    spot.userData.to = s.look.clone();
    spot.userData.from = spot.target.position.clone();
    spot.userData.t0 = clock();
  }
  function step(d) {
    if (leaving) return;
    if (stops[at] && stops[at].kind === "salon" && salonAt >= 0) {   // flicking through the salon, one frame at a time
      const k = salonAt + d;
      salonClose(k < 0 || k >= salonArts.length ? -1 : k);
      return;
    }
    let n = at + d;
    if (d > 0 && stops[at] && stops[at].kind === "door" && !privateWorks.length) return;
    show(n);
  }

  /* ---------- input ---------- */
  prev.addEventListener("click", function (e) { e.stopPropagation(); step(-1); });
  next.addEventListener("click", function (e) { e.stopPropagation(); step(1); });
  let down = null;
  cv.addEventListener("pointerdown", function (e) { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
  cv.addEventListener("pointerup", function (e) {
    if (!down) return;
    const dx = e.clientX - down.x, dy = e.clientY - down.y; down = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) step(dx < 0 ? 1 : -1);   // a swipe
    else if (Math.hypot(dx, dy) < 10) {                                           // a tap walks on…
      if (stops[at] && stops[at].kind === "salon" && salonAt < 0 && !leaving) {    // …or, at the salon, steps up to the frame she tapped
        const a = pickSalon(e);
        if (a) { salonClose(a.k); return; }
      }
      step(1);
    }
  });
  function onKey(e) {
    if (!running || e.target.closest("input")) return;
    if (e.key === "ArrowRight") { e.preventDefault(); step(1); }
    if (e.key === "ArrowLeft") { e.preventDefault(); step(-1); }
  }
  document.addEventListener("keydown", onKey);
  // she can look about a little with the pointer
  const lookOff = { x: 0, y: 0, tx: 0, ty: 0 };
  room.addEventListener("pointermove", function (e) {
    if (e.pointerType !== "mouse" || reduce) return;
    const r = room.getBoundingClientRect();
    lookOff.tx = ((e.clientX - r.left) / r.width - 0.5) * 2; lookOff.ty = ((e.clientY - r.top) / r.height - 0.5) * 2;
  });

  /* ---------- frame ---------- */
  let running = false, lastT = 0, vw = 1, vh = 1;
  function size() {
    const r = room.getBoundingClientRect();
    vw = Math.max(1, r.width); vh = Math.max(1, r.height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));   // the screen's own sharpness (a retina laptop is 2x)
    renderer.setSize(vw, vh, false);
    camera.aspect = vw / vh;
    camera.fov = vw / vh < 0.8 ? 62 : 50;
    // on a phone the label sits below; lift the picture into the space above it
    if (vw / vh < 0.8) camera.setViewOffset(vw, vh, 0, vh * 0.14, vw, vh); else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    poseStops();
  }
  /* ---------- leaving: closing time ----------
     The hall lights go out one after another, from the entrance towards her,
     until only the mirror is lit; she walks up to it and into it (her own face,
     if she let it show her); a warm bloom takes over, and the room changes under it. */
  let leaving = null;
  function leave(onBloom, onCut) {
    if (leaving) return;
    walk = null; stopAudio();
    ui.classList.add("is-leaving");
    lookOff.tx = lookOff.ty = 0;
    leaving = { t0: clock(), pos: camPos.clone(), look: camLook.clone(), bloom: onBloom, cut: onCut, fills: fills.map(function (l) { return l.intensity; }) };
  }
  const mirrorAt = new V3(0, 1.95, zEnd + 0.086), mirrorClose = new V3(0, 1.95, zEnd + 0.34);
  function closing(now) {
    const t = now - leaving.t0;
    fills.forEach(function (l, i) { l.intensity = leaving.fills[i] * (1 - easeInOut(clamp01((t - i * 200) / 650))); });
    const dim = easeInOut(clamp01(t / 1600));
    hemi.intensity = HEMI * (1 - 0.9 * dim);
    scene.background.copy(AIR).lerp(NIGHT, dim); scene.fog.color.copy(AIR).lerp(NIGHT, dim);   // the air goes dark with the lights
    redLight.intensity = 5 * (1 - dim);
    scene.environmentIntensity = ENV * (1 - 0.7 * dim);
    skylight.material.color.setScalar(1 - 0.92 * dim);
    spot.intensity = 60 + 40 * dim;
    photoMats.forEach(function (m) { if (m.map) m.color.setScalar(1 - 0.85 * dim); });   // the pictures go dark with the room
    const p = easeInOut(clamp01((t - 450) / 2400));
    camPos.lerpVectors(leaving.pos, mirrorClose, p);
    camLook.lerpVectors(leaving.look, mirrorAt, clamp01(p * 1.6));
    if (t > 2150 && leaving.bloom) { const f = leaving.bloom; leaving.bloom = null; f(); }
    if (t > 2900 && leaving.cut) { const f = leaving.cut; leaving.cut = null; f(); }
  }
  const tmpLook = new V3(), side = new V3(), up = new V3(0, 1, 0);
  function frame() {
    if (!running) return;
    const now = clock(), k = lastT ? Math.min(now - lastT, 50) / 16.667 : 1;
    lastT = now;
    if (leaving) closing(now);
    if (walk) {
      const p = clamp01((now - walk.t0) / walk.dur), e = easeInOut(p);
      walk.curve.getPointAt(e, camPos);
      // look ahead along the way in the middle of the walk, at the picture at the end
      const ahead = walk.curve.getPointAt(Math.min(1, e + 0.12)).sub(camPos);
      ahead.y = 0;
      const mid = walk.direct ? 0 : Math.sin(p * Math.PI) * 0.75;
      tmpLook.copy(walk.from).lerp(walk.to, e);
      if (ahead.lengthSq() > 1e-6) tmpLook.lerp(camPos.clone().add(ahead.normalize().multiplyScalar(4)).setY(EYE + 0.2), mid);
      camLook.copy(tmpLook);
      if (p >= 1) walk = null;
    }
    lookOff.x += (lookOff.tx - lookOff.x) * (1 - Math.pow(0.92, k)); lookOff.y += (lookOff.ty - lookOff.y) * (1 - Math.pow(0.92, k));
    camera.position.copy(camPos);
    const dir = camLook.clone().sub(camPos).normalize();
    side.crossVectors(dir, up).normalize();
    camera.lookAt(camLook.clone().add(side.multiplyScalar(lookOff.x * 0.35)).add(new V3(0, -lookOff.y * 0.22, 0)));
    // the spotlight glides to the current piece
    if (spot.userData.to) {
      const sp = easeInOut(clamp01((now - spot.userData.t0) / 1200));
      spot.target.position.copy(spot.userData.from).lerp(spot.userData.to, sp);
      const t = spot.target.position;
      spot.position.set(t.x * 0.55, HALL_H - 0.15, t.z + (Math.abs(t.x) > 1 ? 0 : 1.6));
      // the red room's side walls face along the hall, so their light comes from in front of them instead
      // (from x*0.55 it would sit in the wall's own plane and only light the floor); blended, so it never jumps
      const dz = Math.abs(t.z - zDoor), sw = t.x > HALF + 0.5 ? clamp01((dz - 2.0) / 0.8) : 0;
      if (sw > 0) spot.position.lerp(new V3(t.x - 0.3, HALL_H - 0.15, t.z - Math.sign(t.z - zDoor) * 2.4), sw * sw * (3 - 2 * sw));
    }
    // the velvet rope is unhooked from the far post and swings open like a gate
    if (ropeDrop) { const rp = clamp01((now - ropeDrop) / 1200); rope.rotation.y = easeInOut(rp) * Math.PI * 0.48; }
    renderer.render(scene, camera);
  }

  window.addEventListener("resize", function () { if (running) size(); });
  size();
  show(0);
  goTo(0, true);
  renderer.compile(scene, camera);

  return {
    start: function () { if (running) return; running = true; lastT = 0; size(); renderer.setAnimationLoop(frame); },
    stop: function () {
      running = false; renderer.setAnimationLoop(null); stopAudio(); playing(null);
      if (mirror.stream) { mirror.stream.getTracks().forEach(function (t) { t.stop(); }); }
    },
    // she's leaving for the letter: onBloom when the light should rise, onCut when to change rooms under it
    leave: function (onBloom, onCut) {
      if (reduce) { if (onCut) onCut(); return; }
      leave(onBloom, onCut);
    },
    dispose: function () {
      this.stop(); document.removeEventListener("keydown", onKey);
      renderer.dispose(); renderer.forceContextLoss();
    }
  };
}
