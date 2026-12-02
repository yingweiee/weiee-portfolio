/*  controls.js — the DialKit panel.
 *
 *  Four live dials:
 *    shape        circle, globe or wave
 *    circleSize   how big it is, as a share of the stage
 *    dotSize      the radius of every dot, in css px. All dots are this
 *                 size; it no longer tapers with how much of the shape
 *                 covers a given cell
 *    spacing      the clear gap between neighbouring dots, in css px
 *    bubbleSize   the bubble's radius in css px — an absolute size, not
 *                 a multiple of the dot it grew out of
 *    mode         which of three ways the rest of the grid answers
 *
 *  spacing is a gap, not a cell size, so the grid is derived from the two
 *  together: one cell is a dot across plus a gap. Change the dot size and the
 *  grid opens to match, which is what stops dots ever running into each
 *  other. As a share-of-the-cell value dotSize overlapped by construction
 *  above 0.5, and no spacing could rescue it — the share *was* the overlap.
 *
 *  ascii-wake rebuilds its grid whenever data-dots changes on <html>, so each
 *  dial nudges that attribute and the next frame reads the new values back
 *  out of here.
 */
(function () {
  "use strict";

  // dotSize and spacing are both css px: a dot's radius, and the clear gap
  // between neighbouring dots.
  const DEFAULTS = { shape: "wave",
                     circleSize: 0.32, spacing: 5, dotSize: 3.5,
                     bubbleSize: 61, texture: "lines", lineWidth: 0.85,
                     imageSpacing: 0.15, dotZoom: 1.35, mode: "dock" };
  let values = Object.assign({}, DEFAULTS);

  // The piece reads these every frame. It runs fine with no panel at all —
  // if DialKit fails to load these just stay at the defaults.
  // ascii-wake lays its grid out from a single cell size and derives the
  // column pitch as 0.62 of it, so to leave a given gap between dots we hand
  // back the cell size that produces exactly that.
  const COLUMN_PITCH = 0.62;

  // Everything measured in css px is scaled with the stage. The stage shrinks
  // to fit a phone, and left absolute the dot size and the gaps would not:
  // the same dots at the same size on a third of the area gave a handful of
  // coarse marks instead of the field. Scaled, a phone gets the same
  // composition — the same dot count, the same density — just smaller.
  const stageScale = () => (window.ASCIIStage && window.ASCIIStage.max)
    ? window.ASCIIStage.w / window.ASCIIStage.max : 1;

  window.ASCIIControls = {
    mode: () => values.mode,
    shape: () => values.shape,
    circle: () => values.circleSize,
    spacing: () => (2 * values.dotSize + values.spacing) * stageScale()
                   / COLUMN_PITCH,
    dotRadius: () => Math.max(0.5, values.dotSize * stageScale()),
    bubbleRadius: () => values.bubbleSize * stageScale(),
    // Whether a dot is one filled disc ("solid") or hatched with straight
    // vertical strokes ("lines", as a receipt printer lays ink). The hatch
    // needs room — under about 1.3px of radius a dot has none and is drawn
    // solid regardless.
    texture: () => values.texture,
    lineWidth: () => values.lineWidth,
    // The clear gap between the strokes inside a hovered bead, in css px —
    // a gap, not a pitch, so opening it moves the strokes apart and never
    // makes them any thicker.
    imageSpacing: () => values.imageSpacing,
    // How far every dot in the figure swells while a bubble is up. The dots
    // grow; their positions do not, so the circle keeps its size.
    dotZoom: () => values.dotZoom
  };

  // The panel is a workshop tool, not part of the piece. It opens on a local
  // server and for anyone who asks for it with ?dials, and stays out of the
  // way for everyone else — the values it sets are already the defaults.
  function wanted() {
    const h = location.hostname;
    return /[?&]dials\b/.test(location.search)
      || h === "localhost" || h === "127.0.0.1" || h === "" || h.endsWith(".local");
  }

  // DialKit is 340KB and the panel does not open in production, so it is
  // fetched only when it will actually be used rather than on every visit.
  function loadPanel(start) {
    if (!wanted()) return;
    const css = document.createElement("link");
    css.rel = "stylesheet"; css.href = "/wake/vendor/dialkit/dialkit.css";
    document.head.appendChild(css);
    const js = document.createElement("script");
    js.src = "/wake/vendor/dialkit/dialkit.js";
    js.onload = start;
    document.head.appendChild(js);
  }

  function start() {
    if (!window.DialKit) return;
    DialKit.DialRoot({ position: "bottom-right", theme: "system", defaultOpen: true });

    const dials = DialKit.createDialKit("Dots", {
      shape: { type: "select", default: DEFAULTS.shape,
               options: ["circle", "globe", "wave"] },
      circleSize: [DEFAULTS.circleSize, 0.12, 0.50, 0.01], // share of the stage.
                                                          // 0.5 fills it: the
                                                          // stage is square and
                                                          // a whole dot has to
                                                          // fit inside the edge
      dotSize:    [DEFAULTS.dotSize,    1,    28,  0.1],   // css px radius
      spacing:    [DEFAULTS.spacing,    0,    48,  0.5],   // css px of clear gap
      bubbleSize: [DEFAULTS.bubbleSize, 10,   220, 1],     // css px radius
      texture: { type: "select", default: DEFAULTS.texture,
                 options: ["solid", "lines"] },
      lineWidth:  [DEFAULTS.lineWidth,  0.2,  3,   0.05],  // css px. Stops
                                                           // at 3 because the
                                                           // pitch caps it there
      imageSpacing: [DEFAULTS.imageSpacing, 0, 8, 0.05],   // css px of clear
                                                           // gap between a
                                                           // bead's strokes
      dotZoom:    [DEFAULTS.dotZoom,    1,    2.5, 0.05],  // swell on hover
      mode: {
        type: "select",
        default: DEFAULTS.mode,
        // Short labels: the panel clips anything longer. What each one does
        // is documented beside the maths in bubbles.js.
        options: ["surface", "dock", "recede"]
      }
    });

    // Handy from the console: ASCIIControls.dials.setValue('spacing', 9)
    window.ASCIIControls.dials = dials;

    let tick = 0;
    dials.subscribe((v) => {
      values = v;
      // Redraw the stencil first, then nudge the attribute ascii-wake watches
      // so it rebuilds its grid against the new one and redraws.
      if (window.ASCIIShape) window.ASCIIShape.redraw();
      document.documentElement.setAttribute("data-dots", String(++tick));
      // The label is baked into the element when React first renders it, so
      // it will not follow the shape on its own.
      const node = document.querySelector(".asc");
      if (node && window.ASCIIShape) node.setAttribute("aria-label", window.ASCIIShape.label());
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded",
      function () { loadPanel(start); }, { once: true });
  } else {
    loadPanel(start);
  }
})();
