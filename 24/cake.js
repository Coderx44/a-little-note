/* The cake: a candle-lit table, 24 flames, blown out by her breath.
 *
 * createCake(room, hooks) -> { start(), stop(), listen(audioContext) }
 *   hooks.onAllOut()     the last flame went out
 *   hooks.onNoMic()      the mic isn't available; tapping still works
 *
 * The cake is SVG in a 1000 x 800 scene; the flames, their light and the
 * smoke are drawn on a canvas laid exactly over it, so they can move with
 * her breath every frame.
 */
(function () {
  "use strict";
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var VW = 1000, VH = 800;
  function f1(n) { return n.toFixed(1); }

  // candles that suit a blueberry cake: lavender, white, berry blue
  var PASTEL = ["#c9b6f2", "#ffffff", "#9fb8ff", "#e6dafc", "#b39ce8", "#d6e4ff"];

  /* ---------- a blueberry cake, as SVG ---------- */
  function buildCake(svg, rand) {
    var defs =
      '<defs>' +
      // ombre lavender buttercream, lit from the left like a real cylinder
      '<linearGradient id="ckLowV" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e9e0fa"/><stop offset=".55" stop-color="#b9a7e6"/><stop offset="1" stop-color="#8a77cf"/></linearGradient>' +
      '<linearGradient id="ckTopV" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fffaf6"/><stop offset=".6" stop-color="#f3ebf8"/><stop offset="1" stop-color="#e2d6f3"/></linearGradient>' +
      '<linearGradient id="ckRound" x1="0" x2="1"><stop offset="0" stop-color="#3a2a66" stop-opacity=".26"/><stop offset=".2" stop-color="#3a2a66" stop-opacity=".04"/>' +
        '<stop offset=".36" stop-color="#fff" stop-opacity=".16"/><stop offset=".55" stop-color="#fff" stop-opacity=".02"/><stop offset=".84" stop-color="#3a2a66" stop-opacity=".08"/><stop offset="1" stop-color="#3a2a66" stop-opacity=".3"/></linearGradient>' +
      '<linearGradient id="ckCompote" x1="0" x2="1"><stop offset="0" stop-color="#1c1347"/><stop offset=".35" stop-color="#3a2a86"/><stop offset=".5" stop-color="#4a38a0"/><stop offset=".7" stop-color="#2e2170"/><stop offset="1" stop-color="#170f3a"/></linearGradient>' +
      '<radialGradient id="ckPool" cx=".42" cy=".38" r=".7"><stop offset="0" stop-color="#5a46b4"/><stop offset=".5" stop-color="#2f2275"/><stop offset="1" stop-color="#1a1244"/></radialGradient>' +
      '<radialGradient id="ckBerry" cx=".36" cy=".3" r=".78"><stop offset="0" stop-color="#9aa8ec"/><stop offset=".22" stop-color="#5465bd"/><stop offset=".62" stop-color="#2a3577"/><stop offset="1" stop-color="#11173f"/></radialGradient>' +
      '<radialGradient id="ckBloom" cx=".5" cy=".5" r=".5"><stop offset=".55" stop-color="#cdd6f2" stop-opacity="0"/><stop offset=".85" stop-color="#cdd6f2" stop-opacity=".22"/><stop offset="1" stop-color="#dfe5f7" stop-opacity=".42"/></radialGradient>' +
      '<linearGradient id="ckMint" x1="0" x2="1"><stop offset="0" stop-color="#2f7d45"/><stop offset=".6" stop-color="#5fb06c"/><stop offset="1" stop-color="#3c8a50"/></linearGradient>' +
      '<linearGradient id="ckGold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff0bd"/><stop offset=".35" stop-color="#e0b04f"/><stop offset=".6" stop-color="#fff3c8"/><stop offset="1" stop-color="#a87a25"/></linearGradient>' +
      '<linearGradient id="ckCeramic" x1="0" x2="1"><stop offset="0" stop-color="#c9c6d6"/><stop offset=".3" stop-color="#f7f6fb"/><stop offset=".55" stop-color="#ffffff"/><stop offset="1" stop-color="#b9b5c9"/></linearGradient>' +
      '<linearGradient id="ckTable" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a1d2b"/><stop offset="1" stop-color="#0c0810"/></linearGradient>' +
      '<linearGradient id="ckFade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".24"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/></linearGradient>' +
      '<linearGradient id="ckShade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset=".8" stop-color="#000" stop-opacity=".06"/><stop offset="1" stop-color="#000" stop-opacity=".2"/></linearGradient>' +
      '<mask id="ckReflect" maskUnits="userSpaceOnUse" x="0" y="690" width="1000" height="200"><rect x="0" y="690" width="1000" height="200" fill="url(#ckFade)"/></mask>' +
      // buttercream isn't perfectly smooth: a faint grain
      '<filter id="ckGrain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="4" result="n"/>' +
        '<feColorMatrix in="n" type="matrix" values="0 0 0 0 .5  0 0 0 0 .45  0 0 0 0 .6  0 0 0 .22 0" result="g"/><feComposite in="g" in2="SourceGraphic" operator="in" result="t"/>' +
        '<feBlend in="SourceGraphic" in2="t" mode="multiply"/></filter>' +
      PASTEL.map(function (c, k) {
        return '<pattern id="ckStripe' + k + '" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(32)"><rect width="8" height="8" fill="' + c + '"/><rect width="3" height="8" fill="' + (c === "#ffffff" ? "#b9a7e6" : "#fff") + '" opacity=".8"/></pattern>';
      }).join("") +
      '</defs>';

    var out = [];
    out.push('<rect x="-2000" y="690" width="5000" height="300" fill="url(#ckTable)"/>');
    // the table carries on to the bottom of a tall screen
    out.push('<rect x="-2000" y="988" width="5000" height="2000" fill="#0c0810"/>');
    out.push('<ellipse cx="500" cy="700" rx="420" ry="40" fill="#3a2a40" opacity=".5"/>');

    var cake = [];
    // a white ceramic stand, with a gold line round the plate
    cake.push('<ellipse cx="500" cy="694" rx="150" ry="22" fill="#9e9ab0"/><ellipse cx="500" cy="690" rx="148" ry="20" fill="url(#ckCeramic)"/>');
    cake.push('<path d="M476 600 C470 640 448 668 436 686 L564 686 C552 668 530 640 524 600 Z" fill="url(#ckCeramic)"/>');
    cake.push('<ellipse cx="500" cy="594" rx="302" ry="46" fill="#a9a5bb"/>');
    cake.push('<ellipse cx="500" cy="587" rx="300" ry="42" fill="url(#ckCeramic)"/>');
    cake.push('<ellipse cx="500" cy="586" rx="290" ry="38" fill="none" stroke="#d6b46a" stroke-width="2" opacity=".8"/>');
    cake.push('<ellipse cx="500" cy="566" rx="250" ry="34" fill="#2a1f45" opacity=".25"/>');

    // bottom tier: lavender, deepening towards the plate, with compote running down
    var low = 'M262 400 V556 A238 44 0 0 0 738 556 V400 Z';
    cake.push('<path d="' + low + '" fill="url(#ckLowV)" filter="url(#ckGrain)"/>');
    cake.push('<path d="' + low + '" fill="url(#ckRound)"/>');
    cake.push('<ellipse cx="500" cy="400" rx="238" ry="44" fill="#efe7fc"/>');
    cake.push(drip(500, 400, 238, 44, rand, 10, 62));
    // her name, piped in white
    cake.push('<text id="ckName" x="500" y="522" text-anchor="middle" font-family="Great Vibes, Snell Roundhand, cursive" font-size="62" fill="#ffffff" stroke="#6c58b8" stroke-width="1.4" paint-order="stroke" style="filter:drop-shadow(0 2px 1.5px rgba(40,20,90,.45))"></text>');
    // tiny white pearls along the base
    for (var i = 0; i <= 28; i++) {
      var u = -0.97 + 1.94 * i / 28, px = 500 + 238 * u, py = 556 + 44 * Math.sqrt(1 - u * u);
      cake.push('<circle cx="' + f1(px) + '" cy="' + f1(py - 4) + '" r="5.5" fill="#fbf8ff"/><circle cx="' + f1(px - 1.8) + '" cy="' + f1(py - 6) + '" r="1.6" fill="#fff"/>');
    }

    // cream rosettes round the rim, each with a blueberry, and mint
    var rim = [];
    for (i = 0; i <= 10; i++) {
      var a = Math.PI * (i / 10);
      rim.push([500 + 214 * Math.cos(a), 400 + 37 * Math.sin(a), i]);
    }
    rim.sort(function (p, q) { return p[1] - q[1]; }).forEach(function (p) {
      cake.push(rosette(p[0], p[1] - 8, 15));
      if (p[2] % 3 === 1) cake.push(mint(p[0] - 16, p[1] - 14, rand() * 40 - 70, 0.8));
      cake.push(berry(p[0] + 2, p[1] - 20, 8.5, rand() * 360));
    });

    // top tier: almost white, a little lavender at its foot
    var top = 'M346 262 V398 A154 30 0 0 0 654 398 V262 Z';
    cake.push('<path d="' + top + '" fill="url(#ckTopV)" filter="url(#ckGrain)"/>');
    cake.push('<path d="' + top + '" fill="url(#ckRound)"/>');
    cake.push(drip(500, 262, 154, 30, rand, 9, 50));
    // a pool of compote on top, with blueberries sitting in it
    cake.push('<ellipse cx="500" cy="262" rx="150" ry="28" fill="url(#ckCompote)"/>');
    cake.push('<ellipse cx="500" cy="259" rx="140" ry="23" fill="url(#ckPool)"/>');
    cake.push('<path d="M408 252 q40 -12 92 -12" stroke="#fff" stroke-width="3" opacity=".22" fill="none" stroke-linecap="round"/>');
    cake.push('<g id="ckCandles"></g>');

    // a few that rolled off onto the plate
    [[300, 600, 9], [318, 612, 8.5], [692, 604, 9], [712, 596, 8], [676, 614, 8.5]].forEach(function (b, k) {
      cake.push(berry(b[0], b[1], b[2], k * 70));
    });
    cake.push(mint(728, 606, -20, 1.1));
    cake.push(mint(282, 610, 200, 1));

    svg.innerHTML = defs + out.join("") +
      '<g id="ckCake">' + cake.join("") + '</g>' +
      '<use href="#ckCake" transform="translate(0 1388) scale(1 -1)" mask="url(#ckReflect)"/>';
  }

  // blueberry compote running over a tier's top edge: mostly short runs,
  // a few long ones, each thinning and then pooling into a drop at the end
  function drip(cx, cy, rx, ry, rand, band, maxDrip) {
    var fill = "url(#ckCompote)";
    var s = '<path d="M' + (cx - rx) + ' ' + cy + ' A' + rx + ' ' + ry + ' 0 0 0 ' + (cx + rx) + ' ' + cy + ' v' + band + ' A' + rx + ' ' + ry + ' 0 0 1 ' + (cx - rx) + ' ' + (cy + band) + ' Z" fill="' + fill + '"/>';
    var x = cx - rx * 0.97;
    while (x < cx + rx * 0.97) {
      var u = (x - cx) / rx;
      var y = cy + ry * Math.sqrt(Math.max(0, 1 - u * u)) + band - 3;
      var w = 7 + rand() * 8;
      var r = rand();
      var h = r < 0.45 ? 4 + rand() * 8 : r < 0.85 ? 12 + rand() * maxDrip * 0.45 : maxDrip * (0.6 + rand() * 0.4);
      var neck = w * 0.34, bulb = w * 0.46, by = y + h;
      s += '<path d="M' + f1(x - w / 2) + ' ' + f1(y - 2) +
           ' C' + f1(x - w / 2) + ' ' + f1(y + h * 0.35) + ' ' + f1(x - neck) + ' ' + f1(by - bulb * 1.6) + ' ' + f1(x - bulb) + ' ' + f1(by - bulb * 0.4) +
           ' A' + f1(bulb) + ' ' + f1(bulb * 1.05) + ' 0 0 0 ' + f1(x + bulb) + ' ' + f1(by - bulb * 0.4) +
           ' C' + f1(x + neck) + ' ' + f1(by - bulb * 1.6) + ' ' + f1(x + w / 2) + ' ' + f1(y + h * 0.35) + ' ' + f1(x + w / 2) + ' ' + f1(y - 2) + ' Z" fill="' + fill + '"/>';
      if (h > 10) {
        s += '<path d="M' + f1(x - w * 0.22) + ' ' + f1(y + 2) + ' Q' + f1(x - w * 0.26) + ' ' + f1(y + h * 0.55) + ' ' + f1(x - bulb * 0.45) + ' ' + f1(by - bulb * 0.9) +
             '" stroke="#c4bbff" stroke-width="' + f1(Math.max(1.2, w * 0.12)) + '" stroke-linecap="round" fill="none" opacity=".4"/>';
      }
      s += '<circle cx="' + f1(x - bulb * 0.35) + '" cy="' + f1(by - bulb * 0.75) + '" r="' + f1(Math.max(1, bulb * 0.22)) + '" fill="#fff" opacity=".55"/>';
      x += w * (0.75 + rand() * 0.9);
    }
    return s;
  }

  // a fresh blueberry: dark blue, the dusty bloom, a little star of a crown
  function berry(x, y, r, rot) {
    var c = r * 0.36, s = '<g transform="translate(' + f1(x) + ' ' + f1(y) + ') rotate(' + Math.round(rot) + ')">';
    s += '<ellipse cx="0" cy="' + f1(r * 0.75) + '" rx="' + f1(r * 0.9) + '" ry="' + f1(r * 0.3) + '" fill="#000" opacity=".22"/>';
    s += '<circle r="' + r + '" fill="url(#ckBerry)"/><circle r="' + r + '" fill="url(#ckBloom)"/>';
    var star = "";
    for (var k = 0; k < 10; k++) {
      var a = k * Math.PI / 5, rr = k % 2 ? c * 0.45 : c;
      star += (k ? "L" : "M") + f1(rr * Math.cos(a)) + " " + f1(-r * 0.42 + rr * Math.sin(a) * 0.7);
    }
    s += '<path d="' + star + 'Z" fill="#141a3c"/><circle cy="' + f1(-r * 0.42) + '" r="' + f1(c * 0.35) + '" fill="#2b3470"/>';
    s += '<ellipse cx="' + f1(-r * 0.36) + '" cy="' + f1(-r * 0.12) + '" rx="' + f1(r * 0.2) + '" ry="' + f1(r * 0.13) + '" fill="#fff" opacity=".5"/>';
    return s + '</g>';
  }

  function mint(x, y, rot, k) {
    return '<g transform="translate(' + f1(x) + ' ' + f1(y) + ') rotate(' + Math.round(rot) + ') scale(' + k + ')">' +
      '<path d="M0 0C6 -9 19 -9 26 0C19 9 6 9 0 0Z" fill="url(#ckMint)"/><path d="M1 0H24" stroke="#cfe9c9" stroke-width="1" opacity=".7"/>' +
      '<path d="M8 0l3 -4M14 0l3 -4M8 0l3 4M14 0l3 4" stroke="#cfe9c9" stroke-width=".7" opacity=".55"/></g>';
  }

  function rosette(x, y, r) {
    var s = '<circle cx="' + f1(x) + '" cy="' + f1(y + 3) + '" r="' + r + '" fill="#2a1f45" opacity=".14"/>';
    s += '<circle cx="' + f1(x) + '" cy="' + f1(y) + '" r="' + r + '" fill="#fdfaff"/>';
    s += '<path d="M' + f1(x) + ' ' + f1(y) + 'm-' + (r * 0.15) + ' 0a' + (r * 0.3) + ' ' + (r * 0.3) + ' 0 1 1 ' + (r * 0.5) + ' ' + (r * 0.2) + 'a' + (r * 0.6) + ' ' + (r * 0.55) + ' 0 1 1 -' + (r * 1.05) + ' -' + (r * 0.35) +
         'a' + (r * 0.85) + ' ' + (r * 0.8) + ' 0 1 1 ' + (r * 1.5) + ' ' + (r * 0.5) + '" fill="none" stroke="#ddd2f2" stroke-width="2.2" stroke-linecap="round"/>';
    return s;
  }

  /* ---------- candles ---------- */
  function buildCandles(svg) {
    var list = [];
    var H = 62;
    // 22 slim ones round the edge, leaving a gap at the front for the 2 and the 4
    var gap = 0.62, from = Math.PI / 2 + gap, span = Math.PI * 2 - gap * 2;
    for (var i = 0; i < 22; i++) {
      var a = from + span * (i / 21);
      var x = 500 + 122 * Math.cos(a), y = 259 + 20 * Math.sin(a);
      list.push({ kind: "slim", x: x, y: y, top: y - H, c: i % PASTEL.length, ring: i });
    }
    // ring: the order they're lit in, round the ring and then the 2 and the 4
    list.push({ kind: "num", ch: "2", x: 466, y: 286, top: 182, ring: 22 });
    list.push({ kind: "num", ch: "4", x: 536, y: 286, top: 182, ring: 23 });
    // a heap of blueberries on the compote, in among the candles
    var seed = 11;
    function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
    for (i = 0; i < 26; i++) {
      var ang = rnd() * Math.PI * 2, rad = Math.sqrt(rnd());
      list.push({ kind: "berry", x: 500 + 96 * rad * Math.cos(ang), y: 258 + 15 * rad * Math.sin(ang), r: 7 + rnd() * 2.5, rot: rnd() * 360 });
    }
    [[430, 256, -30], [575, 252, 200], [505, 248, 80]].forEach(function (m) { list.push({ kind: "mint", x: m[0], y: m[1], rot: m[2] }); });
    list.sort(function (p, q) { return p.y - q.y; });

    var s = "";
    list.forEach(function (c, k) {
      if (c.kind === "berry") { s += berry(c.x, c.y, c.r, c.rot); return; }
      if (c.kind === "mint") { s += mint(c.x, c.y, c.rot, 0.9); return; }
      if (c.kind === "slim") {
        s += '<g><rect x="' + f1(c.x - 5.5) + '" y="' + f1(c.top) + '" width="11" height="' + H + '" rx="3" fill="url(#ckStripe' + c.c + ')"/>' +
             '<rect x="' + f1(c.x - 5.5) + '" y="' + f1(c.top) + '" width="11" height="' + H + '" rx="3" fill="url(#ckShade)"/>' +
             '<path d="M' + f1(c.x - 5.5) + ' ' + f1(c.top + 3) + 'q2 9 4 2q2 12 4 0" fill="#fff" opacity=".8"/>' +
             '<ellipse cx="' + f1(c.x) + '" cy="' + f1(c.y) + '" rx="7" ry="2.4" fill="#000" opacity=".2"/></g>';
        c.wick = [c.x, c.top - 8];
        s += '<path d="M' + f1(c.x) + ' ' + f1(c.top) + 'q1.5 -4 0 -8" stroke="#2a1d1d" stroke-width="1.8" fill="none" stroke-linecap="round"/>';
      } else {
        s += '<text x="' + c.x + '" y="' + c.y + '" text-anchor="middle" font-family="Fredoka, Arial Rounded MT Bold, sans-serif" font-weight="600" font-size="140" fill="url(#ckGold)" stroke="#fff3c8" stroke-width="3" paint-order="stroke" style="filter:drop-shadow(0 4px 3px rgba(60,30,10,.45))">' + c.ch + '</text>';
        c.wick = [c.x + (c.ch === "2" ? -2 : 10), c.top - 10];
        s += '<path d="M' + f1(c.wick[0]) + ' ' + (c.top + 4) + 'q1.5 -6 0 -14" stroke="#2a1d1d" stroke-width="2" fill="none" stroke-linecap="round"/>';
      }
    });
    svg.querySelector("#ckCandles").innerHTML = s;
    return list.filter(function (c) { return c.kind === "slim" || c.kind === "num"; });
  }

  /* ---------- the room around it ---------- */
  window.createCake = function (room, hooks) {
    hooks = hooks || {};
    var stage = room.querySelector(".scene");
    var svg = stage.querySelector("svg");
    var cv = stage.querySelector(".fx");
    var g = cv.getContext("2d");
    var seed = 24;
    function rand() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }

    buildCake(svg, rand);
    var candles = buildCandles(svg);
    var flames = candles.map(function (c, k) {
      return { x: c.wick[0], y: c.wick[1], big: c.kind === "num", on: true, k: k, ring: c.ring,
               ph: Math.random() * 100, lean: 0, flick: 1, out: 0, depth: c.y, at: 0, ig: reduce ? 1 : 0 };
    });
    var lit = flames.length, total = flames.length;
    var smoke = [];
    var blowing = 0, wind = 0, holding = 0, mic = null, running = false, raf = 0, done = false, scale = 1, dpr = 1, lastT = 0;

    /* ---------- the room's light ----------
       Set straight on the few things it changes (the cake's filter, the warm
       glow on the walls), never as a variable on the room, so a flicker
       doesn't restyle the whole cake. */
    var glowEl = room.querySelector(".cake-glow"), washEl = room.querySelector(".cake-wash"), bokehEl = room.querySelector(".bokeh");
    var party = 0, light = 0, painted = -1;
    function paintLight() {
      var k = Math.min(1, light + party);
      if (Math.abs(k - painted) < 0.003 && k !== 0) return;
      painted = k;
      svg.style.filter = "brightness(" + (0.32 + k * 0.7).toFixed(3) + ") saturate(" + (0.75 + k * 0.25).toFixed(3) + ")";
      if (glowEl) glowEl.style.opacity = Math.min(1, light).toFixed(3);
    }

    // the light a flame throws, and a puff of smoke: drawn once, stamped many times
    function sprite(stops) {
      var c = document.createElement("canvas"); c.width = c.height = 128;
      var x = c.getContext("2d"), gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
      stops.forEach(function (st) { gr.addColorStop(st[0], st[1]); });
      x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
      return c;
    }
    var GLOW = sprite([[0, "rgba(255,190,110,1)"], [0.4, "rgba(255,150,70,.3)"], [1, "rgba(255,120,40,0)"]]);
    var PUFF = sprite([[0, "rgba(225,220,235,1)"], [1, "rgba(220,215,230,0)"]]);

    /* ---------- lighting them, one after another ----------
       Someone walks a match round the ring, quicker as they get going,
       then a beat before the 2 and the 4. Her breath only counts once
       every candle is burning. */
    var IGNITE = 420;                      // how long one flame takes to catch
    var lighting = 0, ready = false;       // when the first one catches; all lit (at once, with reduced motion)
    function lightFrom(t0) {
      var t = t0;
      flames.slice().sort(function (a, b) { return a.ring - b.ring; }).forEach(function (f, i) {
        if (i === 22) t += 260; else if (i === 23) t += 190; else if (i) t += 64 - i * 1.5;
        f.at = t;
      });
      lighting = t0;
    }
    // 0..1 how far a flame has caught, with a little flare as it does
    function catchOf(f, now) {
      if (reduce || ready) return 1;
      var p = (now - f.at) / IGNITE;
      return p <= 0 ? 0 : p >= 1 ? 1 : p;
    }

    function size() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      var r = stage.getBoundingClientRect();
      cv.width = Math.round(r.width * dpr);
      cv.height = Math.round(r.height * dpr);
      scale = cv.width / VW;
    }

    function blowOut(f) {
      if (!f.on || done) return;
      f.on = false;
      f.dying = performance.now();   // it gutters for a moment rather than blinking off
      lit--;
      // a thin curl of smoke, not a cloud
      for (var i = 0; i < 12; i++) {
        smoke.push({ x: f.x, y: f.y + 4, vx: (Math.random() - 0.5) * 0.25 + wind * -0.8, vy: -0.7 - Math.random() * 0.6,
                     r: 1.2 + Math.random() * 1.2, life: 1, decay: 0.007 + Math.random() * 0.006, ph: Math.random() * 6.28, delay: i * 4 });
      }
      if (lit === 0) {
        done = true;
        stopMic();
        if (hooks.onAllOut) hooks.onAllOut();
      }
    }

    // tapping a flame (or a candle) puts it out too
    cv.addEventListener("pointerdown", function (e) {
      if (!ready) return;
      var r = cv.getBoundingClientRect();
      var x = (e.clientX - r.left) / r.width * VW, y = (e.clientY - r.top) / r.height * VH;
      var best = null, bd = 34;
      flames.forEach(function (f) {
        if (!f.on) return;
        var d = Math.hypot(x - f.x, y - (f.y - 12));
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
        var ctx = ac || new (window.AudioContext || window.webkitAudioContext)();
        if (ctx.state === "suspended") ctx.resume();
        var an = ctx.createAnalyser();
        an.fftSize = 1024;
        var src = ctx.createMediaStreamSource(stream);
        src.connect(an);
        mic = { stream: stream, ac: ctx, an: an, src: src, own: !ac, buf: new Uint8Array(an.frequencyBinCount), base: null, t0: performance.now(), samples: [] };
      }).catch(function () { if (hooks.onNoMic) hooks.onNoMic(); });
    }
    function stopMic() {
      if (!mic) return;
      mic.stream.getTracks().forEach(function (t) { t.stop(); });   // the mic light goes off
      try { mic.src.disconnect(); } catch (e) {}
      if (mic.own) mic.ac.close();
      mic = null;
    }
    // A breath on a mic is a roar of low-frequency noise; speech is quieter
    // and patchier. Measure the room for a moment, then listen for that roar.
    function micStrength() {
      if (!mic) return 0;
      mic.an.getByteFrequencyData(mic.buf);
      var lo = 0, n = Math.floor(mic.buf.length * 0.12);
      for (var i = 1; i < n; i++) lo += mic.buf[i];
      lo /= n - 1;
      if (performance.now() - mic.t0 < 700) { mic.samples.push(lo); return 0; }
      if (mic.base === null) {
        mic.samples.sort(function (a, b) { return a - b; });
        mic.base = mic.samples[Math.floor(mic.samples.length * 0.8)] || 20;
      }
      // a gentle breath is enough: a low threshold, reaching full strength quickly
      var thr = Math.max(mic.base * 1.35, mic.base + 14, 30);
      return Math.max(0, Math.min(1, (lo - thr) / 42));
    }

    /* ---------- drawing a flame ---------- */
    function teardrop(w, h) {
      g.beginPath();
      g.moveTo(0, -h);
      g.bezierCurveTo(w * 0.62, -h * 0.52, w * 0.56, 0, 0, 0);
      g.bezierCurveTo(-w * 0.56, 0, -w * 0.62, -h * 0.52, 0, -h);
      g.closePath();
    }
    var GUTTER = 200;
    function drawFlame(f, t, die) {
      var p = f.ig;
      if (p <= 0) return;
      die = die || 0;
      var n1 = Math.sin(t * 7.1 + f.ph) * 0.5 + Math.sin(t * 13.3 + f.ph * 2) * 0.3 + Math.sin(t * 3.7 + f.ph) * 0.2;
      var gust = wind * (0.75 + 0.5 * Math.sin(f.ph));
      f.lean += ((-gust * 0.9 + n1 * 0.06) - f.lean) * 0.25;
      f.flick = 1 + n1 * 0.06 + gust * 0.35;
      // catching: it grows out of the wick, flares a little past full, settles
      var grow = 1 - Math.pow(1 - p, 3), flare = Math.sin(p * Math.PI);
      var s = scale * (f.big ? 1.25 : 1);
      // guttering: it shrinks down into the wick, thins, and bends with the breath
      var sink = Math.pow(1 - die, 1.6);
      var w = 11 * s * (1 - gust * 0.25) * (0.35 + 0.65 * grow) * (1 - die * 0.45), h = 30 * s * f.flick * grow * (1 + flare * 0.28) * sink;
      if (die) f.lean += (-0.5 - wind * 0.6 - f.lean) * 0.3;
      g.save();
      g.translate(f.x * scale, f.y * scale);
      g.globalAlpha = 1 - die;
      // the light it throws, brighter for a moment as it catches
      g.globalCompositeOperation = "lighter";
      g.globalAlpha = (0.34 * grow + flare * 0.3) * (1 - die);
      g.drawImage(GLOW, -70 * s, -70 * s - h * 0.35, 140 * s, 140 * s);
      g.globalAlpha = 1 - die;
      // the spark at the very start
      if (p < 0.3) {
        g.fillStyle = "rgba(255,246,220," + (1 - p / 0.3).toFixed(3) + ")";
        g.beginPath(); g.arc(0, -2 * s, 3.2 * s, 0, 6.2832); g.fill();
      }
      g.rotate(f.lean);
      // outer flame
      var og = g.createLinearGradient(0, -h, 0, 0);
      og.addColorStop(0, "rgba(255,120,30,0)");
      og.addColorStop(0.35, "rgba(255,150,40,0.85)");
      og.addColorStop(0.85, "rgba(255,200,90,0.95)");
      og.addColorStop(1, "rgba(255,170,80,0.6)");
      g.fillStyle = og;
      teardrop(w, h);
      g.fill();
      // bright core
      var cg = g.createLinearGradient(0, -h * 0.75, 0, 0);
      cg.addColorStop(0, "rgba(255,250,220,0)");
      cg.addColorStop(0.45, "rgba(255,252,235,0.95)");
      cg.addColorStop(1, "rgba(255,240,200,0.9)");
      g.fillStyle = cg;
      g.save(); g.translate(0, -h * 0.04); teardrop(w * 0.52, h * 0.62); g.fill(); g.restore();
      // blue at the base
      g.globalCompositeOperation = "source-over";
      g.fillStyle = "rgba(80,120,255,0.55)";
      g.beginPath(); g.ellipse(0, -h * 0.06, w * 0.22, h * 0.09, 0, 0, 6.2832); g.fill();
      g.restore();
    }

    function drawSmoke(k) {
      for (var i = smoke.length - 1; i >= 0; i--) {
        var p = smoke[i];
        if (p.delay > 0) { p.delay -= k; continue; }
        p.ph += 0.06 * k;
        p.x += (p.vx + Math.sin(p.ph) * 0.5) * k;
        p.y += p.vy * k;
        p.vy *= Math.pow(0.997, k);
        p.r += 0.06 * k;
        p.life -= p.decay * k;
        if (p.life <= 0) { smoke.splice(i, 1); continue; }
        g.globalAlpha = p.life * 0.11;
        g.drawImage(PUFF, (p.x - p.r * 3) * scale, (p.y - p.r * 3) * scale, p.r * 6 * scale, p.r * 6 * scale);
      }
      g.globalAlpha = 1;
    }

    function frame(now) {
      if (!running) return;
      raf = requestAnimationFrame(frame);
      var t = now / 1000;
      // steps are per 60th of a second, so a 120Hz screen isn't twice as easy to blow out
      var k = lastT ? Math.min(now - lastT, 50) / 16.667 : 1;
      lastT = now;
      if (!lighting) lightFrom(now + (reduce ? 0 : 650));
      var caught = 0;
      flames.forEach(function (f) { f.ig = catchOf(f, now); caught += f.on ? f.ig : 0; });
      if (!ready && flames.every(function (f) { return f.ig >= 1; })) {
        ready = true;
        if (hooks.onLit) hooks.onLit();
      }
      // the mic keeps calibrating while they're lit; only then does a breath count.
      // A breath is sustained: a beep, a clap or a laugh is over before 150ms has passed.
      var heard = micStrength();
      blowing = heard > 0 ? blowing + k * 16.667 : 0;
      var s = Math.max(holding, blowing >= 150 ? heard : 0);
      wind += ((ready ? s : 0) - wind) * (1 - Math.pow(0.75, k));
      if (ready && wind > 0.1 && lit > 0) {
        // the nearest candles go first; a firm breath takes several at once
        flames.forEach(function (f) {
          if (f.on && Math.random() < (wind - 0.06) * 0.09 * k * (0.55 + (f.depth - 230) / 60)) blowOut(f);
        });
      }
      g.clearRect(0, 0, cv.width, cv.height);
      var flick = 0, dying = 0;
      flames.forEach(function (f) {
        if (f.on) { drawFlame(f, t); flick += f.flick; }
        else if (f.dying && now - f.dying < GUTTER) { drawFlame(f, t, (now - f.dying) / GUTTER); dying++; }
      });
      drawSmoke(k);
      // the room's light follows the flames, flicker and all
      light = lit ? Math.max(0, Math.min(1.1, (caught / total) * (0.94 + 0.06 * (flick / lit - 1) * 6))) : 0;
      paintLight();
      // all out and the smoke gone: nothing left to draw
      if (done && !dying && !smoke.length) { running = false; cancelAnimationFrame(raf); g.clearRect(0, 0, cv.width, cv.height); }
    }

    window.addEventListener("resize", size);
    return {
      start: function () { if (running) return; running = true; size(); raf = requestAnimationFrame(frame); },
      stop: function () { running = false; cancelAnimationFrame(raf); stopMic(); },
      listen: listen,
      hold: function (on) { holding = on ? 0.8 : 0; },
      // the room lights coming up, 0..1
      setParty: function (k) {
        party = k;
        paintLight();
        if (washEl) washEl.style.opacity = k.toFixed(3);
        if (bokehEl) bokehEl.style.opacity = (0.35 + k * 0.65).toFixed(3);
      },
      setName: function (txt) { var n = svg.querySelector("#ckName"); if (n) n.textContent = txt || ""; },
      blowAll: function () { flames.forEach(blowOut); },
      litCount: function () { return lit; }
    };
  };
})();
