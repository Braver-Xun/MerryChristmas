/* The branches, their lights, and the attachment points share one tree model. */
(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const clamp = t => Math.max(0, Math.min(1, t));
  const ease = t => t * t * (3 - 2 * t);
  const lerp = (a, b, t) => a + (b - a) * t;
  const RGB = hex => [1, 3, 5].map(i => parseInt(hex.substring(i, i + 2), 16));
  const mix = (a, b, t) => a.map((n, i) => Math.round(lerp(n, b[i], t)));
  const color = (rgb, alpha = 1) => 'rgba(' + rgb.join(',') + ',' + alpha + ')';

  function paints(id) {
    const board = window.NOEL_THEMES || {};
    const theme = board[id] || board.midnight || { sky: '#091626', light: '#E5C891', ornament: '#BC945B' };
    const sky = RGB(theme.sky), light = RGB(theme.light), ornament = RGB(theme.ornament);
    const frost = mix(light, [255, 255, 248], .78);
    const evergreen = mix([26, 68, 53], sky, .18);
    const litNeedle = mix([80, 127, 96], light, .17);
    return {
      shadow: color(mix(sky, [8, 28, 22], .72)),
      wood: color(mix(evergreen, [116, 101, 65], .29)),
      fibers: [mix(evergreen, [6, 28, 22], .4), evergreen, mix(evergreen, litNeedle, .52),
        litNeedle, mix(litNeedle, light, .33), mix(litNeedle, frost, .63)].map(rgb => color(rgb)),
      lamp: mix(light, ornament, .17), light: color(light), core: color(frost)
    };
  }

  function randomSource() {
    let state = 2187753;
    return () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 4294967296;
    };
  }

  // Six actual branch tips. The first three cover the whole tree for small orders.
  const hangers = [
    [-.235, .175, .24], [.525, .411, .48], [-.715, .796, .24],
    [-.535, .463, .33], [.80, .802, .46], [.035, .652, .78]
  ];

  function growFir() {
    const rand = randomSource();
    const branches = [], holders = [], lamps = [], sparks = [];
    const spine = y => .024 * Math.sin(y * 7) - .009;
    function addSpark(p, ink, size) {
      const a = rand() * TAU, radius = .12 + .88 * rand();
      const spark = {
        ...p, ink, size, phase: rand() * TAU,
        throwX: Math.cos(a) * radius, throwY: Math.sin(a) * radius * .38 - .20,
        delay: rand() * .19 + (1 - p.y) * .22
      };
      sparks.push(spark);
      return spark;
    }
    function growBranch(seat, end, slot, weight) {
      const stem = { x: spine(seat), y: seat, z: -.035 };
      const dx = end.x - stem.x, dy = end.y - stem.y, dz = end.z - stem.z;
      const reach = Math.hypot(dx, dz), sx = dx / reach, sz = dz / reach;
      const bend = (rand() - .5) * reach * .12;
      const sag = (.012 + .034 * reach) * (.40 + .87 * rand());
      const bough = {
        stem, end, slot, weight, paths: [], fibers: Array.from({ length: 6 }, () => []),
        dust: [], bulbs: [], front: Math.min(1, Math.max(.15, .61 + end.z * .55))
      };
      function along(t) {
        const sweep = Math.sin(t * Math.PI);
        return {
          x: stem.x + dx * t - sz * bend * sweep,
          y: stem.y + dy * t + sag * sweep,
          z: stem.z + dz * t + sx * bend * sweep
        };
      }
      bough.paths.push([stem, along(.38), along(.69), end]);
      const pairs = 5 + Math.round(reach * 8);
      for (let pair = 0; pair < pairs; pair++) {
        for (const side of [-1, 1]) {
          const t = .045 + .88 * (pair + rand() * .59) / pairs;
          const start = along(t);
          const fork = along(Math.min(1, t + (.16 + .09 * rand()) * (1 - .45 * t)));
          const fan = (.026 + .107 * reach) * (.52 + rand() * .86) * (1 - t * .53);
          fork.x -= sz * side * fan;
          fork.z += sx * side * fan;
          fork.y -= .003 + fan * (.12 + .32 * rand());
          const middle = { x: lerp(start.x, fork.x, .52), y: lerp(start.y, fork.y, .52) + .006,
            z: lerp(start.z, fork.z, .52) };
          bough.paths.push([start, middle, fork]);
          // Flattened sprays project at different widths according to their angle to the viewer.
          const hairs = 7 + Math.round(reach * 5);
          for (let n = 0; n < hairs; n++) {
            const q = (n + .5 * rand()) / hairs;
            const a = { x: lerp(start.x, fork.x, q), y: lerp(start.y, fork.y, q),
              z: lerp(start.z, fork.z, q) };
            const flick = (1 - q * .48) * (.009 + reach * .019) * (.32 + .84 * rand());
            const twist = rand() * 1.7 - .7;
            const leaf = {
              x: a.x + (sx * .65 - sz * side * twist) * flick,
              y: a.y - flick * (.38 + rand() * .55),
              z: a.z + (sz * .65 + sx * side * twist) * flick
            };
            const sheen = rand() * .69 + Math.max(0, end.z) * .24 + q * .13 + t * .12;
            const ink = sheen < .23 ? 0 : sheen < .43 ? 1 : sheen < .66 ? 2 : sheen < .79 ? 3 : sheen < .96 ? 4 : 5;
            bough.fibers[ink].push([a, leaf]);
            if (rand() < .39) {
              const flake = {
                x: leaf.x + (rand() - .5) * .023,
                y: leaf.y + (rand() - .48) * .016,
                z: leaf.z + (rand() - .5) * .026
              };
              bough.dust.push(addSpark(flake, Math.min(5, ink + (rand() < .35 ? 1 : 0)), .42 + rand() * 1.03));
            }
          }
          if (rand() < .15 + .10 * bough.front) {
            const bulb = addSpark(fork, 5, .78 + 1.02 * rand());
            bough.bulbs.push(bulb);
            lamps.push(bulb);
          }
        }
      }
      const bud = addSpark(end, 5, slot >= 0 ? 2 : .9 + rand() * .65);
      bough.bulbs.push(bud);
      lamps.push(bud);
      branches.push(bough);
      if (slot >= 0) holders[slot] = bough;
    }

    // Interleaved whorls and interior shoots build a full crown from base to leader.
    const whorls = [
      [.008,.060], [.046,.126], [.099,.188], [.152,.272], [.212,.348],
      [.277,.402], [.341,.488], [.408,.542], [.482,.638], [.562,.706],
      [.634,.794], [.711,.851], [.779,.937], [.839,1.005]
    ];
    whorls.forEach(([seat, size], layer) => {
      const count = layer < 3 ? 5 : 8;
      const turn = (layer * 2.39996) % TAU;
      for (let k = 0; k < count; k++) {
        const a = turn + k * TAU / count + (rand() - .5) * .30;
        const reach = size * (.80 + .21 * rand());
        const end = { x: Math.cos(a) * reach + spine(seat),
          y: seat + .008 + size * (.010 + .063 * rand() + Math.sin(a) * .034),
          z: Math.sin(a) * reach };
        growBranch(Math.max(.001, seat - .058 * size + (rand() - .5) * .039), end, -1, reach);
      }
      // Shorter side growth fills the interior and softens the edges of each layer.
      if (layer > 1) {
        for (let k = 0; k < 4; k++) {
          const a = turn + .63 + k * 1.57 + rand() * .45;
          const reach = size * (.48 + .32 * rand());
          const y = seat - .057 + .027 * rand();
          growBranch(y - .023, {x:Math.cos(a)*reach, y:y + .024*rand(),
            z:Math.sin(a)*reach}, -1, reach);
        }
      }
    });
    hangers.forEach(([x, y, z], slot) => {
      growBranch(y - (.044 + .040 * Math.abs(x) + .038 * z), {x, y, z}, slot, Math.hypot(x, z));
    });
    branches.sort((a, b) => a.end.z - b.end.z);
    return { branches, holders, lamps, sparks };
  }

  function create(canvas) {
    const ctx = canvas.getContext('2d', {alpha:true});
    const underlay = document.createElement('canvas'), still = document.createElement('canvas');
    const sprigs = document.createElement('canvas');
    const rear = underlay.getContext('2d'), baked = still.getContext('2d'), surface = sprigs.getContext('2d');
    const tree = growFir();
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const moving = new Map();
    const foliage = new Image();
    let hasFoliage = false;
    let paint = paints('midnight'), dirty = true;
    let width = 0, height = 0, span = 0, scale = 1, unit = 1;
    let phase = 'hidden', raf = 0, started = 0, lastPaint = -Infinity, complete = null;
    foliage.onload = () => {
      if (phase === 'destroyed') return;
      hasFoliage = foliage.naturalWidth > 0;
      dirty = true;
      schedule();
    };
    foliage.src = 'assets/fir-foliage.webp';

    const px = p => width * .5 + p.x * span;
    const py = p => height * (.136 + p.y * .785 + p.z * .042);
    function anchor(index) {
      resize();
      const tip = tree.holders[index]?.end || tree.holders[0].end;
      return { x: width ? px(tip) / width : .5 + tip.x * .46,
        y: .136 + tip.y * .785 + tip.z * .042 };
    }
    function pulseTip(index, dy) {
      canvas.dispatchEvent(new CustomEvent('tree-tip-motion', { detail:{index, dy} }));
    }

    function glow(c, x, y, radius, alpha) {
      const halo = c.createRadialGradient(x, y, 0, x, y, radius);
      halo.addColorStop(0, color(paint.lamp, alpha));
      halo.addColorStop(.18, color(paint.lamp, alpha * .53));
      halo.addColorStop(.45, color(paint.lamp, alpha * .12));
      halo.addColorStop(.72, color(paint.lamp, alpha * .026));
      halo.addColorStop(1, color(paint.lamp, 0));
      c.fillStyle = halo;
      c.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
    }
    function star(c, x, y, radius, aspect = .74) {
      c.beginPath();
      for (let i = 0; i < 16; i++) {
        const a = i * TAU / 16 - Math.PI * .5;
        const len = radius * (i % 2 ? .13 : i % 4 ? .33 : 1);
        const xx = x + Math.cos(a) * len * aspect, yy = y + Math.sin(a) * len;
        if (!i) c.moveTo(xx, yy);
        else c.lineTo(xx, yy);
      }
      c.closePath();
      c.fillStyle = paint.core;
      c.fill();
    }
    function appendPath(c, nodes) {
      c.moveTo(px(nodes[0]), py(nodes[0]));
      for (let i = 1; i < nodes.length; i++) c.lineTo(px(nodes[i]), py(nodes[i]));
    }
    function branch(c, b) {
      c.lineCap = 'round';
      c.lineJoin = 'round';
      // Keep the photograph's fine needle detail visible under the surface lights.
      c.beginPath();
      for (const line of b.paths) appendPath(c, line);
      c.strokeStyle = paint.shadow;
      c.lineWidth = (hasFoliage ? .81 + .47*b.weight : 2.04 + 1.85*b.weight) * unit;
      c.globalAlpha = hasFoliage ? .15 + .10*b.front : .63 + .18*b.front;
      c.stroke();
      c.strokeStyle = paint.wood;
      c.globalAlpha = .16 + .14 * b.front;
      c.lineWidth = unit * (.46 + b.weight * .24);
      c.stroke();
      for (let ink = 0; ink < 6; ink++) {
        c.beginPath();
        for (const line of b.fibers[ink]) appendPath(c, line);
        c.strokeStyle = paint.fibers[ink];
        c.lineWidth = (.40 + b.front * .28 + (ink === 5 ? .07 : 0)) * unit;
        c.globalAlpha = (hasFoliage ? .19 + .26*b.front : .52 + .44*b.front) * (ink < 2 ? .77 : .97);
        c.stroke();
      }
      for (const p of b.dust) {
        c.globalAlpha = hasFoliage ? .26 + .22*b.front : .68 + .28*b.front;
        c.fillStyle = paint.fibers[p.ink];
        const size = p.size * unit;
        c.fillRect(px(p) - size * .5, py(p) - size * .5, size, size);
      }
      c.globalAlpha = 1;
      for (const lamp of b.bulbs) {
        const x = px(lamp), y = py(lamp), r = lamp.size * unit;
        if (lamp.z > -.10 && lamp.phase > 2.24) {
          const hero = lamp.phase > 4.8 && lamp.size > 1.16;
          glow(c, x, y, r * (hero ? 5.1 : 3.6), (hero ? .64 : .34) + .11*b.front);
          if (lamp.phase > 5.69 && lamp.size > 1.22) {
            c.globalAlpha = .83;
            star(c, x, y, r * 2.8);
            c.globalAlpha = 1;
          }
        }
        c.fillStyle = lamp.z < -.14 ? paint.fibers[3] : (lamp.phase < 1.52 ? paint.light : paint.core);
        c.beginPath();
        c.arc(x, y, Math.max(.43, r * (lamp.z > .00 ? .78 : .44)), 0, TAU);
        c.fill();
      }
    }

    function garland(c, front) {
      // On each turn the filament drops between two twigs and reappears farther down.
      const turns = 4.45;
      const arcs = [];
      for (let i = 0; i <= 4; i++) {
        const lo = (i + (front ? .16 : .59)) / turns;
        const hi = Math.min(.958, lo + (front ? .094 : .049));
        if (lo < hi) arcs.push([lo, hi]);
      }
      for (const [lo, hi] of arcs) {
        const line = [];
        for (let i = 0; i <= 65; i++) {
          const t = lerp(lo, hi, i / 65), a = t * TAU * turns - .49;
          const r = .025 + .926*Math.pow(t, .82);
          line.push({ x: Math.cos(a)*r, z: Math.sin(a)*r, y: .016 + t*.91 + Math.sin(i / 65 * Math.PI)*.019 });
        }
        c.globalAlpha = front ? .47 : .24;
        c.strokeStyle = front ? paint.light : paint.fibers[2];
        c.lineWidth = (front ? .64 : .44) * unit;
        c.beginPath();
        appendPath(c, line);
        c.stroke();
        for (let i = 1; i < line.length; i += front ? 4 : 6) {
          const p = line[i], x = px(p), y = py(p);
          c.fillStyle = paint.core;
          c.globalAlpha = (.53 + .47 * Math.sin(i / 65 * Math.PI)) * (front ? 1 : .52);
          if (front) {
            glow(c, x, y, (i % 8 === 1 ? 4.4 : 2.7) * unit, .60);
            c.fillStyle = paint.core;
          }
          c.beginPath();
          c.arc(x, y, unit * (i % 8 === 1 ? 1.22 : .78), 0, TAU);
          c.fill();
        }
      }
      c.globalAlpha = 1;
    }

    function cacheHolder(b) {
      const all = b.fibers.flat().flat();
      all.push(b.stem, b.end);
      let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
      for (const p of all) {
        const x = px(p), y = py(p);
        left = Math.min(left, x); top = Math.min(top, y);
        right = Math.max(right, x); bottom = Math.max(bottom, y);
      }
      const margin = 10 * unit;
      const x = Math.floor(left - margin), y = Math.floor(top - margin);
      const w = Math.ceil(right + margin - x), h = Math.ceil(bottom + margin - y);
      const tile = b.tile || document.createElement('canvas');
      tile.width = Math.max(1, Math.ceil(w * scale));
      tile.height = Math.max(1, Math.ceil(h * scale));
      const tileContext = tile.getContext('2d');
      tileContext.setTransform(scale, 0, 0, scale, -x * scale, -y * scale);
      branch(tileContext, b);
      Object.assign(b, {tile, x, y, w:tile.width / scale, h:tile.height / scale});
      const ex = px(b.end), ey = py(b.end);
      b.neighbors = tree.lamps.filter(p => p.z > -.1)
        .map(p => ({p, distance:Math.hypot(px(p) - ex, py(p) - ey)}))
        .filter(item => item.distance > unit * 3 && item.distance < span * .51)
        .sort((a, b) => a.distance - b.distance)
        .filter((_, i) => i % 3 === 0).slice(0, 12);
    }
    function drawHolder(c, b, dy) {
      c.save();
      if (dy) {
        const x = px(b.stem), y = py(b.stem), dx = px(b.end) - x, ry = py(b.end) - y;
        const d = dx * dx + ry * ry || 1;
        const a = dy * dx / d, k = dy * ry / d;
        c.transform(1, a, 0, 1 + k, 0, -a * x - k * y);
      }
      c.drawImage(b.tile, b.x, b.y, b.w, b.h);
      c.restore();
    }
    function bake() {
      if (!dirty || !width || !height) return;
      dirty = false;
      rear.clearRect(0, 0, width, height);
      const half = .945 * span;
      const foliageBounds = [width*.5 - half, height*.134, half*2, height*.776];
      if (hasFoliage) {
        rear.save();
        rear.imageSmoothingEnabled = true;
        rear.imageSmoothingQuality = 'high';
        rear.filter = 'brightness(.94) saturate(.85)';
        rear.drawImage(foliage, ...foliageBounds);
        rear.restore();
      }
      // The central trunk is tucked into the photographic canopy.
      rear.beginPath();
      for (let n = 0; n <= 24; n++) {
        const v = n / 24, p = {x:.024 * Math.sin(v * 7) - .009, y:v * .929, z:-.035};
        if (!n) rear.moveTo(px(p), py(p));
        else rear.lineTo(px(p), py(p));
      }
      if (!hasFoliage) {
        rear.strokeStyle = paint.shadow; rear.lineWidth = unit * 2.6; rear.stroke();
        rear.strokeStyle = paint.wood; rear.lineWidth = unit * .93; rear.stroke();
      }
      surface.clearRect(0, 0, width, height);
      garland(surface, false);
      for (const b of tree.branches) {
        if (b.slot === -1) branch(surface, b);
        else cacheHolder(b);
      }
      garland(surface, true);
      if (hasFoliage) {
        // The photograph's own soft edge clips the lowest lamps to actual needles.
        surface.save();
        surface.globalCompositeOperation = 'destination-in';
        surface.drawImage(foliage, ...foliageBounds);
        surface.restore();
      }
      rear.drawImage(sprigs, 0, 0, width, height);
      const starY = height * .103, radius = Math.min(height * .038, span * .127);
      glow(rear, width * .5, starY, radius * 2.02, .64);
      star(rear, width * .5, starY, radius, .84);
      baked.clearRect(0, 0, width, height);
      baked.drawImage(underlay, 0, 0, width, height);
      for (const b of tree.holders) drawHolder(baked, b, 0);
      for (const p of tree.sparks) { p.px = px(p); p.py = py(p); }
    }

    function drawStill(now, twinkle) {
      ctx.clearRect(0, 0, width, height);
      if (moving.size && twinkle) {
        ctx.drawImage(underlay, 0, 0, width, height);
        for (let i = 0; i < tree.holders.length; i++) {
          const b = tree.holders[i], start = moving.get(i);
          const age = start === undefined ? Infinity : Math.max(0, now - start);
          if (age >= 1000 || start === undefined) {
            drawHolder(ctx, b, 0);
            if (moving.delete(i)) pulseTip(i, 0);
            continue;
          }
          const u = age / 1000;
          const dy = Math.sin(u * 3.5 * Math.PI) * Math.exp(-u * 4.2) * (1-u) * 8.0 * unit;
          drawHolder(ctx, b, dy);
          pulseTip(i, dy);
          glow(ctx, px(b.end), py(b.end) + dy, Math.max(1, 10 * unit), .74 * Math.exp(-u * 6));
          for (const {p, distance} of b.neighbors) {
            const elapsed = u - .08 - distance / Math.max(1, span) * 1.12;
            if (elapsed < 0 || elapsed > .34) continue;
            const light = Math.sin(Math.PI * elapsed / .34) * .81;
            glow(ctx, p.px, p.py, 7.4 * unit, light);
            ctx.globalAlpha = light;
            star(ctx, p.px, p.py, 3.2 * unit);
            ctx.globalAlpha = 1;
          }
        }
      } else ctx.drawImage(still, 0, 0, width, height);
      if (!twinkle) return;
      for (let i = 2; i < tree.lamps.length; i += 11) {
        const p = tree.lamps[i];
        if (p.z < -.06 || (hasFoliage && p.y > .815)) continue;
        const pulse = Math.sin(now * .00092 + p.phase + i);
        if (pulse < .77) continue;
        ctx.globalAlpha = (pulse - .77) / .23 * .82;
        star(ctx, p.px, p.py, (2.3 + (i % 4) * .64) * unit);
      }
      ctx.globalAlpha = 1;
    }
    function drawFormation(t) {
      ctx.clearRect(0, 0, width, height);
      const launch = 1 - Math.pow(1 - clamp(t / .37), 3);
      const origin = height * .70;
      if (t < .33) glow(ctx, width * .5, origin, Math.max(1, span * (.05 + launch * .31)), (1 - t / .33) * .57);
      const appear = clamp(t * 16);
      const stride = Math.max(1, Math.ceil(tree.sparks.length / (width < 520 ? 840 : 1320)));
      for (let i = 0; i < tree.sparks.length; i += stride) {
        const p = tree.sparks[i];
        const settle = ease(clamp((t - .13 - p.delay) / .43));
        const fromX = width * .5 + p.throwX * span * launch, fromY = origin + p.throwY * height * launch;
        const arc = Math.sin(settle * Math.PI) * Math.sign(p.throwX);
        const x = lerp(fromX, p.px, settle) + arc * span * .20;
        const y = lerp(fromY, p.py, settle) - Math.abs(arc) * height * .10;
        ctx.fillStyle = settle < .64 ? (i % 3 ? paint.light : paint.core) : paint.fibers[Math.max(3, p.ink)];
        ctx.globalAlpha = appear * (.69 + .23 * Math.sin(p.phase));
        const size = p.size * unit * (1.35 - settle * .24);
        ctx.fillRect(x - size * .5, y - size * .5, size, size);
      }
      ctx.globalAlpha = ease(clamp((t - .60) / .40));
      if (ctx.globalAlpha > 0) ctx.drawImage(still, 0, 0, width, height);
      ctx.globalAlpha = 1;
    }
    function stopMoving() {
      for (const i of moving.keys()) pulseTip(i, 0);
      moving.clear();
    }
    function resolveReveal() {
      if (complete) complete();
      complete = null;
    }
    function schedule() {
      if (!raf && phase !== 'hidden' && phase !== 'destroyed' && !document.hidden && width && height)
        raf = requestAnimationFrame(frame);
    }
    function frame(now) {
      raf = 0;
      if (phase === 'hidden' || phase === 'destroyed' || document.hidden) return;
      const forming = phase === 'forming', elapsed = now - started;
      const finished = forming && (elapsed >= 2350 || motion.matches);
      if (dirty || finished || now - lastPaint >= (forming || moving.size ? 30 : 92)) {
        bake();
        lastPaint = now;
        if (forming && !finished) drawFormation(clamp(elapsed / 2350));
        else {
          drawStill(now, !motion.matches);
          if (finished) { phase = 'shown'; resolveReveal(); }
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
      span = Math.min(width * .461, height * .488);
      unit = Math.max(.81, Math.min(1.85, Math.min(span / 160, height / 390)));
      for (const layer of [canvas, underlay, sprigs, still]) {
        layer.width = Math.max(1, Math.round(w * dpr));
        layer.height = Math.max(1, Math.round(h * dpr));
        layer.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      dirty = true;
      schedule();
    }
    function reset() {
      if (phase === 'destroyed') return;
      phase = 'hidden'; cancelAnimationFrame(raf); raf = 0;
      stopMoving(); ctx.clearRect(0, 0, width, height); resolveReveal();
    }
    function preferenceChanged() {
      if (motion.matches) stopMoving();
      lastPaint = -Infinity;
      schedule();
    }
    function visibilityChanged() {
      if (document.hidden) { cancelAnimationFrame(raf); raf = 0; }
      else schedule();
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
      settle(index) {
        if (phase !== 'shown' || !tree.holders[index]) return;
        pulseTip(index, 0);
        if (motion.matches) return;
        moving.set(index, performance.now()); schedule();
      },
      reveal() {
        if (phase === 'destroyed') return Promise.resolve();
        reset(); resize(); phase = 'forming'; started = performance.now(); lastPaint = -Infinity;
        const result = new Promise(resolve => { complete = resolve; });
        if (motion.matches && width && height) frame(started);
        else schedule();
        return result;
      },
      setTheme(id) { paint = paints(id); dirty = true; schedule(); },
      reset,
      destroy() {
        reset(); phase = 'destroyed'; observer?.disconnect();
        foliage.onload = null;
        window.removeEventListener('resize', resize);
        document.removeEventListener('visibilitychange', visibilityChanged);
        if (motion.removeEventListener) motion.removeEventListener('change', preferenceChanged);
        else motion.removeListener(preferenceChanged);
      }
    };
  }
  window.ChristmasTree = {create};
})();
