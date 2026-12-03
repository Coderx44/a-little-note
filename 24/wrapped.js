/* Sloth Bear Wrapped: her year as story cards, the way the real Wrapped plays.
 *
 * createWrapped(room, cards, hooks) -> { start(), stop() }
 *   cards           from the vault's content (wrapped.cards); each has a type:
 *                   intro | stat | replay | top5 | aura | summary
 *   hooks.photo(id) -> Promise<url>    a photo out of the vault
 *   hooks.onDone()  she pressed the button on the last card
 *
 * Tap the right of a card for the next one, the left to go back; hold to
 * pause; the arrow keys work too. Each card's timer is its progress bar's own
 * CSS animation, so pausing the bar pauses the timer. Cards turn like the
 * faces of a cube.
 */
(function () {
  "use strict";
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var EASE_OUT = "cubic-bezier(.23,1,.32,1)", EASE_IN_OUT = "cubic-bezier(.77,0,.175,1)";

  // bold, Wrapped-like pairs: background, ink, accent, a second accent for the shapes
  var PALETTES = {
    intro:   ["#1e0f3d", "#ffffff", "#ff5fa2", "#ffd24d"],
    stat:    [["#ff5fa2", "#1a0b2e", "#ffe14d", "#7a5cff"], ["#2f5bff", "#ffffff", "#b7ff5a", "#ff8fc6"], ["#ffd24d", "#1a0b2e", "#ff5fa2", "#2f5bff"]],
    replay:  ["#0e2233", "#ffffff", "#6dffcf", "#ff8fc6"],
    montage: ["#ff7a3d", "#1a0b2e", "#ffe14d", "#7a5cff"],
    top5:    ["#7a5cff", "#ffffff", "#ffd24d", "#ff5fa2"],
    aura:    ["#120a1f", "#ffffff", "#ff8a5c", "#8a7bff"],
    summary: ["#c8b6ff", "#1a0b2e", "#ff5fa2", "#2f5bff"]
  };
  var DURATION = { intro: 5500, stat: 6500, replay: 7500, montage: 8500, top5: 9500, aura: 7000, summary: 0 };
  var FLIP_MAX = 60;   // prints in the flipbook

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  // an element that takes part in the card's entrance; i is its place in the stagger
  function part(e, i) { e.classList.add("wr-in"); e.style.setProperty("--i", i); return e; }

  // the decorative shapes behind each card: a big disc, a ring, a squiggle, a star
  function shapes(card, seed) {
    var box = el("div", "wr-shapes");
    box.setAttribute("aria-hidden", "true");
    // corners only: the words live in the middle band, so nothing ever sits under them
    var right = seed % 2 === 1;
    box.innerHTML =
      '<i class="wr-disc" style="--sx:' + (right ? 58 : -30) + '%;--sy:-16%"></i>' +
      '<i class="wr-ring" style="--sx:' + (right ? -26 : 64) + '%;--sy:' + (seed % 3 ? 74 : 70) + '%"></i>' +
      '<svg class="wr-squiggle" viewBox="0 0 300 60" style="--sy:' + (86 + (seed * 7) % 6) + '%"><path d="M5 30 Q 30 5 55 30 T 105 30 T 155 30 T 205 30 T 255 30 T 295 30" /></svg>' +
      '<svg class="wr-star" viewBox="0 0 100 100" style="--sx:' + (right ? 10 : 76) + '%;--sy:' + (6 + (seed * 5) % 5) + '%"><path d="M50 0 C55 35 65 45 100 50 C65 55 55 65 50 100 C45 65 35 55 0 50 C35 45 45 35 50 0Z"/></svg>';
    card.appendChild(box);
  }

  window.createWrapped = function (room, cards, hooks) {
    hooks = hooks || {};
    var deck = room.querySelector(".wr-deck"), bars = room.querySelector(".wr-bars"), stack = room.querySelector(".wr-cards");
    var nodes = [], fills = [], at = -1, busy = false, statCount = 0, running = false;

    /* ---------- build every card from the data ---------- */
    cards.forEach(function (c, n) {
      var card = el("article", "wr-card wr-card--" + c.type);
      var pal = PALETTES[c.type] || PALETTES.stat;
      if (c.type === "stat") pal = PALETTES.stat[statCount++ % PALETTES.stat.length];
      if (c.colors) pal = c.colors;
      card.style.setProperty("--bg", pal[0]); card.style.setProperty("--fg", pal[1]);
      card.style.setProperty("--ac", pal[2]); card.style.setProperty("--ac2", pal[3]);
      card.setAttribute("aria-roledescription", "card");
      card.setAttribute("aria-label", (n + 1) + " of " + cards.length);
      shapes(card, n + 3);
      var body = el("div", "wr-body");
      card.appendChild(body);
      var i = 0;
      if (c.kicker) body.appendChild(part(el("p", "wr-kicker", c.kicker), i++));

      if (c.type === "intro") {
        body.appendChild(part(el("p", "wr-logo", "Sloth Bear"), i++));
        body.appendChild(part(el("h2", "wr-title", c.title || ""), i++));
        if (c.line) body.appendChild(part(el("p", "wr-line", c.line), i++));
      } else if (c.type === "stat") {
        var big = part(el("p", "wr-big", c.big || ""), i++);
        big.dataset.count = c.big || "";
        body.appendChild(big);
        if (c.unit) body.appendChild(part(el("p", "wr-unit", c.unit), i++));
        if (c.line) body.appendChild(part(el("p", "wr-quote", c.line), i++));
        if (c.foot) body.appendChild(part(el("p", "wr-foot", c.foot), i++));
      } else if (c.type === "replay") {
        var fig = part(el("figure", "wr-replay"), i++);
        var img = el("img"); img.alt = c.alt || ""; fig.appendChild(img);
        // a photo, or a clip that loops silently while the card is up
        if (hooks.media && c.photo) hooks.media(c.photo).then(function (m) {
          if (!m) return;
          if (!m.video) { img.src = m.url; return; }
          var v = el("video"); v.muted = true; v.loop = true; v.playsInline = true; v.setAttribute("playsinline", ""); v.preload = "auto"; v.src = m.url;
          // the card stays up for the whole clip, so it always plays to its end
          if (c.duration == null) v.addEventListener("loadedmetadata", function () {
            if (isFinite(v.duration)) fill.style.setProperty("--dur", Math.max(DURATION.replay, Math.round(v.duration * 1000) + 300) + "ms");
          });
          fig.replaceChild(v, img);
        });
        else if (hooks.photo && c.photo) hooks.photo(c.photo).then(function (u) { img.src = u; });
        var eq = el("div", "wr-eq"); eq.setAttribute("aria-hidden", "true");
        for (var b = 0; b < 5; b++) { var bar = el("i"); bar.style.setProperty("--b", b); eq.appendChild(bar); }
        fig.appendChild(eq);
        body.appendChild(fig);
        if (c.line) body.appendChild(part(el("p", "wr-line", c.line), i++));
        if (c.count) body.appendChild(part(el("p", "wr-foot", c.count), i++));
      } else if (c.type === "montage") {
        // the year in photos: a pile of prints flicked through like a flipbook
        var flip = part(el("div", "wr-flip"), i++);
        flip.setAttribute("aria-hidden", "true");
        (c.photos || []).slice(0, FLIP_MAX).forEach(function (id, k) {
          var im = el("img"); im.alt = ""; im.decoding = "async";
          im.style.setProperty("--r", (((k * 37) % 13) - 6) + "deg");
          if (hooks.photo) hooks.photo(id).then(function (u) { im.src = u; });
          flip.appendChild(im);
        });
        body.appendChild(flip);
        if (c.big) { var mb = part(el("p", "wr-big wr-big--sm", c.big), i++); mb.dataset.count = c.big; body.appendChild(mb); }
        if (c.line) body.appendChild(part(el("p", "wr-line", c.line), i++));
      } else if (c.type === "top5") {
        var list = el("ol", "wr-top5");
        (c.items || []).slice(0, 5).forEach(function (it, k) {
          var li = part(el("li"), i + k);
          li.appendChild(el("span", "wr-rank", String(k + 1)));
          var th = el("img"); th.alt = ""; li.appendChild(th);
          if (hooks.photo && it.photo) hooks.photo(it.photo).then(function (u) { th.src = u; });
          var tx = el("span", "wr-item");
          tx.appendChild(el("b", null, it.title || ""));
          if (it.sub) tx.appendChild(el("small", null, it.sub));
          li.appendChild(tx);
          list.appendChild(li);
        });
        body.appendChild(list);
      } else if (c.type === "aura") {
        var aura = el("div", "wr-aura"); aura.setAttribute("aria-hidden", "true");
        aura.innerHTML = "<i></i><i></i><i></i>";
        card.insertBefore(aura, body);
        (c.words || []).forEach(function (w) { body.appendChild(part(el("p", "wr-word", w), i++)); });
        if (c.line) body.appendChild(part(el("p", "wr-line", c.line), i++));
      } else if (c.type === "summary") {
        var top = part(el("div", "wr-sum-top"), i++);
        var ph = el("img", "wr-sum-photo"); ph.alt = c.alt || ""; top.appendChild(ph);
        if (c.focus) ph.style.objectPosition = c.focus;   // which part of the photo the wide crop keeps, e.g. "50% 40%"
        if (hooks.photo && c.photo) hooks.photo(c.photo).then(function (u) { ph.src = u; });
        top.appendChild(el("p", "wr-sum-title", c.title || "Sloth Bear Wrapped"));
        body.appendChild(top);
        var cols = part(el("div", "wr-sum-cols"), i++);
        [c.left, c.right].forEach(function (col) {
          if (!col) return;
          var box = el("div", "wr-sum-col");
          box.appendChild(el("p", "wr-sum-head", col.head || ""));
          var ol = el("ol");
          (col.items || []).forEach(function (it) {
            var li = el("li");
            if (Array.isArray(it)) { li.appendChild(el("b", null, it[0])); li.appendChild(document.createTextNode(" " + it[1])); }
            else li.textContent = it;
            ol.appendChild(li);
          });
          box.appendChild(ol);
          cols.appendChild(box);
        });
        body.appendChild(cols);
        var go = part(el("button", "btn btn--solid wr-go", c.button || "to the exhibition ✦"), i++);
        go.type = "button";
        go.addEventListener("click", function (e) { e.stopPropagation(); if (hooks.onDone) hooks.onDone(); });
        body.appendChild(go);
      }
      stack.appendChild(card);
      nodes.push(card);

      var b2 = el("i"), fill = el("b");
      b2.appendChild(fill); bars.appendChild(b2);
      var dur = c.duration != null ? c.duration : DURATION[c.type] != null ? DURATION[c.type] : 6500;
      // the flipbook runs its whole pile, then the last print gets a moment before the card moves on
      if (c.type === "montage" && c.duration == null && !reduce) dur = Math.max(dur, 500 + flipLength(Math.min(FLIP_MAX, (c.photos || []).length)) + 1800);
      fill.style.setProperty("--dur", dur + "ms");
      fills.push(fill);
      fill.addEventListener("animationend", function () { if (n === at && DURATION[c.type] !== 0) next(); });
    });

    /* ---------- numbers that count up as the card lands ---------- */
    function countUp(card) {
      card.querySelectorAll("[data-count]").forEach(function (e) {
        var src = e.dataset.count, m = src.match(/[\d,]+(\.\d+)?/);
        if (!m || reduce) { e.textContent = src; return; }
        var target = parseFloat(m[0].replace(/,/g, "")), dec = (m[1] || "").length - 1;
        var pre = src.slice(0, m.index), post = src.slice(m.index + m[0].length), t0 = performance.now();
        (function tick(t) {
          var k = Math.min(1, (t - t0) / 1700), v = target * (1 - Math.pow(1 - k, 4));
          e.textContent = pre + v.toLocaleString("en-IN", { minimumFractionDigits: Math.max(0, dec), maximumFractionDigits: Math.max(0, dec) }) + post;
          if (k < 1) requestAnimationFrame(tick);
        })(t0 + 350);
      });
    }

    /* ---------- the flipbook: fast through the middle, slowing onto the last ---------- */
    var flipT = 0;
    function flipGap(k, n) { return k === 0 ? 600 : 70 + 260 * Math.pow(Math.abs(k / (n - 1) - 0.45) * 1.8, 2.2); }   // k/(n-1): 0..1 through the pile
    function flipLength(n) { for (var t = 0, k = 0; k < n - 1; k++) t += flipGap(k, n); return t; }
    function flipbook(card) {
      clearTimeout(flipT);
      var ims = card.querySelectorAll(".wr-flip img"), n = ims.length, k = 0;
      if (!n) return;
      if (reduce) { ims[n - 1].classList.add("is-top"); return; }
      (function tick() {
        Array.prototype.forEach.call(ims, function (im, j) {
          im.classList.toggle("is-top", j === k);
          im.classList.toggle("is-under", j === k - 1 || j === k - 2);
        });
        if (k >= n - 1) return;
        flipT = setTimeout(tick, flipGap(k, n));
        k++;
      })();
    }
    function media(card, on) {
      card.querySelectorAll("video").forEach(function (v) {
        if (!on) { v.pause(); return; }
        v.currentTime = 0; v.muted = false;   // with its sound
        v.play().catch(function () {          // a browser that won't start sound by itself: play it silently, and offer the sound
          v.muted = true; v.play().catch(function () {});
          var fig = v.parentNode;
          if (!fig || fig.querySelector(".wr-sound")) return;
          var b = el("button", "wr-sound", "🔊 sound"); b.type = "button";
          b.addEventListener("click", function (e) { e.stopPropagation(); v.muted = false; v.play().catch(function () {}); b.remove(); });
          fig.appendChild(b);
        });
      });
      if (on && card.querySelector(".wr-flip")) setTimeout(function () { flipbook(card); }, reduce ? 0 : 500);
      if (!on && card.querySelector(".wr-flip")) clearTimeout(flipT);
    }

    /* ---------- showing a card ---------- */
    function show(n, dir) {
      if (n < 0 || n >= nodes.length || n === at || busy) return;
      var from = at >= 0 ? nodes[at] : null, to = nodes[n];
      fills.forEach(function (f, k) {
        f.classList.remove("is-run");
        f.classList.toggle("is-done", k < n);
      });
      void fills[n].offsetWidth;
      fills[n].classList.add("is-run");
      at = n;
      to.classList.add("is-here");
      if (from) {
        from.classList.remove("is-on");
        if (reduce || !dir) {
          from.classList.remove("is-here");
        } else {
          // the cube turns: the old face swings away about one edge, the new one swings in about the other
          busy = true;
          var w = dir > 0 ? 1 : -1;
          from.style.transformOrigin = (w > 0 ? "right" : "left") + " center";
          to.style.transformOrigin = (w > 0 ? "left" : "right") + " center";
          var a = from.animate([{ transform: "none", filter: "brightness(1)" }, { transform: "rotateY(" + (-90 * w) + "deg)", filter: "brightness(.45)" }],
                               { duration: 720, easing: EASE_IN_OUT });
          to.animate([{ transform: "rotateY(" + (90 * w) + "deg)", filter: "brightness(.45)" }, { transform: "none", filter: "brightness(1)" }],
                     { duration: 720, easing: EASE_IN_OUT });
          a.finished.then(function () { from.classList.remove("is-here"); busy = false; });
        }
      }
      room.style.setProperty("--glow", to.style.getPropertyValue("--bg"));
      deck.style.setProperty("--ink", to.style.getPropertyValue("--fg"));   // the progress bars take the card's ink
      if (from) media(from, false);
      requestAnimationFrame(function () { requestAnimationFrame(function () { to.classList.add("is-on"); countUp(to); media(to, true); }); });
    }
    function next() { show(at + 1, 1); }
    function back() { show(at - 1, -1); }

    /* ---------- tap, hold, keys ---------- */
    var holdT = 0, held = false;
    deck.addEventListener("pointerdown", function (e) {
      if (e.target.closest("button")) return;
      held = false;
      clearTimeout(holdT);
      holdT = setTimeout(function () { held = true; hold(true); }, 260);
    });
    // holding pauses the card, and its clip with it
    function hold(on) {
      deck.classList.toggle("is-paused", on);
      if (nodes[at]) nodes[at].querySelectorAll("video").forEach(function (v) { if (on) v.pause(); else v.play().catch(function () {}); });
    }
    function release(e) {
      clearTimeout(holdT);
      if (held) { held = false; hold(false); return; }
      if (e.type !== "pointerup" || e.target.closest("button")) return;
      var r = deck.getBoundingClientRect();
      if (e.clientX - r.left < r.width * 0.3) back(); else next();
    }
    deck.addEventListener("pointerup", release);
    deck.addEventListener("pointercancel", release);
    deck.addEventListener("pointerleave", function () { clearTimeout(holdT); if (held) { held = false; hold(false); } });
    document.addEventListener("keydown", function (e) {
      if (!running) return;
      if (e.key === "ArrowRight" || e.key === " ") { e.preventDefault(); next(); }
      if (e.key === "ArrowLeft") { e.preventDefault(); back(); }
    });

    return {
      start: function () { running = true; deck.classList.remove("is-paused"); if (at < 0) show(0, 0); },
      stop: function () { running = false; deck.classList.add("is-paused"); deck.querySelectorAll("video").forEach(function (v) { v.pause(); }); }
    };
  };
})();
