/* The gate: a watch counting down to midnight, IST.
 *
 * createGate(root, opts) -> { start(), stop() }
 *   opts.now()        the current time in ms (tests can skew it)
 *   opts.midnight     the moment it opens, in ms
 *   opts.onStrike(waited)   midnight arrived (waited = she was here for it)
 */
(function () {
  "use strict";
  var IST = 5.5 * 3600 * 1000;
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  window.createGate = function (root, opts) {
    var watch = root.querySelector(".watch"), watch3d = root.querySelector(".watch3d");
    var hHour = root.querySelector(".hand--h"), hMin = root.querySelector(".hand--m"), hSec = root.querySelector(".hand--s");
    var dust = root.querySelector(".dust");
    var running = false, raf = 0, struck = false, waited = false;

    /* ---------- the dial: hour batons, minute dots ---------- */
    // the 12 and the 9 are numerals, the 3 is the date and the 6 the moon; the rest are little diamonds
    var marks = root.querySelector(".marks");
    var html = "";
    for (var i = 0; i < 60; i++) {
      if (i % 5) html += '<i class="dot" style="--a:' + (i * 6) + 'deg"></i>';
      else if ([0, 15, 30, 45].indexOf(i) < 0) html += '<i class="gem" style="--a:' + (i * 6) + 'deg"></i>';
    }
    marks.innerHTML = html;
    // the crystals round the bezel; a few of them catch the light now and then
    var stones = root.querySelector(".stones"), sh = "";
    for (i = 0; i < 36; i++) {
      var glint = [3, 11, 20, 28].indexOf(i) >= 0;
      sh += '<i' + (glint ? ' class="glint" style="--a:' + (i * 10) + 'deg;--gd:' + (5 + i % 3) + 's;--gl:' + (-i * 0.7).toFixed(1) + 's"' : ' style="--a:' + (i * 10) + 'deg"') + '></i>';
    }
    if (stones) stones.innerHTML = sh;

    /* ---------- the flip counter ---------- */
    var groups = {};
    root.querySelectorAll(".flip__group").forEach(function (g) {
      var digits = g.querySelectorAll(".fd");
      groups[g.dataset.unit] = { el: g, digits: Array.prototype.map.call(digits, function (d) {
        d.innerHTML = '<b class="fd__top">0</b><b class="fd__bot">0</b><b class="fd__ftop">0</b><b class="fd__fbot">0</b>';
        return { el: d, v: "0", parts: d.querySelectorAll("b") };
      }) };
    });
    var settled = false;   // the first values are written as they are, without flipping
    function setDigit(dg, v) {
      if (dg.v === v) return;
      var p = dg.parts, old = dg.v;
      dg.v = v;
      if (reduce || !settled) { p[0].textContent = p[1].textContent = v; return; }
      p[0].textContent = v;     // the new top waits behind the falling flap
      p[1].textContent = old;   // the old bottom stays until the new one lands on it
      p[2].textContent = old;   // the flap that falls
      p[3].textContent = v;     // the flap that lands
      dg.el.classList.remove("is-flipping");
      void dg.el.offsetWidth;
      dg.el.classList.add("is-flipping");
      clearTimeout(dg.t);
      dg.t = setTimeout(function () { p[1].textContent = v; dg.el.classList.remove("is-flipping"); }, 350);
    }
    function setGroup(unit, n) {
      var s = (n < 10 ? "0" : "") + n;
      setDigit(groups[unit].digits[0], s[0]);
      setDigit(groups[unit].digits[1], s[1]);
    }

    /* ---------- the watch tilts towards her pointer ---------- */
    var tilt = { x: 0, y: 0, tx: 0, ty: 0 };
    root.addEventListener("pointermove", function (e) {
      if (reduce) return;
      var r = root.getBoundingClientRect();
      tilt.tx = ((e.clientY - r.top) / r.height - 0.5) * -16;
      tilt.ty = ((e.clientX - r.left) / r.width - 0.5) * 20;
    });
    root.addEventListener("pointerleave", function () { tilt.tx = tilt.ty = 0; });

    /* ---------- gold dust, and the burst at midnight ---------- */
    var g = dust.getContext("2d"), motes = [], sparks = [], dpr = 1, W = 0, H = 0;
    function sizeDust() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = dust.width = dust.clientWidth * dpr;
      H = dust.height = dust.clientHeight * dpr;
    }
    for (i = 0; i < 70; i++) motes.push({ x: Math.random(), y: Math.random(), r: 0.6 + Math.random() * 1.8, v: 0.00012 + Math.random() * 0.00035, ph: Math.random() * 6.28 });
    function burst() {
      var r = watch.getBoundingClientRect(), d = dust.getBoundingClientRect();
      var cx = (r.left + r.width / 2 - d.left) * dpr, cy = (r.top + r.height / 2 - d.top) * dpr;
      for (var k = 0; k < 340; k++) {
        var a = Math.random() * Math.PI * 2, sp = (2 + Math.random() * 11) * dpr;
        sparks.push({ x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, decay: 0.006 + Math.random() * 0.012, r: (0.8 + Math.random() * 2.4) * dpr,
                      c: Math.random() < 0.7 ? "255,217,138" : Math.random() < 0.5 ? "255,255,255" : "255,140,180" });
      }
    }
    function drawDust(t, k) {
      g.clearRect(0, 0, W, H);
      g.globalCompositeOperation = "lighter";
      motes.forEach(function (m) {
        m.y -= m.v * k; if (m.y < -0.02) { m.y = 1.02; m.x = Math.random(); }
        var x = (m.x + Math.sin(t / 2400 + m.ph) * 0.012) * W, y = m.y * H;
        var a = 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(t / 700 + m.ph));
        g.fillStyle = "rgba(255,214,140," + a.toFixed(3) + ")";
        g.beginPath(); g.arc(x, y, m.r * dpr, 0, 6.2832); g.fill();
      });
      for (var k = sparks.length - 1; k >= 0; k--) {
        var s = sparks[k];
        var drag = Math.pow(0.965, k);
        s.x += s.vx * k; s.y += s.vy * k; s.vx *= drag; s.vy = s.vy * drag + 0.05 * dpr * k; s.life -= s.decay * k;
        if (s.life <= 0) { sparks.splice(k, 1); continue; }
        g.fillStyle = "rgba(" + s.c + "," + s.life.toFixed(3) + ")";
        g.beginPath(); g.arc(s.x, s.y, s.r, 0, 6.2832); g.fill();
      }
      g.globalCompositeOperation = "source-over";
    }

    /* ---------- the clock itself ---------- */
    var secDeg = null, lastSec = -1, lastT = 0, rest = { x: null, y: null };
    function frame(t) {
      if (!running) return;
      raf = requestAnimationFrame(frame);
      // steps are per 60th of a second, whatever the screen's refresh rate
      var k = lastT ? Math.min(t - lastT, 50) / 16.667 : 1;
      lastT = t;
      var nowMs = opts.now();
      var d = new Date(nowMs + IST);
      var s = d.getUTCSeconds(), ms = d.getUTCMilliseconds();
      var m = d.getUTCMinutes() + (s + ms / 1000) / 60;
      var h = (d.getUTCHours() % 12) + m / 60;
      if (opts.onTime) opts.onTime(h, m, s);   // the 3D watch, if there is one
      hHour.style.transform = "rotate(" + (h * 30).toFixed(2) + "deg)";
      hMin.style.transform = "rotate(" + (m * 6).toFixed(2) + "deg)";
      // a mechanical tick: the second hand jumps once a second, with a small bounce
      if (s !== lastSec) {
        var step = secDeg === null ? 0 : ((s - lastSec + 60) % 60) * 6;
        secDeg = secDeg === null ? s * 6 : secDeg + step;
        // a single tick bounces; the first write, or catching up after the tab
        // was away, just goes there
        hSec.style.transition = step === 6 ? "" : "none";
        lastSec = s;
        hSec.style.transform = "rotate(" + secDeg + "deg)";
        // in the last ten seconds the watch beats once, on the tick
        if (root.classList.contains("is-final") && !reduce && watch3d.animate) {
          watch3d.animate([{ scale: "1.03" }, { scale: "1" }], { duration: 600, easing: "cubic-bezier(.23,1,.32,1)" });
        }
      }

      var lerp = 1 - Math.pow(1 - 0.08, k);
      tilt.x += (tilt.tx - tilt.x) * lerp;
      tilt.y += (tilt.ty - tilt.y) * lerp;
      if (rest.x === null || Math.abs(tilt.x - rest.x) > 0.01 || Math.abs(tilt.y - rest.y) > 0.01) {
        rest.x = tilt.x; rest.y = tilt.y;
        watch.style.setProperty("--rx", tilt.x.toFixed(2) + "deg");
        watch.style.setProperty("--ry", tilt.y.toFixed(2) + "deg");
        watch.style.setProperty("--rxn", tilt.x.toFixed(2));
        watch.style.setProperty("--ryn", tilt.y.toFixed(2));
      }

      var left = opts.midnight - nowMs;
      if (left > 0) {
        waited = true;
        var sec = Math.ceil(left / 1000);
        var days = Math.floor(sec / 86400);
        groups.days.el.hidden = days === 0;
        if (days) setGroup("days", days);
        setGroup("hours", Math.floor(sec % 86400 / 3600));
        setGroup("mins", Math.floor(sec % 3600 / 60));
        setGroup("secs", sec % 60);
        root.classList.toggle("is-final", sec <= 10);
        settled = true;
      } else if (!struck) {
        struck = true;
        root.classList.remove("is-final");
        if (waited && !reduce) {
          // the zeros land first; they are what sets it off
          setGroup("hours", 0); setGroup("mins", 0); setGroup("secs", 0);
          setTimeout(strike, 330);
        } else strike();
      }
      if (!reduce) drawDust(t, k);
    }

    function strike() {
      root.classList.add("is-struck");
      if (waited && !reduce) {
        burst();
        // three rings, each later and fainter than the last, not a metronome
        var rings = [[0, 0.9], [0.16, 0.6], [0.38, 0.35]];
        root.querySelectorAll(".shock").forEach(function (r, k) {
          r.style.animationDelay = rings[k][0] + "s";
          r.style.setProperty("--o", rings[k][1]);
          r.classList.add("is-on");
        });
      }
      if (opts.onStrike) opts.onStrike(waited);
    }

    window.addEventListener("resize", sizeDust);
    return {
      start: function () { if (running) return; running = true; sizeDust(); raf = requestAnimationFrame(frame); },
      stop: function () { running = false; cancelAnimationFrame(raf); },
      dissolve: function () { if (!reduce) burst(); }
    };
  };
})();
