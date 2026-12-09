window.NoelCard.load().then(function startCard(config) {
  "use strict";

  const $ = selector => document.querySelector(selector);
  $("#card-loading").hidden = true;
  $(".experience").hidden = false;
  const canCopyPreview = !window.NoelCard.preview && /^https?:$/.test(location.protocol);
  const photos = config.photos.slice(0, 12);
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const themes = window.NOEL_THEMES;
  const modal = $("#modal");
  const experience = $(".experience");
  const photoView = $(".photo-view");
  const letter = $(".letter");
  const exportView = $(".export-view");
  const exportPreview = $("#export-preview");
  const inWeChat = /MicroMessenger/i.test(navigator.userAgent);
  const photoCard = $("#photo-card");
  const photoImage = $("#photo-img");
  const primary = $("#primary");
  const options = $("#theme-options");
  const themeTrigger = $("#theme-trigger");
  $("#stage").dataset.count = $("#ornaments").dataset.count = photos.length;
  const tree = window.ChristmasTree.create($("#tree"), photos.length);
  const opened = new Set();
  let state = "arrival";
  let soundEnabled = true;
  let activePhoto = -1;
  let previousFocus;
  let closing = false;
  let operation = 0;
  let flightAnimation;
  let exportJob = null;
  let cachedExport = null;
  let exportSelection = [];
  let exportLink = "";

  $("#recipient").textContent = config.recipient;
  $("#letter-to").textContent = "亲爱的" + config.recipient + "，";
  $("#sender").textContent = config.sender;
  $("#letter-body").textContent = config.message;
  document.title = config.recipient + "，有一份圣诞礼物寄给你 · Noël Post";

  for (const [id, palette] of Object.entries(themes)) {
    const button = $("#theme-option").content.firstElementChild.cloneNode(true);
    button.dataset.choice = id;
    button.style.setProperty("--swatch-sky", palette.sky);
    button.style.setProperty("--swatch-light", palette.light);
    button.style.setProperty("--swatch-ornament", palette.ornament);
    button.querySelector(".choice-name").textContent = palette.name;
    options.append(button);
  }
  function rgb(hex) {
    return hex.slice(1).match(/../g).map(pair => parseInt(pair,16)).join(",");
  }
  function setTheme(next) {
    const id = Object.prototype.hasOwnProperty.call(themes, next) ? next : "midnight";
    const palette = themes[id];
    const root = document.documentElement;
    root.dataset.theme = id;
    root.style.setProperty("--accent", palette.light);
    root.style.setProperty("--accent-rgb", rgb(palette.light));
    root.style.setProperty("--accent-ink", palette.sky);
    root.style.setProperty("--accent-trim", palette.ornament);
    $("#theme-name").textContent = palette.name;
    themeTrigger.setAttribute("aria-label", "选择配色，当前为" + palette.name);
    options.querySelectorAll("button").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.choice === id)));
    tree.setTheme(id);
  }
  function closeThemes() {
    options.hidden = true;
    themeTrigger.setAttribute("aria-expanded", "false");
  }
  themeTrigger.addEventListener("click", () => {
    options.hidden = !options.hidden;
    themeTrigger.setAttribute("aria-expanded", String(!options.hidden));
  });
  options.addEventListener("click", event => {
    const choice = event.target.closest("[data-choice]");
    if (!choice) return;
    setTheme(choice.dataset.choice);
    closeThemes();
    themeTrigger.focus();
  });
  document.addEventListener("click", event => {if (!event.target.closest(".picker")) closeThemes()});
  $("#sound").addEventListener("click", () => {
    soundEnabled = !soundEnabled;
    const sound = $("#sound");
    sound.setAttribute("aria-pressed", String(soundEnabled));
    sound.title = soundEnabled ? "关闭轻铃" : "开启轻铃";
    sound.setAttribute("aria-label", sound.title);
    sound.querySelector("use").setAttribute("href", soundEnabled ? "#i-sound" : "#i-muted");
  });
  function chime() {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!soundEnabled || !Context) return;
    try {
      const context = new Context();
      context.resume().catch(() => {});
      const now = context.currentTime;
      [[1046.5,.105],[2093,.045],[2682,.022]].forEach(([frequency,volume], i) => {
        const voice = context.createOscillator();
        const envelope = context.createGain();
        voice.type = "sine";
        voice.frequency.value = frequency;
        envelope.gain.setValueAtTime(.0001, now);
        envelope.gain.exponentialRampToValueAtTime(volume, now + .012);
        envelope.gain.exponentialRampToValueAtTime(.0001, now + 1.65 - i * .2);
        voice.connect(envelope).connect(context.destination);
        voice.start(now); voice.stop(now + 1.7);
      });
      setTimeout(() => context.close().catch(() => {}), 2100);
    } catch { /* The visual opening also works on devices without audio output. */ }
  }
  function chapter(index) {
    document.querySelectorAll(".chapters li").forEach((item, i) => {
      if (i === index) item.setAttribute("aria-current", "step");
      else item.removeAttribute("aria-current");
    });
  }
  function changeState(value) {state = value; document.body.dataset.state = value}
  function positionOrnaments() {
    $("#ornaments").querySelectorAll(".ornament").forEach((button, index) => {
      window.CardOrnaments.position(button, tree.anchor(index));
    });
  }
  function addOrnaments() {
    const host = $("#ornaments");
    photos.forEach((photo, i) => {
      const button = document.createElement("button");
      button.className = "ornament";
      button.id = "ornament-" + i;
      button.setAttribute("aria-label", "拆开第 " + (i + 1) + " 份照片礼物");
      window.CardOrnaments.mount(button);
      button.addEventListener("click", () => showPhoto(i, button, photo));
      host.append(button);
    });
    positionOrnaments();
  }
  function hangKeepsake(i, button) {
    window.CardOrnaments.hangPhoto(button, photos[i].src);
    button.setAttribute("aria-label", "重看第 " + (i+1) + " 张照片");
    opened.add(i);
    $("#status").textContent = "已挂好 " + opened.size + " 张相纸，共 " + photos.length + " 张。";
    if (opened.size === photos.length) $("#intro").textContent = "回忆都已挂好。轻点相纸，还能再看一遍。";
  }
  async function openGift(playSound = true) {
    if (state !== "arrival") return;
    changeState("forming");
    if (playSound) chime();
    primary.disabled = true;
    $("#parcel").disabled = true;
    $("#primary span").textContent = "正在点亮圣诞树";
    await tree.reveal();
    changeState("tree");
    $(".gift-drop").hidden = true;
    addOrnaments();
    chapter(1);
    $("#intro").textContent = "轻点树上的礼物，把回忆挂上枝头。";
    $("#primary use").setAttribute("href", "#i-mail");
    $("#primary span").textContent = "打开圣诞来信";
    $("#envelope").hidden = false;
    $("#export-tree").hidden = false;
    primary.disabled = false;
    $("#status").textContent = "圣诞树已点亮，有 " + photos.length + " 份照片礼物。";
    if (document.activeElement === document.body || document.activeElement === $("#parcel")) primary.focus({preventScroll:true});
  }
  primary.addEventListener("click", () => state === "arrival" ? openGift() : showLetter(primary));
  $("#parcel").addEventListener("click", () => openGift());
  $("#envelope").addEventListener("click", event => showLetter(event.currentTarget));

  function openModal(label, trigger) {
    closeThemes();
    previousFocus = trigger;
    modal.hidden = false;
    modal.setAttribute("aria-label", label);
    experience.setAttribute("inert", "");
    document.body.classList.add("modal-open");
    tree.setPaused(true);
    syncNight();
    $("#dismiss").focus({preventScroll:true});
  }
  function showLetter(trigger) {
    if (state !== "tree") return;
    activePhoto = -1;
    photoView.hidden = true;
    exportView.hidden = true;
    letter.hidden = false;
    letter.scrollTop = 0;
    chapter(2);
    openModal("圣诞来信", trigger);
  }
  function exportStep(step, text) {
    $("#export-message").textContent = text;
    $("#export-choice").hidden = step !== "choose";
    $("#export-progress").hidden = step !== "creating";
    $("#export-preview").hidden = step !== "ready";
    $("#export-result").hidden = step !== "ready";
    $("#export-copy").hidden = !exportLink || (step !== "ready" && step !== "error");
    $("#export-url").hidden = true;
    $("#export-retry").hidden = step !== "error";
  }
  function showExportResult() {
    const {url, file, filename} = cachedExport;
    const download = $("#export-download");
    const share = $("#export-share");
    download.href = url;
    download.download = filename;
    exportPreview.src = url;
    let shareAvailable = false;
    try { shareAvailable = Boolean(file && navigator.share && navigator.canShare?.({files:[file]})); }
    catch { /* Some embedded browsers reject file sharing. */ }
    share.hidden = !shareAvailable;
    const appleMobile = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const saveViaShare = appleMobile && shareAvailable;
    share.className = saveViaShare ? "primary" : "secondary";
    download.className = saveViaShare ? "secondary" : "primary";
    share.textContent = saveViaShare ? "保存到相册…" : "系统分享";
    let hint = "下载后，可从手机相册选择视频发到朋友圈。";
    if (saveViaShare) hint = "点「保存到相册…」，在系统菜单中选择「存储视频」。";
    else if (appleMobile) hint = "下载后，在「文件」中打开视频，点分享并选择「存储视频」。";
    if (inWeChat && canCopyPreview) {
      hint += " 如果微信没有保存选项，点右上角「…」用浏览器打开。";
    }
    exportStep("ready", hint);
    if (!motion.matches) exportPreview.play().catch(() => {});
    if (!modal.contains(document.activeElement) || !document.activeElement.getClientRects().length) {
      (saveViaShare ? share : download).focus({preventScroll:true});
    }
  }
  async function createExport(indices) {
    const theme = document.documentElement.dataset.theme;
    exportSelection = indices;
    if (canCopyPreview) {
      const link = new URL(location.href);
      const mask = indices.reduce((bits, index) => bits | (1 << index), 0);
      link.hash = "video=" + theme + "." + mask;
      exportLink = link.href;
      if (inWeChat) {
        try { history.replaceState(history.state, "", exportLink); }
        catch { /* The same link is available using the copy button. */ }
      }
    }
    const key = theme + "/" + indices.join(",");
    exportJob?.abort();
    if (cachedExport?.key === key) { showExportResult(); return; }
    const job = new AbortController();
    exportJob = job;
    const progress = $("#export-progress");
    progress.value = 0;
    exportStep("creating", "正在生成 MP4 小视频，请保持页面打开。");
    $("#dismiss").focus({preventScroll:true});
    try {
      const blob = await window.NoelVideo.create({config, theme, opened:indices, signal:job.signal,
        onProgress:value => { if (exportJob === job) progress.value = value; }});
      if (job.signal.aborted) return;
      const name = Array.from(String(config.recipient)).slice(0, 28).join("").replace(/[<>:"/\\|?*\x00-\x1f]/g, "").trim();
      const filename = (name || "我的") + "-圣诞树.mp4";
      let file = null;
      if (typeof File === "function" && navigator.share) {
        try { file = new File([blob], filename, {type:"video/mp4"}); }
        catch { /* Downloading the encoded Blob still works without a File constructor. */ }
      }
      if (cachedExport) URL.revokeObjectURL(cachedExport.url);
      cachedExport = {key, url:URL.createObjectURL(blob), filename, file};
      showExportResult();
    } catch (error) {
      if (job.signal.aborted) return;
      let message = "视频生成失败，请确认照片已加载后重试。";
      if (location.protocol === "file:") message = "请用贺卡的分享网址打开，再生成小视频。";
      else if (exportLink) message += " 也可以复制预览链接，用系统浏览器打开。";
      exportStep("error", message);
    } finally {
      if (exportJob === job) exportJob = null;
    }
  }
  const allPhotoIndices = photos.map((_, index) => index);
  function openExport(selection) {
    if (state !== "tree" || !modal.hidden) return;
    photoView.hidden = true;
    letter.hidden = true;
    exportView.hidden = false;
    openModal("保存圣诞树小视频", $("#export-tree"));
    if (selection || opened.size === photos.length) createExport(selection || allPhotoIndices);
    else {
      const count = opened.size;
      const caption = count ? "树上已挂好 " + count + " 张相纸。" : "树上的礼盒还没有拆开。";
      exportStep("choose", caption + "视频可以保留现在的样子，也可以挂上全部 " + photos.length + " 张照片。");
    }
  }
  $("#export-tree").addEventListener("click", () => openExport());
  $("#export-current").addEventListener("click", () => createExport([...opened].sort((a,b) => a-b)));
  $("#export-all").addEventListener("click", () => createExport(allPhotoIndices));
  $("#export-retry").addEventListener("click", () => createExport(exportSelection));
  $("#export-copy").addEventListener("click", async () => {
    if (!exportLink) return;
    const link = exportLink;
    try {
      await navigator.clipboard.writeText(link);
      $("#export-message").textContent = "链接已复制。用手机浏览器打开，即可生成并保存同一段视频。";
    } catch {
      const input = $("#export-url");
      input.value = link;
      input.hidden = false;
      input.focus();
      input.select();
      $("#export-message").textContent = "长按下方已选中的链接，选择复制。";
    }
  });
  $("#export-share").addEventListener("click", async () => {
    if (!cachedExport?.file) return;
    try { await navigator.share({files:[cachedExport.file]}); }
    catch (error) {
      if (error.name !== "AbortError") {
        $("#export-message").textContent = "系统分享暂时不可用，可以点「下载 MP4 视频」保存。";
      }
    }
  });
  function flyPhoto(from, to, returning) {
    if (motion.matches || !photoCard.animate || !from.width || !to.width) return Promise.resolve();
    const dx = from.left + from.width / 2 - (to.left + to.width / 2);
    const dy = from.top + from.height / 2 - (to.top + to.height / 2);
    const scale = Math.min(from.width/to.width, from.height/to.height);
    const small = "translate(" + dx + "px," + dy + "px) scale(" + scale + ") rotate(-8deg)";
    const full = "rotate(-2deg)";
    const keys = returning ? [{transform:full},{transform:small}] : [{transform:small},{transform:full}];
    flightAnimation = photoCard.animate(keys,{duration:returning?400:500,easing:"cubic-bezier(.22,.72,.25,1)",fill:"both"});
    return flightAnimation.finished.catch(() => {});
  }
  async function showPhoto(i, trigger, photo) {
    if (!modal.hidden) return;
    const stamp = ++operation;
    activePhoto = i;
    photoImage.alt = photo.alt || "我们的圣诞回忆";
    photoImage.src = photo.src;
    letter.hidden = true;
    exportView.hidden = true;
    photoView.hidden = false;
    photoCard.style.visibility = "hidden";
    openModal("第 " + (i+1) + " 张回忆照片", trigger);
    if (photoImage.decode) await photoImage.decode().catch(() => {});
    if (stamp !== operation) return;
    photoCard.style.visibility = "";
    await flyPhoto(trigger.querySelector(".ornament-body").getBoundingClientRect(), photoCard.getBoundingClientRect(), false);
  }
  async function closeModal() {
    if (modal.hidden || closing) return;
    closing = true;
    exportJob?.abort();
    exportJob = null;
    ++operation;
    if (flightAnimation) flightAnimation.cancel();
    if (activePhoto >= 0) {
      const i = activePhoto;
      const button = $("#ornament-" + i);
      if (photoImage.complete && photoImage.naturalWidth) {
        photoCard.style.visibility = "";
        const frame = button.querySelector(".ornament-body");
        frame.style.visibility = "hidden";
        button.classList.add("keepsake");
        await flyPhoto(frame.getBoundingClientRect(), photoCard.getBoundingClientRect(), true);
        hangKeepsake(i, button);
        frame.style.visibility = "";
        tree.settle(i);
      }
      activePhoto = -1;
    }
    modal.hidden = true;
    if (!exportView.hidden && /^#(?:video|gif)=/.test(location.hash)) {
      history.replaceState(history.state, "", location.pathname + location.search);
    }
    exportView.hidden = true;
    exportLink = "";
    if (exportPreview.hasAttribute("src")) {
      exportPreview.pause();
      exportPreview.removeAttribute("src");
      exportPreview.load();
    }
    if (flightAnimation) {flightAnimation.cancel(); flightAnimation = null}
    experience.removeAttribute("inert");
    document.body.classList.remove("modal-open");
    tree.setPaused(false);
    syncNight();
    chapter(1);
    previousFocus?.focus({preventScroll:true});
    closing = false;
  }
  $("#dismiss").addEventListener("click", closeModal);
  $("#paper-return").addEventListener("click", closeModal);
  photoCard.addEventListener("click", closeModal);
  modal.addEventListener("click", event => {if (event.target === modal) closeModal()});
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      if (!modal.hidden) closeModal();
      else if (!options.hidden) {closeThemes();themeTrigger.focus()}
    }
    if (event.key !== "Tab" || modal.hidden) return;
    const visible = [...modal.querySelectorAll("button:not(:disabled), a[href], input, video[controls]")].filter(el => el.getClientRects().length);
    const last = visible[visible.length - 1];
    if (event.shiftKey && document.activeElement === visible[0]) {event.preventDefault();last.focus()}
    else if (!event.shiftKey && document.activeElement === last) {event.preventDefault();visible[0].focus()}
  });

  // The gold dust around the arrival parcel stays in fixed positions.
  function randomStream(seed) {
    return () => {seed = (Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296};
  }
  function canvasFrame(canvas) {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w*dpr);canvas.height = Math.round(h*dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx || !w || !h) return null;
    ctx.setTransform(dpr,0,0,dpr,0,0);
    return {ctx,w,h};
  }
  function spark(ctx,x,y,r,color) {
    ctx.fillStyle = color;
    ctx.beginPath();ctx.moveTo(x,y-r);
    ctx.quadraticCurveTo(x+r*.08,y-r*.1,x+r*.69,y);
    ctx.quadraticCurveTo(x+r*.08,y+r*.1,x,y+r);
    ctx.quadraticCurveTo(x-r*.08,y+r*.1,x-r*.69,y);
    ctx.quadraticCurveTo(x-r*.08,y-r*.1,x,y-r);ctx.fill();
  }
  function drawParcelDust() {
    const magic = canvasFrame($("#magic"));
    const rgb = "229,200,145";
    if (!magic) return;
    const {ctx,w,h} = magic;
    const rand = randomStream(2525);
    // A tilted ring of gold dust around the parcel, with a gap across the velvet.
    function orbit(t) {
      const x = Math.cos(t) * .423, y = Math.sin(t) * .118;
      return [(x + .5)*w, (.57 + y - x*.43)*h];
    }
    for (let i=0;i<1260;i++) {
      const t = rand()*Math.PI*2;
      const [x,y] = orbit(t);
      if (Math.sin(t)<0 && x>w*.27 && x<w*.73) continue;
      const spread = (rand()+rand()+rand()-1.5);
      const alpha = .12+rand()**2*.68;
      ctx.fillStyle = "rgba("+rgb+","+alpha+")";
      ctx.beginPath();ctx.arc(x+spread*w*.027,y+(rand()+rand()-1)*h*.029,.3+rand()**3*1.05,0,Math.PI*2);ctx.fill();
    }
    for(let i=0;i<84;i++){
      const a=rand()*Math.PI*2, radius=.34+rand()*.16;
      const x=(.5+Math.cos(a)*radius)*w,y=(.48+Math.sin(a)*radius*.89)*h;
      if(i%9===0) spark(ctx,x,y,3+rand()*6,"rgba("+rgb+",.92)");
      else{ctx.fillStyle="rgba("+rgb+","+(.2+rand()*.65)+")";ctx.beginPath();ctx.arc(x,y,.45+rand()*.8,0,Math.PI*2);ctx.fill()}
    }
  }

  const sky = $("#sky");
  const nightContext = sky.getContext("2d", {alpha:false});
  const nightPeriod = 9600;
  let nightElapsed = window.NoelNight.startPhase * nightPeriod;
  let nightStart = null;
  let nightFrame = 0, nightPaintedAt = -Infinity;
  let skyWidth = 0, skyHeight = 0;

  function paintNight(now) {
    if (!nightContext || !skyWidth || !skyHeight) return;
    const elapsed = nightElapsed + (nightStart === null ? 0 : now - nightStart);
    const phase = motion.matches ? window.NoelNight.stillPhase : (elapsed % nightPeriod) / nightPeriod;
    window.NoelNight.paint(nightContext, skyWidth, skyHeight, phase);
  }
  function animateNight(now) {
    if (document.hidden || !modal.hidden || motion.matches) {
      syncNight();
      return;
    }
    if (now - nightPaintedAt >= 32) {
      paintNight(now);
      nightPaintedAt = now;
    }
    nightFrame = requestAnimationFrame(animateNight);
  }
  function syncNight() {
    if (!nightContext) return;
    const now = performance.now();
    if (document.hidden || !modal.hidden || motion.matches) {
      cancelAnimationFrame(nightFrame);
      nightFrame = 0;
      if (nightStart !== null) nightElapsed += now - nightStart;
      nightStart = null;
      if (motion.matches && !document.hidden) paintNight(now);
    } else if (!nightFrame) {
      nightStart = now;
      nightPaintedAt = -Infinity;
      nightFrame = requestAnimationFrame(animateNight);
    }
  }
  function resizeNight() {
    if (!nightContext) return;
    skyWidth = sky.clientWidth;
    skyHeight = sky.clientHeight;
    if (!skyWidth || !skyHeight) return;
    const scale = Math.min(devicePixelRatio || 1, 1.75, Math.sqrt(2400000 / (skyWidth * skyHeight)));
    const w = Math.round(skyWidth * scale), h = Math.round(skyHeight * scale);
    if (sky.width !== w || sky.height !== h) {
      sky.width = w;
      sky.height = h;
    }
    nightContext.setTransform(w / skyWidth,0,0,h / skyHeight,0,0);
    paintNight(performance.now());
  }
  setTheme(config.theme);
  resizeNight();
  syncNight();
  document.addEventListener("visibilitychange", syncNight);
  if (motion.addEventListener) motion.addEventListener("change", syncNight);
  else motion.addListener(syncNight);
  function resizeScene() {
    drawParcelDust();
    positionOrnaments();
  }
  resizeScene();
  if ("ResizeObserver" in window) {
    new ResizeObserver(resizeScene).observe($("#stage"));
    new ResizeObserver(resizeNight).observe(sky);
  }
  window.addEventListener("resize", () => {resizeNight(); resizeScene();}, {passive:true});
  window.addEventListener("pagehide", event => {
    if (!event.persisted) {
      exportJob?.abort();
      if (cachedExport) URL.revokeObjectURL(cachedExport.url);
    }
  });
  const shared = /^#(?:video|gif)=([a-z]+)\.(\d{1,4})$/.exec(location.hash);
  if (shared && Object.prototype.hasOwnProperty.call(themes, shared[1]) && Number(shared[2]) < (1 << photos.length)) {
    const selected = allPhotoIndices.filter(i => Number(shared[2]) & (1 << i));
    setTheme(shared[1]);
    openGift(false).then(() => {
      selected.forEach(i => hangKeepsake(i, $("#ornament-" + i)));
      openExport(selected);
    });
  }
}).catch(window.NoelCard.showError);
