/* The video and the live tree share one animation clock and ornament layout. */
(() => {
  'use strict';

  const WIDTH = 480, HEIGHT = 672;
  const TREE = { x: 10, y: 86, w: 460, h: 495 };
  const frameRate = 25;
  const scriptURL = document.currentScript?.src || document.baseURI;
  const cancellation = () => new DOMException('已取消生成视频', 'AbortError');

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

  function lettering(config, color) {
    const overlay = surface(WIDTH, HEIGHT);
    const ctx = overlay.getContext('2d');
    ctx.shadowColor = 'rgba(0,0,0,.95)';
    ctx.shadowBlur = 3;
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
    return overlay;
  }

  function drawOrnament(ctx, anchor, asset, opened, size) {
    ctx.save();
    ctx.translate(TREE.x + TREE.w * anchor.x, TREE.y + TREE.h * anchor.y);
    ctx.rotate(anchor.angle * Math.PI / 180);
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

  async function create({config, theme, opened, signal, onProgress}) {
    check(signal);
    onProgress?.(0);
    const id = window.NOEL_THEMES[theme] ? theme : 'midnight';
    const color = window.NOEL_THEMES[id].light;
    const photos = config.photos.slice(0, 12);
    const printWidth = photos.length >= 9 ? 39 : photos.length >= 6 ? 47 : 57;
    const giftWidth = photos.length >= 9 ? 35 : photos.length >= 6 ? 40 : 46;
    const selected = new Set(opened ?? photos.map((_, i) => i));
    const textLayer = lettering(config, color);
    const assets = [];
    let glass;
    for (let i = 0; i < photos.length; i++) {
      if (selected.has(i)) {
        assets.push(await printSurface(photos[i].src, printWidth, signal));
      } else {
        if (!glass) glass = await loadImage(glassSource(), signal);
        assets.push(glass);
      }
    }
    check(signal);
    const fir = surface(TREE.w, TREE.h);
    const player = window.ChristmasTree.createSnapshot(fir, TREE.w, TREE.h, id, photos.length);
    const frame = surface(WIDTH, HEIGHT);
    const ctx = frame.getContext('2d', {alpha: false, willReadFrequently: true});
    const frames = Math.round(window.ChristmasTree.loopDuration * frameRate / 1000);
    function render(phase) {
      // The first frame doubles as the thumbnail in chat and photo albums.
      window.NoelNight.paint(ctx, WIDTH, HEIGHT, phase + window.NoelNight.stillPhase);
      player.draw(phase);
      ctx.drawImage(fir, TREE.x, TREE.y);
      for (let i = 0; i < assets.length; i++) {
        drawOrnament(ctx, player.anchor(i), assets[i], selected.has(i), giftWidth);
      }
      ctx.drawImage(textLayer, 0, 0);
      return ctx.getImageData(0, 0, WIDTH, HEIGHT).data;
    }
    try {
      const workerURL = window.NOEL_VIDEO_WORKER_URL || new URL('video-worker.js', scriptURL).href;
      const worker = new Worker(workerURL);
      let timer;
      let abort;
      try {
        return await new Promise((resolve, reject) => {
          let next = 0;
          const timeout = () => {
            clearTimeout(timer);
            timer = setTimeout(() => reject(new Error('视频编码超时，请重新生成。')), 60000);
          };
          abort = () => reject(cancellation());
          signal?.addEventListener('abort', abort, {once:true});
          worker.onerror = () => reject(new Error('未能载入视频编码器，请用手机浏览器打开后重试。'));
          worker.onmessageerror = () => reject(new Error('未能读取编码结果。'));
          worker.onmessage = ({data}) => {
            try {
              check(signal);
              timeout();
              if (data.type === 'error') throw new Error(data.message);
              if (data.type === 'done') {
                onProgress?.(1);
                resolve(new Blob([data.buffer], {type:'video/mp4'}));
              } else if (data.type === 'ready') {
                onProgress?.(next / (frames + 1));
                if (next === frames) {
                  worker.postMessage({type:'finish'});
                } else {
                  // Transfer one frame at a time so a slow phone never queues an entire movie.
                  const buffer = render(next / frames).buffer;
                  worker.postMessage({type:'frame', buffer}, [buffer]);
                  next++;
                }
              }
            } catch (error) { reject(error); }
          };
          timeout();
          worker.postMessage({type:'start', width:WIDTH, height:HEIGHT, frameRate});
        });
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', abort);
        worker.terminate();
      }
    } finally {
      player.destroy?.();
      for (const canvas of [fir, frame, textLayer, ...assets]) {
        if (canvas instanceof HTMLCanvasElement) canvas.width = canvas.height = 1;
      }
    }
  }

  window.NoelVideo = {create};
})();
