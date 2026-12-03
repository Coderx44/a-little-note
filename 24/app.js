/* The birthday evening: rooms, the vault, and what happens in each room.
 *
 * Everything personal (photos, voice notes, words, and even where and when
 * she was born) comes out of `vault`. The real page holds only encrypted
 * files; her word derives the key that opens them. With ?dev it reads plain
 * files from dev/ instead and any word opens it.
 */
(function () {
  "use strict";
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var params = new URLSearchParams(location.search);
  var DEV = params.has("dev");

  // midnight at the start of 4 Dec 2026, Indian time
  var MIDNIGHT = Date.UTC(2026, 11, 3, 18, 30, 0);
  var IST = 5.5 * 3600 * 1000;
  // ?now=2026-12-03T23:59:50%2B05:30 lets a test arrive just before midnight
  var skew = params.get("now") ? Date.parse(params.get("now")) - Date.now() : 0;
  function now() { return Date.now() + skew; }

  function $(id) { return document.getElementById(id); }
  // wait: an animation's length (none with reduced motion). beat: time to read, always kept.
  function wait(ms) { return new Promise(function (r) { setTimeout(r, reduce ? 0 : ms); }); }
  function beat(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function reveal(el) { el.hidden = false; requestAnimationFrame(function () { requestAnimationFrame(function () { el.classList.add("is-in"); }); }); }

  // the strong curves from the stylesheet, for animations started from here
  var EASE_OUT = "cubic-bezier(.23,1,.32,1)", EASE_IN_OUT = "cubic-bezier(.77,0,.175,1)";

  /* FLIP: change the layout in one go, then glide each element from where
     it was to where it now is, so nothing jumps. Transforms only. */
  function glide(els, change, ms) {
    var before = els.map(function (el) { return el.getBoundingClientRect(); });
    change();
    if (reduce) return;
    els.forEach(function (el, i) {
      var a = before[i], b = el.getBoundingClientRect();
      if (!a.width || !b.width) return;
      var dx = a.left + a.width / 2 - (b.left + b.width / 2), dy = a.top + a.height / 2 - (b.top + b.height / 2);
      el.animate([{ transform: "translate(" + dx + "px," + dy + "px) scale(" + (a.width / b.width) + ")" }, { transform: "none" }],
                 { duration: ms, easing: EASE_IN_OUT });
    });
  }

  /* one line becomes another: the old words blur away, the new ones come
     into focus. WAAPI, so it sits on top of any CSS animation already running. */
  function swapText(el, text, delay) {
    if (reduce) { el.textContent = text; return Promise.resolve(); }
    return wait(delay || 0).then(function () {
      var out = el.animate([{ opacity: 1, filter: "blur(0)" }, { opacity: 0, filter: "blur(6px)" }], { duration: 220, easing: EASE_OUT, fill: "forwards" });
      return out.finished.then(function () {
        el.textContent = text;
        out.cancel();
        el.animate([{ opacity: 0, filter: "blur(10px)", transform: "translateY(10px)" }, { opacity: 1, filter: "blur(0)", transform: "none" }],
                   { duration: 900, easing: EASE_OUT });
      });
    });
  }

  /* a first entrance: the lead rises furthest, the rest follow with shrinking gaps */
  function entrance(els) {
    if (reduce) return;
    var at = 0;
    els.forEach(function (el, i) {
      var rise = Math.max(6, 22 - i * 6);
      el.animate([{ opacity: 0, transform: "translateY(" + rise + "px)", filter: "blur(4px)" }, { opacity: 1, transform: "none", filter: "blur(0)" }],
                 { duration: 1100 - i * 120, delay: 250 + at, easing: EASE_OUT, fill: "backwards" });
      at += Math.max(90, 170 - i * 30);
    });
  }

  function toast(text) {
    var t = document.createElement("div");
    t.className = "toast";
    t.setAttribute("role", "status");
    t.textContent = text;
    document.body.appendChild(t);
    requestAnimationFrame(function () { requestAnimationFrame(function () { t.classList.add("is-up"); }); });
    setTimeout(function () { t.classList.remove("is-up"); }, 3400);
    setTimeout(function () { t.remove(); }, 4000);
  }

  /* =======================================================
     THE VAULT
     vault/key.json   { salt, iter }                      public
     vault/m.bin      the manifest: texts + file index     encrypted
     vault/<x>.bin    each photo, voice note, data file    encrypted
     Each .bin is a 12-byte IV followed by AES-256-GCM ciphertext.
     ======================================================= */
  /* The Private Collection has its own word, its own key (vault/key.json
     salt2) and its own manifest (vault/p.bin), so not even its list of
     files can be read with the first word. */
  var vault = (function () {
    var key = null, manifest = null, cache = {}, key2 = null, manifest2 = null, cache2 = {};
    function b64(s) { var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
    function open(path, k) {
      return fetch(path).then(function (r) {
        if (!r.ok) throw new Error(path + " " + r.status);
        return r.arrayBuffer();
      }).then(function (buf) {
        return crypto.subtle.decrypt({ name: "AES-GCM", iv: new Uint8Array(buf, 0, 12) }, k || key, new Uint8Array(buf, 12));
      });
    }
    // forgiving about capitals and stray spaces; nothing else
    function normal(word) { return word.normalize("NFC").trim().toLowerCase(); }
    function derive(word, salt, iter) {
      return crypto.subtle.importKey("raw", new TextEncoder().encode(normal(word)), "PBKDF2", false, ["deriveKey"]).then(function (base) {
        return crypto.subtle.deriveKey({ name: "PBKDF2", salt: b64(salt), iterations: iter, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
      });
    }
    function text(p) { return new TextDecoder().decode(p); }
    var VIDEO = /\.(mp4|mov|m4v|webm)$/i;
    function mediaOf(id, priv) {
      if (!id) return Promise.resolve(null);
      if (DEV) { var p = devPath(id); return Promise.resolve({ url: p, video: VIDEO.test(p) }); }
      var m = priv ? manifest2 : manifest, f = m && m.files[id];
      if (!f) return Promise.resolve(null);
      return (priv ? vault.privateUrl(id) : vault.url(id)).then(function (u) { return { url: u, video: /^video\//.test(f.t) }; });
    }
    function devPath(id) { return "dev/media/" + (id.indexOf(".") > 0 ? id : id + ".jpg"); }

    return {
      unlock: function (word) {
        if (DEV) return Promise.resolve();
        return fetch("vault/key.json").then(function (r) { return r.json(); }).then(function (meta) {
          return derive(word, meta.salt, meta.iter);
        }).then(function (k) {
          key = k;
          return open("vault/m.bin");   // a wrong word fails right here
        }).then(function (plain) {
          manifest = JSON.parse(text(plain));
        }).catch(function (e) { key = null; throw e; });
      },
      json: function (id) {
        if (DEV) return fetch("dev/" + id + ".json").then(function (r) { if (!r.ok) throw new Error(id); return r.json(); });
        if (manifest.json && manifest.json[id]) return Promise.resolve(manifest.json[id]);
        var f = manifest.files[id];
        return open("vault/" + f.f).then(function (p) { return JSON.parse(text(p)); });
      },
      url: function (id) {
        if (!id) return Promise.resolve("");
        if (DEV) return Promise.resolve(devPath(id));
        if (cache[id]) return cache[id];
        var f = manifest.files[id];
        if (!f) return Promise.resolve("");
        cache[id] = open("vault/" + f.f).then(function (p) { return URL.createObjectURL(new Blob([p], { type: f.t })); });
        return cache[id];
      },
      // a photo or a clip: { url, video }
      media: function (id) { return mediaOf(id, false); },
      privateMedia: function (id) { return mediaOf(id, true); },
      // the second word: resolves with the private collection's data, or fails
      unlockPrivate: function (word) {
        if (DEV) return fetch("dev/private.json").then(function (r) { return r.json(); });
        return fetch("vault/key.json").then(function (r) { return r.json(); }).then(function (meta) {
          return derive(word, meta.salt2, meta.iter);
        }).then(function (k) {
          key2 = k;
          return open("vault/p.bin", k);
        }).then(function (plain) {
          manifest2 = JSON.parse(text(plain));
          return manifest2.json.private;
        }).catch(function (e) { key2 = null; throw e; });
      },
      privateUrl: function (id) {
        if (!id) return Promise.resolve("");
        if (DEV) return Promise.resolve(devPath(id));
        if (cache2[id]) return cache2[id];
        var f = manifest2 && manifest2.files[id];
        if (!f) return Promise.resolve("");
        cache2[id] = open("vault/" + f.f, key2).then(function (p) { return URL.createObjectURL(new Blob([p], { type: f.t })); });
        return cache2[id];
      }
    };
  })();

  var CONTENT = null;
  function content() {
    if (!CONTENT) CONTENT = vault.json("content");
    return CONTENT;
  }

  /* ---------- a still field of stars ---------- */
  function paintStars(cv) {
    var dpr = Math.min(window.devicePixelRatio || 1, 2), r = cv.getBoundingClientRect();
    cv.width = Math.max(1, r.width * dpr); cv.height = Math.max(1, r.height * dpr);
    var g = cv.getContext("2d"), n = +cv.dataset.stars || 120;
    var seed = 7;
    function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
    for (var i = 0; i < n; i++) {
      var s = rnd();
      g.globalAlpha = 0.25 + rnd() * 0.6;
      g.fillStyle = s > 0.92 ? "#ffe6c4" : "#e8ecff";
      g.beginPath();
      g.arc(rnd() * cv.width, rnd() * cv.height, (s > 0.95 ? 1.6 : s > 0.7 ? 1.1 : 0.7) * dpr, 0, 6.2832);
      g.fill();
    }
  }
  function paintAllStars() { document.querySelectorAll(".stars-bg").forEach(paintStars); }
  window.addEventListener("resize", paintAllStars);

  /* ---------- rooms ---------- */
  var current = null;
  var ROOMS = {};
  // how: "up" makes the hand-over a look upwards (the old room sinks, the new one comes down);
  //      "cut" drops the old room at once, for when a flash already covers the change
  function go(name, how) {
    if (current === name) return;
    var from = current && $("room-" + current), to = $("room-" + name);
    if (current && ROOMS[current].leave) ROOMS[current].leave();
    var instant = how === "cut" ? from : !from ? to : null;   // the first room is simply there
    if (instant) {
      instant.style.transition = "none";
      requestAnimationFrame(function () { requestAnimationFrame(function () { instant.style.transition = ""; }); });
    }
    if (how === "up" && from && !reduce) {
      to.style.transition = "none";
      to.classList.add("tilt-in");
      void to.offsetWidth;
      to.style.transition = "";
      from.classList.add("tilt-out");
      setTimeout(function () { from.classList.remove("tilt-out"); }, 2000);
    }
    document.querySelectorAll(".room").forEach(function (r) { r.classList.toggle("is-here", r.id === "room-" + name); });
    to.classList.remove("tilt-in");
    current = name;
    if (ROOMS[name].enter) ROOMS[name].enter();
  }

  /* ---------- narration: one line at a time, the kicker stays ---------- */
  function narrate(box, lines, each) {
    box.textContent = "";
    var chain = Promise.resolve(), shown = null;
    lines.forEach(function (ln) {
      chain = chain.then(function () {
        var p = document.createElement("p");
        if (ln.kicker) { p.className = "kicker"; p.textContent = ln.kicker; }
        else { p.className = "say"; p.textContent = ln.say; }
        if (!ln.kicker && shown) {
          var old = shown;
          old.classList.remove("is-in");
          setTimeout(function () { old.remove(); }, 1200);
        }
        box.appendChild(p);
        requestAnimationFrame(function () { requestAnimationFrame(function () { p.classList.add("is-in"); }); });
        if (!ln.kicker) shown = p;
        return beat(ln.kicker ? 900 : (ln.hold || each));
      });
    });
    return chain;
  }
  function clearNarration(box) {
    var lines = Array.prototype.slice.call(box.children);
    lines.forEach(function (p) { p.classList.remove("is-in"); });
    setTimeout(function () { lines.forEach(function (p) { p.remove(); }); }, 700);
  }

  var cakeModuleP = null;
  function cakeModule() { if (!cakeModuleP) cakeModuleP = import("./cake3d.js"); return cakeModuleP; }

  /* ---------- sound needs a tap first; her "open" is that tap ---------- */
  var audio = { ctx: null };
  function primeAudio() {
    try {
      if (!audio.ctx) audio.ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (audio.ctx.state === "suspended") audio.ctx.resume();
    } catch (e) {}
  }

  /* =======================================================
     THE GATE — "kab 12 baj rahe hai?"
     The time only decides what she sees; the word is the real lock.
     ======================================================= */
  ROOMS.gate = (function () {
    var room = $("room-gate"), form = $("gateForm");
    var watch3d = room.querySelector(".watch3d"), ask = $("gateAsk"), sub = $("gateSub"), flip = $("flip");
    var entered = false;

    // her watch in 3D (watch3d.js); if it can't load in time, the CSS watch shows instead
    var watchGL = null;
    function makeWatch() {
      var slow = new Promise(function (_, no) { setTimeout(function () { no(new Error("slow")); }, 5000); });
      Promise.race([import("./watch3d.js"), slow]).then(function (m) {
        watchGL = m.createWatch(room);
        if (DEV) window.__watch = watchGL;   // lets a test strike or dive on its own
        watchGL.start();
        room.classList.add("is-3d");
      }).catch(function (e) {
        if (window.console) console.warn("3D watch unavailable, using the CSS one:", e && e.message);
        room.classList.add("is-2d");
      });
    }

    // the watch steps back and up; the card rises into the room it leaves
    function settle() {
      glide([watch3d, ask, sub], function () {
        flip.hidden = true;
        room.classList.add("is-settled");
        form.hidden = false;
      }, 1000);
      requestAnimationFrame(function () { requestAnimationFrame(function () { form.classList.add("is-in"); }); });
      wait(500).then(function () { $("gateWord").focus({ preventScroll: true }); });
    }

    var gate = createGate(room, {
      now: now,
      midnight: MIDNIGHT,
      onTime: function (h, m, s) { if (watchGL) watchGL.setTime(h, m, s); },
      onStrike: function (waited) {
        if (watchGL && waited) watchGL.strike();
        if (!waited) {
          // she arrived after twelve: no countdown to watch, straight to the word
          ask.textContent = "12 baj gaye 🌙";
          sub.textContent = "You made it. Happy birthday.";
          flip.hidden = true;
          wait(500).then(settle);
          return;
        }
        // she was here for it: the strike lands first, then the words change
        flip.classList.add("is-out");
        swapText(ask, "12 baj gaye 🌙", 160);
        swapText(sub, "You waited. Happy birthday.", 520);
        wait(1900).then(settle);
      }
    });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var word = $("gateWord").value;
      if (!word.trim()) return;
      primeAudio();
      form.classList.remove("is-wrong");
      form.classList.add("is-busy");
      $("gateMsg").textContent = "opening…";
      vault.unlock(word).then(function () {
        $("gateMsg").textContent = "";
        // through the watch: it rushes towards her as the light blooms
        room.classList.add("is-through");
        ROOMS.cake.prepare();   // the cake is built while the flash covers the screen
        gate.dissolve();
        if (watchGL) watchGL.dive();   // the camera falls into the dial
        else if (!reduce) watch3d.animate([{ transform: "none", opacity: 1, filter: "blur(0)" }, { transform: "scale(2.6)", opacity: 0, filter: "blur(8px)" }],
                                          { duration: 1100, easing: EASE_IN_OUT, fill: "forwards" });
        return wait(330);
      }).then(function () {
        var fl = $("flash"), r = watch3d.getBoundingClientRect();
        fl.style.setProperty("--fx", (r.left + r.width / 2) + "px");
        fl.style.setProperty("--fy", (r.top + r.height / 2) + "px");
        fl.classList.remove("is-on"); void fl.offsetWidth; fl.classList.add("is-on");
        return wait(400);
      }).then(function () {
        go("cake", "cut");
      }, function () {
        form.classList.remove("is-busy");
        void form.offsetWidth;
        form.classList.add("is-wrong");
        $("gateMsg").textContent = "That's not it. Try again?";
      });
    });

    return {
      enter: function () {
        gate.start();
        if (!entered) { entered = true; makeWatch(); entrance([watch3d, ask, flip, sub]); }
        else if (watchGL) watchGL.start();
      },
      // keep the dust and sparks moving while the room fades out; then let the 3D watch go
      leave: function () {
        setTimeout(function () {
          gate.stop();
          if (watchGL && current !== "gate") { watchGL.dispose(); watchGL = null; room.classList.remove("is-3d"); room.classList.add("is-2d"); }
        }, 1300);
      }
    };
  })();

  /* =======================================================
     THE CAKE — 24 candles, blown out by her breath
     ======================================================= */
  ROOMS.cake = (function () {
    var room = $("room-cake");
    var cakeHooks = {
      onLit: function () { reveal($("cakeAsk")); },
      onNoMic: function () { reveal($("cakeHint")); },
      onAllOut: function () { celebrate(); }
    };
    // the real cake is 3D (cake3d.js, a module, loaded while she waits at the gate);
    // a device without WebGL gets the flat one from cake.js instead
    var cake = null, making = null;
    function makeCake() {
      if (!making) making = cakeModule().then(function (m) { return m.createCake(room, cakeHooks); })
        .catch(function (e) {
          if (window.console) console.warn("3D cake unavailable, using the flat one:", e && e.message);
          room.classList.remove("is-3d");
          return window.createCake(room, cakeHooks);
        })
        .then(function (c) { cake = c; if (DEV) window.__cake = c; return c; });   // __cake lets a test breathe on it
      return making;
    }

    // fairy lights, out of focus behind the table
    var bk = "", warm = ["rgba(255,214,150,.9)", "rgba(255,170,190,.8)", "rgba(255,236,200,.9)", "rgba(200,170,255,.7)"];
    for (var i = 0; i < 34; i++) {
      bk += '<i style="--x:' + (Math.random() * 100).toFixed(1) + '%;--y:' + (Math.random() * 62).toFixed(1) + '%;--s:' + (24 + Math.random() * 90).toFixed(0) +
            'px;--c:' + warm[i % warm.length] + ';--o:' + (0.12 + Math.random() * 0.3).toFixed(2) + ';--d:' + (6 + Math.random() * 8).toFixed(1) +
            's;--dx:' + ((Math.random() - 0.5) * 40).toFixed(0) + 'px;--dy:' + ((Math.random() - 0.5) * 30).toFixed(0) + 'px"></i>';
    }
    $("bokeh").innerHTML = bk;
    var hung = 0;
    function hang() { var g = $("garland"), w = g.clientWidth; if (w && w !== hung) { hung = w; garland(g); } }
    window.addEventListener("resize", hang);

    function celebrate() {
      // the ask (and the tap hint, if it's there) leave together, quickly
      ["cakeAsk", "cakeHint"].forEach(function (id) {
        var el = $(id);
        if (el.hidden) return;
        el.style.transition = "opacity .4s cubic-bezier(.23,1,.32,1)";
        el.classList.remove("is-in");
      });
      ROOMS.sky.prepare();   // the stars are ready before she gets there
      // a beat of darkness, then the lights come up: a switch, not a dimmer
      wait(900).then(function () {
        var t0 = performance.now();
        (function up(t) {
          var k = Math.min(1, (t - t0) / 600);
          cake.setParty(1 - Math.pow(1 - k, 3));
          if (k < 1) requestAnimationFrame(up);
        })(t0);
        room.classList.add("is-party");
        partyPoppers($("party"));
        balloons($("balloons"));
        return wait(350);
      }).then(function () {
        var hb = $("cakeHB");
        hb.removeAttribute("aria-hidden");
        hb.classList.add("is-in");
        return wait(1750);
      }).then(function () {
        if ($("cakeName").textContent) reveal($("cakeName"));
        return wait(1000);
      }).then(function () { reveal($("cakeNext")); });
    }

    $("cakeNext").addEventListener("click", function () {
      if (cake && cake.lookUp) cake.lookUp();   // the camera tilts up to the sky as the room sinks
      go("sky", "up");
    });

    return {
      prepare: makeCake,
      enter: function () {
        hang();
        Promise.all([makeCake(), content()]).then(function (r) {
          var k = r[1].cake || {};
          r[0].setName(k.onCake || "");
          if (k.greeting) {
            // "Happy Birthday, <name>": on a phone the name gets its own line
            var hb = $("cakeHB"), at = k.greeting.lastIndexOf(", ");
            hb.textContent = at > 0 ? k.greeting.slice(0, at + 1) : k.greeting;
            if (at > 0) { var nm = document.createElement("span"); nm.className = "hb-name"; nm.textContent = " " + k.greeting.slice(at + 2); hb.appendChild(nm); }
          }
          $("cakeName").textContent = k.name || "";
          r[0].start();
          // the mic opens while the candles are being lit, so it has measured
          // the quiet room by the time the wish is asked for
          wait(600).then(function () { r[0].listen(audio.ctx); });
        });
      },
      // keep rendering through the fade (the camera is still moving), then stop
      leave: function () {
        var c = cake;
        setTimeout(function () {
          if (!c || current === "cake") return;
          c.stop();
          if (c.dispose) { c.dispose(); cake = null; making = null; }   // only one or two 3D scenes alive at a time, for phones
        }, 1900);
      }
    };
  })();

  /* ---------- confetti from both corners ---------- */
  function partyPoppers(cv) {
    if (reduce) return;
    var last = 0;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = cv.clientWidth * dpr; cv.height = cv.clientHeight * dpr;
    var g = cv.getContext("2d"), cols = ["#ffd98a", "#ff6b9d", "#7fd1ff", "#b48bff", "#8de0a6", "#ffffff", "#ffb4a2"];
    var parts = [], k = Math.max(0.55, Math.min(1, cv.clientWidth / 1100));   // fewer, smaller on a phone
    [[0.02, 1, -1], [0.98, 1, 1]].forEach(function (o, side) {
      for (var i = 0; i < Math.round(170 * k); i++) {
        var a = (-62 - Math.random() * 22) * Math.PI / 180, sp = (14 + Math.random() * 15) * dpr * Math.sqrt(k);
        parts.push({ x: o[0] * cv.width, y: o[1] * cv.height, vx: Math.cos(a) * sp * -o[2], vy: Math.sin(a) * sp,
                     w: (6 + Math.random() * 6) * dpr * k, h: (10 + Math.random() * 10) * dpr * k, r: Math.random() * 6.28, vr: (Math.random() - 0.5) * 0.35,
                     c: cols[(i + side) % cols.length], delay: Math.floor(Math.random() * 14) + side * 6 });   // two people, not a mirror
      }
    });
    var t0 = performance.now();
    (function step(t) {
      var age = (t - t0) / 1000, k = last ? Math.min(t - last, 50) / 16.667 : 1, drag = Math.pow(0.985, k);
      last = t;
      g.clearRect(0, 0, cv.width, cv.height);
      parts.forEach(function (p) {
        if (p.delay > 0) { p.delay -= k; return; }
        p.vy += 0.38 * dpr * k; p.vx *= drag; p.vy *= drag; p.x += p.vx * k; p.y += p.vy * k; p.r += p.vr * k;
        g.save(); g.translate(p.x, p.y); g.rotate(p.r);
        g.globalAlpha = Math.max(0, 1 - Math.max(0, age - 3.4) / 1.6);
        g.fillStyle = p.c; g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.r * 1.7)));
        g.restore();
      });
      if (age < 5) requestAnimationFrame(step); else g.clearRect(0, 0, cv.width, cv.height);
    })(t0);
  }

  /* ---------- fairy lights pinned across the wall behind the table ----------
     Off while the candles burn; when the lights come up they switch on in a
     wave from left to right. Each strand is a sagging curve; the bulbs hang
     straight down from it. */
  function garland(box) {
    var cols = ["255,214,150", "255,236,200", "255,190,140", "255,176,206", "214,196,255"];
    var wires = "", bulbs = "", tall = box.clientWidth / Math.max(1, box.clientHeight) < 0.8;
    // left end y, right end y, sag at the middle, bulbs: in % of the room
    (tall ? [[3, 6, 7, 13], [12, 10, 6, 11]] : [[15, 19, 22, 26], [30, 27, 18, 22]]).forEach(function (st, si) {
      var x0 = -4, x2 = 104, y0 = st[0], y2 = st[1], x1 = 50, y1 = (y0 + y2) / 2 + st[2] * 2;
      wires += '<path d="M' + x0 + ' ' + y0 + 'Q' + x1 + ' ' + y1 + ' ' + x2 + ' ' + y2 + '"/>';
      for (var i = 0; i < st[3]; i++) {
        var t = (i + (si ? 0.85 : 0.5)) / st[3];
        var x = (1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * x1 + t * t * x2;
        var y = (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * y1 + t * t * y2;
        var d = Math.round(1000 * Math.pow(Math.max(0, Math.min(1, x / 100)), 0.85) + si * 110);
        bulbs += '<i style="left:' + x.toFixed(2) + '%;top:' + y.toFixed(2) + '%;--c:' + cols[(i * 3 + si) % cols.length] +
                 ';--d:' + d + 'ms;--tw:' + (1.8 + Math.random() * 2.4).toFixed(2) + 's;--tp:' + (-Math.random() * 4).toFixed(2) + 's"></i>';
      }
    });
    box.innerHTML = '<svg viewBox="0 0 100 100" preserveAspectRatio="none">' + wires + '</svg>' + bulbs;
  }

  /* ---------- balloons drifting up past her ----------
     Two depths: small soft ones far back, anywhere; big sharp ones close,
     only at the edges, so they never cross the words or the cake. */
  function balloons(box) {
    if (reduce) return;
    var cols = [["#ffd98a", "#c99a3e"], ["#ff8fb5", "#c4366f"], ["#c9b2ff", "#7d5bd1"], ["#fff3e6", "#d9c3a5"], ["#ff6b9d", "#a8235a"], ["#a7d8ff", "#4b8fd1"]];
    var html = "", k = Math.max(0.55, Math.min(1, box.clientWidth / 1100));
    for (var i = 0; i < 16; i++) {
      var c = cols[i % cols.length], id = "bl" + i, far = i < 8;
      var x = far ? 4 + Math.random() * 92 : (i % 2 ? 0.5 + Math.random() * 7 : 91 + Math.random() * 6);
      var w = (far ? 28 + Math.random() * 18 : 76 + Math.random() * 36) * k;
      var dur = far ? 15 + Math.random() * 5 : 9 + Math.random() * 3;
      var delay = far ? Math.random() * 1.6 : 0.25 + Math.random() * 2.4;
      html += '<div class="balloon' + (far ? ' balloon--far' : '') + '" style="--x:' + x.toFixed(1) + '%;--w:' + w.toFixed(0) + 'px;--d:' + dur.toFixed(1) + 's;--delay:' + delay.toFixed(2) +
        's;--sw:' + (2.6 + Math.random() * 1.2).toFixed(2) + 's;--sd:' + (-Math.random() * 3.2).toFixed(2) + 's">' +
        '<svg viewBox="0 0 60 130"><defs><radialGradient id="' + id + '" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#fff" stop-opacity=".85"/><stop offset=".25" stop-color="' + c[0] + '"/><stop offset="1" stop-color="' + c[1] + '"/></radialGradient></defs>' +
        '<path d="M30 2C13 2 3 16 3 32c0 20 15 34 27 40 12-6 27-20 27-40C57 16 47 2 30 2z" fill="url(#' + id + ')"/>' +
        '<path d="M26 72l4 6 4-6z" fill="' + c[1] + '"/>' +
        '<path d="M30 78c-6 10 6 18 0 28s5 14 0 24" stroke="rgba(255,255,255,.55)" stroke-width="1.2" fill="none"/></svg></div>';
    }
    box.innerHTML = html;
  }

  /* =======================================================
     THE SKY
     ======================================================= */
  ROOMS.sky = (function () {
    var sky = null, data = null, started = false, found = {}, total = 0;
    var say = $("skySay"), find = $("skyFind"), hint = $("skyHint"), next = $("skyNext");
    var memory = $("memory");

    // the photo (or clip) is fetched (and decrypted) as soon as she asks, and ready before
    // the card opens, so it never pops into a card that's already showing
    var vid = $("memoryVid");
    function mediaFor(id) {
      var m = data.memories[id] || {};
      return m.photo ? vault.media(m.photo) : Promise.resolve(null);
    }
    // a clip plays with its sound; Safari allows that only for a player that was started from a tap,
    // so her tap on a name starts (and at once stops) the player, and it may then play later
    function unlockClip() {
      if (!vid.paused) return;
      vid.muted = false;
      var p = vid.play(); if (p && p.catch) p.catch(function () {});
      vid.pause();
    }
    function soundPill(on) {
      var old = memory.querySelector(".memory__sound");
      if (old) old.remove();
      if (!on) return;
      var b = document.createElement("button");
      b.type = "button"; b.className = "memory__sound"; b.textContent = "🔊 sound";
      b.addEventListener("click", function (e) { e.stopPropagation(); vid.muted = false; vid.play().catch(function () {}); b.remove(); });
      memory.querySelector(".memory__media").appendChild(b);
    }
    function openMemory(id, media) {
      var m = data.memories[id] || {};
      var fig = sky.figures.filter(function (f) { return f.id === id; })[0];
      $("memoryTitle").textContent = fig ? fig.title : "";
      $("memoryLine").textContent = m.line || "";
      $("memoryWhen").textContent = m.when || "";
      var img = $("memoryImg");
      img.alt = m.alt || ""; vid.setAttribute("aria-label", m.alt || "");
      img.classList.remove("is-dev"); vid.classList.remove("is-dev");
      soundPill(false);
      memory.dataset.id = id;
      var shown = img;
      (media ? Promise.resolve(media) : mediaFor(id)).then(function (md) {
        if (!md) { img.removeAttribute("src"); return; }
        if (md.video) {
          shown = vid; img.hidden = true; vid.hidden = false;
          if (vid.src !== md.url) vid.src = md.url;
          return Promise.race([new Promise(function (r) { if (vid.readyState >= 2) r(); else vid.addEventListener("loadeddata", r, { once: true }); }), beat(1500)]);
        }
        vid.pause(); vid.hidden = true; img.hidden = false;
        img.src = md.url;
        return img.decode ? Promise.race([img.decode(), beat(1500)]).catch(function () {}) : null;
      }).then(function () {
        if (memory.dataset.id !== id) return;
        memory.classList.add("is-open");
        $("memoryClose").focus({ preventScroll: true });
        if (shown === vid) {
          vid.currentTime = 0; vid.muted = false;
          vid.play().catch(function () { vid.muted = true; vid.play().catch(function () {}); soundPill(true); });
        }
        // then it develops
        requestAnimationFrame(function () { requestAnimationFrame(function () { shown.classList.add("is-dev"); }); });
      });
    }
    function closeMemory() {
      if (!memory.classList.contains("is-open")) return;
      memory.classList.remove("is-open");
      vid.pause(); soundPill(false);
      var id = memory.dataset.id;
      if (id && !found[id]) {
        found[id] = true;
        var b = find.querySelector('[data-id="' + id + '"]');
        if (b) b.classList.add("is-found");
        if (Object.keys(found).length === total) wait(900).then(function () {
          next.style.setProperty("--find-h", find.offsetHeight + "px");   // clear of the pills, however they wrap
          next.classList.add("is-in");
        });
      }
    }
    $("memoryClose").addEventListener("click", closeMemory);
    memory.addEventListener("click", function (e) { if (e.target === memory) closeMemory(); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeMemory(); });

    var revealing = 0;   // only the latest tap opens its memory
    function buildFind() {
      find.textContent = "";
      sky.figures.forEach(function (f) {
        var b = document.createElement("button");
        b.type = "button";
        b.dataset.id = f.id;
        b.textContent = f.title;
        b.addEventListener("click", function () {
          unlockClip();
          var mine = ++revealing, photo = mediaFor(f.id);
          clearNarration(say);
          sky.reveal(f.id, function () {
            if (mine !== revealing) return;
            wait(250).then(function () { return photo; }).then(function (u) { if (mine === revealing) openMemory(f.id, u); });
          });
        });
        find.appendChild(b);
      });
    }

    next.addEventListener("click", function () {
      next.classList.remove("is-in");
      find.classList.remove("is-in");
      hint.classList.remove("is-in");
      sky.newStar(data.star, function () {
        narrate(say, data.finale, 4200).then(function () {
          if (ROOMS.sky.onDone) ROOMS.sky.onDone();
        });
      });
    });

    var preparing = null;
    function prepare() {
      if (!preparing) preparing = Promise.all([vault.json("sky"), content()]).then(function (r) {
        data = r[1].sky;
        sky = createSky($("skyCanvas"), r[0], {
          onFigure: function (id) { openMemory(id); },
          onWish: function () { toast(data.wish); }
        });
        total = sky.figures.length;
        buildFind();
        sky.view(92, 6, 96);
      });
      return preparing;
    }
    // on a phone it's a pinch, not a scroll
    if (window.matchMedia("(pointer: coarse)").matches) hint.textContent = "drag to look around · pinch to zoom";

    return {
      prepare: prepare,
      enter: function () {
        prepare().then(function () {
          sky.start();
          if (started) return;
          started = true;
          // rise from the eastern horizon while the story is told; the camera leads,
          // the words follow once it's moving
          sky.flyTo(78, 36, 104, reduce ? 1 : 14000);
          beat(1000).then(function () {
            return narrate(say, data.intro, 5200);
          }).then(function () {
            return beat(1600);
          }).then(function () {
            clearNarration(say);
            find.classList.add("is-in");
            hint.classList.add("is-in");
          });
        });
      },
      leave: function () { if (sky) sky.stop(); }
    };
  })();

  // the end of the sky: a way on
  ROOMS.sky.onDone = function () { $("skyOn").classList.add("is-in"); };
  $("skyOn").addEventListener("click", function () { $("skyOn").classList.remove("is-in"); go("wrapped"); });

  /* =======================================================
     SLOTH BEAR WRAPPED
     ======================================================= */
  ROOMS.wrapped = (function () {
    var room = $("room-wrapped"), w = null;
    return {
      enter: function () {
        (w ? Promise.resolve() : content().then(function (c) {
          w = createWrapped(room, (c.wrapped && c.wrapped.cards) || [], {
            photo: vault.url,
            media: vault.media,
            onDone: function () { if (ROOMS.museum) go("museum"); }
          });
        })).then(function () { w.start(); });
        // build the museum while she reads
        setTimeout(function () { if (current === "wrapped") ROOMS.museum.prepare(); }, 2500);
      },
      leave: function () { if (w) w.stop(); }
    };
  })();

  /* =======================================================
     THE SLOTH BEAR COLLECTION (museum3d.js, built while she's reading Wrapped)
     ======================================================= */
  ROOMS.museum = (function () {
    var room = $("room-museum"), mu = null, making = null;
    function make() {
      if (!making) making = Promise.all([import("./museum3d.js"), content()]).then(function (r) {
        mu = r[0].createMuseum(room, r[1].museum || {}, {
          photo: vault.url,
          privatePhoto: vault.privateUrl,
          media: vault.media,
          privateMedia: vault.privateMedia,
          audio: vault.url,
          unlock: function (word) { return vault.unlockPrivate(word); },
          // closing time: the lights go out, she walks into the mirror, and a warm light carries her to the letter
          onDone: function () {
            if (!ROOMS.letter) return;
            mu.leave(function () {
              var fl = $("flash");
              fl.classList.remove("is-on", "is-warm"); void fl.offsetWidth;
              fl.style.setProperty("--fx", "50%"); fl.style.setProperty("--fy", "45%");
              fl.classList.add("is-warm");
            }, function () { go("letter", "cut"); });
          }
        });
        if (DEV) window.__museum = mu;
        return mu;
      });
      return making;
    }
    return {
      prepare: make,
      enter: function () { make().then(function (m) { m.start(); }); },
      leave: function () { var m = mu; setTimeout(function () { if (m && current !== "museum") m.stop(); }, 1300); }
    };
  })();

  /* =======================================================
     THE LETTER
     ======================================================= */
  ROOMS.letter = (function () {
    var room = $("room-letter"), lt = null;
    return {
      enter: function () {
        (lt ? Promise.resolve() : content().then(function (c) {
          lt = createLetter(room, c.letter || {}, {
            photo: vault.url, audio: vault.url,
            ctx: function () { primeAudio(); return audio.ctx; }
          });
        })).then(function () { lt.start(); });
      },
      leave: function () { if (lt) lt.stop(); }
    };
  })();

  /* ---------- start ---------- */
  paintAllStars();
  if (DEV) {
    var bar = document.createElement("div");
    bar.className = "devbar";
    Object.keys(ROOMS).forEach(function (n) {
      var b = document.createElement("button");
      b.textContent = n;
      b.onclick = function () { go(n); };
      bar.appendChild(b);
    });
    document.body.appendChild(bar);
  }
  go((DEV && params.get("room")) || "gate");   // jumping between rooms is for testing only
  // fetch the 3D cake's code while she waits at the gate
  setTimeout(function () { cakeModule().catch(function () {}); }, 2500);
})();
