/* The letter: the last room. An envelope sealed with wax; she breaks the
 * seal, the flap opens, the letter slides out and unfolds in three, and his
 * handwriting is there. His voice reads it, if she wants.
 *
 * createLetter(room, data, hooks) -> { start(), stop() }
 *   data.envelope   what's written on the envelope
 *   data.pages      photos of his handwritten pages (vault ids), first to last
 *   data.text       or, if there are no pages, paragraphs to set on paper (as many sheets as they need)
 *   data.voice      a voice note (vault id); data.voiceLabel its button
 *   data.end        a last line, after the last page
 *   hooks.photo(id), hooks.audio(id) -> Promise<url>; hooks.ctx() -> AudioContext (for the waveform)
 */
(function () {
  "use strict";
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var EASE_OUT = "cubic-bezier(.23,1,.32,1)", EASE_IN_OUT = "cubic-bezier(.77,0,.175,1)";
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, reduce ? 0 : ms); }); }
  function play(e, frames, opts) { if (reduce) { opts = Object.assign({}, opts, { duration: 1 }); } return e.animate(frames, Object.assign({ fill: "forwards" }, opts)).finished; }

  window.createLetter = function (room, data, hooks) {
    data = data || {}; hooks = hooks || {};
    var stage = room.querySelector(".lt-stage");
    var env = el("div", "lt-env"), back = el("div", "lt-env-back"), pocket = el("div", "lt-env-pocket"), flap = el("div", "lt-env-flap");
    var seal = el("button", "lt-seal"); seal.type = "button"; seal.setAttribute("aria-label", "Open the letter");
    seal.innerHTML = '<span class="lt-seal-a"></span><span class="lt-seal-b"></span><i aria-hidden="true">♥</i>';
    var addr = el("p", "lt-addr", data.envelope || "for you");
    pocket.appendChild(addr);

    // the letter, folded in three: each panel shows its third of the first page
    var fold = el("div", "lt-fold");
    var panels = [0, 1, 2].map(function (k) {
      var p = el("div", "lt-panel lt-panel--" + k), f = el("div", "lt-face lt-face--front"), b = el("div", "lt-face lt-face--back");
      f.style.backgroundPosition = "0 " + (k * 50) + "%";
      p.append(f, b); fold.appendChild(p);
      return p;
    });
    env.append(back, fold, pocket, flap, seal);
    stage.appendChild(env);

    // the sheets, for reading once it's open
    var sheets = el("div", "lt-sheets"), dots = el("div", "lt-dots"), voiceBtn = null, end = null;
    stage.appendChild(sheets);
    var pageEls = [], at = 0;
    function addSheet(content, k) {
      var s = el("div", "lt-sheet");
      s.style.setProperty("--tilt", k ? ((k % 2 ? 1 : -1) * (0.6 + k * 0.4)).toFixed(2) + "deg" : "0deg");   // the first lies square, where the unfolded page was
      s.appendChild(content);
      sheets.insertBefore(s, sheets.firstChild);   // later pages sit underneath
      pageEls.push(s);
      dots.appendChild(el("i"));
    }
    var firstUrl = Promise.resolve("");
    if (data.pages && data.pages.length && hooks.photo) {
      data.pages.forEach(function (id, k) {
        var img = el("img"); img.alt = "Page " + (k + 1) + " of the letter";
        var u = hooks.photo(id).then(function (url) { img.src = url; return url; });
        if (k === 0) firstUrl = u;
        addSheet(img, k);
      });
    } else {
      // no photographed pages: his words set on paper, flowed onto as many sheets as they need
      fold.classList.add("is-typed");
      layoutTyped();
    }
    // fill a sheet until the next paragraph won't fit, then start the next sheet (laid out again when she
    // opens it, at the size the screen has then)
    function layoutTyped() {
      pageEls.forEach(function (s) { s.remove(); });
      pageEls.length = 0; dots.textContent = "";
      var paper = null;
      function nextSheet() { paper = el("div", "lt-typed"); addSheet(paper, pageEls.length); }
      nextSheet();
      (data.text || []).forEach(function (para) {
        var pe = el("p", null, para);
        paper.appendChild(pe);
        if (paper.childNodes.length > 1 && paper.scrollHeight > paper.clientHeight + 1) { paper.removeChild(pe); nextSheet(); paper.appendChild(pe); }
      });
    }
    firstUrl.then(function (u) { if (u) panels.forEach(function (p) { p.firstChild.style.backgroundImage = "url(" + JSON.stringify(u) + ")"; }); });
    stage.appendChild(dots);

    /* ---------- her voice, with a waveform drawn from the sound itself ---------- */
    var audioEl = null, analyser = null, raf = 0;
    function buildVoice() {
      if (!data.voice || !hooks.audio) return;
      voiceBtn = el("button", "lt-voice"); voiceBtn.type = "button";
      var bars = el("span", "lt-bars"); bars.setAttribute("aria-hidden", "true");
      for (var i = 0; i < 18; i++) bars.appendChild(el("i"));
      voiceBtn.append(el("span", "lt-play", "▶"), el("span", "lt-voice-label", data.voiceLabel || "hear me say it"), bars);
      stage.appendChild(voiceBtn);
      var barEls = bars.children;
      function draw() {
        raf = requestAnimationFrame(draw);
        if (!analyser) return;
        var buf = new Uint8Array(analyser.frequencyBinCount); analyser.getByteFrequencyData(buf);
        for (var i = 0; i < barEls.length; i++) {
          var v = buf[2 + i * 3] / 255;
          barEls[i].style.transform = "scaleY(" + (0.15 + v * 0.85).toFixed(3) + ")";
        }
      }
      function stopVoice() {
        if (audioEl) audioEl.pause();
        voiceBtn.classList.remove("is-playing"); voiceBtn.querySelector(".lt-play").textContent = "▶";
        cancelAnimationFrame(raf);
        Array.prototype.forEach.call(barEls, function (b) { b.style.transform = ""; });
      }
      voiceBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        if (voiceBtn.classList.contains("is-playing")) { stopVoice(); return; }
        (audioEl ? Promise.resolve() : hooks.audio(data.voice).then(function (u) {
          audioEl = new Audio(u);
          audioEl.addEventListener("ended", stopVoice);
          var ctx = hooks.ctx && hooks.ctx();
          if (ctx && !reduce) {
            try {
              var src = ctx.createMediaElementSource(audioEl);
              analyser = ctx.createAnalyser(); analyser.fftSize = 128;
              src.connect(analyser); analyser.connect(ctx.destination);
              if (ctx.state === "suspended") ctx.resume();
            } catch (err) { analyser = null; }
          }
        })).then(function () {
          voiceBtn.classList.add("is-playing"); voiceBtn.querySelector(".lt-play").textContent = "❚❚";
          if (!analyser) voiceBtn.classList.add("is-css");   // no analyser: the bars just sway
          draw();
          return audioEl.play();
        }).catch(stopVoice);
      });
    }

    /* ---------- reading: the top sheet slides away to show the next ---------- */
    function showDots() { Array.prototype.forEach.call(dots.children, function (d, k) { d.classList.toggle("is-on", k === at); }); }
    function turn(d) {
      var n = at + d;
      if (n < 0 || n >= pageEls.length) return;
      if (d > 0) {
        var top = pageEls[at];
        play(top, [{ transform: "rotate(var(--tilt))", opacity: 1 }, { transform: "translateX(-118%) rotate(-9deg)", opacity: 0.0 }], { duration: 700, easing: EASE_OUT });
      } else {
        var back2 = pageEls[n];
        play(back2, [{ transform: "translateX(-118%) rotate(-9deg)", opacity: 0 }, { transform: "rotate(var(--tilt))", opacity: 1 }], { duration: 700, easing: EASE_OUT });
      }
      at = n; showDots();
      if (at === pageEls.length - 1) showEnd();
    }
    function showEnd() {
      if (end || !data.end) return;
      end = el("p", "lt-end", data.end);
      stage.appendChild(end);
      wait(900).then(function () { end.classList.add("is-in"); });
    }
    sheets.addEventListener("click", function () { turn(1); });
    var sx = 0;
    sheets.addEventListener("pointerdown", function (e) { sx = e.clientX; });
    sheets.addEventListener("pointerup", function (e) { var dx = e.clientX - sx; if (Math.abs(dx) > 50) { turn(dx < 0 ? 1 : -1); e.preventDefault(); } });
    function onKey(e) {
      if (!running || !opened) return;
      if (e.key === "ArrowRight") turn(1);
      if (e.key === "ArrowLeft") turn(-1);
    }
    document.addEventListener("keydown", onKey);

    /* ---------- opening it ---------- */
    var opened = false, running = false;
    seal.addEventListener("click", function () {
      if (opened) return;
      opened = true;
      if (fold.classList.contains("is-typed")) layoutTyped();
      seal.disabled = true;
      room.classList.add("is-opening");
      var halves = seal.querySelectorAll("span");
      // the wax cracks and the two halves fall away
      play(halves[0], [{ transform: "none", opacity: 1 }, { transform: "translate(-26px, 60px) rotate(-38deg)", opacity: 0 }], { duration: 700, easing: EASE_OUT });
      play(halves[1], [{ transform: "none", opacity: 1 }, { transform: "translate(26px, 70px) rotate(34deg)", opacity: 0 }], { duration: 760, easing: EASE_OUT });
      play(seal.querySelector("i"), [{ opacity: 1 }, { opacity: 0 }], { duration: 200 });
      wait(240).then(function () {
        // the flap lifts open, then goes behind the letter
        return play(flap, [{ transform: "perspective(900px) rotateX(0deg)" }, { transform: "perspective(900px) rotateX(180deg)" }], { duration: 760, easing: EASE_IN_OUT });
      }).then(function () {
        flap.style.zIndex = -1;   // open, it goes behind everything else in the envelope
        // the letter slides up out of the envelope
        return play(fold, [{ transform: "translateY(0)" }, { transform: "translateY(-72%)" }], { duration: 900, easing: EASE_OUT });
      }).then(function () {
        // the envelope falls away; the letter comes forward to the middle
        play(back, [{ transform: "none", opacity: 1 }, { transform: "translateY(60%)", opacity: 0 }], { duration: 800, easing: EASE_IN_OUT });
        play(pocket, [{ transform: "none", opacity: 1 }, { transform: "translateY(60%)", opacity: 0 }], { duration: 800, easing: EASE_IN_OUT });
        play(flap, [{ transform: "perspective(900px) rotateX(180deg)", opacity: 1 }, { transform: "perspective(900px) rotateX(180deg) translateY(-60%)", opacity: 0 }], { duration: 800, easing: EASE_IN_OUT });
        return play(fold, [{ transform: "translateY(-72%)" }, { transform: "translateY(var(--centre))" }], { duration: 900, easing: EASE_IN_OUT });
      }).then(function () {
        // it unfolds: the top third swings up, then the bottom third swings down
        return play(panels[0], [{ transform: "perspective(1600px) rotateX(-179.5deg) translateZ(-2px)", filter: "brightness(.92)" }, { transform: "perspective(1600px) rotateX(-90deg)", filter: "brightness(.75)", offset: 0.5 }, { transform: "perspective(1600px) rotateX(0deg)", filter: "brightness(1)" }],
                    { duration: 900, easing: EASE_IN_OUT });
      }).then(function () {
        return play(panels[2], [{ transform: "perspective(1600px) rotateX(179.5deg) translateZ(-1px)", filter: "brightness(.92)" }, { transform: "perspective(1600px) rotateX(90deg)", filter: "brightness(.75)", offset: 0.5 }, { transform: "perspective(1600px) rotateX(0deg)", filter: "brightness(1)" }],
                    { duration: 900, easing: EASE_IN_OUT });
      }).then(function () {
        // the sheets take over, exactly where the unfolded page is
        room.classList.add("is-open");
        showDots();
        buildVoice();
        if (pageEls.length === 1) showEnd();
      });
    });

    return {
      start: function () { running = true; },
      stop: function () { running = false; if (audioEl) audioEl.pause(); cancelAnimationFrame(raf); }
    };
  };
})();
