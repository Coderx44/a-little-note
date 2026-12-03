/* The sky the night she was born.
 *
 * Real stars (d3-celestial / HYG), placed for the time and place in the sky
 * data, drawn on a canvas in a stereographic projection around wherever she
 * is looking. Six constellations are traced on real stars; she finds them
 * from a list, each one opening a memory. Then one new star.
 *
 * createSky(canvas, data, hooks) -> controller
 *   hooks.onFigure(id)   she opened a constellation
 *   hooks.onWish()       she caught a shooting star
 */
(function () {
  "use strict";
  var D2R = Math.PI / 180;

  function rev(x) { x %= 360; return x < 0 ? x + 360 : x; }
  function jd(y, m, d, h) {
    if (m <= 2) { y -= 1; m += 12; }
    var a = Math.floor(y / 100), b = 2 - a + Math.floor(a / 4);
    return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + h / 24 + b - 1524.5;
  }
  function gmst(j) { return rev(280.46061837 + 360.98564736629 * (j - 2451545.0)); }

  // east, north, up
  function vecAltAz(alt, az) {
    var ca = Math.cos(alt * D2R);
    return [ca * Math.sin(az * D2R), ca * Math.cos(az * D2R), Math.sin(alt * D2R)];
  }

  // B-V colour index to a star tint
  function tint(bv) {
    if (bv < 0) return [170, 191, 255];
    if (bv < 0.3) return [202, 216, 255];
    if (bv < 0.6) return [248, 247, 255];
    if (bv < 0.9) return [255, 244, 234];
    if (bv < 1.3) return [255, 220, 180];
    return [255, 196, 140];
  }

  function easeInOut(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

  window.createSky = function (canvas, data, hooks) {
    hooks = hooks || {};
    var ctx = canvas.getContext("2d");
    var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var lat = data.place.lat, lon = data.place.lon;
    var J = jd(data.when.y, data.when.m, data.when.d, data.when.hourIST - 5.5);
    var LST = rev(gmst(J) + lon);
    var sinL = Math.sin(lat * D2R), cosL = Math.cos(lat * D2R);

    function eqToVec(ra, dec) {
      var ha = (LST - ra) * D2R, d = dec * D2R;
      var sinAlt = Math.sin(d) * sinL + Math.cos(d) * cosL * Math.cos(ha);
      var alt = Math.asin(sinAlt);
      var az = Math.atan2(-Math.sin(ha) * Math.cos(d), cosL * Math.sin(d) - sinL * Math.cos(d) * Math.cos(ha));
      var ca = Math.cos(alt);
      return [ca * Math.sin(az), ca * Math.cos(az), sinAlt];
    }

    // ---------- the catalogue, once ----------
    var N = data.stars.length;
    var SX = new Float32Array(N), SY = new Float32Array(N), SZ = new Float32Array(N);
    var SR = new Float32Array(N), SA = new Float32Array(N), PH = new Float32Array(N);
    var SC = [];
    for (var i = 0; i < N; i++) {
      var s = data.stars[i], v = eqToVec(s[0], s[1]);
      SX[i] = v[0]; SY[i] = v[1]; SZ[i] = v[2];
      SR[i] = Math.max(0.55, (6.3 - s[2]) * 0.52);
      SA[i] = s[2] > 5 ? 0.5 : s[2] > 4 ? 0.72 : 1;
      PH[i] = Math.random() * Math.PI * 2;
      var c = tint(s[3]);
      SC.push("rgb(" + c[0] + "," + c[1] + "," + c[2] + ")");
    }
    var bright = [];
    for (i = 0; i < N; i++) if (data.stars[i][2] < 2.6) bright.push(i);

    var LINES = data.lines.map(function (con) {
      return con.map(function (seg) { return seg.map(function (p) { return eqToVec(p[0], p[1]); }); });
    });
    var PLANETS = (data.planets || []).map(function (p) { return { name: p.name, v: eqToVec(p.ra, p.de), mag: p.mag }; });

    // her constellations
    var FIG = data.custom.map(function (f) {
      var cx = 0, cy = 0, cz = 0;
      f.stars.forEach(function (k) { cx += SX[k]; cy += SY[k]; cz += SZ[k]; });
      var L = Math.hypot(cx, cy, cz);
      var center = [cx / L, cy / L, cz / L];
      var alt = Math.asin(center[2]) / D2R, az = rev(Math.atan2(center[0], center[1]) / D2R);
      var len = f.lines.map(function (ln) {
        var a = ln[0], b = ln[1];
        return Math.hypot(SX[a] - SX[b], SY[a] - SY[b], SZ[a] - SZ[b]);
      });
      var total = len.reduce(function (x, y) { return x + y; }, 0) || 1;
      return { id: f.id, title: f.title, stars: f.stars, lines: f.lines, wheels: f.wheels || [], len: len, total: total,
               alt: alt, az: az, lit: 0, target: 0, t0: 0, found: false };
    });

    // the new star: a quiet patch high up, picked in the sky data
    var NEW = data.newStar ? vecAltAz(data.newStar.alt, data.newStar.az) : vecAltAz(64, 70);
    var newGlow = 0, newTarget = 0, newLabel = null;

    // ---------- the camera ----------
    var cam = { az: 88, alt: 14, fov: 104 };
    var W = 0, H = 0, dpr = 1, K = 1;
    var basis = { c: [0, 0, 0], e: [0, 0, 0], n: [0, 0, 0] };
    function setBasis() {
      var a = cam.alt * D2R, z = cam.az * D2R;
      basis.c = [Math.cos(a) * Math.sin(z), Math.cos(a) * Math.cos(z), Math.sin(a)];
      basis.e = [Math.cos(z), -Math.sin(z), 0];
      basis.n = [-Math.sin(a) * Math.sin(z), -Math.sin(a) * Math.cos(z), Math.cos(a)];
      K = (W / 2) / Math.tan(cam.fov * D2R / 4);
    }
    var out = { x: 0, y: 0, ok: false };
    function proj(x, y, z) {
      var c = basis.c, cz = x * c[0] + y * c[1] + z * c[2];
      if (cz < -0.25) { out.ok = false; return out; }
      var e = basis.e, n = basis.n, f = K / (1 + cz);
      out.x = W / 2 + f * (x * e[0] + y * e[1] + z * e[2]);
      out.y = H / 2 - f * (x * n[0] + y * n[1] + z * n[2]);
      out.ok = out.x > -80 && out.x < W + 80 && out.y > -80 && out.y < H + 80;
      return out;
    }

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      var r = canvas.getBoundingClientRect();
      W = Math.max(1, Math.round(r.width * dpr));
      H = Math.max(1, Math.round(r.height * dpr));
      canvas.width = W; canvas.height = H;
      setBasis();
    }

    // ---------- a glow sprite for the bright ones ----------
    var glow = document.createElement("canvas");
    glow.width = glow.height = 64;
    (function () {
      var g = glow.getContext("2d"), grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      grd.addColorStop(0, "rgba(255,255,255,0.9)");
      grd.addColorStop(0.18, "rgba(220,230,255,0.45)");
      grd.addColorStop(1, "rgba(200,210,255,0)");
      g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
    })();

    // ---------- the hills of home ----------
    function hill(az) {
      return 1.1 + 1.4 * Math.sin(az * 0.061) + 0.7 * Math.sin(az * 0.23 + 1.3) + 0.35 * Math.sin(az * 0.71 + 0.4);
    }

    // ---------- shooting stars ----------
    var meteor = null, nextMeteor = performance.now() + 9000;
    function spawnMeteor(now) {
      var az = cam.az + (Math.random() - 0.5) * cam.fov * 0.7;
      var alt = Math.min(80, cam.alt + 8 + Math.random() * 18);
      meteor = { t0: now, dur: 900, a: vecAltAz(alt, az), b: vecAltAz(alt - 9 - Math.random() * 6, az + (Math.random() < 0.5 ? -1 : 1) * (8 + Math.random() * 8)), hit: false };
      nextMeteor = now + 11000 + Math.random() * 9000;
    }

    // ---------- flying ----------
    // lock: a scripted flight she can't knock off course (its done() must run);
    // mid: [progress 0..1, fn] to start something before it arrives
    var fly = null, fovTarget = cam.fov;
    function flyTo(az, alt, fov, ms, done, lock, mid) {
      var dz = rev(az - cam.az + 180) - 180;
      fly = { t0: performance.now(), dur: reduce ? 1 : (ms || 1800), from: { az: cam.az, alt: cam.alt, fov: cam.fov },
              d: { az: dz, alt: alt - cam.alt, fov: (fov || cam.fov) - cam.fov }, done: done, lock: !!lock, mid: mid };
    }

    // ---------- draw ----------
    var running = false, raf = 0, lastT = 0, stepK = 1;
    function frame(now) {
      if (!running) return;
      raf = requestAnimationFrame(frame);
      // steps are per 60th of a second, whatever the refresh rate
      stepK = lastT ? Math.min(now - lastT, 50) / 16.667 : 1;
      lastT = now;
      if (fly) {
        var t = Math.min(1, (now - fly.t0) / fly.dur), e = easeInOut(t);
        cam.az = rev(fly.from.az + fly.d.az * e);
        cam.alt = fly.from.alt + fly.d.alt * e;
        cam.fov = fovTarget = fly.from.fov + fly.d.fov * e;
        if (fly.mid && t >= fly.mid[0]) { var m = fly.mid[1]; fly.mid = null; m(); }
        if (t >= 1) { var dn = fly.done, mm = fly.mid; fly = null; if (mm) mm[1](); if (dn) dn(); }
      } else {
        if (!drag.on && Math.abs(drag.vx) + Math.abs(drag.vy) > 0.01) {
          cam.az = rev(cam.az + drag.vx * stepK); cam.alt = clampAlt(cam.alt + drag.vy * stepK);
          var fr = Math.pow(0.92, stepK);
          drag.vx *= fr; drag.vy *= fr;
        }
        // zoom glides to where the wheel or the pinch asked for
        if (Math.abs(fovTarget - cam.fov) > 0.01) cam.fov += (fovTarget - cam.fov) * (1 - Math.pow(0.78, stepK));
      }
      setBasis();
      draw(now);
    }

    function clampAlt(a) { return Math.max(4, Math.min(86, a)); }

    function draw(now) {
      var t = now / 1000;
      // sky: deep at the top, a faint warm glow on the horizon
      var hz = proj.apply(null, vecAltAz(0, cam.az)), hy = hz.ok ? hz.y : H * 1.2;
      var g = ctx.createLinearGradient(0, 0, 0, Math.max(hy, 1));
      g.addColorStop(0, "#03040c");
      g.addColorStop(0.62, "#0a0d24");
      g.addColorStop(1, "#24193f");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);

      var zoom = Math.sqrt(100 / cam.fov);

      // the real constellations, faintly
      ctx.lineWidth = 1 * dpr;
      ctx.strokeStyle = "rgba(140,160,230,0.16)";
      ctx.beginPath();
      for (var c = 0; c < LINES.length; c++) {
        for (var s = 0; s < LINES[c].length; s++) {
          var seg = LINES[c][s], prev = false, px = 0, py = 0;
          for (var k = 0; k < seg.length; k++) {
            var p = proj(seg[k][0], seg[k][1], seg[k][2]);
            if (p.ok && prev && Math.abs(p.x - px) < W * 0.6) { ctx.moveTo(px, py); ctx.lineTo(p.x, p.y); }
            prev = p.ok; px = p.x; py = p.y;
          }
        }
      }
      ctx.stroke();

      // stars
      for (var i = 0; i < N; i++) {
        var q = proj(SX[i], SY[i], SZ[i]);
        if (!q.ok) continue;
        var r = SR[i] * dpr * zoom;
        var a = SA[i];
        if (r > 1.6 * dpr && !reduce) a *= 0.82 + 0.18 * Math.sin(t * 2.3 + PH[i]);
        ctx.globalAlpha = a;
        ctx.fillStyle = SC[i];
        if (r < 1.3 * dpr) ctx.fillRect(q.x - r, q.y - r, r * 2, r * 2);
        else { ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, 6.2832); ctx.fill(); }
      }
      ctx.globalAlpha = 1;
      for (var b = 0; b < bright.length; b++) {
        var bi = bright[b], qb = proj(SX[bi], SY[bi], SZ[bi]);
        if (!qb.ok) continue;
        var gr = SR[bi] * dpr * zoom * 6;
        ctx.globalAlpha = 0.55;
        ctx.drawImage(glow, qb.x - gr, qb.y - gr, gr * 2, gr * 2);
      }
      ctx.globalAlpha = 1;

      // planets
      PLANETS.forEach(function (pl) {
        var qp = proj(pl.v[0], pl.v[1], pl.v[2]);
        if (!qp.ok) return;
        var rr = 3.2 * dpr * zoom;
        ctx.globalAlpha = 0.7; ctx.drawImage(glow, qp.x - rr * 5, qp.y - rr * 5, rr * 10, rr * 10);
        ctx.globalAlpha = 1; ctx.fillStyle = "#ffe9b8";
        ctx.beginPath(); ctx.arc(qp.x, qp.y, rr, 0, 6.2832); ctx.fill();
        ctx.font = (11 * dpr) + "px ui-monospace, Menlo, monospace";
        ctx.fillStyle = "rgba(255,233,184,0.75)";
        ctx.fillText(pl.name.toUpperCase(), qp.x + rr + 6 * dpr, qp.y + 4 * dpr);
      });

      // her constellations
      FIG.forEach(function (f) { drawFigure(f, now, zoom); });

      // the new star
      if (newTarget > 0 || newGlow > 0) {
        newGlow += (newTarget - newGlow) * (1 - Math.pow(0.98, stepK));
        var qn = proj(NEW[0], NEW[1], NEW[2]);
        if (qn.ok) {
          var pulse = 1 + 0.08 * Math.sin(t * 3);
          var rn = 5 * dpr * zoom * newGlow * pulse;
          ctx.globalAlpha = Math.min(1, newGlow);
          ctx.drawImage(glow, qn.x - rn * 9, qn.y - rn * 9, rn * 18, rn * 18);
          ctx.strokeStyle = "rgba(255,240,210,0.7)"; ctx.lineWidth = 1.2 * dpr;
          ctx.beginPath();
          ctx.moveTo(qn.x - rn * 6, qn.y); ctx.lineTo(qn.x + rn * 6, qn.y);
          ctx.moveTo(qn.x, qn.y - rn * 6); ctx.lineTo(qn.x, qn.y + rn * 6);
          ctx.stroke();
          ctx.fillStyle = "#fff6e6"; ctx.beginPath(); ctx.arc(qn.x, qn.y, rn, 0, 6.2832); ctx.fill();
          // and her name beneath it, once it's fully lit
          if (newLabel && newGlow > 1.1) {
            ctx.globalAlpha = Math.min(1, (newGlow - 1.1) / 0.4);
            ctx.textAlign = "center";
            ctx.font = (44 * dpr) + "px 'Great Vibes', 'Snell Roundhand', cursive";
            ctx.lineJoin = "round"; ctx.lineWidth = 6 * dpr; ctx.strokeStyle = "rgba(3,4,12,0.55)";
            ctx.strokeText(newLabel[0], qn.x, qn.y + rn * 9 + 20 * dpr);
            ctx.fillStyle = "#ffd98a";
            ctx.fillText(newLabel[0], qn.x, qn.y + rn * 9 + 20 * dpr);
            if (newLabel[1]) {
              ctx.font = (11 * dpr) + "px ui-monospace, Menlo, monospace";
              ctx.fillStyle = "rgba(255,217,138,0.75)";
              ctx.fillText(newLabel[1], qn.x, qn.y + rn * 9 + 44 * dpr);
            }
            ctx.textAlign = "start";
          }
          ctx.globalAlpha = 1;
        }
      }

      // a shooting star now and then
      if (!reduce && !fly) {
        if (!meteor && now > nextMeteor) spawnMeteor(now);
        if (meteor) {
          var mt = (now - meteor.t0) / meteor.dur;
          if (mt >= 1.4) meteor = null;
          else {
            var A = proj(meteor.a[0], meteor.a[1], meteor.a[2]), ax = A.x, ay = A.y, aok = A.ok;
            var B = proj(meteor.b[0], meteor.b[1], meteor.b[2]);
            if (aok && B.ok) {
              var head = Math.min(1, mt), tail = Math.max(0, mt - 0.35);
              var hx = ax + (B.x - ax) * head, hy2 = ay + (B.y - ay) * head;
              var tx = ax + (B.x - ax) * tail, ty = ay + (B.y - ay) * tail;
              var lg = ctx.createLinearGradient(tx, ty, hx, hy2);
              lg.addColorStop(0, "rgba(255,255,255,0)");
              lg.addColorStop(1, "rgba(255,248,230," + (mt > 1 ? 1.4 - mt : 0.95) + ")");
              ctx.strokeStyle = lg; ctx.lineWidth = 2 * dpr; ctx.lineCap = "round";
              ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(hx, hy2); ctx.stroke();
              meteor.hx = hx; meteor.hy = hy2;
            }
          }
        }
      }

      // the ground: dark hills along the horizon
      ctx.beginPath();
      var started = false;
      for (var az = cam.az - 125; az <= cam.az + 125; az += 2) {
        var qh = proj.apply(null, vecAltAz(hill(rev(az)), az));
        if (!qh.ok && !started) continue;
        if (!started) { ctx.moveTo(qh.x, qh.y); started = true; } else ctx.lineTo(qh.x, qh.y);
      }
      if (started) {
        ctx.lineTo(W + 100, H + 100); ctx.lineTo(-100, H + 100); ctx.closePath();
        var gg = ctx.createLinearGradient(0, hy - 40 * dpr, 0, H);
        gg.addColorStop(0, "#0b0a17"); gg.addColorStop(1, "#040308");
        ctx.fillStyle = gg; ctx.fill();
      }
      // compass marks on the horizon
      ctx.font = (11 * dpr) + "px ui-monospace, Menlo, monospace";
      ctx.fillStyle = "rgba(255,200,210,0.45)";
      ctx.textAlign = "center";
      [["N", 0], ["E", 90], ["S", 180], ["W", 270]].forEach(function (m) {
        var qm = proj.apply(null, vecAltAz(-2.5, m[1]));
        if (qm.ok) ctx.fillText(m[0], qm.x, qm.y);
      });
      ctx.textAlign = "start";
    }

    function drawFigure(f, now, zoom) {
      if (f.target > f.lit) f.lit = Math.min(f.target, f.lit + (reduce ? 1 : stepK * 16.667 / 1200));
      if (f.lit <= 0) return;
      var pts = f.stars.map(function (k) { var q = proj(SX[k], SY[k], SZ[k]); return { x: q.x, y: q.y, ok: q.x > -400 && q.x < W + 400 }; });
      var n = f.lines.length, dist = f.lit * f.total;
      // they step back when her star arrives, so it has the sky to itself
      var dim = 1 - Math.min(0.72, newGlow * 0.5);
      ctx.save();
      ctx.globalAlpha = dim;
      ctx.lineCap = "round"; ctx.lineJoin = "round";
      // each star lights when the line reaches it, with a brief flare
      if (!f.hit) f.hit = {};
      ctx.beginPath();
      for (var s = 0, cum = 0; s < n && cum < dist; cum += f.len[s], s++) {
        var i0 = f.lines[s][0], i1 = f.lines[s][1];
        var part = Math.min(1, (dist - cum) / (f.len[s] || 1));
        if (f.hit[i0] == null) f.hit[i0] = now;
        if (part >= 1 && f.hit[i1] == null) f.hit[i1] = now;
        var a = pts[i0], b = pts[i1];
        if (!a.ok || !b.ok) continue;
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(a.x + (b.x - a.x) * part, a.y + (b.y - a.y) * part);
      }
      ctx.strokeStyle = "rgba(255,190,90,0.16)"; ctx.lineWidth = 9 * dpr; ctx.stroke();
      ctx.strokeStyle = "rgba(255,200,110,0.3)"; ctx.lineWidth = 4.5 * dpr; ctx.stroke();
      ctx.strokeStyle = "rgba(255,214,130,0.95)"; ctx.lineWidth = 2 * dpr; ctx.stroke();
      ctx.fillStyle = "#fff3d6";
      pts.forEach(function (p, k) {
        var h = f.hit[k];
        if (!p.ok || h == null) return;
        var age = reduce ? 1 : (now - h) / 900;
        ctx.globalAlpha = Math.min(1, age * 3) * dim;
        ctx.beginPath(); ctx.arc(p.x, p.y, 2.8 * dpr, 0, 6.2832); ctx.fill();
        if (age < 1) {
          var fl = 1 - age, rr = 16 * dpr * (0.6 + age * 0.8);
          ctx.globalAlpha = fl * 0.9 * dim;
          ctx.drawImage(glow, p.x - rr, p.y - rr, rr * 2, rr * 2);
          ctx.strokeStyle = "rgba(255,240,210," + (fl * 0.8).toFixed(3) + ")";
          ctx.lineWidth = 1 * dpr;
          ctx.beginPath();
          ctx.moveTo(p.x - rr, p.y); ctx.lineTo(p.x + rr, p.y);
          ctx.moveTo(p.x, p.y - rr); ctx.lineTo(p.x, p.y + rr);
          ctx.stroke();
        }
      });
      ctx.globalAlpha = Math.min(1, f.lit * 1.5) * dim;
      f.wheels.forEach(function (w) {
        var p = pts[w]; if (!p.ok) return;
        ctx.strokeStyle = "rgba(255,208,120,0.9)"; ctx.lineWidth = 1.6 * dpr;
        ctx.beginPath(); ctx.arc(p.x, p.y, 8 * dpr * zoom, 0, 6.2832); ctx.stroke();
      });
      // its name, above it, once it's drawn
      if (f.lit > 0.6) {
        var top = Infinity, cx = 0, cnt = 0;
        pts.forEach(function (p) { if (p.ok) { top = Math.min(top, p.y); cx += p.x; cnt++; } });
        if (cnt) {
          ctx.globalAlpha = Math.min(1, (f.lit - 0.6) * 2.5) * dim;
          ctx.font = (30 * dpr) + "px 'Great Vibes', 'Snell Roundhand', cursive";
          ctx.textAlign = "center";
          ctx.lineJoin = "round"; ctx.lineWidth = 5 * dpr; ctx.strokeStyle = "rgba(3,4,12,0.5)";
          ctx.strokeText(f.title, cx / cnt, top - 16 * dpr);
          ctx.fillStyle = "#ffd98a";
          ctx.fillText(f.title, cx / cnt, top - 16 * dpr);
          ctx.textAlign = "start";
        }
      }
      ctx.restore();
      f.screen = pts;
    }

    // ---------- looking around ----------
    var drag = { on: false, id: null, x: 0, y: 0, vx: 0, vy: 0, moved: 0, trail: [] };
    var touches = {}, pinch = null;
    function clampFov(f) { return Math.max(42, Math.min(130, f)); }
    function twoApart() { var ids = Object.keys(touches); var a = touches[ids[0]], b = touches[ids[1]]; return Math.hypot(a.x - b.x, a.y - b.y) || 1; }
    canvas.addEventListener("pointerdown", function (e) {
      touches[e.pointerId] = { x: e.clientX, y: e.clientY };
      var count = Object.keys(touches).length;
      if (count === 2) {
        // a second finger turns the drag into a pinch, and the tap into nothing
        pinch = { d: twoApart(), fov: fovTarget };
        drag.on = false; drag.vx = drag.vy = 0; drag.moved = 99;
        return;
      }
      if (count > 2 || drag.on) return;
      if (fly && fly.lock) return;   // a scripted flight finishes before she can take over
      drag.on = true; drag.id = e.pointerId; drag.x = e.clientX; drag.y = e.clientY; drag.moved = 0; drag.vx = drag.vy = 0;
      drag.trail = [{ t: e.timeStamp, x: e.clientX, y: e.clientY }];
      canvas.setPointerCapture(e.pointerId);
      fly = null;
    });
    canvas.addEventListener("pointermove", function (e) {
      if (touches[e.pointerId]) touches[e.pointerId] = { x: e.clientX, y: e.clientY };
      if (pinch && Object.keys(touches).length >= 2) { fovTarget = clampFov(pinch.fov * pinch.d / twoApart()); return; }
      if (!drag.on) {
        if (e.pointerType === "mouse") canvas.style.cursor = hit(e.clientX * dpr, e.clientY * dpr) ? "pointer" : "";
        return;
      }
      if (e.pointerId !== drag.id) return;
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.x = e.clientX; drag.y = e.clientY;
      drag.moved += Math.abs(dx) + Math.abs(dy);
      var degPerPx = cam.fov / (W / dpr) * 0.9;
      cam.az = rev(cam.az - dx * degPerPx);
      cam.alt = clampAlt(cam.alt + dy * degPerPx);
      drag.trail.push({ t: e.timeStamp, x: e.clientX, y: e.clientY });
      while (drag.trail.length > 2 && e.timeStamp - drag.trail[0].t > 100) drag.trail.shift();
    });
    function release(e) {
      delete touches[e.pointerId];
      if (Object.keys(touches).length < 2) pinch = null;
      if (!drag.on || e.pointerId !== drag.id) return;
      drag.on = false;
      // momentum from how fast it was really moving over the last ~80ms; none if she held still
      var tr = drag.trail, last = tr[tr.length - 1], first = tr[0];
      var span = last.t - first.t, degPerPx = cam.fov / (W / dpr) * 0.9;
      if (span > 0 && e.timeStamp - last.t < 50) {
        drag.vx = -(last.x - first.x) / span * 16.667 * degPerPx;
        drag.vy = (last.y - first.y) / span * 16.667 * degPerPx;
      } else drag.vx = drag.vy = 0;
      if (drag.moved < 6) click(e.clientX * dpr, e.clientY * dpr);
    }
    canvas.addEventListener("pointerup", release);
    canvas.addEventListener("pointercancel", function (e) { delete touches[e.pointerId]; pinch = null; if (e.pointerId === drag.id) drag.on = false; });
    canvas.addEventListener("wheel", function (e) {
      e.preventDefault();
      fovTarget = clampFov(fovTarget * Math.exp(e.deltaY * 0.0012));
    }, { passive: false });

    function hit(x, y) {
      var rect = canvas.getBoundingClientRect();
      x -= rect.left * dpr; y -= rect.top * dpr;
      if (meteor && meteor.hx != null && Math.hypot(x - meteor.hx, y - meteor.hy) < 40 * dpr) return { meteor: true };
      for (var i = 0; i < FIG.length; i++) {
        var f = FIG[i];
        if (f.lit < 0.9 || !f.screen) continue;
        for (var s = 0; s < f.lines.length; s++) {
          var a = f.screen[f.lines[s][0]], b = f.screen[f.lines[s][1]];
          if (segDist(x, y, a, b) < 14 * dpr) return { fig: f };
        }
      }
      return null;
    }
    function segDist(x, y, a, b) {
      var dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy || 1;
      var t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / L));
      return Math.hypot(x - (a.x + t * dx), y - (a.y + t * dy));
    }
    function click(x, y) {
      var h = hit(x, y);
      if (!h) return;
      if (h.meteor && hooks.onWish) { meteor = null; hooks.onWish(); }
      if (h.fig && hooks.onFigure) hooks.onFigure(h.fig.id);
    }

    window.addEventListener("resize", resize);

    // ---------- the controller ----------
    return {
      figures: FIG.map(function (f) { return { id: f.id, title: f.title }; }),
      start: function () { if (running) return; running = true; resize(); raf = requestAnimationFrame(frame); },
      stop: function () { running = false; cancelAnimationFrame(raf); },
      view: function (az, alt, fov) { cam.az = az; cam.alt = alt; cam.fov = fovTarget = fov || cam.fov; },
      flyTo: flyTo,
      // fly to a constellation and draw it in; done() when it's fully drawn
      reveal: function (id, done) {
        var f = FIG.filter(function (x) { return x.id === id; })[0];
        if (!f) return;
        var fov = (W / dpr) < 700 ? 92 : 76;
        flyTo(f.az, Math.min(70, f.alt), fov, 1900, function () {
          var wait = function () { if (!running) return; if (f.lit >= 1) { if (done) done(); } else requestAnimationFrame(wait); };
          wait();
        }, true, [0.65, function () { f.target = 1; }]);
      },
      lightAll: function () { FIG.forEach(function (f) { f.target = 1; f.lit = 1; }); },
      // label: [name, small line under it]
      newStar: function (label, done) {
        newLabel = label || null;
        var alt = Math.asin(NEW[2]) / D2R, az = rev(Math.atan2(NEW[0], NEW[1]) / D2R);
        flyTo(az, Math.min(70, alt - 6), 84, 2600, function () { if (done) setTimeout(done, reduce ? 0 : 1800); },
              true, [0.85, function () { newTarget = 1.6; }]);
      },
      wideView: function (done) { flyTo(cam.az, 38, 118, 2200, done); }
    };
  };
})();
