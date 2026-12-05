/* Render a shareable postcard locally. The scene and the GIF use one fixed clock. */
(() => {
  'use strict';

  const WIDTH = 480, HEIGHT = 672;
  const TREE = { x: 10, y: 86, w: 460, h: 495 };
  const FRAMES = 48;
  const CLEAR = 256, END = 257, TRANSPARENT = 255;
  const TILT = [-8, 8, -5, 5, -9, 7];
  const pause = () => new Promise(resolve => setTimeout(resolve, 0));
  const cancellation = () => new DOMException('已取消生成动图', 'AbortError');

  function check(signal) {
    if (signal?.aborted) throw cancellation();
  }

  function surface(w, h) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    return canvas;
  }

  function loadImage(src, signal) {
    check(signal);
    return new Promise((resolve, reject) => {
      const image = new Image();
      function cleanup() {
        signal?.removeEventListener('abort', abort);
        image.onload = image.onerror = null;
      }
      function abort() {
        cleanup();
        image.removeAttribute('src');
        reject(cancellation());
      }
      image.onload = () => { cleanup(); resolve(image); };
      image.onerror = () => { cleanup(); reject(new Error('贺卡图片未能载入，请稍后重试。')); };
      signal?.addEventListener('abort', abort, { once: true });
      if (/^https?:/i.test(src) && new URL(src).origin !== location.origin) image.crossOrigin = 'anonymous';
      image.src = src;
    });
  }

  // Draw the same gold-and-glass SVG used on the live tree. A self-contained
  // SVG image needs literal paint colors and its own gradient definitions.
  function glassSource() {
    const defs = document.querySelector('.ornament-library defs');
    if (!defs) throw new Error('请先拆开圣诞礼物。');
    const paints = { gold: '#e5c891', sky: '#091626', ornament: '#bc945b' };
    const body = defs.outerHTML.replace(/var\(--(gold|sky|ornament)\)/g, (_, key) => paints[key]);
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="144" height="160" viewBox="0 0 72 80">' +
      body + '<use href="#glass-present" width="72" height="80"/></svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  async function printSurface(src, paperWidth, signal) {
    const photo = await loadImage(src, signal);
    const border = 3, bottom = 10;
    const ratio = photo.naturalWidth / photo.naturalHeight;
    const innerWidth = Math.max(30, Math.min(paperWidth - border * 2, (paperWidth - 6) * ratio));
    const innerHeight = Math.max(22, Math.min(paperWidth - 6, innerWidth / ratio));
    const print = surface(Math.ceil(innerWidth + 2 * border), Math.ceil(innerHeight + border + bottom));
    const p = print.getContext('2d');
    p.fillStyle = '#f8f1df';
    p.fillRect(0, 0, print.width, print.height);
    const scale = Math.min(innerWidth / photo.naturalWidth, innerHeight / photo.naturalHeight);
    const w = photo.naturalWidth * scale, h = photo.naturalHeight * scale;
    p.imageSmoothingQuality = 'high';
    p.drawImage(photo, border + (innerWidth - w) / 2, border + (innerHeight - h) / 2, w, h);
    return print;
  }

  function drawName(ctx, name, y) {
    const chars = Array.from(String(name).replace(/\s+/g, ' ').trim());
    const lines = [''];
    const limit = WIDTH - 68;
    for (const char of chars) {
      const i = lines.length - 1;
      if (ctx.measureText(lines[i] + char).width <= limit) lines[i] += char;
      else if (i === 0) lines.push(char);
      else {
        const last = Array.from(lines[i]);
        while (last.length && ctx.measureText(last.join('') + '…').width > limit) last.pop();
        lines[i] = last.join('') + '…';
        break;
      }
    }
    lines.forEach((line, i) => ctx.fillText(line, WIDTH / 2, y + i * 18));
  }

  async function backdrop(config, color, signal) {
    const back = surface(WIDTH, HEIGHT);
    const ctx = back.getContext('2d', { alpha: false });
    const css = getComputedStyle(document.querySelector('.landscape')).backgroundImage;
    const url = /^url\(["']?(.*?)["']?\)$/.exec(css)?.[1];
    if (!url) throw new Error('雪景图片未能载入。');
    const image = await loadImage(url, signal);
    const scale = Math.max(WIDTH / image.naturalWidth, HEIGHT / image.naturalHeight);
    const w = image.naturalWidth * scale, h = image.naturalHeight * scale;
    ctx.drawImage(image, (WIDTH - w) * .63, HEIGHT - h, w, h);
    const veil = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    veil.addColorStop(0, 'rgba(4,12,24,.48)');
    veil.addColorStop(.29, 'rgba(4,12,24,.06)');
    veil.addColorStop(.73, 'rgba(4,12,24,.09)');
    veil.addColorStop(1, 'rgba(4,12,24,.90)');
    ctx.fillStyle = veil;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#faf2de';
    ctx.font = 'italic 39px Georgia, "Times New Roman", serif';
    ctx.fillText('Merry Christmas', WIDTH / 2, 66);
    ctx.fillStyle = color;
    ctx.font = '16px "Songti SC", "SimSun", serif';
    drawName(ctx, '寄给 ' + config.recipient, 99);
    ctx.strokeStyle = 'rgba(229,200,145,.68)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(184, 589.5); ctx.lineTo(227, 589.5);
    ctx.moveTo(253, 589.5); ctx.lineTo(296, 589.5);
    ctx.stroke();
    ctx.fillStyle = '#e5c891';
    ctx.beginPath();
    ctx.moveTo(240, 585); ctx.lineTo(243, 590);
    ctx.lineTo(240, 595); ctx.lineTo(237, 590); ctx.closePath(); ctx.fill();
    ctx.fillStyle = color;
    ctx.font = '17px "Songti SC", "SimSun", serif';
    drawName(ctx, config.sender + ' 寄', 620);
    ctx.fillStyle = '#d7d1c3';
    ctx.font = '12px Georgia, serif';
    ctx.fillText('Noël Post   ·   ' + (config.date || 'December 25'), WIDTH / 2, 657, WIDTH - 60);
    return back;
  }

  function drawOrnament(ctx, anchor, angle, asset, opened, size) {
    ctx.save();
    ctx.translate(TREE.x + TREE.w * anchor.x, TREE.y + TREE.h * anchor.y);
    ctx.rotate((angle + anchor.angle) * Math.PI / 180);
    ctx.strokeStyle = '#cfac70';
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 9); ctx.stroke();
    if (opened) {
      ctx.shadowColor = 'rgba(3,9,17,.74)';
      ctx.shadowOffsetY = 2; ctx.shadowBlur = 2;
      ctx.drawImage(asset, -asset.width / 2, 9);
      ctx.shadowBlur = ctx.shadowOffsetY = 0;
      ctx.fillStyle = '#bc945b';
      ctx.beginPath(); ctx.arc(0, 10.8, 1.8, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.drawImage(asset, -size / 2, 7, size, size * 80 / 72);
    }
    ctx.restore();
  }

  // Build one palette from the fully composed first frame, so a photograph
  // or patch of sky keeps the same indexed colors throughout the animation.
  const bin = (r, g, b) => ((r >>> 3) << 11) | ((g >>> 2) << 5) | (b >>> 3);
  function makePalette(data) {
    const count = new Uint32Array(65536);
    const red = new Float64Array(count.length), green = red.slice(), blue = red.slice();
    for (let i = 0; i < data.length; i += 4) {
      const k = bin(data[i], data[i+1], data[i+2]);
      count[k]++; red[k] += data[i]; green[k] += data[i+1]; blue[k] += data[i+2];
    }
    const colors = [];
    for (let i = 0; i < count.length; i++) {
      if (count[i]) colors.push([red[i] / count[i], green[i] / count[i], blue[i] / count[i], Math.sqrt(count[i])]);
    }
    function box(values) {
      let weight = 0;
      const low = [255,255,255], high = [0,0,0];
      for (const rgb of values) {
        weight += rgb[3];
        for (let c = 0; c < 3; c++) {
          low[c] = Math.min(low[c], rgb[c]);
          high[c] = Math.max(high[c], rgb[c]);
        }
      }
      const ranges = high.map((v, c) => (v - low[c]) * [1, 1.15, .9][c]);
      const range = Math.max(...ranges);
      return { values, weight, axis: ranges.indexOf(range), score: weight * range };
    }
    const boxes = [box(colors)];
    while (boxes.length < TRANSPARENT) {
      let index = 0;
      for (let i = 1; i < boxes.length; i++) if (boxes[i].score > boxes[index].score) index = i;
      const {values, weight, axis} = boxes[index];
      if (values.length < 2) break;
      values.sort((a,b) => a[axis] - b[axis]);
      let n = 0, sum = 0;
      while (n < values.length - 1 && sum < weight / 2) sum += values[n++][3];
      boxes[index] = box(values.slice(0, n));
      boxes.push(box(values.slice(n)));
    }
    const rgb = new Uint8Array(768);
    boxes.forEach(({values, weight}, i) => {
      for (let c = 0; c < 3; c++) {
        const sum = values.reduce((total, v) => total + v[c] * v[3], 0);
        rgb[i * 3 + c] = Math.round(sum / weight);
      }
    });
    const lookup = new Int16Array(65536).fill(-1);
    function index(r, g, b) {
      const key = bin(r, g, b);
      if (lookup[key] >= 0) return lookup[key];
      // Use the midpoint of a bin for consistent quantization across frames.
      r = count[key] ? red[key] / count[key] : (r & 248) + 4;
      g = count[key] ? green[key] / count[key] : (g & 252) + 2;
      b = count[key] ? blue[key] / count[key] : (b & 248) + 4;
      let nearest = 0, distance = Infinity;
      for (let i = 0; i < boxes.length; i++) {
        const dr = r - rgb[i*3], dg = g - rgb[i*3+1], db = b - rgb[i*3+2];
        const d = 2 * dr*dr + 3 * dg*dg + 2 * db*db;
        if (d < distance) { distance = d; nearest = i; }
      }
      lookup[key] = nearest;
      return nearest;
    }
    return { rgb, index };
  }

  const word = n => [n & 255, n >>> 8];
  const ascii = text => Array.from(text, c => c.charCodeAt(0));

  // GIF LZW packs variable-width codes least-significant bit first. Write
  // the width change one dictionary insertion late to match the decoder.
  function compress(pixels) {
    const out = new Uint8Array(pixels.length * 2 + 1024);
    const dictionary = new Map();
    let offset = 0, block = 0, blockHead = 0, bits = 0, pending = 0;
    let width = 9, next = END + 1;
    function byte(value) {
      if (!block) blockHead = offset++;
      out[offset++] = value;
      out[blockHead] = ++block;
      if (block === 255) block = 0;
    }
    function code(value) {
      pending |= value << bits;
      bits += width;
      while (bits >= 8) { byte(pending & 255); pending >>>= 8; bits -= 8; }
    }
    function advanceWidth() {
      if (next === (1 << width) && width < 12) width++;
    }
    code(CLEAR);
    let prefix = pixels[0];
    for (let i = 1; i < pixels.length; i++) {
      const symbol = pixels[i], key = prefix * 256 + symbol;
      const run = dictionary.get(key);
      if (run !== undefined) { prefix = run; continue; }
      code(prefix);
      advanceWidth();
      if (next < 4096) dictionary.set(key, next++);
      else {
        code(CLEAR); dictionary.clear(); next = END + 1; width = 9;
      }
      prefix = symbol;
    }
    code(prefix); advanceWidth(); code(END);
    if (bits) byte(pending & 255);
    out[offset++] = 0;
    return out.slice(0, offset);
  }

  // Subsequent frames only replace changed opaque pixels. Transparent pixels
  // retain the previous composite, including the unchanged scenery and type.
  function encodeFrame(chunks, indices, prev, delay) {
    let left = 0, top = 0, right = WIDTH-1, bottom = HEIGHT-1;
    if (prev) {
      left = WIDTH; top = HEIGHT; right = bottom = -1;
      for (let y = 0; y < HEIGHT; y++) for (let x = 0; x < WIDTH; x++) {
        const i = y * WIDTH + x;
        if (indices[i] === prev[i]) continue;
        left = Math.min(left,x); right = Math.max(right,x);
        top = Math.min(top,y); bottom = Math.max(bottom,y);
      }
      if (right < 0) left = top = right = bottom = 0;
    }
    const w = right-left+1, h = bottom-top+1;
    let pixels = indices;
    if (prev) {
      pixels = new Uint8Array(w*h);
      let to = 0;
      for (let y = top; y <= bottom; y++) for (let x = left; x <= right; x++) {
        const i = y * WIDTH + x;
        pixels[to++] = prev[i] === indices[i] ? TRANSPARENT : indices[i];
      }
    }
    chunks.push(Uint8Array.from([
      0x21, 0xf9, 4, prev ? 5 : 4, ...word(delay), TRANSPARENT, 0,
      0x2c, ...word(left), ...word(top), ...word(w), ...word(h), 0, 8
    ]), compress(pixels));
  }

  async function create({config, theme, opened, signal, onProgress}) {
    check(signal);
    onProgress?.(0);
    const id = window.NOEL_THEMES[theme] ? theme : 'midnight';
    const color = window.NOEL_THEMES[id].light;
    const photos = config.photos.slice(0, 6);
    const selected = new Set(opened ?? photos.map((_, i) => i));
    const back = await backdrop(config, color, signal);
    const assets = [];
    let glass;
    for (let i = 0; i < photos.length; i++) {
      if (selected.has(i)) {
        assets.push(await printSurface(photos[i].src, photos.length > 3 ? 54 : 66, signal));
      } else {
        if (!glass) glass = await loadImage(glassSource(), signal);
        assets.push(glass);
      }
    }
    check(signal);
    const fir = surface(TREE.w, TREE.h);
    const player = window.ChristmasTree.createSnapshot(fir, TREE.w, TREE.h, id);
    const frame = surface(WIDTH, HEIGHT);
    const ctx = frame.getContext('2d', {alpha: false, willReadFrequently: true});
    const delay = Math.round(window.ChristmasTree.loopDuration / FRAMES / 10);
    const chunks = [];
    let palette, previous;
    try {
      for (let n = 0; n < FRAMES; n++) {
        check(signal);
        const phase = n / FRAMES;
        player.draw(phase);
        ctx.drawImage(back, 0, 0);
        ctx.drawImage(fir, TREE.x, TREE.y);
        for (let i = 0; i < assets.length; i++) {
          drawOrnament(ctx, player.anchor(i, phase), TILT[i], assets[i], selected.has(i), 46);
        }
        const data = ctx.getImageData(0, 0, WIDTH, HEIGHT).data;
        if (!palette) {
          palette = makePalette(data);
          chunks.push(Uint8Array.from([...ascii('GIF89a'), ...word(WIDTH), ...word(HEIGHT), 0xf7, 0, 0]),
            palette.rgb, Uint8Array.from([0x21, 0xff, 11, ...ascii('NETSCAPE2.0'), 3, 1, 0, 0, 0]));
        }
        const indexed = new Uint8Array(WIDTH * HEIGHT);
        for (let i = 0, j = 0; i < data.length; i += 4, j++) {
          indexed[j] = palette.index(data[i], data[i+1], data[i+2]);
        }
        encodeFrame(chunks, indexed, previous, delay);
        previous = indexed;
        onProgress?.((n + 1) / FRAMES);
        await pause();
      }
      check(signal);
      chunks.push(Uint8Array.of(0x3b));
      return new Blob(chunks, { type: 'image/gif' });
    } finally {
      player.destroy?.();
      for (const canvas of [fir, frame, back, ...assets]) {
        if (canvas instanceof HTMLCanvasElement) canvas.width = canvas.height = 1;
      }
    }
  }

  window.NoelGif = {create};
})();
