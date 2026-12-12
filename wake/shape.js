/*  shape.js — what the dot grid forms.
 *
 *  ascii-wake asks for a coverage value per grid cell, which drives whether a
 *  dot is drawn there and how big it is. The circle, globe and wave are exact
 *  geometry; anything else is treated as a word, rendered once to an offscreen
 *  stencil, and each cell reports how much of it the glyphs cover — so a word
 *  stays crisp at any grid density and its edges soften into smaller dots on
 *  their own.
 */
(function () {
  "use strict";

  // Fallbacks only — the shape dial drives these.
  const SHAPE  = "circle";   // "circle", "globe", "wave", or a word
  const DISC   = 0.44;       // size as a share of the short side

  const shapeNow = () => (window.ASCIIControls && window.ASCIIControls.shape)
    ? window.ASCIIControls.shape() : SHAPE;
  // The globe and the wave are still sized as a share of the stage. The
  // circle no longer is: its dots set their own size and the cluster
  // follows, so there is one control over how big it comes out instead of
  // two that fought each other.
  const sizeNow = () => DISC;
  // The stage. A circle wants a square, and it has to be big enough that the
  // circle has somewhere to grow into — at the old 360x240 it was already
  // nearly as tall as the canvas allowed. ascii-wake reads these too.
  // The stage follows the viewport instead of being a fixed square, so the
  // piece fits a phone as well as a desktop. ascii-wake reads ASCIIStage when
  // it lays its grid out, so changing these and nudging the attribute it
  // watches is all it takes to re-fit.
  const STAGE_MAX = 680;   // css px — never larger than this
  const STAGE_PAD = 24;    // breathing room against the viewport edges
  let W = STAGE_MAX, H = STAGE_MAX;
  window.ASCIIStage = { w: W, h: H, max: STAGE_MAX };

  function fit() {
    const vw = Math.max(240, window.innerWidth || STAGE_MAX);
    const vh = Math.max(240, window.innerHeight || STAGE_MAX);
    const side = Math.round(Math.min(STAGE_MAX, vw - STAGE_PAD * 2,
                                     vh - STAGE_PAD * 2));
    if (side === W) return false;
    W = H = side;
    window.ASCIIStage.w = W; window.ASCIIStage.h = H;
    off.width = W * SS; off.height = H * SS;      // the stencil resizes too
    return true;
  }
  const SS     = 2;          // supersampling of the stencil
  const FIT_W  = 0.90;       // share of the canvas width a word fills
  const FIT_H  = 0.72;       // ... and of its height
  // ---- the globe -----------------------------------------------------------
  // The original cube told its three faces apart by dot size alone, so a
  // sphere gets the same treatment: lighting and landmass are quantised to
  // three dot sizes and the contour falls out of that. The limb turning away
  // from the light lands on the smallest, which is what rounds it.
  const SPIN    = 0.62;      // radians per second — a turn every ~10s
  // Five steps rather than three. Evenly spaced in radius, so each one reads
  // as a distinct weight rather than two of them blurring together.
  const LEVELS  = [0.34, 0.50, 0.67, 0.83, 1.0];
  // The four cuts between the five sizes, set to the quintiles of the
  // brightness each field actually produces so every size gets a fifth of the
  // face. Guessing these has been wrong every time: the distributions sit
  // nowhere near the middle of their range.
  const GLOBE_STEPS = [0.229, 0.294, 0.363, 0.533];
  const WAVE_STEPS  = [0.180, 0.308, 0.441, 0.616];

  // Which of the five a brightness falls into.
  function quantise(b, steps) {
    for (let i = 0; i < steps.length; i++) if (b < steps[i]) return LEVELS[i];
    return LEVELS[steps.length];
  }


  // Three layers of structure rather than one. Coarse sinusoids make the
  // landmasses; a finer octave gives them coastline and breaks up their
  // interiors; and the relief is then folded into repeating bands the way a
  // contour map does, which is what gives the globe strata instead of two
  // flat tones.
  const FINE    = 0.45;      // weight of the fine octave against the coarse
  const CONTOUR = 2.1;       // how tightly the relief bands repeat
  const SEA     = 0.76;      // water against land — a tint now, not a cut

  // Lighting kept shallow on purpose: steep lighting crushes one whole side
  // onto the smallest dot and the shading stops being spread out.
  const LIGHT   = [-0.42, -0.50, 0.76];// from upper left, toward the viewer
  const LIGHT_FLOOR   = 0.46;
  const CONTOUR_FLOOR = 0.40;

  // ---- the wave ------------------------------------------------------------
  // The same three dot sizes and the same orb, but the surface is a soft
  // amorphous field instead of landmasses on an axis. Four low-frequency
  // sinusoids drifting at rates that do not divide into each other, so the
  // lobes merge, part and swell without ever settling into a pattern, plus
  // one slow radial term that makes the whole field breathe in and out.
  // Everything is low frequency on purpose: anything tighter reads as rings
  // or stripes, which is exactly what this is not.
  const WAVE_SPEED  = 0.85;  // phase advance per second
  const WAVE_SPHERE = 0.30;  // how much sphere shading is kept under it

  // ---- the circle, as projects ---------------------------------------------
  // One dot per project, on ASCII wake's own lattice: staggered rows, odd
  // rows shifted half a column, every row centred on the same axis. That is
  // place()'s rule applied to a couple of dozen dots instead of a thousand.
  //
  // Rows of 3-4-5-4-3 — nineteen, which is a centred hexagonal number, so
  // the cluster is symmetric about both axes and about its diagonals. Eight
  // in a 3-2-3 block read as a square patch and eight on a ring read as a
  // loading spinner; neither was a circle. Nineteen is the smallest hex
  // cluster with enough rings to read as one.
  //
  // Every dot the same size, so the hexagon's corners stay on and the
  // cluster reads as a hexagon rather than a circle. The falloff that used
  // to round it off is kept here at zero rather than torn out, since it is
  // one number either way.
  const RING_ROWS  = [3, 4, 5, 4, 3];
  const RING_N     = 19;
  const RING_DOT   = 6.0;   // how much bigger these are than grid dots
  // How far apart the dots sit, as the daylight between two neighbours
  // measured in dot diameters: 0 has them touching, 1 leaves a whole dot
  // of air between each pair. The lattice pitch falls out of it, which is
  // why there is no second dial fighting this one -- the dots are the size
  // dotSize says and the cluster is however big holding them that far
  // apart makes it.
  const RING_GAP   = 0.35;  // the fallback; the gap dial drives this
  // The same thing as a dot's share of the pitch, which is what the
  // geometry actually wants: pitch = diameter + gap, so the share is
  // 1 / (2 + 2 gap). At the 0.35 default it is 0.370; it was fixed at 0.40
  // -- a gap of 0.25 -- for as long as it could not be dialled.
  function ringFit() {
    const C = window.ASCIIControls;
    const g = C && C.dotGap ? C.dotGap() : RING_GAP;
    return 1 / (2 * (1 + Math.max(0, g)));
  }
  const RING_FALL  = 0;     // how much smaller the outermost dot is
  const RING_CURVE = 1.5;   // how a falloff would be distributed, if any

  // Dot size alone decides, so a ring dot comes out at exactly
  // dotSize * RING_DOT and the cluster is however big that makes it.
  // The stage is still a limit, but a limit is all it is: the furthest dot
  // sits two pitches out along the middle row and its own radius has to
  // clear the edge, so past that point the canvas cannot hold what the dial
  // is asking for and the cluster stops growing rather than walking off it.
  // On a phone the stage scales down with the viewport and everything on it
  // scales with the stage, which keeps the composition but leaves these
  // nineteen at about half the size they are on a desktop -- small enough
  // that the picture inside one stops reading and the target gets fiddly
  // under a thumb. The ring alone is doubled back. The word and the globe
  // still scale, because those are a FIELD and want their density; these
  // are the thing you are meant to look at and touch.
  //
  // It asks rather than forces: the room clamp below is untouched, so on a
  // viewport too small to hold doubled dots the cluster grows as far as it
  // fits and stops, exactly as it does when the dial is turned past the edge.
  const RING_PHONE   = 640;   // css px of viewport; the breakpoint style.css uses
  // 1.7, down from the 2 this started at. Doubled, the nineteen filled the
  // phone edge to edge and the hexagon stopped reading as an object sitting
  // in a field -- it read as a wall. 15% off gives the cluster air again
  // without going back to the half-size dots that prompted the boost.
  const RING_PHONE_X = 1.7;
  function ringBoost() {
    const vw = window.innerWidth || (RING_PHONE + 1);
    return vw <= RING_PHONE ? RING_PHONE_X : 1;
  }

  function ringPitch() {
    const C = window.ASCIIControls;
    const want = (C && C.dotRadius ? C.dotRadius() : 3) * RING_DOT * ringBoost();
    const fit = ringFit();
    const reach = (RING_ROWS[Math.floor(RING_ROWS.length / 2)] - 1) / 2;
    const room = (Math.min(W, H) / 2) / (reach + fit);
    return Math.min(room, want / fit);
  }

  // Where the dots are and how big. Read from here rather than from the grid,
  // because the grid walks every cell of a lattice sized for thousands and
  // these are a couple of dozen placed deliberately.
  function ring() {
    const p = ringPitch();
    const rowH = p * 0.8660254;
    const base = p * ringFit();
    const rows = RING_ROWS.length;
    const reach = (RING_ROWS[Math.floor(rows / 2)] - 1) / 2 * p;
    const out = [];
    // Only the inner seven carry a project: the centre dot and the six
    // around it, one lattice step out. The twelve on the outside are
    // placeholders -- they take part in the wave, they rise onto the
    // sphere, and they are not hoverable and open into nothing. Taken
    // from the geometry rather than from a list of indices, so changing
    // RING_ROWS cannot quietly hand a project to the wrong dot.
    //
    // A holder's pic counts holders, so the seven cycle the projects
    // 0,1,2,3,0,1,2 and every project is on the board. A placeholder
    // keeps its own slot number, which is only ever a texture.
    let hold = 0;
    for (let j = 0; j < rows; j++) {
      const n = RING_ROWS[j];
      const y = H / 2 + (j - (rows - 1) / 2) * rowH;
      for (let i = 0; i < n; i++) {
        const x = W / 2 + (i - (n - 1) / 2) * p;
        const q = Math.hypot(x - W / 2, y - H / 2);
        const d = q / reach;
        const k = 1 - RING_FALL * Math.pow(Math.min(1, d), RING_CURVE);
        const holds = q <= p * 1.01;
        out.push({ x: x, y: y, r: base * k, holds: holds,
                   pic: holds ? hold++ : out.length });
      }
    }
    return out;
  }

  // The dot nearest a point, so the size the grid draws and the size the
  // hover tests against can never disagree.
  function ringNear(x, y) {
    const set = ring();
    let best = set[0], bd = Infinity;
    for (const d of set) {
      const q = (d.x - x) * (d.x - x) + (d.y - y) * (d.y - y);
      if (q < bd) { bd = q; best = d; }
    }
    return best;
  }

  // ---- drag to spin --------------------------------------------------------
  // Grab the field and it turns on its vertical axis, the way the orb globe
  // does. Let go mid-drag and it carries on and slows to rest, so a flick
  // throws it rather than stopping dead under your finger.
  const DRAG_K    = 0.006;  // radians of turn per pixel dragged
  const FLING     = 0.75;   // how much of the release speed is kept
  const FLING_MAX = 7.0;    // rad/s — a cap, or a fast flick blurs it
  const FLING_DRAG = 1.7;   // how quickly the throw bleeds off
  const FLING_STOP = 0.015; // rad/s below which it is parked

  let drag = 0, fling = 0, dragging = false;
  let grabX = 0, grabT = 0, grabVel = 0;

  function bindDrag() {
    const el = document.querySelector(".asc");
    if (!el) return false;
    el.addEventListener("pointerdown", function (e) {
      dragging = true; fling = 0; grabVel = 0;
      grabX = e.clientX; grabT = performance.now();
      if (el.setPointerCapture) { try { el.setPointerCapture(e.pointerId); } catch (_) {} }
    });
    el.addEventListener("pointermove", function (e) {
      if (!dragging) return;
      const now = performance.now();
      const dx = e.clientX - grabX;
      const dt = Math.max(0.008, (now - grabT) / 1000);
      drag += dx * DRAG_K;
      // Smoothed, because one stray sample at the moment of release decides
      // the whole throw otherwise.
      grabVel = grabVel * 0.6 + (dx * DRAG_K / dt) * 0.4;
      grabX = e.clientX; grabT = now;
    });
    function release() {
      if (!dragging) return;
      dragging = false;
      fling = Math.max(-FLING_MAX, Math.min(FLING_MAX, grabVel * FLING));
    }
    el.addEventListener("pointerup", release);
    el.addEventListener("pointercancel", release);
    return true;
  }
  // The canvas is the React bundle's, and it is not there when this runs.
  if (!bindDrag()) {
    const watch = new MutationObserver(function () { if (bindDrag()) watch.disconnect(); });
    watch.observe(document.documentElement, { childList: true, subtree: true });
  }

  // Angles are accumulated rather than read off the clock, so the motion can
  // be slowed to a stop and picked up again from where it left off.
  let spin = 0, spinCos = 1, spinSin = 0;
  let wavePhase = 0, lastTick = 0;
  const FLOOR  = 0.32;       // coverage below this draws no dot at all. High
                             // enough to keep the e's counter and the gaps
                             // between letters open as the grid coarsens.
  const GRID   = 5;          // samples per axis when measuring a cell

  const FAMILY = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", ' +
                 'Helvetica, Arial, sans-serif';
  const font = (px, weight) => (weight || 800) + " " + px + "px " + FAMILY;

  const off = document.createElement("canvas");
  off.width = W * SS;
  off.height = H * SS;
  const g = off.getContext("2d", { willReadFrequently: true });

  let data = null;

  // Called once a frame so every cell in it shares one phase. `near` is how
  // far the pointer has settled into the piece, 0 to 1 — the motion eases to
  // a standstill under the hand rather than cutting out.
  function tick(near) {
    const now = performance.now();
    const dt = lastTick ? Math.min(0.05, (now - lastTick) / 1000) : 0;
    lastTick = now;
    const ease = 1 - Math.min(1, Math.max(0, near || 0));
    // The globe's own slow turn. The wave has none of its own — it only
    // turns when you turn it — so this is kept to the shape that wants it.
    if (shapeNow() === "globe") spin += SPIN * dt * ease;
    wavePhase += WAVE_SPEED * dt * ease;

    // The throw, bleeding off. Not eased by `near` like the rest: a flick
    // should finish even with the pointer resting in the field.
    if (!dragging && fling !== 0) {
      drag += fling * dt;
      fling *= Math.exp(-FLING_DRAG * dt);
      if (Math.abs(fling) < FLING_STOP) fling = 0;
    }

    const turn = spin + drag;
    spinCos = Math.cos(turn); spinSin = Math.sin(turn);
  }

  // Dot radius multiplier at a point, 0..1. Flat for every shape but the
  // globe, which uses it for the whole of its modelling.
  function scaleAt(x, y) {
    const shape = shapeNow();
    if (shape === "circle") {
      // Whatever ring() settled on for the dot at this spot, expressed
      // against the dial's radius — the grid multiplies by that, and the two
      // have to agree or the dot drawn is not the dot being hit-tested.
      const C = window.ASCIIControls;
      const base = C && C.dotRadius ? C.dotRadius() : 3;
      return base > 0 ? ringNear(x, y).r / base : 1;
    }
    if (shape !== "globe" && shape !== "wave") return 1;
    const R = Math.min(W, H) * sizeNow();
    const nx = (x - W / 2) / R, ny = (y - H / 2) / R;
    const rr = nx * nx + ny * ny;
    if (rr >= 1) return LEVELS[0];

    if (shape === "wave") {
      const t = wavePhase, nzw = Math.sqrt(1 - rr);
      // Read on the sphere's OWN surface, turned by the drag, so the field
      // rolls round with it instead of sitting still while the ball turns
      // underneath. The breathing term stays in screen space: it is the
      // whole field pulsing, not something painted on the surface.
      const lx = nx * spinCos + nzw * spinSin;
      const lz = -nx * spinSin + nzw * spinCos;
      const f = Math.sin(lx * 1.7 + t * 0.90)
              + Math.sin(ny * 2.1 - t * 0.70) * 0.9
              + Math.sin((lx + ny) * 1.3 + t * 1.10) * 0.8
              + Math.sin((lx - lz) * 1.9 - t * 0.55) * 0.7
              + Math.sin(Math.sqrt(rr) * 2.2 - t * 1.30) * 0.9;  // breathes
      // Dividing by the theoretical maximum was wrong: a sum of sinusoids
      // almost never reaches its extremes, so the field bunched around its
      // middle and only 2% of the face ever got the largest dot. tanh spreads
      // the part of the range the field actually occupies across the whole
      // 0..1, which is what gives all three sizes something to do.
      const field = 0.5 + 0.5 * Math.tanh(f / 1.8);
      // A little sphere kept underneath, so it still reads as an orb rather
      // than a flat disc of noise.
      const lam = Math.max(0, nx * LIGHT[0] + ny * LIGHT[1] + nzw * LIGHT[2]);
      const b = field * (1 - WAVE_SPHERE + WAVE_SPHERE * lam);
      return quantise(b, WAVE_STEPS);
    }

    const nz = Math.sqrt(1 - rr);

    // Spin about the vertical axis, into the sphere's own frame, so the
    // landmasses turn with it rather than swimming across its face.
    const lx = nx * spinCos + nz * spinSin;
    const lz = -nx * spinSin + nz * spinCos;
    const ly = ny;

    // Coarse octave: the landmasses. Not a map of anywhere, but shapes that
    // hold together as it turns, which is what makes it read as a globe.
    const coarse = Math.sin(lx * 2.9 + 0.6)
                 + Math.sin(ly * 3.7 - 1.2) * 0.8
                 + Math.sin(lz * 3.3 + 2.1) * 0.9
                 + Math.sin((lx + ly + lz) * 2.2) * 0.6;
    // Fine octave: coastline, and relief inside the landmasses.
    const fine = Math.sin(lx * 6.7 - 2.2)
               + Math.sin(ly * 7.9 + 1.1) * 0.9
               + Math.sin(lz * 7.1 - 0.8);
    const relief = coarse + fine * FINE;

    // Folded into repeating bands: the contours.
    const contour = 0.5 + 0.5 * Math.sin(relief * CONTOUR);
    const land = coarse > 0.3;

    const lam = Math.max(0, nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]);
    const b = (LIGHT_FLOOR + (1 - LIGHT_FLOOR) * lam)
            * (CONTOUR_FLOOR + (1 - CONTOUR_FLOOR) * contour)
            * (land ? 1 : SEA);
    return quantise(b, GLOBE_STEPS);
  }

  function draw() {
    g.setTransform(SS, 0, 0, SS, 0, 0);
    g.clearRect(0, 0, W, H);
    g.fillStyle = "#000";

    const shape = shapeNow();

    if (shape === "circle" || shape === "globe" || shape === "wave") {
      g.beginPath();
      g.arc(W / 2, H / 2, Math.min(W, H) * sizeNow(), 0, Math.PI * 2);
      g.fill();
      g.setTransform(1, 0, 0, 1, 0, 0);
      data = g.getImageData(0, 0, off.width, off.height).data;
      return;
    }

    g.textAlign = "center";
    g.textBaseline = "alphabetic";

    // Measure at a nominal size, then scale to fit the ink — not the em box,
    // which would leave the word floating high with all this empty descender.
    g.font = font(100);
    const m = g.measureText(SHAPE);
    const inkW = m.width;
    const inkH = (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) || 100;
    const size = 100 * Math.min(W * FIT_W / inkW, H * FIT_H / inkH);

    g.font = font(size);
    const m2 = g.measureText(SHAPE);
    // Baseline that puts the middle of the ink on the middle of the canvas.
    const mid = (m2.actualBoundingBoxAscent - m2.actualBoundingBoxDescent) / 2;
    g.fillText(SHAPE, W / 2, H / 2 + mid);

    g.setTransform(1, 0, 0, 1, 0, 0);
    data = g.getImageData(0, 0, off.width, off.height).data;
  }

  fit();
  draw();

  // Re-fit on resize, then make ascii-wake rebuild its grid against the new
  // stage. Throttled to a frame, because a drag-resize fires this constantly.
  let pending = 0, refit = 0;
  window.addEventListener("resize", function () {
    if (pending) return;
    pending = requestAnimationFrame(function () {
      pending = 0;
      if (!fit()) return;
      draw();
      document.documentElement.setAttribute("data-dots", "fit" + (++refit));
    });
  });

  // ---- where each dot goes -------------------------------------------------
  // Laid out from the centre outward rather than from a corner, so every row
  // is symmetric about the stage's vertical axis. Odd rows carry one dot fewer
  // and sit half a column across — that is what gives the staggered packing
  // without moving the row's centre off the axis. Shifting odd rows while
  // keeping the same count is what used to leave the edges ragged.
  function place(col, row, cols, rows, cw, ch, out) {
    // The circle keeps only its six. Every other cell is refused, so the
    // grid machinery still runs and still draws, it just has almost nothing
    // left to draw.
    if (shapeNow() === "circle") {
      const k = row * cols + col;
      const set = ring();
      if (k >= set.length) return false;
      out[0] = set[k].x; out[1] = set[k].y;
      return true;
    }
    const n = cols - (row & 1);
    if (col >= n) return false;          // the spare cell on a short row
    out[0] = W / 2 + (col - (n - 1) / 2) * cw;
    out[1] = H / 2 + (row - (rows - 1) / 2) * ch;
    return true;
  }

  // Whether a dot of radius r centred at (x, y) belongs to the shape. For the
  // circle this is exact geometry and the *whole* dot has to fit, so none is
  // ever clipped by the edge.
  // Is the stencil solid at this canvas point?
  function inkAt(cx, cy) {
    const sx = Math.round(cx * SS), sy = Math.round(cy * SS);
    if (sx < 0 || sx >= off.width || sy < 0 || sy >= off.height) return false;
    return data[(sy * off.width + sx) * 4 + 3] > 127;
  }

  function covers(x, y, r) {
    const shape = shapeNow();
    if (shape === "circle") return true;    // place() already picked them
    if (shape === "globe" || shape === "wave") {
      return Math.hypot(x - W / 2, y - H / 2) + r <= Math.min(W, H) * sizeNow();
    }
    return sample(x - W / 2, y - H / 2, r * 2, r * 2) > 0;
  }

  // How much of one grid cell the word covers. x and y arrive relative to the
  // canvas centre, which is how ascii-wake keeps its cell positions.
  function sample(x, y, cw, ch) {
    if (!data) return 0;
    const px = x + W / 2, py = y + H / 2;
    let hit = 0;
    for (let j = 0; j < GRID; j++) {
      const sy = Math.round((py + ((j + 0.5) / GRID - 0.5) * ch) * SS);
      if (sy < 0 || sy >= off.height) continue;
      const row = sy * off.width;
      for (let i = 0; i < GRID; i++) {
        const sx = Math.round((px + ((i + 0.5) / GRID - 0.5) * cw) * SS);
        if (sx < 0 || sx >= off.width) continue;
        hit += data[(row + sx) * 4 + 3];
      }
    }
    const cov = hit / (GRID * GRID * 255);
    if (cov <= FLOOR) return 0;
    // Match the range ascii-wake's own mask used, so dot sizes stay familiar:
    // solid inside, tapering at the edges rather than vanishing abruptly.
    return 0.35 + 0.65 * Math.min(1, cov * 1.15);
  }

  window.ASCIIShape = {
    sample,
    // The phone boost, so the globe can be sized against the same number
    // the hexagon is. Two views of one field that disagree about how big a
    // phone's dots should be is how the globe ended up a third the size of
    // the hexagon it morphs out of.
    phoneBoost: ringBoost,
    place,
    covers,
    tick,
    scaleAt,
    // Both of these keep the frame loop running when nothing is hovered.
    // Also true while it is being dragged or still coasting, so a throw
    // finishes even on a shape that would otherwise be sitting still.
    spinning: () => shapeNow() === "globe" || shapeNow() === "wave"
      || dragging || fling !== 0,
    // Where the field is pointed, and how fast it is still coasting. The
    // wave animates on its own, so the rendering can never tell you whether
    // a throw has finished — this can.
    turn: () => ({ angle: spin + drag, coasting: fling, held: dragging }),
    ring: ring,
    ringCount: () => RING_N,
    // controls.js calls this when a dial that changes the stencil moves,
    // before it asks ascii-wake to rebuild the grid against the new one.
    redraw: draw,
    label: () => {
      const shape = shapeNow();
      const what = shape === "circle"
        ? "Six dots in a ring, one for each project"
        : shape === "globe" ? "A turning globe, drawn in dots of five sizes"
        : shape === "wave" ? "A field of dots in five sizes, rippling in and out"
        : "The word " + shape + ", drawn in dots";
      return what + ", which swell into glass bubbles as the pointer moves over them";
    }
  };
})();
