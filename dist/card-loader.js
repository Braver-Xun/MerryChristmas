(() => {
  "use strict";

  const params = new URLSearchParams(location.search);
  const preview = !params.has("card") && params.get("preview") === "1";

  function checkConfig(config) {
    if (!config || !["recipient", "sender", "message", "theme"].every(key => typeof config[key] === "string")
        || !Array.isArray(config.photos) || config.photos.length < 1 || config.photos.length > 12) {
      throw new Error("invalid-card");
    }
    for (const photo of config.photos) {
      if (typeof photo?.src !== "string") throw new Error("invalid-card");
      const url = new URL(photo.src, location.href);
      const saved = url.origin === location.origin && /^https?:$/.test(url.protocol)
        && url.pathname.startsWith("/api/cards/");
      const staged = preview && url.protocol === "blob:" && url.origin === location.origin;
      if (!saved && !staged) throw new Error("invalid-card");
    }
    return config;
  }

  function fromEditor() {
    if (parent === window || !/^https?:$/.test(location.protocol)) throw new Error("preview-only");
    return new Promise((resolve, reject) => {
      function receive(event) {
        if (event.source !== parent || event.origin !== location.origin ||
            event.data?.type !== "noel-preview-config") return;
        clearTimeout(timer);
        window.removeEventListener("message", receive);
        resolve(event.data.config);
      }
      const timer = setTimeout(() => {
        window.removeEventListener("message", receive);
        reject(new Error("preview-only"));
      }, 15000);
      window.addEventListener("message", receive);
      parent.postMessage({type:"noel-preview-ready"}, location.origin);
    });
  }

  async function load() {
    if (preview) return checkConfig(await fromEditor());
    if (!params.has("card")) return window.CARD_CONFIG;

    const token = params.get("card");
    if (!/^[a-zA-Z0-9_-]{16,128}$/.test(token)) throw new Error("unknown");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch("/api/cards/" + encodeURIComponent(token), {
        cache:"no-store", credentials:"omit", signal:controller.signal
      });
      if (response.status === 410) throw new Error("closed");
      if (response.status === 404) throw new Error("unknown");
      if (!response.ok) throw new Error("unavailable");
      const {config} = await response.json();
      window.addEventListener("pageshow", event => {
        if (event.persisted) location.reload();
      });
      return checkConfig(config);
    } finally {
      clearTimeout(timer);
    }
  }

  function showError(error) {
    const messages = {
      closed:"这封贺卡已到期或已被寄件人撤下。",
      unknown:"找不到这封贺卡，请向寄件人确认收礼链接。",
      "preview-only":"请从制作页点击「预览」打开贺卡。"
    };
    const permanent = Object.hasOwn(messages, error?.message);
    const panel = document.getElementById("card-loading");
    document.querySelector(".experience").hidden = true;
    panel.hidden = false;
    document.getElementById("card-loading-text").textContent = permanent
      ? messages[error.message] : "暂时无法打开贺卡，请稍后重试。";
    const retry = document.getElementById("card-retry");
    retry.hidden = permanent;
    retry.onclick = () => location.reload();
  }

  window.NoelCard = {load, showError, preview};
})();
