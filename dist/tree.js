/* A deterministic, layered fir built from branches, needles and points of light. */
(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const formationDuration = 2350;
  const loopDuration = 4800;
  const clamp = value => Math.max(0, Math.min(1, value));
  const particleOpacity = opacity => Math.min(1, opacity * 1.18);
  const ease = value => value * value * (3 - 2 * value);
  const palettes = {
    midnight: {
      needles: ['#425763', '#697365', '#978d67', '#c4a976', '#e5c793', '#fff1c3'],
      branch: '#b49867', ribbon: '#eac58c', flame: '255,214,148', core: '#fff6db'
    },
    rose: {
      needles: ['#706074', '#988295', '#b3a6bd', '#d5c5d8', '#f1cbd9', '#ffedf2'],
      branch: '#beb1cb', ribbon: '#eed8e8', flame: '249,208,225', core: '#fff9fa'
    }
  };

  function paletteFor(name) {
    if (Object.prototype.hasOwnProperty.call(palettes, name)) return palettes[name];
    const swatch = window.NOEL_THEMES?.[name];
    if (!swatch?.light) return palettes.midnight;
    const rgb = hex => hex.slice(1).match(/../g).map(value => parseInt(value, 16));
    const mix = (a, b, n) => a.map((v, i) => Math.round(v + (b[i] - v) * n));
    const css = c => 'rgb(' + c.join(',') + ')';
    const sky = rgb(swatch.sky), light = rgb(swatch.light), trim = rgb(swatch.ornament);
    const frost = mix(light, [255, 255, 251], .71);
    return {
      needles: [mix(sky, light, .27), mix(sky, light, .43), mix(sky, light, .63),
        mix(trim, light, .54), light, frost].map(css),
      branch: css(mix(trim, light, .35)), ribbon: css(light),
      flame: mix(light, trim, .18).join(','), core: css(frost)
    };
  }

  function randomSource(seed = 228753) {
    let state = seed;
    return () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 4294967296;
    };
  }

  function growFir() {
    const random = randomSource();
    const points = [];
    const stems = [];
    const bulbs = [];

    function add(x, y, z, ink, radius, opacity) {
      const angle = random() * TAU;
      const throwRadius = .1 + random() * .91;
      const p = {
        x, y, z, ink, radius, opacity,
        burstX: Math.cos(angle) * throwRadius,
        burstY: Math.sin(angle) * throwRadius * .38 - .20,
        delay: random() * .19 + (1 - y) * .24,
        phase: random() * TAU
      };
      points.push(p);
      return p;
    }

    for (let tier = 0; tier < 15; tier++) {
      const knot = .025 + tier * .058;
      const extent = .042 + .94 * Math.pow(knot / .84, .93);
      const branches = 6 + Math.floor(knot * 7);
      for (let j = 0; j < branches; j++) {
        const angle = j * TAU / branches + tier * 2.39 + (random() - .5) * .24;
        const cosine = Math.cos(angle);
        const sine = Math.sin(angle);
        const length = extent * (.83 + random() * .17);
        const seat = knot + (random() - .5) * .025;
        const droop = .027 + knot * (.073 + .02 * random());
        const bend = (random() - .5) * .16 * extent;
        function branchAt(t) {
          const r = length * t;
          const lateral = bend * Math.sin(t * Math.PI * .64);
          return {
            x: cosine * r - sine * lateral,
            y: seat + droop * Math.sin(t * Math.PI * .78),
            z: sine * r + cosine * lateral
          };
        }

        stems.push([branchAt(0), branchAt(.54), branchAt(1)]);
        const pairs = 6 + Math.floor(knot * 5);
        for (let pair = 0; pair < pairs; pair++) {
          for (const side of [-1, 1]) {
            const t = .08 + (pair + random() * .46) / pairs * .9;
            const base = branchAt(t);
            const spread = (.025 + .105 * extent) * (1 - t * .56) * (.8 + random() * .4);
            const tip = branchAt(Math.min(1, t + .15 - t * .06));
            tip.x -= sine * spread * side;
            tip.z += cosine * spread * side;
            tip.y -= spread * (.1 + random() * .30);
            for (let n = 0; n < 5; n++) {
              const q = (n + random() * .8) / 5;
              const x = base.x + (tip.x - base.x) * q + (random() - .5) * .017;
              const y = base.y + (tip.y - base.y) * q + (random() - .5) * .009;
              const z = base.z + (tip.z - base.z) * q;
              const lit = random() + (q > .72 ? .14 : 0) + .10 * z;
              const ink = lit > 1.034 ? 5 : lit > .90 ? 4 : lit > .71 ? 3 : lit > .5 ? 2 : lit > .24 ? 1 : 0;
              add(x, y, z, ink, .38 + random() * .72, .39 + random() * .59);
            }
          }
        }
        const tip = branchAt(.75 + random() * .24);
        bulbs.push(add(tip.x, tip.y, tip.z, 5, .85 + random() * .58, .91));
      }
    }

    // Choose needles before adding the ribbon. Use a separate seed so the
    // original arrangement of branches, lights and hanging points is preserved.
    const driftRandom = randomSource(310725);
    const fixedBulbs = new Set(bulbs);
    const driftGroups = Array.from({length: 18}, () => []);
    for (const p of points) {
      if (fixedBulbs.has(p) || p.z < -.26 || driftRandom() > .25) continue;
      p.drift = {
        phaseX: driftRandom() * TAU, phaseY: driftRandom() * TAU,
        xRate: 1 + Math.floor(driftRandom() * 2), yRate: 1 + Math.floor(driftRandom() * 2),
        xRange: 1.5 * (.85 + driftRandom() * 2.4), yRange: 1.5 * (.7 + driftRandom() * 1.8)
      };
      const opacityBand = Math.min(2, Math.floor((p.opacity - .39) / .2));
      driftGroups[p.ink * 3 + opacityBand].push(p);
    }

    // The close double strand wraps round the branches, crossing in and out of view.
    for (let i = 0; i <= 640; i++) {
      const u = i / 640;
      const a = .4 + 3.85 * TAU * u;
      const width = .028 + .965 * u;
      const z = Math.sin(a) * width;
      const y = .032 + .877 * u;
      for (let strand = 0; strand < 2; strand++) {
        const front = Math.sin(a) > -.08;
        if (!front && i % 3 !== 0) continue;
        const x = width * Math.cos(a) + (random() - .5) * .008;
        const p = add(x, y + strand * .011, z + .014, front ? 4 + (i % 4 === 0 ? 1 : 0) : 1,
          front ? .63 + random() * .64 : .45, front ? .78 : .42);
        if (strand === 0 && i % 19 === 0 && front) bulbs.push(p);
      }
    }
    points.sort((a, b) => a.z - b.z);
    return { points, stems, bulbs, driftGroups };
  }

  // Each pair pins a cord to a particular branch and a point along its
  // painted quadratic curve. The rows correspond to the number of photos.
  const hangingPlaces = [
    [[40,.5]],
    [[31,.65],[58,.5]],
    [[19,.8],[60,.5],[58,.65]],
    [[19,.5],[55,.5],[51,.5],[86,.5]],
    [[15,.8],[41,.5],[46,.5],[81,.5],[78,.65]],
    [[21,.5],[41,.65],[47,.8],[82,.65],[79,.5],[77,.8]],
    [[15,.5],[36,1],[34,1],[67,.8],[59,.8],[104,.5],[94,.65]],
    [[16,.5],[37,.8],[34,1],[60,.8],[58,.65],[87,1],[102,.42],[94,.8]],
    [[14,.5],[37,.8],[33,.65],[61,.8],[59,.8],[57,.8],[88,.8],[103,.5],[94,.8]],
    [[6,.5],[37,.8],[33,.65],[61,.8],[59,1],[57,.8],[105,.8],[103,.65],[85,.8],[100,1]],
    [[6,.65],[25,.65],[29,.8],[55,.8],[53,1],[82,.8],[80,.5],[77,.65],[112,.8],[110,.5],[107,.8]],
    [[6,.5],[25,.65],[29,.8],[55,.8],[52,.5],[81,.87],[80,.5],[77,.65],[112,.8],[110,.8],[108,.5],[107,.86]]
  ];
  const tilts = [-8,8,-5,5,-9,7,4,-6,8,-4,6,-7];

  function create(canvas, photoCount = 6, snapshot) {
    const ctx = canvas.getContext('2d', { alpha: true });
    const still = document.createElement('canvas');
    const base = still.getContext('2d', { alpha: true });
    const model = growFir();
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let theme = palettes.midnight;
    let width = 0, height = 0, span = 0, unit = 1, scale = 1;
    let phase = 'hidden', raf = 0, started = 0, lastPaint = -100;
    let done = null, dirty = true, idleStarted = 0, pausedAt = null;
    let driftingLayer = false;
    const pointY = p => height * (.138 + p.y * .761 + p.z * .040);
    const pointX = p => width * .5 + p.x * span;
    const places = hangingPlaces[photoCount - 1] || hangingPlaces[5];
    const tips = places.map(([branch, t]) => {
      const [start, bend, end] = model.stems[branch];
      const u = 1 - t;
      const at = key => u*u*start[key] + 2*u*t*bend[key] + t*t*end[key];
      return {x:at('x'), y:at('y'), z:at('z')};
    });
    const returning = new Map();

    function anchor(index) {
      if (!snapshot) resize();
      const tip = tips[index] || tips[0];
      return { x: width ? pointX(tip) / width : .5 + tip.x * .43,
        y: .138 + tip.y * .761 + tip.z * .040, angle: tilts[index] || 0 };
    }

    function movement(index, dy) {
      canvas.dispatchEvent(new CustomEvent('tree-tip-motion', {detail:{index, dy}}));
    }

    function stopReturns() {
      for (const index of returning.keys()) movement(index, 0);
      returning.clear();
    }

    function drawReturns(now) {
      for (const [index, flight] of returning) {
        const t = clamp((now - flight.start) / 1000);
        if (t >= 1) {
          returning.delete(index);
          movement(index, 0);
          continue;
        }
        const tip = tips[index], x = pointX(tip), y = pointY(tip);
        const dy = Math.sin(t * 3.5 * Math.PI) * Math.exp(-t * 4.2) * (1 - t) * 8 * unit;
        movement(index, dy);
        // Bend only a small patch of the cached needles, leaving the rest of
        // the original drawing intact. The innermost patch follows the cord.
        for (let ring = 3; ring >= 1; ring--) {
          const r = (4 + ring * 4) * unit;
          const shift = dy * (4 - ring) / 3;
          ctx.save();
          ctx.beginPath();
          ctx.arc(x, y + shift, r, 0, TAU);
          ctx.clip();
          ctx.clearRect(x-r, y+shift-r, 2*r, 2*r);
          ctx.drawImage(still, (x-r)*scale, (y-r)*scale, 2*r*scale, 2*r*scale,
            x-r, y+shift-r, 2*r, 2*r);
          ctx.restore();
        }
        glow(ctx, x, y + dy, 8 * unit, .65 * Math.exp(-t * 5));
        flight.lights.forEach((p, i) => {
          const progress = (t - .07 - i * .055) / .31;
          if (progress < 0 || progress > 1) return;
          const intensity = Math.sin(progress * Math.PI) * .83;
          glow(ctx, p.px, p.py, 6.1 * unit, intensity);
          ctx.globalAlpha = intensity;
          star(ctx, p.px, p.py, 3.1 * unit);
          ctx.globalAlpha = 1;
        });
      }
    }

    function glow(target, x, y, r, opacity) {
      const halo = target.createRadialGradient(x, y, 0, x, y, r);
      halo.addColorStop(0, 'rgba(' + theme.flame + ',' + opacity + ')');
      halo.addColorStop(.26, 'rgba(' + theme.flame + ',' + opacity * .34 + ')');
      halo.addColorStop(1, 'rgba(' + theme.flame + ',0)');
      target.fillStyle = halo;
      target.fillRect(x - r, y - r, r * 2, r * 2);
    }

    function star(target, x, y, long, aspect = .67) {
      target.beginPath();
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * TAU - Math.PI / 2;
        const len = i % 2 ? long * .13 : i % 4 ? long * .36 : long;
        const px = x + Math.cos(a) * len * aspect;
        const py = y + Math.sin(a) * len;
        if (!i) target.moveTo(px, py);
        else target.lineTo(px, py);
      }
      target.closePath();
      target.fillStyle = theme.core;
      target.fill();
    }

    function bake(drifting) {
      if ((!dirty && drifting === driftingLayer) || !width || !height) return;
      driftingLayer = drifting;
      dirty = false;
      base.clearRect(0, 0, width, height);
      base.strokeStyle = theme.branch;
      base.lineWidth = .65 * unit;
      for (const [a, b, c] of model.stems) {
        base.globalAlpha = .09 + .075 * (1 + c.z);
        base.beginPath();
        base.moveTo(pointX(a), pointY(a));
        base.quadraticCurveTo(pointX(b), pointY(b), pointX(c), pointY(c));
        base.stroke();
      }
      for (const p of model.points) {
        p.px = pointX(p);
        p.py = pointY(p);
        p.size = Math.max(.58, p.radius * (1.54 + p.z * .25) * unit);
        if (drifting && p.drift) continue;
        base.globalAlpha = particleOpacity(p.opacity);
        base.fillStyle = theme.needles[p.ink];
        base.beginPath();
        base.arc(p.px, p.py, p.size * .5, 0, TAU);
        base.fill();
      }
      base.globalAlpha = 1;
      for (const p of model.bulbs) {
        if (p.z < -.035) continue;
        glow(base, p.px, p.py, p.size * 3.6, .54);
      }
      const x = width * .5, y = height * .102;
      const crown = Math.min(height * .037, span * .118);
      glow(base, x, y, crown * 2.25, .49);
      star(base, x, y, crown, .82);
      glow(base, x, y, crown * .4, .96);
    }

    function drawDriftingNeedles(turn, opacity) {
      const t = (turn - Math.floor(turn)) * TAU;
      // All paths close after one loop, but each needle has its own phase,
      // radius and pace. Batch by pigment and opacity for a light mobile draw.
      for (let i = 0; i < model.driftGroups.length; i++) {
        ctx.fillStyle = theme.needles[Math.floor(i / 3)];
        ctx.globalAlpha = opacity * particleOpacity(.49 + .2 * (i % 3));
        ctx.beginPath();
        for (const p of model.driftGroups[i]) {
          const m = p.drift;
          const x = p.px + m.xRange * unit * (.76 * Math.sin(m.xRate*t + m.phaseX) + .24 * Math.cos(3*t + m.phaseY));
          const y = p.py + m.yRange * unit * (.79 * Math.cos(m.yRate*t + m.phaseY) + .21 * Math.sin(3*t + m.phaseX));
          const radius = p.size * .5;
          ctx.moveTo(x + radius, y);
          ctx.arc(x, y, radius, 0, TAU);
        }
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    function drawFormation(t, opacity) {
      const launch = 1 - Math.pow(1 - clamp(t / .37), 3);
      const origin = height * .70;
      if (t < .33) glow(ctx, width * .5, origin, Math.max(1, span * (.05 + launch * .31)), (1 - t / .33) * .57);
      const appear = clamp(t * 17) * opacity;
      // One particle in three is visible in flight.
      for (let i = 0; i < model.points.length; i += 3) {
        const p = model.points[i];
        const settle = ease(clamp((t - .13 - p.delay) / .43));
        const fromX = width * .5 + p.burstX * span * launch;
        const fromY = origin + p.burstY * height * launch;
        const arc = Math.sin(settle * Math.PI) * (p.burstX > 0 ? 1 : -1);
        const x = fromX + (p.px - fromX) * settle + arc * span * .20;
        const y = fromY + (p.py - fromY) * settle - Math.abs(arc) * height * .10;
        ctx.fillStyle = theme.needles[settle < .64 ? (i % 6 === 0 ? 5 : 3) : p.ink];
        ctx.globalAlpha = appear * (.51 + .44 * particleOpacity(p.opacity));
        const size = p.size * (1.25 - settle * .25);
        ctx.fillRect(x - size / 2, y - size / 2, size, size);
      }
      ctx.globalAlpha = 1;
    }

    function drawTree(turn, formation = 1, returnTime) {
      ctx.clearRect(0, 0, width, height);
      // The landing reveals the same moving crown that continues after the gift opens.
      const crownOpacity = ease(clamp((formation - .63) / .34));
      if (crownOpacity < 1) drawFormation(formation, 1 - crownOpacity);
      if (crownOpacity > 0) {
        ctx.globalAlpha = crownOpacity;
        ctx.drawImage(still, 0, 0, width, height);
        ctx.globalAlpha = 1;
        if (driftingLayer) drawDriftingNeedles(turn, crownOpacity);
      }
      if (returnTime !== undefined && returning.size) drawReturns(returnTime);
    }

    function settleRequest() {
      if (!done) return;
      done();
      done = null;
    }

    function schedule() {
      if (!raf && phase !== 'hidden' && phase !== 'destroyed' && !document.hidden &&
        (phase === 'forming' || pausedAt === null) && width && height) raf = requestAnimationFrame(frame);
    }

    function frame(now) {
      raf = 0;
      if (phase === 'hidden' || phase === 'destroyed' || document.hidden) return;
      const forming = phase === 'forming';
      const elapsed = now - started;
      const finished = forming && (elapsed >= formationDuration || motion.matches);
      if (dirty || finished || now - lastPaint >= 31) {
        bake(!motion.matches);
        lastPaint = now;
        const formation = forming && !finished ? clamp(elapsed / formationDuration) : 1;
        drawTree((now - idleStarted) / loopDuration, formation, now);
        if (finished) {
          phase = 'shown';
          settleRequest();
        }
      }
      if (phase === 'forming' || !motion.matches) schedule();
    }

    function sizeSurfaces(w, h, dpr) {
      if (w === width && h === height && scale === dpr) return;
      width = w; height = h; scale = dpr;
      span = Math.min(width * .43, height * .43);
      unit = Math.max(.7, Math.min(1.9, Math.min(span / 178, height / 420)));
      for (const surface of [canvas, still]) {
        surface.width = Math.max(1, Math.round(w * dpr));
        surface.height = Math.max(1, Math.round(h * dpr));
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      base.setTransform(dpr, 0, 0, dpr, 0, 0);
      dirty = true;
    }

    function resize() {
      const bounds = canvas.getBoundingClientRect();
      const w = Math.round(bounds.width), h = Math.round(bounds.height);
      const dpr = Math.min(window.devicePixelRatio || 1, 2, 1700 / Math.max(w, h, 1));
      sizeSurfaces(w, h, dpr);
      schedule();
    }

    function reset() {
      if (phase === 'destroyed') return;
      phase = 'hidden';
      cancelAnimationFrame(raf);
      raf = 0;
      ctx.clearRect(0, 0, width, height);
      stopReturns();
      settleRequest();
    }

    function preferenceChanged() {
      if (motion.matches) stopReturns();
      lastPaint = -Infinity;
      schedule();
    }
    function visibilityChanged() {
      if (document.hidden) {
        cancelAnimationFrame(raf);
        raf = 0;
      } else schedule();
    }
    if (snapshot) {
      sizeSurfaces(snapshot.width, snapshot.height, 1);
      theme = paletteFor(snapshot.theme);
      bake(true);
      return {draw: turn => drawTree(turn), anchor};
    }
    const observer = window.ResizeObserver ? new ResizeObserver(resize) : null;
    if (observer) observer.observe(canvas);
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', visibilityChanged);
    if (motion.addEventListener) motion.addEventListener('change', preferenceChanged);
    else motion.addListener(preferenceChanged);
    resize();
    return {
      anchor,
      setPaused(value) {
        if (value === (pausedAt !== null)) return;
        const now = performance.now();
        if (value) {
          pausedAt = now;
          if (phase !== 'forming') {
            cancelAnimationFrame(raf);
            raf = 0;
          }
        } else {
          idleStarted += Math.max(0, now - Math.max(idleStarted, pausedAt));
          pausedAt = null;
          lastPaint = -Infinity;
          schedule();
        }
      },
      settle(index) {
        if (phase !== 'shown' || !tips[index]) return;
        movement(index, 0);
        if (motion.matches) return;
        const x = pointX(tips[index]), y = pointY(tips[index]);
        const lights = model.bulbs.filter(p => p.z > -.08)
          .sort((a, b) => Math.hypot(a.px - x, a.py - y) - Math.hypot(b.px - x, b.py - y))
          .slice(0, 8);
        returning.set(index, {start:performance.now(), lights});
        schedule();
      },
      reveal() {
        if (phase === 'destroyed') return Promise.resolve();
        reset();
        resize();
        phase = 'forming';
        started = performance.now();
        idleStarted = motion.matches ? started : started + formationDuration;
        lastPaint = -Infinity;
        const completion = new Promise(resolve => { done = resolve; });
        if (motion.matches && width && height) frame(started);
        else schedule();
        return completion;
      },
      setTheme(name) {
        theme = paletteFor(name);
        dirty = true;
        schedule();
      },
      reset,
      destroy() {
        reset();
        phase = 'destroyed';
        observer?.disconnect();
        window.removeEventListener('resize', resize);
        document.removeEventListener('visibilitychange', visibilityChanged);
        if (motion.removeEventListener) motion.removeEventListener('change', preferenceChanged);
        else motion.removeListener(preferenceChanged);
      }
    };
  }
  window.ChristmasTree = { create, loopDuration,
    createSnapshot(canvas, width, height, theme, photoCount = 6) {
      return create(canvas, photoCount, {width, height, theme});
    }
  };
})();
