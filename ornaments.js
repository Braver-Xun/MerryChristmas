(() => {
  "use strict";

  // One optical model for all sizes. Translucent faces let the lit boughs show through the glass.
  const glassLibrary = `
    <svg class="ornament-library" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false" width="0" height="0">
      <defs>
        <linearGradient id="glass-front" x1="0" y1="0" x2="1" y2=".85" gradientUnits="objectBoundingBox">
          <stop stop-color="#fff" stop-opacity=".68"/>
          <stop offset=".13" stop-color="var(--ornament)" stop-opacity=".52"/>
          <stop offset=".4" stop-color="var(--sky)" stop-opacity=".46"/>
          <stop offset=".7" stop-color="var(--ornament)" stop-opacity=".23"/>
          <stop offset="1" stop-color="#fff" stop-opacity=".72"/>
        </linearGradient>
        <linearGradient id="glass-side" x1="0" y1=".2" x2="1" y2=".9">
          <stop stop-color="var(--sky)" stop-opacity=".62"/>
          <stop offset=".65" stop-color="var(--ornament)" stop-opacity=".53"/>
          <stop offset="1" stop-color="#fff" stop-opacity=".87"/>
        </linearGradient>
        <linearGradient id="glass-metal" x1="0" y1="1" x2=".87" y2="0">
          <stop stop-color="var(--ornament)"/>
          <stop offset=".22" stop-color="var(--gold)"/>
          <stop offset=".4" stop-color="#fff8e7"/>
          <stop offset=".48" stop-color="var(--ornament)"/>
          <stop offset=".7" stop-color="var(--gold)"/>
          <stop offset="1" stop-color="#fff"/>
        </linearGradient>
        <symbol id="glass-present" viewBox="0 0 72 80">
          <g stroke-linejoin="round" stroke-linecap="round">
            <!-- The soldered eye is on top of the bow, at the centre of the silk cord. -->
            <ellipse cx="36" cy="6" rx="2.8" ry="4.4" fill="none" stroke="url(#glass-metal)" stroke-width="1.8"/>
            <path d="M36 9.5v8" stroke="var(--gold)" stroke-width="1.6"/>
            <!-- Three planes of pale, bevelled glass, with the back edges etched inside the box. -->
            <path d="m8.5 36.5 31.8 7.8v30.2L9.7 64Z" fill="url(#glass-front)" stroke="var(--gold)" stroke-width="1.25"/>
            <path d="m40.3 44.3 22.6-12.1-1 29.5-21.6 12.8Z" fill="url(#glass-side)" stroke="var(--gold)" stroke-width="1.35"/>
            <path d="m11.9 41.7.9 19.5 24.8 8.5M43 68.7l16.1-9.4.9-21" fill="none" stroke="#fff" stroke-opacity=".59" stroke-width="1.15"/>
            <path d="m12 42 18 5-16.5 9.2Zm31 4.5 16-7.8-.3 6.2L43 57Z" fill="#fff" opacity=".23"/>
            <path d="m13 61 23-10.6 22.8 9.2m-22.8-9.2V39.5" fill="none" stroke="var(--ornament)" stroke-opacity=".55" stroke-width=".9"/>
            <!-- Thin foil band around the lid and a narrower band across its top. -->
            <path d="m6.9 32 22.7-10.8 35 6.7-24 13.2Z" fill="url(#glass-front)" stroke="url(#glass-metal)" stroke-width="1.8"/>
            <path d="m6.9 32 .2 6.6 33.4 9.2 24.1-13.4v-6.5L40.6 41.1Z" fill="url(#glass-side)" stroke="url(#glass-metal)" stroke-width="1.65"/>
            <path d="m22.1 36.3 4.9 1.4.1 32.3-4.6-1.6Z" fill="url(#glass-metal)"/>
            <path d="m50 35.9 4.4-2.4-.7 33.1-4.2 2.5Z" fill="url(#glass-metal)"/>
            <path d="m19.8 25.8 4.8-2.2 29.8 9.9-4.4 2.4Z" fill="var(--gold)"/>
            <path d="m22.1 36.3 20.8-12.6 5.4 1L27 37.7Z" fill="url(#glass-metal)"/>
            <!-- Convex, folded ribbon, with transparent centres inside the two loops. -->
            <path d="M35.8 25C26 24 15 19 16.1 12.7c1.5-7.4 15.9-4.5 19.7 12.3ZM36 24.5c2.4-12.1 10.1-20.6 15.1-15.4 5 5.1-4.7 13.6-15.1 15.4Z" fill="none" stroke="url(#glass-metal)" stroke-width="4.5"/>
            <path d="M35.8 25c-6.1-2.1-11-7.2-15.1-8.9m15.9 8.1c5.7-3.3 8.4-9.5 12.7-10.7" fill="none" stroke="var(--ornament)" stroke-width="1.9"/>
            <path d="M35.2 24c-6.5.3-10.5 2.8-15.8 6.9l5.9.1 1.7 3.1c1.5-4.4 5.6-7 9.5-7.1Zm1.2.7c4.9 1.5 10 4.9 12.6 9.6l.4-4.3 4.4-.9c-5.4-3.7-11.2-5.3-16.1-6Z" fill="url(#glass-metal)"/>
            <ellipse cx="36" cy="24.8" rx="4.2" ry="3.7" fill="url(#glass-metal)"/>
            <path d="m8.6 33.4 11.8 3.1m21.4 7.7 10.7-5.8m-12.2 9.1v23.2" fill="none" stroke="#fff" stroke-opacity=".84" stroke-width="1.25"/>
            <path d="m14 44 .8 3.2 2.9 1.1-2.9.3-1.1 3.1-.7-3.4-2.7-.9 2.7-.5Z" fill="#fffdf3" opacity=".9"/>
          </g>
        </symbol>
      </defs>
    </svg>`;

  let installed = false;
  function installLibrary() {
    if (installed) return;
    document.body.insertAdjacentHTML("afterbegin", glassLibrary);
    document.querySelector("#tree").addEventListener("tree-breeze", event => {
      event.detail.forEach(({dx, dy, angle}, index) => {
        const hanging = document.getElementById("ornament-" + index)?.firstElementChild;
        if (hanging) hanging.style.transform = "translate(" + dx.toFixed(2) + "px," +
          dy.toFixed(2) + "px) rotate(calc(var(--tilt, 0deg) + " + angle.toFixed(2) + "deg))";
      });
    });
    document.querySelector("#tree").addEventListener("tree-tip-motion", event => {
      const {index, dy} = event.detail;
      const button = document.getElementById("ornament-" + index);
      if (button) button.style.setProperty("--ornament-dip", dy + "px");
    });
    installed = true;
  }

  function mount(button) {
    installLibrary();
    button.type = "button";
    button.classList.remove("keepsake");
    button.innerHTML = `<span class="ornament-hanging" aria-hidden="true">
      <span class="ornament-body"><svg viewBox="0 0 72 80" focusable="false"><use href="#glass-present"/></svg></span>
    </span>`;
  }

  function hangPhoto(button, photoSrc) {
    const body = button.querySelector(".ornament-body");
    const hanging = button.querySelector(".ornament-hanging");
    let image = body.querySelector("img");
    if (!image) {
      image = document.createElement("img");
      image.alt = "";
      image.draggable = false;
      body.replaceChildren(image);
    }
    if (image.getAttribute("src") !== photoSrc) image.src = photoSrc;
    button.classList.add("keepsake");
    if (hanging.animate && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      // Gravity swings the keepsake about its cord while the branch supplies the vertical motion.
      hanging.animate([
        {rotate:"0deg"}, {rotate:"4deg", offset:.22}, {rotate:"-2deg", offset:.5},
        {rotate:"1deg", offset:.73}, {rotate:"0deg"}
      ], {duration:740, easing:"ease-in-out"});
    }
  }

  window.CardOrnaments = {mount, hangPhoto};
})();
