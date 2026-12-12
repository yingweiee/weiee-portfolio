/*  bubbles.js — the wake.
 *
 *  Sweep the pointer through the field and the dots shove aside ahead of it,
 *  then settle back behind. Nothing grows, nothing opens; the only thing that
 *  happens is the field being disturbed and recovering, which is what the
 *  piece is named for.
 *
 *  Every dot is a little mass on a spring anchored to where it belongs. A
 *  passing pointer gives the ones near it an outward kick; the spring brings
 *  them home and the damping stops them ringing. That is the whole model —
 *  there is no wave equation and no coupling between neighbours, because the
 *  shape of the recovery is doing the work and coupling would only cost
 *  frames.
 *
 *  ascii-wake.js drives it three times a frame:
 *    begin(ctx, state)            once, before the dot grid is drawn
 *    dot(ctx, x, y, r, cell)      for every dot, to displace and draw it
 *    render(ctx)                  once, after, to lay the ink down
 */
(function () {
  "use strict";

  // ---- the shove -----------------------------------------------------------
  const REACH     = 86;   // css px — how far from the pointer a dot feels it
  const PUSH      = 2400; // how hard, before the falloff
  const SPEED_K   = 0.9;  // how much the pointer's own speed adds. A slow
                          // hand barely stirs it; a sweep throws a bow wave
  const SPEED_CAP = 2600; // px/s past which more speed adds nothing, or one
                          // flick across the canvas launches the whole field

  // ---- the recovery --------------------------------------------------------
  // Underdamped on purpose, and only just: the dots come back with a single
  // soft overshoot rather than sliding home, which is what makes it read as
  // water closing over rather than as elastic snapping back. More ring than
  // this and the field never looks still.
  const STIFF   = 170;   // spring pulling a dot to where it belongs
  const DAMP    = 7.4;   // and what takes the energy back out
  const MAX_OFF = 30;    // css px — no dot travels further than this
  // Parked below this, so a settled field costs nothing and the frame loop
  // can stop. Judged against the spring, not picked: these dots oscillate at
  // about 13 rad/s, so a dot sitting within a twentieth of a pixel of home
  // still carries up to 0.65px/s and a tighter threshold than that can never
  // be met — the first try used 0.06 and the field reported itself moving
  // for as long as the page was open.
  const REST    = 0.8;   // px/s
  const REST_D  = 0.05;  // px

  // ---- the dots' own ink ---------------------------------------------------
  const LINE_PER   = 5;     // strokes across a dot, give or take
  const LINE_MIN_P = 1.6;   // css px — the finest pitch that still reads
  const LINE_MAX_P = 3.0;   // and the coarsest
  const LINE_W     = 1.0;   // css px — fallback when no panel is loaded
  const LINE_MIN   = 1.3;   // dot radius below which there is no room at all
  const LINE_END   = 0.12;  // how much of its chord an end may give up
  const ZOOM       = 1.35;  // fallback swell while the pointer is in the field

  const zoomNow = () => (window.ASCIIControls && window.ASCIIControls.dotZoom)
    ? Math.max(1, window.ASCIIControls.dotZoom()) : ZOOM;

  // Integer hash — deterministic, so the ragged stroke ends hold still
  // instead of crawling from frame to frame.
  function ih(a, b) {
    let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) * 2.3283064365386963e-10;
  }

  function hatching() {
    const C = window.ASCIIControls;
    if (!C || !C.texture || C.texture() !== "lines") return false;
    return (C.dotRadius ? C.dotRadius() : 0) >= LINE_MIN;
  }

  // One dot, hatched: vertical strokes clipped to the dot's own circle, so
  // it is still a dot and the figure is still a grid of them. Longest
  // through the middle, tapering to nothing at the sides, which is what
  // makes a bundle of straight lines read as round.
  function strokes(ctx, x, y, r, cell) {
    const C = window.ASCIIControls;
    const P = Math.min(LINE_MAX_P, Math.max(LINE_MIN_P, 2 * r / LINE_PER));
    // Thickness is absolute, so a stroke stays the weight you asked for
    // whatever size the dots are — but capped just under the pitch, since a
    // stroke as wide as its own pitch closes the gaps and the hatch becomes
    // the solid disc it is trying not to be.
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
      const off = Math.abs(bx - x) + hw;
      if (off >= r) continue;
      const h = Math.sqrt(r * r - off * off);
      if (h < 0.25) continue;
      const top = y - h * (1 - LINE_END * ih(cell, k * 2 + 1));
      const bot = y + h * (1 - LINE_END * ih(cell, k * 2 + 2));
      ctx.rect(bx - hw, top, w, bot - top);
    }
  }

  // ---- the field's state ---------------------------------------------------
  // Four flat arrays rather than an object per dot: there are thousands of
  // them and they are walked every frame.
  let dx = new Float32Array(0), dy = dx, vx = dx, vy = dx;
  let count = 0, lastCols = 0, lastRows = 0;
  let moving = false;
  let hadPointer = false, lastX = 0, lastY = 0;
  let focusOn = 0;

  function ensure(cols, rows) {
    if (cols === lastCols && rows === lastRows) return;
    lastCols = cols; lastRows = rows;
    count = cols * rows;
    dx = new Float32Array(count); dy = new Float32Array(count);
    vx = new Float32Array(count); vy = new Float32Array(count);
    moving = false;
  }

  function begin(ctx, state) {
    const dt = Math.min(0.05, state.dt || 1 / 60);
    const cols = state.cols, rows = state.rows;
    ensure(cols, rows);
    focusOn = state.near || 0;

    // How fast the hand is going, from where it was last frame. This is what
    // separates resting a cursor on the piece from sweeping through it.
    let speed = 0;
    if (state.inside) {
      if (hadPointer) {
        speed = Math.hypot(state.hx - lastX, state.hy - lastY) / Math.max(dt, 1e-3);
        if (speed > SPEED_CAP) speed = SPEED_CAP;
      }
      lastX = state.hx; lastY = state.hy; hadPointer = true;
    } else {
      hadPointer = false;
    }

    // Kick the dots the pointer is passing. Only the cells within reach are
    // visited — walking all of them to find the handful that are near would
    // be the whole frame budget spent on nothing.
    if (state.inside && state.near > 0.001) {
      const cw = state.cw, ch = state.ch, ox = state.ox, oy = state.oy;
      const mask = state.mask, hx = state.hx, hy = state.hy;
      const c0 = Math.max(0, Math.floor((hx - ox - REACH) / cw) - 1);
      const c1 = Math.min(cols - 1, Math.ceil((hx - ox + REACH) / cw));
      const r0 = Math.max(0, Math.floor((hy - oy - REACH) / ch) - 1);
      const r1 = Math.min(rows - 1, Math.ceil((hy - oy + REACH) / ch));
      const gain = PUSH * (1 + speed * SPEED_K / SPEED_CAP) * state.near * dt;

      for (let row = r0; row <= r1; row++) {
        const home = oy + (row + 0.5) * ch;
        for (let col = c0; col <= c1; col++) {
          const i = row * cols + col;
          if (mask[i] <= 0) continue;
          const bx = ox + (col + 0.5 + (row & 1) * 0.5) * cw + dx[i];
          const by = home + dy[i];
          const ax = bx - hx, ay = by - hy;
          const d = Math.hypot(ax, ay);
          if (d >= REACH) continue;
          // Squared falloff, and a floor under the distance so a dot the
          // pointer lands exactly on is not thrown to infinity.
          const f = 1 - d / REACH;
          const k = gain * f * f / Math.max(d, 6);
          vx[i] += ax * k; vy[i] += ay * k;
          moving = true;
        }
      }
    }

    // Let the springs run. A dot that is home and still is skipped outright,
    // so a settled field is a walk of comparisons rather than real work.
    if (moving) {
      const decay = Math.exp(-DAMP * dt);
      let live = false;
      for (let i = 0; i < count; i++) {
        let X = dx[i], Y = dy[i], VX = vx[i], VY = vy[i];
        if (X === 0 && Y === 0 && VX === 0 && VY === 0) continue;
        VX = (VX - STIFF * X * dt) * decay;
        VY = (VY - STIFF * Y * dt) * decay;
        X += VX * dt; Y += VY * dt;
        const m = Math.hypot(X, Y);
        if (m > MAX_OFF) { const s = MAX_OFF / m; X *= s; Y *= s; VX *= s; VY *= s; }
        if (m < REST_D && Math.hypot(VX, VY) < REST) { X = Y = VX = VY = 0; }
        else live = true;
        dx[i] = X; dy[i] = Y; vx[i] = VX; vy[i] = VY;
      }
      moving = live;
    }

    // Every dot is the same colour, so they all go into one path and are
    // filled once. At a fine grid that is thousands of fills saved a frame.
    ctx.beginPath();
  }

  function dot(ctx, x, y, r, cell) {
    const i = cell | 0;
    if (i >= 0 && i < count) { x += dx[i]; y += dy[i]; }

    // The whole field swells while the pointer is in it. Only the dots grow —
    // their places do not — so the circle keeps its size and its outline.
    if (focusOn > 0.002) r *= 1 + (zoomNow() - 1) * focusOn;

    if (r < 0.15) return;
    if (hatching()) { strokes(ctx, x, y, r, cell); return; }
    ctx.moveTo(x + r, y);          // lift the pen, or arcs chain together
    ctx.arc(x, y, r, 0, Math.PI * 2);
  }

  function render(ctx) {
    ctx.fill();
  }

  window.ASCIIBubbles = {
    begin: begin,
    dot: dot,
    render: render,
    // Keeps the frame loop alive while the field is still settling, so the
    // wake finishes closing after the pointer has gone.
    active: function () { return moving; },
    dotsOnly: function () { return true; }
  };
})();
