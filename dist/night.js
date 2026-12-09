/* The night is drawn in its own layer. The same normalized clock drives the page and the GIF. */
(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const cycle = t => t - Math.floor(t);
  function seeded(seed) {
    return () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }
  // Ground launch, high point, and the size and colour of each shell.
  const shells = [
    { start: .00, x: .165, y: .29, phoneY: .34, slide: .058, size: .179, kind: 'chrysanthemum', inks: ['#ffbe8a', '#f49783', '#ffe6c3'] },
    { start: .125, x: .835, y: .245, phoneY: .16, slide: -.075, size: .183, kind: 'willow', inks: ['#f9d396', '#ffc681', '#fff2d0'] },
    { start: .25, x: .94, y: .58, slide: -.025, size: .083, kind: 'ring', small: true, inks: ['#a1c5dd', '#bbcee6', '#e0f2f7'] },
    { start: .375, x: .12, y: .125, slide: -.059, size: .096, kind: 'willow', small: true, inks: ['#e6c78f', '#d5a77a', '#ffe3b6'] },
    { start: .50, x: .115, y: .52, slide: .04, size: .119, kind: 'ring', inks: ['#a6c9de', '#d5c4ec', '#e0f2f7'] },
    { start: .625, x: .79, y: .29, phoneY: .35, slide: .076, size: .087, kind: 'chrysanthemum', small: true, inks: ['#e6b49e', '#dd9683', '#ffddaf'] },
    { start: .75, x: .876, y: .475, slide: -.045, size: .127, kind: 'chrysanthemum', inks: ['#f1ae9e', '#cea2bb', '#ffdec1'] },
    { start: .875, x: .083, y: .64, slide: .047, size: .08, kind: 'willow', small: true, inks: ['#e1c19c', '#d6a39a', '#ffe4d2'] }
  ];
  const rng = seeded(25122026);
  for (const shell of shells) {
    const count = shell.small ? 34 : shell.kind === 'ring' ? 46 : 65;
    shell.rays = Array.from({length:count}, (_, i) => {
      const angle = (i + rng() * .62) / count * TAU;
      const radius = shell.kind === 'ring' ? .93 + rng() * .08 : .30 + Math.sqrt(rng()) * .73;
      return { vx:Math.cos(angle) * radius, vy:Math.sin(angle) * radius,
        fall:.19 + .2 * rng() + (shell.kind === 'willow' ? .84 : 0), drift:(rng() - .5) * .11,
        speed:.85 + .2 * rng(), life:.70 + .30 * rng(), size:.64 + .44 * rng(),
        bright:.60 + .4 * rng(), ink:shell.inks[i % 3], twinkle:rng() * TAU };
    });
  }

  function point(ctx, x, y, radius, ink, alpha) {
    if (alpha < .020) return;
    ctx.fillStyle = ink;
    ctx.globalAlpha = Math.min(1, alpha);
    // Small square sparks keep their pinpoint highlights when reduced to a GIF palette.
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }

  const snowRandom = seeded(241216);
  const snowflakes = Array.from({length:192}, () => ({
    x:snowRandom(), y:snowRandom(), offset:snowRandom(),
    angle:snowRandom() * TAU, depth:snowRandom() ** 1.3
  }));

  function snowStamp(crystal) {
    const stamp = document.createElement('canvas');
    stamp.width = stamp.height = 64;
    const ink = stamp.getContext('2d');
    ink.translate(32, 32);
    const halo = ink.createRadialGradient(0, 0, 0, 0, 0, 32);
    halo.addColorStop(0, '#fff');
    halo.addColorStop(.12, 'rgba(255,255,255,.97)');
    halo.addColorStop(.26, 'rgba(247,251,255,.50)');
    halo.addColorStop(.5, 'rgba(238,247,255,.13)');
    halo.addColorStop(1, 'rgba(238,247,255,0)');
    ink.fillStyle = halo;
    ink.fillRect(-32, -32, 64, 64);
    if (crystal) {
      ink.strokeStyle = 'rgba(252,254,255,.88)';
      ink.lineWidth = 2.5;
      ink.lineCap = 'round';
      ink.beginPath();
      for (let i = 0; i < 6; i++) {
        ink.moveTo(0, 0); ink.lineTo(0, -19);
        ink.moveTo(-4, -14); ink.lineTo(0, -10); ink.lineTo(4, -14);
        ink.rotate(TAU / 6);
      }
      ink.stroke();
    }
    return stamp;
  }

  let snowDot, snowCrystal;
  function snowfall(ctx, w, h, phase) {
    if (!snowDot) {
      snowDot = snowStamp(false);
      snowCrystal = snowStamp(true);
    }
    const count = Math.min(snowflakes.length, Math.max(34, Math.round(w * h / 4100)));
    const unit = Math.max(.9, Math.min(1.25, Math.min(w, h) / 440));
    for (let i = 0; i < count; i++) {
      const flake = snowflakes[i], depth = flake.depth;
      const age = cycle(phase + flake.offset);
      // Each flake fades at the ends of its own flight. Their staggered flights
      // stay continuous at the loop boundary, including in the exported GIF.
      const fade = Math.min(1, age * 12, (1 - age) * 12);
      const sway = Math.sin(age * TAU + flake.angle);
      const size = (5 + depth * 10) * unit;
      const drift = ((age - .5) * (12 + 25 * depth) + sway * (4 + 9 * depth)) * unit;
      const fall = age * (94 + 152 * depth) * unit;
      const x = cycle(flake.x + drift / (w + size)) * (w + size) - size / 2;
      const y = cycle(flake.y + fall / (h + size)) * (h + size) - size / 2;
      ctx.globalAlpha = (.53 + .40 * depth) * fade;
      if (depth > .74) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(flake.angle + sway * .38);
        ctx.drawImage(snowCrystal, -size / 2, -size / 2, size, size);
        ctx.restore();
      } else {
        ctx.drawImage(snowDot, x - size / 2, y - size / 2, size, size);
      }
    }
    ctx.globalAlpha = 1;
  }

  function rayX(ray, a) {
    return ray.vx * (1 - (1 - a) ** 2.65) * ray.speed + ray.drift * a * a;
  }
  function rayY(ray, a) {
    return ray.vy * (1 - (1 - a) ** 2.65) * ray.speed + ray.fall * a * a;
  }

  function firework(ctx, w, h, phase, shell) {
    const age = cycle(phase - shell.start);
    const ascent = shell.small ? .122 : .166, after = shell.small ? .238 : .36;
    if (age >= ascent + after) return;
    const unit = Math.min(1.55, Math.max(.78, Math.min(w, h) / 550));
    // Leave the greeting a clear strip on tall phones, where it sits between the bursts.
    const tallPhone = w <= 700 && h / w >= 1.65;
    const skyY = tallPhone && shell.phoneY ? shell.phoneY : shell.y;
    const cx = w * shell.x, cy = h * skyY;
    const span = Math.min(Math.min(w, h) * shell.size, 164);
    if (age < ascent) {
      const t = age / ascent;
      let oldX, oldY;
      for (let i = 19; i >= 0; i--) {
        const q = t - i * .006;
        if (q < 0) continue;
        const x = cx + w * shell.slide * (1 - q) + Math.sin(q * 9 + shell.start) * unit * 1.7;
        const y = cy + (h * .92 - cy) * (1 - q) ** 1.24;
        const head = 1 - i / 20;
        if (i < 7 && oldY !== undefined) {
          ctx.globalAlpha = head * head * .60;
          ctx.strokeStyle = shell.inks[0]; ctx.lineWidth = .78 * unit;
          ctx.beginPath(); ctx.moveTo(oldX, oldY); ctx.lineTo(x, y); ctx.stroke();
        }
        point(ctx, x + Math.sin(i * 4.1) * i * .085 * unit, y,
          (.44 + head * .95) * unit, i < 2 ? '#fff1ce' : shell.inks[0], head * head * .98);
        if (!i) point(ctx, x,y,unit * 2.7, shell.inks[0],.14);
        oldX = x; oldY = y;
      }
      return;
    }
    const t = (age - ascent) / after;
    // The central ignition quickly resolves into separate golden embers.
    const core = Math.max(0, 1 - t / .58);
    if (core > 0) {
      const radius = (4 + 12 * Math.sin(t / .58 * Math.PI)) * unit;
      const bloom = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
      bloom.addColorStop(0, '#ffe3c3'); bloom.addColorStop(.2, shell.inks[0]); bloom.addColorStop(1, 'transparent');
      ctx.globalAlpha = core * .50; ctx.fillStyle = bloom;
      ctx.fillRect(cx-radius, cy-radius, radius*2, radius*2);
      point(ctx, cx, cy, (1.6 + core) * unit, '#fff5d8', core);
    }
    for (let index = 0; index < shell.rays.length; index++) {
      const ray = shell.rays[index];
      if (t > ray.life) continue;
      const fading = Math.min(1, (ray.life - t) * 4.3);
      const blink = .91 + .09 * Math.cos(t * 24 + ray.twinkle);
      const power = fading * ray.bright * blink;
      const tail = (shell.kind === 'willow' ? .35 : .26) * (1 - t * .35);
      const steps = 8;
      let headX, headY;
      // A hairline under the near end makes each incandescent trail read at phone scale.
      // Distinct fading embers farther from the tip break up the outline as it falls.
      ctx.beginPath();
      for (let j = steps; j >= 0; j--) {
        const a = t - tail * j / steps;
        if (a < 0) continue;
        const x = cx + span * rayX(ray, a), y = cy + span * rayY(ray, a);
        const strength = 1 - j / (steps + 1);
        if (j <= 6 && headX !== undefined) {
          if (j === 6) ctx.moveTo(headX,headY);
          ctx.lineTo(x,y);
        } else ctx.moveTo(x,y);
        point(ctx, x, y, unit * ray.size * (.48 + .70 * strength), ray.ink,
          power * (.22 + .77 * strength ** 1.5));
        headX = x; headY = y;
      }
      ctx.lineWidth = unit * (.52 + .24 * ray.size);
      ctx.strokeStyle = ray.ink; ctx.globalAlpha = power * .63; ctx.stroke();
      point(ctx, headX, headY, unit * 1.12 * ray.size, shell.inks[2], power * .63);
      // Some stars split, leaving a second scattering of shorter burning tips.
      if (index % 5 === 0 && t > .32 && t < .72) {
        const a = (t - .32) / .40, d = span * a * .095;
        for (const direction of [-1, 1]) {
          const dx = ray.vy * d * direction, dy = -ray.vx * d * direction;
          point(ctx, headX + dx, headY + dy + d * .28, .86 * unit, ray.ink, power * (1-a));
        }
      }
      if (index % 3 === 0 && t < .61) {
        const a = t / .61;
        const inner = (1 - (1 - a) ** 2) * span * .28;
        point(ctx, cx + inner * ray.vx, cy + inner * ray.vy + 3*a*a,
          (.8 + .35*blink) * unit, shell.inks[2], (1-a)*.95);
      }
    }
  }

  // Sample the silhouette on a jittered grid once. Even the ribbons, runners and
  // antlers are individual lit grains; the negative space between them stays clear.
  function particleSprite(width, height, shapes, seed) {
    const src = document.createElement('canvas'), dst = document.createElement('canvas');
    src.width = width * 2; src.height = height * 2;
    dst.width = src.width; dst.height = src.height;
    const mask = src.getContext('2d', {willReadFrequently:true}), dots = dst.getContext('2d');
    mask.scale(2, 2);
    mask.lineCap = mask.lineJoin = 'round';
    for (const [path, color, stroke] of shapes) {
      const contour = new Path2D(path);
      if (stroke) { mask.strokeStyle=color; mask.lineWidth=stroke; mask.stroke(contour); }
      else { mask.fillStyle=color; mask.fill(contour); }
    }
    const pix = mask.getImageData(0, 0, src.width, src.height).data;
    const rand = seeded(seed);
    dots.scale(2,2);
    for (let py = .5; py < height; py += 1.22) {
      for (let px = .5; px < width; px += 1.22) {
        const x = px + (rand() - .5) * .49, y = py + (rand() - .5) * .49;
        const i = (Math.floor(y * 2) * src.width + Math.floor(x * 2)) * 4;
        if (pix[i+3] < 48) continue;
        const k = .77 + .29 * rand(), a = .70 + .30 * rand();
        dots.fillStyle = 'rgba(' + Math.min(255, Math.round(pix[i] * k)) + ',' +
          Math.min(255, Math.round(pix[i+1] * k)) + ',' + Math.min(255, Math.round(pix[i+2] * k)) + ',' + a + ')';
        dots.beginPath(); dots.arc(x, y, .36 + .39 * rand(), 0, TAU); dots.fill();
      }
    }
    return dst;
  }

  // Three staggered collars rise toward the leader, keeping each head and its
  // antlers clear of the next animal, even on a narrow portrait card.
  const hitch = [
    {x:99, y:2, scale:.91, offset:.1, coat:'#ce925f', legs:'M21 43L13 49L6 46L2 48M26 44L20 55L11 61M44 44L52 51L63 48L70 43M49 42L59 46L63 39'},
    {x:173, y:-11, scale:.94, offset:2.1, coat:'#e6bc87', legs:'M20 44L15 54L4 58M27 44L25 52L18 62M44 44L54 45L61 36M49 42L59 45L68 38'},
    {x:249, y:-23, scale:1, offset:4.4, coat:'#e7a370', legs:'M21 43L15 50L8 52L3 58M28 44L22 54L13 60M46 44L55 49L61 47L68 39M49 42L58 44L64 37'}
  ];
  let sleigh, reindeer;
  function makeTeam() {
    const gold = '#f2be77', frost = '#fff1d6';
    sleigh = particleSprite(92, 72, [
      ['M6 39Q2 26 9 19Q13 14 14 11L11 8L18 10L22 8L21 13Q32 18 33 38Z', '#af7943'],
      ['M13 15Q18 17 23 13', gold, 1.7],
      ['M25 41Q23 28 31 23L40 22Q46 22 49 28L60 32L68 28L70 31L59 37L46 33L42 45Z', '#ef614f'],
      ['M30 12Q29 5 36 6Q41 7 43 13L46 15L42 18L42 24Q37 26 31 22Z', '#ffbf97'],
      ['M32 15Q35 20 39 17L44 17Q44 24 37 28L32 25L30 20Z', frost],
      ['M28 13Q28 6 33 2Q39 0 47 5L48 8L42 6L38 7L40 12Z', '#f86456'],
      ['M28 13Q35 12 40 11M47 7L49 8', frost, 2.5],
      ['M56 32L59 37', frost, 2.6],
      ['M7 35Q13 37 20 43L55 45Q71 46 82 32Q84 48 75 53Q64 59 31 57L14 55Q9 53 7 43L3 36Q1 32 4 32Z', '#cf6351'],
      ['M4 33Q10 34 18 42Q25 48 56 47Q70 48 82 33M14 55Q38 58 59 55Q77 54 82 45', gold, 2.3],
      ['M22 57L25 64M61 55L66 61M6 63Q9 68 25 66L72 61Q84 59 87 53', frost, 2],
      ['M28 51Q40 54 57 51', gold, 1.15]
    ], 588);
    reindeer = hitch.map((animal, i) => particleSprite(78, 66, [
      ['M12 37Q17 29 29 30Q38 30 45 32Q48 28 51 21L53 17L54 12L57 17Q60 15 64 19L66 22L72 22L74 24L71 27L64 27L59 32Q57 39 52 42Q48 47 39 46L26 43L19 44L15 47L11 43L7 41L3 34Q9 38 12 37Z', animal.coat],
      [animal.legs, '#efbf85', 2.2],
      ['M59 18Q54 13 52 4M55 12L48 8M53 7L55 2M61 17L65 8L66 3M64 12L70 8M63 12L61 6', gold, 1.75],
      ['M52 27Q56 29 60 29M46 37L49 34', frost, 1.9],
      ['M71 24L74 23', i === 2 ? '#ff7865' : '#d7ad7c', 2.1]
    ], 923 + i * 51));
  }

  function rein(ctx, x, y, toX, toY) {
    const steps = Math.ceil((toX - x) / 1.7);
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      point(ctx, x + (toX - x) * u, y + (toY - y) * u + 4.6 * Math.sin(Math.PI * u),
        .51, '#f5d2a2', .76);
    }
  }

  function team(ctx, w, h, phase) {
    const t = cycle(phase + .12);
    const size = Math.min(334, w * .69);
    const scale = size / 327;
    const wake = 92 * scale + 6;
    const x = -size - wake + (w + size + 2 * wake) * t;
    if (x + size + 4 < 0 || x - wake >= w) return;
    if (!sleigh) makeTeam();
    const y = h * (.46 - .11 * t + .021 * Math.sin(TAU * t)) - 28 * scale;
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.translate(x,y);
    ctx.scale(scale,scale);
    ctx.rotate(-.045 + .035 * Math.sin(TAU * t));
    // Sparse stardust thins towards the end of the wake.
    for (let i = 0; i < 46; i++) {
      const u = cycle(i / 46 + phase * 2);
      const k = i * 2.39996;
      point(ctx, 11 - 90 * u, 56 + 10 * u * u + Math.sin(k + u * 10) * (1 + u * 6),
        .45 + .52 * (.5 + .5 * Math.cos(k)), i % 5 ? '#e8c189' : '#fff2d8', (1 - u) ** 1.8 * .75);
    }
    ctx.globalAlpha = 1;
    const stride = TAU * phase * 5;
    let handX = 69, handY = 30;
    for (const animal of hitch) {
      const beat = Math.sin(stride + animal.offset);
      const collarX = animal.x + 53 * animal.scale, collarY = animal.y + 31 * animal.scale + beat * 2.6;
      rein(ctx, handX, handY, collarX, collarY);
      handX = collarX; handY = collarY;
    }
    ctx.globalAlpha = 1;
    ctx.drawImage(sleigh, 0, 0, 92, 72);
    hitch.forEach((animal, i) => {
      const beat = stride + animal.offset;
      ctx.save();
      ctx.translate(animal.x + 39 * animal.scale, animal.y + 33 * animal.scale + Math.sin(beat) * 2.6);
      ctx.rotate(Math.cos(beat) * .039);
      ctx.scale(animal.scale, animal.scale);
      ctx.drawImage(reindeer[i], -39, -33, 78, 66);
      ctx.restore();
    });
    ctx.restore();
  }

  function paint(ctx, width, height, phase) {
    if (width <= 0 || height <= 0) return;
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, width, height);
    const t = cycle(phase);
    snowfall(ctx, width, height, t);
    ctx.globalCompositeOperation = 'lighter';
    for (const shell of shells) firework(ctx, width, height, t, shell);
    ctx.globalCompositeOperation = 'source-over';
    team(ctx, width, height, t);
    ctx.restore();
  }

  window.NoelNight = {paint, stillPhase: .43, startPhase: .34};
})();
