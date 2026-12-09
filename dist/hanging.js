(() => {
  'use strict';
  const stage = document.getElementById('stage'), host = document.getElementById('ornaments');
  const canvas = document.getElementById('tree'), counts = document.getElementById('counts');
  const caption = document.getElementById('arrangement');
  let count = 3, width = 0, height = 0, player;

  function draw() {
    const w = Math.round(canvas.clientWidth), h = Math.round(canvas.clientHeight);
    if (!w || !h || (player && w === width && h === height)) return;
    width = w; height = h;
    player = window.ChristmasTree.createSnapshot(canvas, w, h, 'midnight', count);
    player.draw(0);
    Array.from(host.children).forEach((button, i) => window.CardOrnaments.position(button, player.anchor(i)));
  }
  function show(n) {
    count = n;
    stage.dataset.count = host.dataset.count = String(n);
    host.replaceChildren();
    for (let i = 0; i < n; i++) {
      const button = document.createElement('button');
      button.className = 'ornament';
      button.setAttribute('aria-label', '第 ' + (i + 1) + ' 张照片的挂位');
      button.setAttribute('aria-pressed', 'false');
      window.CardOrnaments.mount(button);
      host.append(button);
    }
    player = null;
    draw();
    caption.textContent = n + ' 张照片 · ' + n + ' 个礼盒';
  }
  for (let n = 3; n <= 12; n++) {
    const label = document.createElement('label'), radio = document.createElement('input');
    const text = document.createElement('span');
    radio.type = 'radio'; radio.name = 'count'; radio.value = String(n);
    radio.setAttribute('aria-label', n + ' 张'); radio.checked = n === count;
    radio.addEventListener('change', () => show(n));
    text.textContent = n;
    label.append(radio, text); counts.append(label);
  }
  host.addEventListener('click', event => {
    const button = event.target.closest('.ornament');
    if (!button) return;
    const boxes = Array.from(host.children);
    boxes.forEach(box => box.setAttribute('aria-pressed', String(box === button)));
    caption.textContent = '第 ' + (boxes.indexOf(button) + 1) + ' 张照片 · 共 ' + count + ' 张';
  });
  show(count);
  if (window.ResizeObserver) new ResizeObserver(draw).observe(stage);
  else window.addEventListener('resize', draw);
})();
