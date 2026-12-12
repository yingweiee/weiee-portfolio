// The "see all" switch, and nothing else.
//
// Kept out of bubbles.js on purpose: that file owns pixels and has no
// business holding a button, and kept out of the React bundle because the
// bundle owns #root and this has to sit over the canvas without joining
// that tree. One element, appended to body, talking to one exported call.
(function () {
  "use strict";

  const LABEL_ON  = "See all";
  const LABEL_OFF = "Close";

  function mount() {
    const B = window.ASCIIBubbles;
    if (!B || !B.seeAll) return false;

    const css = document.createElement("style");
    css.textContent = [
      "#see-all{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);",
      "z-index:40;appearance:none;-webkit-appearance:none;cursor:pointer;",
      "font:500 12px/1 ui-monospace,SFMono-Regular,Menlo,monospace;",
      "letter-spacing:.08em;text-transform:uppercase;",
      "color:rgba(244,242,238,.62);background:rgba(244,242,238,.05);",
      "border:1px solid rgba(244,242,238,.14);border-radius:999px;",
      "padding:10px 20px;backdrop-filter:blur(8px);",
      // Colour and border move, nothing that changes the box: a button that
      // resizes under the pointer drags the eye away from nineteen bubbles
      // doing something far more interesting.
      "transition:color .18s ease,background .18s ease,border-color .18s ease}",
      "#see-all:hover{color:rgba(244,242,238,.92);background:rgba(244,242,238,.1);",
      "border-color:rgba(244,242,238,.28)}",
      "#see-all:focus-visible{outline:2px solid rgba(244,242,238,.5);outline-offset:3px}",
      "#see-all[aria-pressed=true]{color:rgba(244,242,238,.95);",
      "background:rgba(244,242,238,.14);border-color:rgba(244,242,238,.4)}",
      "@media (prefers-reduced-motion:reduce){#see-all{transition:none}}"
    ].join("");
    document.head.appendChild(css);

    const b = document.createElement("button");
    b.id = "see-all";
    b.type = "button";
    b.setAttribute("aria-pressed", "false");
    b.textContent = LABEL_ON;

    const sync = (on) => {
      b.setAttribute("aria-pressed", on ? "true" : "false");
      b.textContent = on ? LABEL_OFF : LABEL_ON;
    };
    b.addEventListener("click", () => sync(B.seeAll(!B.seeAll())));
    // Escape closes it, which is what anyone will try first.
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && B.seeAll()) sync(B.seeAll(false));
    });

    document.body.appendChild(b);
    return true;
  }

  // bubbles.js is a plain script above this one, so it is already there;
  // the retry is for the case where load order ever changes.
  if (!mount()) {
    let tries = 0;
    const t = setInterval(() => { if (mount() || ++tries > 40) clearInterval(t); }, 50);
  }
})();
