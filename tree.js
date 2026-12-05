/* A deterministic, layered fir built from branches, needles and points of light. */
(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const clamp = value => Math.max(0, Math.min(1, value));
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

  function randomSource() {
    let state = 228753;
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
    return { points, stems, bulbs };
  }

  function create(canvas) {
    const ctx = canvas.getContext('2d', { alpha: true });
    const still = document.createElement('canvas');
    const base = still.getContext('2d', { alpha: true });
    const model = growFir();
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let theme = palettes.midnight;
    let width = 0, height = 0, span = 0, unit = 1, scale = 1;
    let phase = 'hidden', raf = 0, started = 0, lastPaint = -100;
    let done = null, dirty = true;
    const pointY = p => height * (.138 + p.y * .761 + p.z * .040);
    const pointX = p => width * .5 + p.x * span;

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

    function bake() {
      if (!dirty || !width || !height) return;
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
        p.size = Math.max(.56, p.radius * (1.49 + p.z * .25) * unit);
        base.globalAlpha = p.opacity;
        base.fillStyle = theme.needles[p.ink];
        base.beginPath();
        base.arc(p.px, p.py, p.size * .5, 0, TAU);
        base.fill();
      }
      base.globalAlpha = 1;
      for (const p of model.bulbs) {
        if (p.z < -.035) continue;
        glow(base, p.px, p.py, p.size * 3.6, .48);
      }
      const x = width * .5, y = height * .102;
      const crown = Math.min(height * .037, span * .118);
      glow(base, x, y, crown * 2.25, .49);
      star(base, x, y, crown, .82);
      glow(base, x, y, crown * .4, .96);
    }

    function drawStill(now, twinkle) {
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(still, 0, 0, width, height);
      if (!twinkle) return;
      for (let i = 1; i < model.bulbs.length; i += 3) {
        const p = model.bulbs[i];
        if (p.z < -.04) continue;
        const pulse = Math.sin(now * .0011 + p.phase + i);
        if (pulse < .69) continue;
        ctx.globalAlpha = (pulse - .69) / .31 * .80;
        star(ctx, p.px, p.py, (2 + (i % 4) * .63) * unit);
      }
      ctx.globalAlpha = 1;
    }

    function drawFormation(t) {
      ctx.clearRect(0, 0, width, height);
      const launch = 1 - Math.pow(1 - clamp(t / .37), 3);
      const origin = height * .70;
      if (t < .33) glow(ctx, width * .5, origin, Math.max(1, span * (.05 + launch * .31)), (1 - t / .33) * .57);
      const appear = clamp(t * 17);
      // One particle in three is visible in flight. Fine needles dissolve in at the landing.
      for (let i = 0; i < model.points.length; i += 3) {
        const p = model.points[i];
        const settle = ease(clamp((t - .13 - p.delay) / .43));
        const fromX = width * .5 + p.burstX * span * launch;
        const fromY = origin + p.burstY * height * launch;
        const arc = Math.sin(settle * Math.PI) * (p.burstX > 0 ? 1 : -1);
        const x = fromX + (p.px - fromX) * settle + arc * span * .20;
        const y = fromY + (p.py - fromY) * settle - Math.abs(arc) * height * .10;
        ctx.fillStyle = theme.needles[settle < .64 ? (i % 6 === 0 ? 5 : 3) : p.ink];
        ctx.globalAlpha = appear * (.51 + .44 * p.opacity);
        const size = p.size * (1.25 - settle * .25);
        ctx.fillRect(x - size / 2, y - size / 2, size, size);
      }
      ctx.globalAlpha = ease(clamp((t - .63) / .37));
      if (ctx.globalAlpha > 0) ctx.drawImage(still, 0, 0, width, height);
      ctx.globalAlpha = 1;
    }

    function settleRequest() {
      if (!done) return;
      done();
      done = null;
    }

    function schedule() {
      if (!raf && phase !== 'hidden' && phase !== 'destroyed' && !document.hidden && width && height) raf = requestAnimationFrame(frame);
    }

    function frame(now) {
      raf = 0;
      if (phase === 'hidden' || phase === 'destroyed' || document.hidden) return;
      const forming = phase === 'forming';
      const elapsed = now - started;
      const finished = forming && (elapsed >= 2350 || motion.matches);
      if (dirty || finished || now - lastPaint >= (forming ? 31 : 84)) {
        bake();
        lastPaint = now;
        if (forming && !finished) drawFormation(clamp(elapsed / 2350));
        else {
          drawStill(now, !motion.matches);
          if (finished) {
            phase = 'shown';
            settleRequest();
          }
        }
      }
      if (phase === 'forming' || !motion.matches) schedule();
    }

    function resize() {
      const bounds = canvas.getBoundingClientRect();
      const w = Math.round(bounds.width), h = Math.round(bounds.height);
      const dpr = Math.min(window.devicePixelRatio || 1, 2, 1700 / Math.max(w, h, 1));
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
      schedule();
    }

    function reset() {
      if (phase === 'destroyed') return;
      phase = 'hidden';
      cancelAnimationFrame(raf);
      raf = 0;
      ctx.clearRect(0, 0, width, height);
      settleRequest();
    }

    function preferenceChanged() {
      lastPaint = -Infinity;
      schedule();
    }
    function visibilityChanged() {
      if (document.hidden) {
        cancelAnimationFrame(raf);
        raf = 0;
      } else schedule();
    }
    const observer = window.ResizeObserver ? new ResizeObserver(resize) : null;
    if (observer) observer.observe(canvas);
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', visibilityChanged);
    if (motion.addEventListener) motion.addEventListener('change', preferenceChanged);
    else motion.addListener(preferenceChanged);
    resize();
    return {
      reveal() {
        if (phase === 'destroyed') return Promise.resolve();
        reset();
        resize();
        phase = 'forming';
        started = performance.now();
        lastPaint = -Infinity;
        const completion = new Promise(resolve => { done = resolve; });
        if (motion.matches && width && height) frame(started);
        else schedule();
        return completion;
      },
      setTheme(name) {
        theme = name === 'rose' ? palettes.rose : palettes.midnight;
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
  window.ChristmasTree = { create };
})();
