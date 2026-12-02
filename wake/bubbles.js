/*  bubbles.js — hover a dot and it becomes a glass bead.
 *
 *  The dot under the pointer grows out of itself into a bead, and the dots
 *  around it are pushed aside to make room. Nothing is magnified: the bead is
 *  a solid object that takes up space in the grid, not a lens laid over it.
 *
 *  The shading follows the layer stack used by studio.jiiwon.com/guseul:
 *  glass milk, top wash, inner shade, rim / hard rim / CA rim, specular and a
 *  contact shadow. The edge is the tell — a soft darkening ramp, then a crisp
 *  bright band at about 0.8 of the radius, then a thin dark ring with a cool
 *  fringe right at the silhouette.
 *
 *  ascii-wake.js drives it three times a frame:
 *    begin(ctx, state, opts)      once, before the dot grid is drawn
 *    dot(ctx, x, y, r, cell)      for every dot, to push it out of the way
 *    render(ctx, state, opts)     once, after, to paint the beads on top
 */
(function () {
  "use strict";

  // ---- placement ----------------------------------------------------------
  // Every dot you pass over becomes its own bubble, in place. They are small —
  // a few times the dot they replace — so the grid keeps its shape and you
  // just carry a little cluster of glass around with you.
  const REACH    = 15;   // css px — how far from the pointer dots bubble up
  const SWELL    = 2.0;  // fallback multiple, used only when no panel is
                         // loaded; the bubbleSize dial gives an absolute px
                         // radius and takes precedence.
  const MIN_R    = 4.5;  // css px — floor, or the glass has no room to read

  // Snappy: stiff with light damping, so it overshoots a little and settles
  // fast. ~12% overshoot, there in about 150ms.
  const STIFF    = 2200;
  const DAMP     = 52;
  const FALL     = 11;   // but they ease back down to dots more gently, which
                         // leaves a short trail behind the pointer

  const FADE_IN   = 0.02; // bubbles are barely faded in — this is a pop, not
  const FADE_FULL = 0.30; // a dissolve; just enough to avoid a hard cut

  // ---- how a bubble makes room ---------------------------------------------
  // It clears the dots it would otherwise cover, rather than shoving them
  // outward. They retreat where the bubble is about to be, so the grid keeps
  // its shape everywhere else — no bunching, and no ring of squeezed dots.
  const GAP      = 3;    // css px of clear space left around the bubble

  // ---- three ways for the grid to answer -----------------------------------
  //   surface  area-preserving flow — a disc is inserted and the plane slides
  //            round it, so the dot density afterwards is exactly what it was
  //   dock     a magnification field, as the macOS Dock does it: neighbours
  //            swell toward the bubble and spread to make room for each other
  //   recede   nothing moves; the grid simply withdraws where the bubble is
  const DOCK_SWELL = 1.16;      // how far a neighbour grows at the field centre
  const DOCK_REACH = 1.5;       // width of that field, in bubble radii
  // Whatever a mode does to the grid, the ring nearest the bubble tends to
  // end up against its rim: dock barely moves it, and surface's flow carries
  // it just past the bubble rather than clear of it. So the clearance is a
  // whole lattice step in every mode. Measured in pitches, not pixels, so it
  // holds whatever the spacing dial says — 1.45 swallows the six nearest
  // neighbours wherever a mode has pushed them, and still stops well short of
  // the next shell, which sits at sqrt(3) pitches.
  const RING_CLEAR = 1.45;      // radius kept empty, in column pitches
  const SURF_REACH = 1.8;       // where surface's flow has died away, in R

  // The clearance round a bubble is only soft while it is changing size. Held
  // still the band closes, so a dot is either fully drawn or fully gone and
  // none is left half-sized, clinging to the rim.
  const FLUX_BAND = 2.6;        // band width per px/frame of growth
  const REST_BAND = 0.5;        // ... and what is left of it at rest
  const HIDE     = 0.20; // width of the band they retreat over, as a share of
                         // the bubble radius — a hard cut-off would pop dots
                         // out one at a time as it grew

  // The Apple Watch home grid keeps one continuous field of sizes rather than
  // a hard edge round whatever is focused. These give the same falloff.
  const PERIPHERY  = 0.20;  // how far dots shrink at the edge of attention
  const FOCUS_NEAR = 70;    // css px — full size within this of the pointer
  const FOCUS_FAR  = 240;   // ... and fully fallen away beyond this

  // ---- glass --------------------------------------------------------------
  // The bright band and the dark ring that bracket it. These four numbers are
  // the silhouette, so they matter more than any of the intensities below.
  const BAND_IN  = 0.755, BAND_OUT = 0.895;  // crisp bright band
  const RING_IN  = 0.890, RING_OUT = 0.995;  // dark contour at the edge
  const SHADOW   = 0.06; // barely-there shade under the bubble

  // Sampled off the reference marble, by hue family. Each bead picks a few of
  // these and runs a gradient between the two ends of one.
  const PALETTE = [
    ["#ff9d2f", "#cc260a"],   // orange into red
    ["#ffc08a", "#e0407a"],   // peach into magenta
    ["#c8d23a", "#5f6a1e"],   // lime into olive
    ["#6fdcd9", "#17787d"],   // cyan into teal
    ["#4f86d6", "#011236"],   // blue into navy
    ["#ff8f97", "#993050"]    // pink into plum
  ];

  const bubbles = new Map(); // cell index -> bead
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const smooth = (a, b, x) => {            // smoothstep
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };

  // ascii-wake normally spells its wake out in ASCII glyphs. Hovering should
  // produce beads and nothing else, so the grid stays plain dots throughout.
  // Flip this to false to get the original glyph wake back.
  const DOTS_ONLY = true;

  // Someone who asked for less motion still gets a bead on the dot they point
  // at, but it appears without the spring, and the scattered field around it
  // is dropped — far less of the frame changes as the pointer moves.
  const calmQuery = window.matchMedia
    ? window.matchMedia("(prefers-reduced-motion: reduce)")
    : null;
  const calm = () => !!(calmQuery && calmQuery.matches);

  // Same stable hash ascii-wake uses, so a given dot always gets the same size.
  function hash(i, salt) {
    let n = (i * 374761393 + (salt || 0) * 668265263) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  }

  // ---- theme --------------------------------------------------------------
  // glow is the light the glass catches, shade the dark it holds at its edge,
  // and milkColor the tone its body settles at.
  let glow = [255, 255, 255];
  let shade = [22, 24, 26];
  let ringColor = [22, 24, 32];
  let milkColor = [255, 255, 255];
  let milkA = 0.92;  // how solid the body of the bead is
  let veil = 0.20;   // milk drawn back over the colour, to sink it into glass
  let wash = 0.22;   // light pooling over the top of it
  let inner = 0.09;  // how much it darkens toward the rim
  let hardK = 0.30;  // the bright band
  let ringK = 0.16;  // the dark contour
  let specK = 0.50;  // the specular highlight
  let themeReadAt = -1e9;

  const rgba = (c, a) => "rgba(" + (c[0] | 0) + "," + (c[1] | 0) + "," + (c[2] | 0) + "," + a + ")";
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

  function invalidateTheme() { themeReadAt = -1e9; }
  new MutationObserver(invalidateTheme).observe(document.documentElement,
    { attributes: true, attributeFilter: ["data-theme"] });
  if (window.matchMedia) {
    const scheme = window.matchMedia("(prefers-color-scheme: dark)");
    if (scheme.addEventListener) scheme.addEventListener("change", invalidateTheme);
  }

  // Throttled: two getComputedStyle reads are a forced style recalc, so they
  // stay off the per-frame path and run only when something could have changed.
  function readTheme(canvas) {
    const now = performance.now();
    if (now - themeReadAt < 400) return;
    themeReadAt = now;
    const m = getComputedStyle(canvas).color.match(/[\d.]+/g);
    const ink = m ? m.map(Number) : [0, 0, 0];
    const bgm = getComputedStyle(document.body).backgroundColor.match(/[\d.]+/g);
    const ground = bgm ? bgm.slice(0, 3).map(Number) : [255, 255, 255];

    if (ink[0] * 0.299 + ink[1] * 0.587 + ink[2] * 0.114 > 128) {
      // light ink on a dark page: the bead settles well above the ground so it
      // reads as a lit object, but short of the dots or it swallows them
      glow = ink; shade = [0, 0, 0];
      milkColor = [236, 234, 228];   // bright, but short of glaring on black
      milkA = 0.96; veil = 0.07; wash = 0.08; inner = 0.14;
      hardK = 0.40; ringK = 0.20; specK = 0.22;
    } else {
      // dark ink on a light page: the reference case, milky and pearlescent
      glow = [255, 255, 255]; shade = ink;
      milkColor = mix(ground, [255, 255, 255], 0.85);
      milkA = 0.96; veil = 0.12; wash = 0.12; inner = 0.09;
      hardK = 0.30; ringK = 0.28; specK = 0.34;   // white-on-white needs a firmer contour
    }
    // The contour fringes cool, the way a real glass edge disperses.
    ringColor = mix(shade, [40, 60, 150], 0.22);
  }

  // ---- which dots are beads, and how big ----------------------------------

  // ascii-wake can nudge dots toward the pointer. It is turned off in favour of
  // the push below, but honour it if anyone turns it back on.
  function pulled(state, opts, x, y, out) {
    out[0] = x; out[1] = y;
    const strength = clamp(opts.pull, 0, 100) / 100 * state.near;
    if (!(strength > 0.002)) return out;
    const span = (12 + clamp(opts.reach, 0, 100) / 100 * 58) * 2;
    const limit = span * span;
    const nx = state.hx - x, ny = state.hy - y;
    const d2 = nx * nx + ny * ny;
    if (d2 >= limit) return out;
    const w = 1 - d2 / limit;
    const d = Math.sqrt(d2) || 1;
    const step = Math.min(d * 0.6, 14 * strength * w * w);
    out[0] = x + nx / d * step;
    out[1] = y + ny / d * step;
    return out;
  }

  // The colour inside a bead. Positions are in unit-sphere coordinates, so the
  // same bead always gets the same marbling however big it grows.
  function makeBlobs(cell) {
    const out = [];
    const n = 3 + Math.floor(hash(cell, 11) * 2);
    for (let k = 0; k < n; k++) {
      const a = hash(cell, 20 + k) * Math.PI * 2;
      const rr = Math.sqrt(hash(cell, 40 + k)) * 0.86;  // even spread by area
      out.push({
        x: Math.cos(a) * rr,
        y: Math.sin(a) * rr,
        size: 0.12 + Math.pow(hash(cell, 60 + k), 1.6) * 0.42,
        spin: hash(cell, 80 + k) * Math.PI,
        pal: PALETTE[Math.floor(hash(cell, 100 + k) * PALETTE.length) % PALETTE.length]
      });
    }
    return out;
  }

  // One bubble per dot, keyed by its cell and sitting exactly where that dot
  // sits. Each keeps the same marbling for as long as it is up.
  function touch(cell, x, y, target, baseR) {
    let b = bubbles.get(cell);
    if (!b) {
      b = { x, y, baseR, cell, blobs: makeBlobs(cell),
            s: 0, v: 0, r: 0, alpha: 0, target: 0 };
      bubbles.set(cell, b);
    }
    b.x = x; b.y = y; b.baseR = baseR;
    if (target > b.target) b.target = target;
  }

  const scratch = [0, 0];

  function update(state, opts, dt) {
    const still = calm();
    for (const b of bubbles.values()) b.target = 0;

    if (state.inside && state.near > 0.001) {
      const { cw, ch, cols, rows, ox, oy, mask, hx, hy } = state;
      const c0 = Math.max(0, Math.floor((hx - ox - REACH) / cw) - 1);
      const c1 = Math.min(cols - 1, Math.ceil((hx - ox + REACH) / cw));
      const r0 = Math.max(0, Math.floor((hy - oy - REACH) / ch) - 1);
      const r1 = Math.min(rows - 1, Math.ceil((hy - oy + REACH) / ch));
      // The dot a bubble grows out of, matched to what is actually drawn:
      // the dial's radius, times whatever the shape scales that cell by. The
      // globe varies its dots, so without the second term a bubble would
      // start from the wrong size on two thirds of them.
      const aDot = window.ASCIIControls
        ? window.ASCIIControls.dotRadius() : Math.min(cw, ch) * 0.44;
      let nearest = -1, nearestD = Infinity, nx = 0, ny = 0, nb = 2;

      for (let row = r0; row <= r1; row++) {
        const y = oy + (row + 0.5) * ch;
        for (let col = c0; col <= c1; col++) {
          const i = row * cols + col;
          if (mask[i] <= 0) continue;                 // not part of the cube
          const x = ox + (col + 0.5 + (row & 1) * 0.5) * cw;
          const p = pulled(state, opts, x, y, scratch);
          const d = Math.hypot(p[0] - hx, p[1] - hy);
          const br = Math.max(0.45, aDot * (window.ASCIIShape && window.ASCIIShape.scaleAt
            ? window.ASCIIShape.scaleAt(x, y) : 1));
          if (d < nearestD) { nearestD = d; nearest = i; nx = p[0]; ny = p[1]; nb = br; }
          if (still) continue;   // reduced motion: only the dot you are on
          if (d > REACH) continue;
          touch(i, p[0], p[1], Math.pow(1 - d / REACH, 1.3), br);
        }
      }
      // Whichever dot you are actually on goes all the way, even when the
      // pointer sits in the gap between two of them.
      if (nearest >= 0) touch(nearest, nx, ny, 1, nb);
    }

    // An absolute radius now. Tying it to the dot meant the bubble shrank
    // away whenever the grid got finer, which is the opposite of useful.
    const fullR = window.ASCIIControls && window.ASCIIControls.bubbleRadius
      ? Math.max(MIN_R, window.ASCIIControls.bubbleRadius()) : 0;
    modeNow = window.ASCIIControls && window.ASCIIControls.mode
      ? window.ASCIIControls.mode() : "dock";
    pitchNow = state.cw || 1;


    for (const [i, b] of bubbles) {
      if (still) {
        b.s = b.target; b.v = 0;
      } else if (b.target > 0) {
        // Spring on the way up, so it overshoots a little and snaps in.
        b.v += (b.target - b.s) * STIFF * dt;
        b.v *= Math.exp(-DAMP * dt);
        b.s += b.v * dt;
      } else {
        // Gentler on the way down, which leaves a short trail behind you.
        b.v = 0;
        b.s += (0 - b.s) * (1 - Math.exp(-FALL * dt));
      }
      if (b.s < 0) b.s = 0;
      if (b.target === 0 && b.s < 0.004) {
        bubbles.delete(i);
        continue;
      }
      // Swell out of the dot rather than out of nothing: at rest the bubble
      // is exactly the dot it replaced, so the two read as one thing changing.
      const full = fullR || Math.max(MIN_R, b.baseR * SWELL);
      b.r = b.baseR + (full - b.baseR) * Math.min(1.2, b.s);
      b.alpha = smooth(FADE_IN, FADE_FULL, b.s);
      // How fast it is changing size, which is what softens the clearance.
      b.flux = Math.abs(b.r - (b.rPrev === undefined ? b.r : b.rPrev));
      b.rPrev = b.r;
    }
  }

  // Called once at the top of every frame, before the grid is drawn.
  let lastCols = 0, lastRows = 0;
  let focusX = 0, focusY = 0, focusOn = 0;
  let modeNow = "dock", pitchNow = 1;
  function begin(ctx, state, opts) {
    readTheme(ctx.canvas);
    focusX = state.hx; focusY = state.hy; focusOn = state.near;

    if (state.cols !== lastCols || state.rows !== lastRows) {
      lastCols = state.cols; lastRows = state.rows;
      // Bubbles are keyed by cell index, and those indices now mean other
      // cells, so the ones that are up no longer belong to anything.
      bubbles.clear();
    }

    update(state, opts, Math.min(0.05, state.dt || 1 / 60));

    // Every dot is the same colour, so they can all go into one path and be
    // filled in a single call. At a fine grid that is thousands of
    // beginPath/fill pairs saved per frame, and those were the whole cost.
    ctx.beginPath();
  }

  // ---- a dot swells into its own bubble, and the rest get out of sight -----
  // Every dot passes through here. Each one shrinks away where a bubble has
  // reached it, so the bubble always has clear space under it. Because the
  // band tracks the bubble's live radius, the clearing sweeps outward exactly
  // as it grows rather than blinking dots out as it passes them.
  // Integer hash — deterministic, and no Math.sin in the inner loop. The
  // texture has to be identical every frame or the strokes crawl.
  function ih(a, b) {
    let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) * 2.3283064365386963e-10;
  }

  // Whether this frame hatches its dots. Decided once off the dot-size DIAL
  // rather than per dot — the shapes draw five weights, and testing each one
  // in turn left the heavy dots hatched while the light ones stayed clean
  // discs, which read as a bug rather than as a texture.
  const ZOOM = 1.35;         // fallback when no panel is loaded; the dotZoom
                             // dial gives this
  const zoomNow = () => (window.ASCIIControls && window.ASCIIControls.dotZoom)
    ? Math.max(1, window.ASCIIControls.dotZoom()) : ZOOM;

  function hatching() {
    const C = window.ASCIIControls;
    if (!C || !C.texture || C.texture() !== "lines") return false;
    return (C.dotRadius ? C.dotRadius() : 0) >= LINE_MIN;
  }

  // ---- the pictures a bubble carries ---------------------------------------
  // Each bead is a mono rendering of one work off the portfolio, drawn in the
  // same mark the dots are: vertical strokes on a fixed pitch, swelling where
  // the picture is bright and thinning where it is dark. It is the dot's own
  // texture at a size where it can hold a picture. Which work a bead shows
  // goes by its cell, so neighbours differ and sweeping the pointer across
  // the field turns up one after another.
  const IMG_SRCS = [
    "/wake/assets/work-voiceflow.webp",
    "/wake/assets/work-david-ai.webp",
    "/wake/assets/work-reducto.webp",
    "/wake/assets/work-colosseum.webp",
    "/wake/assets/work-compositions.jpg"    // a frame off the piece's video
  ];
  const IMG_N     = 220;   // each luminance grid is sampled this many a side
  const IMG_W     = 2.25;  // css px — the widest a stroke gets. Fixed: the
                           // spacing dial opens the GAPS between strokes and
                           // leaves the strokes themselves alone, the same
                           // way the dots' own Spacing works against Dot Size
  const IMG_GAP   = 0.15;  // css px of clear space between strokes at their
                           // widest — fallback when no panel is loaded; the
                           // imageSpacing dial gives this
  const IMG_STEP  = 0.67;  // sample height down a stroke, as a share of the
                           // pitch. Tied to it rather than fixed, so the
                           // halftone stays about square however far the
                           // strokes are opened up — fixed, a wide pitch gave
                           // long ribbons with finely modulated edges instead
                           // of a coarser picture. This is the sampling, not
                           // the stroke's own weight, which the spacing
                           // leaves alone
  const IMG_MIN   = 0.20;  // narrowest stroke, as a share of the widest. Not
                           // zero: letting the dark of a picture drop out
                           // altogether ate half the bead and left a crescent
                           // that read as a drawing error rather than as a
                           // shadow. A thin stroke everywhere keeps it round,
                           // and the picture lives in how far each one swells

  const pics = new Array(IMG_SRCS.length).fill(null);
  let picsReady = 0;

  // Equalised, not stretched between two percentiles. These five are nowhere
  // near each other tonally — one is a saturated gradient that goes almost
  // flat the moment you drop the colour, and three are near-black with a
  // wordmark on them. Any single linear mapping serves one of those and ruins
  // the rest. Equalisation gives each picture its own curve, so all five use
  // the whole range of stroke widths and all five read.
  const EQ = 0.62;           // how far toward the equalised curve to go, at
                             // most — see the peak test below
  const LINE_KEEP = 0.5;     // share of a block's brightest pixel that
                             // survives the downsample

  function equalise(a) {
    const hist = new Uint32Array(256);
    for (let i = 0; i < a.length; i++) hist[(a[i] * 255) | 0]++;

    // How far to equalise is not a constant. Equalisation assumes a picture's
    // tones are worth spreading out; the more of one picture sits on a single
    // tone, the less true that is, and pushed all the way a picture that is
    // meant to be nearly black comes back as a flat mid-grey disc. Measured,
    // these five run from 5% on one tone to 71%, so the strength follows that
    // rather than being picked once for all of them.
    let peak = 0;
    for (let k = 0; k < 256; k++) if (hist[k] > peak) peak = hist[k];
    const eq = EQ * (1 - peak / a.length);

    const map = new Float32Array(256);
    let run = 0;
    for (let k = 0; k < 256; k++) {
      // The MIDDLE of each level's share of the histogram, not the top of it.
      // Taking the running total sent any tone that dominates a picture to
      // the top of the range: the video frame is seven tenths flat black, and
      // that black mapped to 0.95 — the bead came back as a near-white disc
      // with the artwork barely visible on it.
      map[k] = (run + hist[k] / 2) / a.length;
      run += hist[k];
    }
    for (let i = 0; i < a.length; i++) {
      a[i] = eq * map[(a[i] * 255) | 0] + (1 - eq) * a[i];
    }
    return a;
  }

  IMG_SRCS.forEach(function (src, slot) {
    const im = new Image();
    im.onload = function () {
      // Reading the pixels back is what taints over file://, so the whole
      // thing is guarded: a bead that cannot find its picture falls back to a
      // plain disc rather than throwing every frame.
      try {
        const side = Math.min(im.width, im.height);   // cover-fit, centred
        const S = Math.min(800, side);
        const oc = document.createElement("canvas");
        oc.width = oc.height = S;
        const g2 = oc.getContext("2d", { willReadFrequently: true });
        g2.drawImage(im, (im.width - side) / 2, (im.height - side) / 2,
                     side, side, 0, 0, S, S);
        const d = g2.getImageData(0, 0, S, S).data;

        // Reduced block by block rather than by letting drawImage scale it,
        // because a plain average loses line art. One of these five is a
        // frame of hairline wireframes on black: averaged down to the grid
        // the lines went to nothing, and no tone curve afterwards can bring
        // back what the downsample threw away. Keeping half of each block's
        // brightest pixel rescues them, and changes nothing on a photograph,
        // where the brightest pixel in a block is barely above its mean.
        const a = new Float32Array(IMG_N * IMG_N);
        const bs = S / IMG_N;
        for (let j = 0; j < IMG_N; j++) {
          const y0 = (j * bs) | 0, y1 = Math.max(y0 + 1, ((j + 1) * bs) | 0);
          for (let i = 0; i < IMG_N; i++) {
            const x0 = (i * bs) | 0, x1 = Math.max(x0 + 1, ((i + 1) * bs) | 0);
            let sum = 0, mx = 0, n = 0;
            for (let y = y0; y < y1; y++) {
              const row = y * S;
              for (let x = x0; x < x1; x++) {
                const k = (row + x) * 4;
                const L = (d[k] * 0.299 + d[k + 1] * 0.587
                         + d[k + 2] * 0.114) / 255;
                sum += L; if (L > mx) mx = L; n++;
              }
            }
            const mean = sum / n, keep = mx * LINE_KEEP;
            a[j * IMG_N + i] = mean > keep ? mean : keep;
          }
        }
        pics[slot] = equalise(a);
        picsReady++;
      } catch (e) { pics[slot] = null; }
    };
    im.src = src;
  });

  // The picture for a given cell. Steps past any that have not arrived yet,
  // so a slow one never leaves a bead blank.
  function picFor(cell) {
    if (!picsReady) return null;
    const n = pics.length;
    const start = ((cell | 0) % n + n) % n;
    for (let k = 0; k < n; k++) {
      const p = pics[(start + k) % n];
      if (p) return p;
    }
    return null;
  }

  // Tone at a point of a picture, u and v across it 0..1. Bright is ink:
  // these marks are light on a dark ground, so more of them reads brighter.
  function toneAt(pic, u, v) {
    const i = u < 0 ? 0 : u > 0.999 ? IMG_N - 1 : (u * IMG_N) | 0;
    const j = v < 0 ? 0 : v > 0.999 ? IMG_N - 1 : (v * IMG_N) | 0;
    return pic[j * IMG_N + i];
  }

  // ---- ink as strokes ------------------------------------------------------
  // The receipt printers this is after do not lay down round marks at all:
  // the ink is straight vertical strokes, one pixel or so wide, on a fixed
  // horizontal pitch, and the tone comes from how long each one runs.
  //
  // The columns are anchored to the canvas rather than to the dot. That is
  // the whole thing: a stroke in one dot lands in the same column as the
  // stroke in the dot below it, so they chain into one long line running down
  // the figure instead of each dot carrying its own little fence. Anchoring
  // them per dot gives a tidy barcode and looks nothing like the reference.
  // The pitch is tied to the dot rather than fixed, so a dot carries about
  // the same number of strokes whatever size it is and the mark reads the
  // same way up and down the dot-size dial — but it is clamped at both ends,
  // because below about 1.6px the strokes and their gaps both land inside a
  // pixel and turn to grey mush, and above about 3px a large dot stops being
  // hatched and starts looking like a sliced pie.
  const LINE_PER   = 5;     // strokes across a dot, give or take
  const LINE_MIN_P = 1.6;   // css px — the finest pitch that still reads
  const LINE_MAX_P = 3.0;   // and the coarsest
  const LINE_W     = 1.0;   // css px — fallback when no panel is loaded; the
                            // lineWidth dial gives this
  const LINE_MIN   = 1.3;   // dot radius below which there is no room at all
  const LINE_END   = 0.12;  // how much of its chord an end may give up, which
                            // keeps the dot's edge from reading as a drawn
                            // outline

  // One dot, hatched: vertical strokes clipped to the dot's own circle, so
  // it is still a dot and the figure is still a grid of them.
  //
  // An earlier pass let the strokes run the full height of the cell instead,
  // which chained them into long unbroken lines down the whole figure. That
  // is what the receipt reference looks like, but it dissolves the dots, and
  // the dots are the piece. Clipped to the chord, each one is its own little
  // hatch: longest through the middle, tapering to nothing at the sides,
  // which is what makes a bundle of straight lines read as round.
  function strokes(ctx, x, y, r, cell) {
    const C = window.ASCIIControls;
    const P = Math.min(LINE_MAX_P, Math.max(LINE_MIN_P, 2 * r / LINE_PER));
    // Thickness is an absolute figure, so a stroke stays the weight you asked
    // for whatever size the dots are — but it is capped just under the pitch,
    // since a stroke as wide as its own pitch closes the gaps and the hatch
    // becomes the solid disc it is trying not to be.
    const w = Math.min(P * 0.92, Math.max(0.15,
      C && C.lineWidth ? C.lineWidth() : LINE_W));
    const hw = w / 2;
    const usable = r - hw;
    if (usable <= 0) {
      ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, Math.PI * 2); return;
    }
    // Centred on the dot, so every dot is hatched symmetrically rather than
    // catching whatever columns a canvas-wide rhythm happened to put over it.
    const n = Math.max(1, Math.floor(2 * usable / P) + 1);
    const x0 = x - (n - 1) * P / 2;
    for (let k = 0; k < n; k++) {
      const bx = x0 + k * P;
      // Judged at the stroke's outer edge, not its centre, so no part of it
      // crosses the dot: the figure's silhouette rests on the grid's promise
      // that a whole dot fits inside the shape.
      const dx = Math.abs(bx - x) + hw;
      if (dx >= r) continue;
      const h = Math.sqrt(r * r - dx * dx);
      if (h < 0.25) continue;
      const top = y - h * (1 - LINE_END * ih(cell, k * 2 + 1));
      const bot = y + h * (1 - LINE_END * ih(cell, k * 2 + 2));
      ctx.rect(bx - hw, top, w, bot - top);
    }
  }

  // Area-preserving flow around a disc of radius R, eased back to no
  // movement by `span` so it stays a local event.
  function flow(d, R, span) {
    if (d >= span) return d;
    return d + (Math.sqrt(d * d + R * R) - d) * (1 - smooth(0, span, d));
  }

  function dot(ctx, x, y, r, cell) {
    for (const b of bubbles.values()) {
      if (b.r <= b.baseR) continue;
      const vx = x - b.x, vy = y - b.y;
      const d = Math.max(1e-4, Math.sqrt(vx * vx + vy * vy));
      const ux = vx / d, uy = vy / d;
      let nd = d, scale = 1;

      if (modeNow === "surface") {
        // Insert a disc and let the plane flow round it: r' = sqrt(r² + R²)
        // preserves area exactly. Left unbounded though, that flow reaches
        // every dot in the figure, so the whole grid shifted and rescaled on
        // every pointer move — and during a hand-off two full-field flows
        // overlapped. Easing it out over a couple of radii keeps the look and
        // makes it local, which is the whole of why recede felt calmer.
        const R0 = b.r + GAP;
        const span = R0 * SURF_REACH;
        nd = flow(d, R0, span);
        // The window bends the map, so read the local squeeze off the curve
        // itself rather than assuming it is still d/nd. Dots thin by exactly
        // what they were squeezed by, so none of them can ever meet.
        scale = clamp((flow(d + 0.5, R0, span) - nd) * 2, 0, 1);
      } else if (modeNow === "dock") {
        // Dock magnification: grow and spread by the same factor, so the gaps
        // scale with the dots and the row stays legible as it swells.
        const f = Math.exp(-(d * d) / (2 * (b.r * DOCK_REACH) ** 2));
        scale = 1 + (DOCK_SWELL - 1) * f;
        nd = d * scale;
      }
      // "recede" moves nothing; the clearance below is the whole of it.

      x = b.x + ux * nd;
      y = b.y + uy * nd;
      r *= scale;

      // Every mode withdraws from whatever the bubble covers, and then a
      // lattice step beyond it so the bubble is never hemmed in. The clear
      // radius grows with the bubble, so the ring is never snatched away.
      // The band is soft only while the bubble is growing; once it settles it
      // closes, so nothing is left half-sized clinging to the rim.
      const clear = Math.max(b.r + GAP, pitchNow * RING_CLEAR * Math.min(1, b.s));
      const edge = clear + Math.max(REST_BAND, Math.min(b.r * HIDE, b.flux * FLUX_BAND));
      if (nd >= edge) continue;
      r *= smooth(clear, edge, nd);
      if (r < 0.15) return;
    }

    // Apple Watch grid: one continuous field of sizes, easing down toward the
    // edge of your attention, rather than every dot sitting at the same size
    // until something abruptly happens to it.
    if (focusOn > 0.002) {
      const fd = Math.hypot(x - focusX, y - focusY);
      r *= 1 - PERIPHERY * focusOn * smooth(FOCUS_NEAR, FOCUS_FAR, fd);
    }

    // ---- the field swells under the hand ------------------------------------
    // Every dot in the figure grows while a bubble is up, not just the ones
    // near the pointer — the whole grid zooms. Only the dots do: their
    // positions are untouched, so the circle keeps exactly the size and the
    // outline it had. Moving them as well would be a real zoom, and the
    // figure would grow out of its own frame.
    //
    // It rides on the same `near` the rest of the hover does, so it comes up
    // and goes down with the bubble rather than snapping.
    if (focusOn > 0.002) r *= 1 + (zoomNow() - 1) * focusOn;

    if (r < 0.15) return;
    if (hatching()) { strokes(ctx, x, y, r, cell); return; }
    ctx.moveTo(x + r, y);          // lift the pen, or arcs chain together
    ctx.arc(x, y, r, 0, Math.PI * 2);
  }

  // ---- painting a bead ----------------------------------------------------
  function paint(ctx, b, ink) {
    const R = b.r, x = b.x, y = b.y;
    if (R < 1 || b.alpha <= 0.004) return;
    const outer = ctx.globalAlpha;
    ctx.globalAlpha = outer * b.alpha;
    ctx.fillStyle = ink;

    const pic = picFor(b.cell);
    if (!pic) {                       // still loading: a plain disc stands in
      ctx.beginPath();
      ctx.arc(x, y, R, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = outer;
      return;
    }

    const C = window.ASCIIControls;
    // A stroke's width, and then the clear space between two of them: the
    // pitch is what those two add up to, not something the dial sets
    // directly. Driving the pitch instead fattened every stroke as the
    // spacing opened, which is the one thing the spacing should not touch.
    const wMax = IMG_W;
    const gap = Math.max(0, C && C.imageSpacing ? C.imageSpacing() : IMG_GAP);
    const P = wMax + gap, S = P * IMG_STEP, hw = wMax / 2;
    const left = x - R, top = y - R, span = R * 2;
    ctx.beginPath();
    // Columns anchored to the canvas, so a bead's strokes sit on the same
    // rhythm as its neighbours' rather than each carrying its own.
    for (let c = Math.ceil((left + hw) / P); c <= (x + R - hw) / P; c++) {
      const bx = c * P;
      // Judged at the stroke's outer edge, so the widest of them still stops
      // inside the circle and the bead keeps a clean round silhouette.
      const dx = Math.abs(bx - x) + hw;
      if (dx >= R) continue;
      const h = Math.sqrt(R * R - dx * dx);
      const yEnd = y + h, u = (bx - left) / span;
      for (let yy = y - h; yy < yEnd; yy += S) {
        const t = toneAt(pic, u, (yy + S / 2 - top) / span);
        const w = wMax * (IMG_MIN + (1 - IMG_MIN) * t);
        // A hair over one step tall, or the steps leave hairline seams down
        // every stroke and the picture reads as a dotted screen.
        ctx.rect(bx - w / 2, yy, w, Math.min(S, yEnd - yy) + 0.04);
      }
    }
    ctx.fill();
    ctx.globalAlpha = outer;
  }

  // The glass bead this used to be. Nothing calls it now; swap it back in
  // from render() to get the marble again.
  function paintGlass(ctx, b) {
    const R = b.r, x = b.x, y = b.y;
    if (R < 1 || b.alpha <= 0.004) return;
    const outer = ctx.globalAlpha;
    ctx.globalAlpha = outer * b.alpha;

    // Contact shadow, sitting just under and behind the bead.
    const sy = y + R * 0.26;
    const sg = ctx.createRadialGradient(x, sy, R * 0.2, x, sy, R * 1.3);
    sg.addColorStop(0, rgba(shade, SHADOW));
    sg.addColorStop(0.6, rgba(shade, SHADOW * 0.38));
    sg.addColorStop(1, rgba(shade, 0));
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.ellipse(x, sy, R * 1.3, R * 1.08, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, R, 0, Math.PI * 2);
    ctx.clip();

    const box = () => ctx.fillRect(x - R - 1, y - R - 1, R * 2 + 2, R * 2 + 2);

    // Body.
    ctx.fillStyle = rgba(milkColor, milkA);
    box();

    // The colour suspended in the glass. Each blob is foreshortened along its
    // own radius, the way a mark on a sphere turns away from you near the rim.
    for (const bl of b.blobs) {
      const bx = x + bl.x * R, by = y + bl.y * R;
      const d = Math.hypot(bl.x, bl.y);
      const nz = Math.sqrt(Math.max(0.1, 1 - d * d));
      const rad = bl.size * R;
      const gx = Math.cos(bl.spin) * rad, gy = Math.sin(bl.spin) * rad;
      const bg = ctx.createLinearGradient(bx - gx, by - gy, bx + gx, by + gy);
      bg.addColorStop(0, bl.pal[0]);
      bg.addColorStop(1, bl.pal[1]);
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.ellipse(bx, by, rad * nz, rad, d > 1e-4 ? Math.atan2(bl.y, bl.x) : 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Milk drawn back over the colour, sinking it under the glass.
    ctx.fillStyle = rgba(milkColor, veil);
    box();

    // Top wash: light pooling over the upper half.
    const wg = ctx.createLinearGradient(x, y - R, x, y + R * 0.35);
    wg.addColorStop(0, rgba(glow, wash));
    wg.addColorStop(1, rgba(glow, 0));
    ctx.fillStyle = wg;
    box();

    // The edge, in one pass: a soft darkening ramp, the crisp bright band,
    // then the cool dark contour. This is what makes it read as glass.
    const eg = ctx.createRadialGradient(x, y, 0, x, y, R);
    eg.addColorStop(0, rgba(shade, 0));
    eg.addColorStop(0.48, rgba(shade, 0));
    eg.addColorStop(BAND_IN - 0.01, rgba(shade, inner));
    eg.addColorStop(BAND_IN + 0.025, rgba(glow, hardK * 0.4));
    eg.addColorStop((BAND_IN + BAND_OUT) / 2, rgba(glow, hardK));
    eg.addColorStop(BAND_OUT - 0.015, rgba(glow, hardK * 0.3));
    eg.addColorStop(RING_IN + 0.025, rgba(ringColor, ringK));
    eg.addColorStop(0.962, rgba(ringColor, ringK));
    eg.addColorStop(RING_OUT, rgba(ringColor, 0));
    eg.addColorStop(1, rgba(ringColor, 0));
    ctx.fillStyle = eg;
    box();

    // A crescent of light gathering on the side away from the key light.
    const cx2 = x + R * 0.66, cy2 = y + R * 0.08;
    const cg = ctx.createRadialGradient(cx2, cy2, 0, cx2, cy2, R * 0.52);
    cg.addColorStop(0, rgba(glow, hardK * 0.5));
    cg.addColorStop(1, rgba(glow, 0));
    ctx.fillStyle = cg;
    box();

    // Specular highlight.
    const px2 = x - R * 0.33, py2 = y - R * 0.42;
    const pg = ctx.createRadialGradient(px2, py2, 0, px2, py2, R * 0.40);
    pg.addColorStop(0, rgba(glow, specK));
    pg.addColorStop(1, rgba(glow, 0));
    ctx.fillStyle = pg;
    box();

    ctx.restore();
    ctx.globalAlpha = outer;
  }

  // Called once at the end of every frame, after the grid is drawn.
  const BEAD_LIFT = 0.55;    // how far toward white a bead's ink is pushed

  // Mix a css colour toward white. Canvas hands fillStyle back as #rrggbb
  // for an opaque colour, but it will also take an rgb() string, so both are
  // read — and anything else is passed through untouched rather than
  // mangled into black.
  function lift(css, amt) {
    let r, g, b;
    const hex = /^#([0-9a-f]{6})$/i.exec(css);
    if (hex) {
      const n = parseInt(hex[1], 16);
      r = n >> 16 & 255; g = n >> 8 & 255; b = n & 255;
    } else {
      const m = css && css.match(/[\d.]+/g);
      if (!m || m.length < 3) return css;
      r = +m[0]; g = +m[1]; b = +m[2];
    }
    const up = (v) => Math.round(v + (255 - v) * amt);
    return "rgb(" + up(r) + "," + up(g) + "," + up(b) + ")";
  }

  function render(ctx) {
    // The grid's single path, closed out. Has to happen before anything
    // below touches fillStyle, and before any early return.
    ctx.fill();
    // The beads are drawn brighter than the grid. Same hue — it is the
    // canvas's own ink, lifted toward white — so they still belong to the
    // piece, but a bead is the thing being looked at and sitting it at
    // exactly the dots' value left it flat among them.
    const ink = lift(ctx.fillStyle, BEAD_LIFT);

    if (bubbles.size === 0) return;
    const list = [];
    for (const b of bubbles.values()) if (b.r > b.baseR) list.push(b);
    list.sort((a, b) => a.r - b.r); // small ones behind
    const alpha = ctx.globalAlpha;
    ctx.globalAlpha = 1;
    for (const b of list) paint(ctx, b, ink);
    ctx.globalAlpha = alpha;
  }

  // ascii-wake parks its rAF loop when nothing is moving. Hold it open only
  // while a bead is still growing or falling away: once they have all settled
  // the drawn frame is already correct, and a motionless pointer costs nothing.
  function active() {
    for (const b of bubbles.values()) {
      if (Math.abs(b.target - b.s) > 0.004 || Math.abs(b.v) > 0.004) return true;
    }
    return false;
  }

  window.ASCIIBubbles = {
    begin, dot, render, active,
    dotsOnly: () => DOTS_ONLY,
    // Exposed so prototypes can paint beads of their own with exactly this
    // glass, rather than keeping a drifting copy of the shading.
    prepare: (canvas) => readTheme(canvas),
    makeBlobs,
    paintBead: paint
  };
})();
