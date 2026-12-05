(() => {
  "use strict";

  const $ = selector => document.querySelector(selector);
  const config = window.CARD_CONFIG;
  const photos = config.photos.slice(0, 6);
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const themes = window.NOEL_THEMES;
  const wrapping = {navy:"assets/gift.webp", rose:"assets/gift-rose.webp"};
  const modal = $("#modal");
  const experience = $(".experience");
  const photoView = $(".photo-view");
  const letter = $(".letter");
  const photoCard = $("#photo-card");
  const photoImage = $("#photo-img");
  const primary = $("#primary");
  const options = $("#theme-options");
  const themeTrigger = $("#theme-trigger");
  const tree = window.ChristmasTree.create($("#tree"));
  const opened = new Set();
  let starColor = "229,200,145";
  let state = "arrival";
  let soundEnabled = true;
  let activePhoto = -1;
  let previousFocus;
  let closing = false;
  let operation = 0;
  let flightAnimation;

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
    starColor = rgb(palette.light);
    root.style.setProperty("--sky", palette.sky);
    root.style.setProperty("--sky-rgb", rgb(palette.sky));
    root.style.setProperty("--gold", palette.light);
    root.style.setProperty("--ornament", palette.ornament);
    root.style.setProperty("--glow", starColor);
    root.style.setProperty("--landscape-tint", palette.tint);
    root.style.setProperty("--gift-tone", palette.giftFilter === "none" ? "brightness(1)" : palette.giftFilter);
    document.querySelector('meta[name="theme-color"]').content = palette.sky;
    $("#theme-name").textContent = palette.name;
    $("#parcel img").src = wrapping[palette.wrap];
    themeTrigger.setAttribute("aria-label", "选择配色，当前为" + palette.name);
    options.querySelectorAll("button").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.choice === id)));
    tree.setTheme(id);
    drawNight();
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
      const tip = tree.anchor(index);
      button.style.left = tip.x * 100 + "%";
      button.style.top = tip.y * 100 + "%";
    });
  }
  function addOrnaments() {
    const host = $("#ornaments");
    photos.forEach((photo, i) => {
      const button = document.createElement("button");
      button.className = "ornament";
      button.id = "ornament-" + i;
      button.style.setProperty("--tilt", ([-8,8,-5,5,-9,7][i]) + "deg");
      button.setAttribute("aria-label", "拆开第 " + (i + 1) + " 份照片礼物");
      window.CardOrnaments.mount(button);
      button.addEventListener("click", () => showPhoto(i, button, photo));
      host.append(button);
    });
    positionOrnaments();
  }
  async function openGift() {
    if (state !== "arrival") return;
    changeState("forming");
    chime();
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
    primary.disabled = false;
    $("#status").textContent = "圣诞树已点亮，有 " + photos.length + " 份照片礼物。";
    if (document.activeElement === document.body || document.activeElement === $("#parcel")) primary.focus({preventScroll:true});
  }
  primary.addEventListener("click", () => state === "arrival" ? openGift() : showLetter(primary));
  $("#parcel").addEventListener("click", openGift);
  $("#envelope").addEventListener("click", event => showLetter(event.currentTarget));

  function openModal(label, trigger) {
    closeThemes();
    previousFocus = trigger;
    modal.hidden = false;
    modal.setAttribute("aria-label", label);
    experience.setAttribute("inert", "");
    document.body.classList.add("modal-open");
    $("#dismiss").focus({preventScroll:true});
  }
  function showLetter(trigger) {
    if (state !== "tree") return;
    activePhoto = -1;
    photoView.hidden = true;
    letter.hidden = false;
    letter.scrollTop = 0;
    chapter(2);
    openModal("圣诞来信", trigger);
  }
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
        window.CardOrnaments.hangPhoto(button, photos[i].src);
        frame.style.visibility = "";
        tree.settle(i);
        button.setAttribute("aria-label", "重看第 " + (i+1) + " 张照片");
        opened.add(i);
        $("#status").textContent = "已挂好 " + opened.size + " 张相纸，共 " + photos.length + " 张。";
        if (opened.size === photos.length) $("#intro").textContent = "回忆都已挂好。轻点相纸，还能再看一遍。";
      }
      activePhoto = -1;
    }
    modal.hidden = true;
    if (flightAnimation) {flightAnimation.cancel(); flightAnimation = null}
    experience.removeAttribute("inert");
    document.body.classList.remove("modal-open");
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
    const visible = [...modal.querySelectorAll("button")].filter(el => el.getClientRects().length);
    if (event.shiftKey && document.activeElement === visible[0]) {event.preventDefault();visible.at(-1).focus()}
    else if (!event.shiftKey && document.activeElement === visible.at(-1)) {event.preventDefault();visible[0].focus()}
  });

  // Seed the printed stars so their positions stay fixed when the phone is rotated.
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
  function drawNight() {
    const sky = canvasFrame($("#sky"));
    const magic = canvasFrame($("#magic"));
    const rgb = starColor;
    if (sky) {
      const {ctx,w,h} = sky;
      const rand = randomStream(680);
      for (let i=0;i<Math.min(200,w*.14);i++) {
        const x=rand()*w,y=rand()*h*.79;
        spark(ctx,x,y,.6+rand()**5*3.3,"rgba(" + rgb + "," + (.2+rand()*.52) + ")");
      }
    }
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
  setTheme(config.theme);
  function resizeScene() {
    drawNight();
    positionOrnaments();
  }
  if ("ResizeObserver" in window) new ResizeObserver(resizeScene).observe($("#stage"));
  window.addEventListener("resize", resizeScene, {passive:true});
})();
