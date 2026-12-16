/*  controls.js — the DialKit panel.
 *
 *  The field:
 *    shape        circle, globe or wave
 *    dotSize      the radius of every dot, in css px. All dots are this
 *                 size; it no longer tapers with how much of the shape
 *                 covers a given cell. For the circle it also sets how big
 *                 the cluster comes out, since the ring is sized from its
 *                 dots rather than from a share of the stage
 *    dotGap       how much air is left between two neighbouring dots of
 *                 the hexagon, in dot diameters. Spacing only: the dots
 *                 stay the size dotSize sets and the cluster opens around
 *                 them
 *    opacity      how solid every dot is drawn
 *    lineWidth    how thick each hatch stroke is, in css px
 *
 *  And a Glass folder: one dial per layer of the stack painted over a
 *  hovered project bubble, in paint order. See GLASS below.
 *
 *  The grid is derived from the dot size: one cell is a dot across. Change
 *  the dot size and the grid opens to match, which is what stops dots ever
 *  running into each other. As a share-of-the-cell value dotSize overlapped
 *  by construction above 0.5 — the share *was* the overlap. There used to be
 *  a gap dial on top of that, kept at nothing, which could only ever have
 *  pushed them further apart than the thing that sets them.
 *
 *  ascii-wake rebuilds its grid whenever data-dots changes on <html>, so each
 *  dial nudges that attribute and the next frame reads the new values back
 *  out of here.
 */
(function () {
  "use strict";

  // dotSize is in css px: a dot's radius.
  const DEFAULTS = { shape: "circle", dotSize: 4, dotGap: 0.35, opacity: 1,
                     lineWidth: 0.6 };
  let values = Object.assign({}, DEFAULTS);

  // The glass over a hovered bubble, one number per layer of guseul's stack
  // (studio.jiiwon.com/guseul), in the order it paints them. refract and
  // chromatic are geometry — they move the picture — and everything after
  // them is a tint, so only those two cost anything to change.
  const GLASS = {
    // "test" swaps the project covers for reference ones: Fleet's
    // environment maps if they are on this machine, otherwise five drawn
    // patterns — bars, checker, spectrum, rings, gradient — that show what
    // the stack does to a straight line. "work" puts the real covers back.
    // Nothing on disk changes either way, and the default is settled below
    // rather than here.
    covers:      "work",
    // Before a dot opens it is not a blank disc: it carries its own cover,
    // screened into vertical strokes the way the orb page draws its beads,
    // so opening a dot is a zoom rather than a substitution. "plain" puts
    // the bare discs back.
    // What the DOTS are screened from, which need not be what the bubbles
    // show. "env" is Fleet's reference environment maps, which read as
    // texture at dot size where a screenshot does not; "work" is the
    // project covers, as before.
    //
    // What the DOTS are screened from, which is not what the bubbles show.
    // "photo" is the twelve pictures in wake/assets/dots, with the made
    // textures filling the last seven of the nineteen places. "made" is
    // all nineteen generated, no files at all. "env" is Fleet's maps, for
    // anyone comparing against them, and "work" puts the project covers
    // back on the dots as well.
    //
    // No gate on any of these: the workshop and the live site run the same
    // one, so what is tuned here is what ships.
    dotCovers:   "photo",
    // What an open bubble holds. "picture" is the project's own stills,
    // cutting between them on the flash clock. "logo" is the site's mark on
    // a gradient of the bubble's own — the same mark in all five, a
    // different gradient each, so they read as one set.
    bubble:      "picture",
    logoHue:     265,    // where the set of gradients starts on the wheel
    logoSize:    0.4,    // the mark's long side, as a share of the bubble
    // How saturated a bubble's ground is. 0 is monochrome -- the bubble
    // becomes what a dot is, a flat wash of white at low opacity, and the
    // mark is the only thing in it with a shape. Raise it and logoHue
    // starts to mean something again.
    logoSat:     0.85,
    // And how solid that ground is. This is the whole of the bubble's
    // background now, so it is the one number that decides whether a
    // bubble reads as a presence or as a smudge.
    bubbleFill:  0.1,
    // Whether a bubble names its project. The label floats after the
    // pointer rather than sitting on the bubble: Gap is how far below the
    // cursor it rides, in dot radii, and Lag is how hard it chases, per
    // second. The lag is the floating -- pinned to the cursor it is part
    // of the cursor, and a beat of delay is what puts air under it.
    tooltip:     "on",
    tooltipGap:  0.5,
    tooltipLag:  3,
    dots:        "picture",
    // How far the wave pushes a dot's picture either way. It rides ON the
    // picture rather than replacing it, so past about half the tone it
    // carries stops reading and every dot comes out the same cloudy ball.
    // 0 holds them still, and stops the ring asking for frames at all.
    wave:        0.66,
    // How far a dot grows when it opens into its bubble, as a multiple of
    // its resting size. The picture dots grow on the same curve, so this
    // sets how much room the cover has to resolve on the way up.
    bubbleSize:  3,
    // How long a bubble holds each of its project's stills before cutting
    // to the next. Low is the point: this is meant to read as a flick
    // through the work, not as a slideshow.
    flashMs:     100,
    // Built pixels per screen pixel inside a bubble. 1 matches the display,
    // which on a retina screen is twice what this used to build. Costs the
    // square of itself, so it is the expensive one here.
    detail:      2,
    // How fast the wave travels, and how large its ripples are against a
    // dot. Scale is the "how much is happening" knob: low and a whole dot
    // brightens and dims together, high and several crests cross it at once.
    waveSpeed:   1.25,
    waveScale:   0.4,
    shade:       0.2,   // 03  how hard the light from the upper left falls
                         //     across it. This, more than anything else in
                         //     the stack, is what reads as a ball
    chromatic:   0.01,  // 04  channel split at the rim: how far the three
                         //     channels are pulled apart
    chromaticEdge: 1,    // 04  and how tightly that hugs the rim. 2 is the
                         //     curve it was fixed at; higher pins it to the
                         //     very edge, 1 spreads it over the whole face
    // 02-08 are gone, not frozen. Circle strokes, gloss, fresnel, the
    // inner shade, the milk, the top wash, the rim, the hard rim, the CA
    // rim, the specular and its crescent, the contact shadow and the
    // reflection's pointer tracking were all at nothing, and a panel of
    // controls for a surface that is not there was a museum of what this
    // used to be. The bubble is a flat tinted disc with a mark on it, so
    // the code that painted glass over it has gone with the dials.
    //
    // The chromatic pair stayed: a split at the very rim is an edge
    // treatment, and it survives the bubble going flat.
    //
    // The field's own screen of strokes, laid back over the open bubble so
    // it still belongs to the page it grew out of. 0 is the bare
    // photograph. Blend is how it is mixed: soft-light leans the tone
    // without clipping, screen only lightens, overlay hardens what is
    // already there, multiply darkens it away, and off takes the screen
    // away entirely -- which fieldOver 0 also does, but by dragging a
    // slider to one end rather than by saying so.
    fieldOver:   0.45,
    fieldBlend:  "overlay",
    // 09 the line around the silhouette, now two numbers. Width is a
    // multiple of the old fixed one, so 1 is the hairline this always
    // drew; opacity is what the single dial used to be, and keeps the
    // value it was set to.
    outerStroke: 0.6,
    outerStrokeOpacity: 1     // 09
  };
  let glass = Object.assign({}, GLASS);

  // ---- the globe ------------------------------------------------------
  // The sphere the field turns into: its size, how its orbs are sized and
  // shaded by depth, how it spins, and how you get to it. Kept apart from
  // GLASS because that is the stack that paints ONE bubble, read per
  // bubble per frame, while these describe the arrangement they all sit
  // in. Mixing them would mean two unrelated things sharing a namespace
  // and the panel offering orb spacing next to chromatic aberration.
  //
  // bubbles.js holds the same numbers as constants and falls back to them
  // key by key, so the piece is identical with no panel at all.
  const ORB = {
    // The sphere's screen radius, as a share of the window's short side,
    // and an orb's radius as a share of THAT -- so the whole arrangement
    // scales as one piece whatever the window.
    globeSize:   0.25,
    orbSize:     0.2,
    // How far the largest and smallest orbs sit either side of that. At 0
    // they are all one size and distance is the only thing that varies
    // across the sphere; at half, the spread reads as the surface having
    // a grain without any one picture looking singled out.
    orbVary:     0.5,
    // Perspective: how much larger a near orb is drawn than a far one. 0
    // is a flat disc of circles, 1 the strongest reading of a ball. Set
    // when the spread was 0 and this was carrying depth on its own; left
    // there, because it is what makes the ball read as a ball.
    depth:       0.8,
    // The depth band an orb fades across as it goes round the edge, and
    // how faintly it is still drawn once it is behind. Low limb is a hard
    // terminator — a rim rather than a haze — and backFade then decides
    // how readable the far side is. backFade 0 hides it outright.
    limb:        0.02,
    backFade:    0.6,
    // Seconds for one full turn, and the radians it twirls in ahead of
    // where it lands as it arrives.
    spinSecs:    50,
    enterTurn:   1.1,
    // Radians of extra turn per pixel scrolled, so scrolling on past the
    // globe keeps turning it.
    scrollSpin:  0.0016,
    // Getting there: how long the field takes to cross between the
    // hexagon and the sphere, and how much scrolling in one direction it
    // takes to ask for the other. The crossing is a flat duration -- the
    // field is never parked between the two.
    morphSecs:   0.55,
    scrollTrip:  110,
    // The one that is open. A hovered bubble is the thing being looked AT,
    // so it need not keep the sphere's rules — but both of these are the
    // no-change value until dialled.
    //
    // Its open size, as a multiple of the size it opens to on the hexagon.
    // The two arrangements deliberately agree, so a project is never shown
    // larger in one than the other; this is how you say the globe is the
    // exception.
    hoverSize:   1.05,
    // And how far opening lifts it out of the limb and back fade. 0 opens
    // it at whatever strength its place on the sphere had earned, so an
    // orb near the rim opens dim; 1 brings it to full wherever it is.
    hoverLift:   0,
    // How much of its turn the globe gives up while one is hovered. 1
    // brings it to rest around whatever you are looking at, 0 leaves it
    // turning under your pointer, and between the two it slows without
    // settling. It eases either way — a sphere that stops dead has been
    // paused, one that settles has been attended to.
    hoverPause:  0.9
  };

  // The border beam: the light that laps the rim of an open bubble.
  //
  // Defaults are the library's own numbers where they transfer -- 1.96s a
  // lap, a 12s hue drift of plus and minus 30 degrees -- and this field's
  // where they do not. The two that do not are the two that matter most, so
  // they come first on the panel: the beam throws OUTWARD here, where the
  // original clips its glow inside a card, and it is pitched to be seen over
  // a photograph rather than over an empty dark ground.
  const BEAM = {
    // off takes the beam away entirely, for comparing against no beam at
    // all without reloading. On a build with no panel this is not what
    // decides it -- BEAM_ON in bubbles.js is, and it is false, so the live
    // site has no beam whatever this says.
    run:       "on",
    // The headline: one multiplier over all three layers, for finding the
    // pitch before touching any of them individually.
    strength:  1.5,
    // How much of the finished beam you actually see. Not the same knob as
    // strength, which multiplies each layer BEFORE that layer is clamped --
    // at the values here wash and rim already come out past 1 and are cut
    // back to it, so turning strength down changes nothing at all until it
    // drops under about 0.67. This one scales the result after the clamp,
    // so it is the one that dims the beam rather than remixing it, and it
    // fades evenly to nothing.
    //
    // 0.4 rather than the 1 it arrived at: at full the rim is the loudest
    // thing on a page whose whole manner is quiet, and the beam reads as a
    // light the bubble is wearing rather than one catching its edge. This
    // is the second step down from that -- at 0.4 the iridescence is a
    // thing you notice on the edge rather than a thing the edge is doing.
    opacity:   0.4,
    // Which side of the rim the light falls on. inside is the original's own
    // arrangement and the one this ships with; outside throws the same glow
    // onto the page around the bubble instead, which is easier to see but
    // turns the bubble into a lamp rather than an edge catching light.
    side:      "inside",
    // How far the glow reaches on the lit side, and how little of it crosses
    // to the other. reach is the one to reach for first -- it changes the
    // whole character. These two swap roles when side does, so reach is
    // always the lit side whichever that is. On inside, bleed is the halo
    // that escapes past the rim, and it wants to stay near nothing.
    reach:     0.41,
    bleed:     0,
    // Seconds for one lap. Under about 1.2 it stops reading as light moving
    // and starts reading as something spinning.
    spinSecs:  6.66,
    // The three layers, in the stylesheet's own proportions. wash is the
    // body of the glow, rim the hairline on the edge, bloom the hairline
    // again blurred -- bloom is most of what makes it read as light rather
    // than as a drawn line, so it is the one to miss if it goes to 0.
    wash:      1.5,
    rim:       1.5,
    bloom:     1.5,
    blur:      0.2,
    // The white lit edge under all of it, which keeps the rim reading as
    // catching light and not only as coloured.
    edge:      0.4,
    // The nine colour stations: how big each is, and where it sits relative
    // to the rim. seat 1 is on the edge, below 1 pulls them inside, above 1
    // floats them off it -- and it wants to follow side, a touch inside for
    // inside and on or just past the rim for outside. blob below about 0.6
    // leaves gaps between stations and the rim goes patchy, which is the
    // fault that made the earliest version invisible however far it was
    // turned up.
    blob:      2,
    seat:      1.38,
    // The palette drifts rather than holding still, so the colours are never
    // quite the same twice. sat 0 takes the whole thing to white, which is
    // worth seeing: it is the library's non-colourful variant.
    hueDrift:  180,
    hueSecs:   60,
    sat:       1,
    // How far a bubble has to be open before the beam starts. Near 0 it
    // lights on the faintest hover; high, only a fully opened bubble has it.
    minOpen:   0.5
  };
  let orb = Object.assign({}, ORB);
  let beam = Object.assign({}, BEAM);

  // The test patterns are a workshop thing, so they are tied to the same
  // gate as the panel: wherever the dials open, the patterns are on; on the
  // live site neither exists and the real covers are the only option. That
  // way a deploy cannot ship rainbow spheres because someone forgot to put
  // a dial back, which is the kind of mistake that only ever gets noticed
  // by the person it is meant to impress.
  if (wanted()) glass.covers = "test";
  // No gate on the dot textures any more. They used to be Fleet's, which
  // could not be deployed, so the workshop ran on them and the live site
  // quietly fell back to the work covers -- two different pieces, and the
  // one being tuned was the one nobody saw. The made set ships, so both
  // run it and there is nothing here to put back.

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
    shape: () => values.shape,
    spacing: () => 2 * values.dotSize * stageScale() / COLUMN_PITCH,
    // Not the same thing as spacing above, which is the cell size of the
    // lattice the word and the globe are drawn on. This is the hexagon's
    // own: the daylight between two neighbouring project dots, in dot
    // diameters. shape.js turns it into a pitch; nothing else reads it.
    dotGap: () => values.dotGap,
    dotRadius: () => Math.max(0.5, values.dotSize * stageScale()),
    // Whether a dot is one filled disc ("solid") or hatched with straight
    // vertical strokes ("lines", as a receipt printer lays ink). The hatch
    // needs room — under about 1.3px of radius a dot has none and is drawn
    // solid regardless.
    lineWidth: () => values.lineWidth,
    opacity: () => values.opacity,
    // How far every dot in the figure swells while the pointer is in it.
    // The dots grow; their positions do not, so the circle keeps its size.
    // One object, read every frame by bubbles.js. It is the same object each
    // time — the dial panel writes into it rather than replacing it.
    glass: () => glass,
    // The globe's own numbers, same arrangement: one object, written into
    // rather than replaced, read every frame.
    orb: () => orb,
    // The beam's numbers. Same contract as glass and orb: one object, the
    // panel writes into it, bubbles.js reads it every frame.
    beam: () => beam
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
  // ...and it waits for the field to finish arriving. Mounting the panel
  // costs about 700ms of blocked main thread -- React being React -- and
  // on a cold load that lands squarely on the page's entrance, which then
  // freezes mid-fade and jumps. Nobody visiting the site sees it, since
  // the panel never loads there, but the workshop build is the one these
  // moves get judged in, so it is worth not lying to yourself about how
  // the arrival reads. The timer is the backstop for a build whose
  // entrance is switched off and so never announces itself.
  const PANEL_WAIT = 2500;    // ms before it stops waiting and mounts anyway

  // Kept apart from loadPanel because the bundler replaces loadPanel whole
  // -- there is nothing to fetch once DialKit is inlined on the page -- and
  // the waiting has to survive that. The bundled stub calls this directly.
  function afterArrival(fn) {
    let done = false;
    const go = function () {
      if (done) return;
      done = true;
      fn();
    };
    // A beat after the arrival rather than on it, so the frame it settles
    // on is actually painted before the thread goes away.
    window.addEventListener("wake:arrived",
      function () { setTimeout(go, 80); }, { once: true });
    setTimeout(go, PANEL_WAIT);
  }

  function loadPanel(start) {
    if (!wanted()) return;
    afterArrival(function () { mountPanel(start); });
  }

  function mountPanel(start) {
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
      // The arrival plays once a page and then it is gone, and watching it
      // is most of what this panel is for while it is being tuned. Cmd+R
      // does the same thing, but it also takes the panel with it and the
      // pointer has to come back from the address bar; this keeps the hand
      // where the dials are.
      reload: { type: "action", label: "Reload page" },
      shape: { type: "select", default: DEFAULTS.shape,
               options: ["circle", "globe", "wave"] },
      dotSize:    [DEFAULTS.dotSize,    1,    28,  0.1],   // css px radius. On
                                                           // the circle this
                                                           // sizes the whole
                                                           // cluster too
      dotGap:     [DEFAULTS.dotGap,     0,    1,   0.01],  // dot diameters of
                                                           // air between
                                                           // neighbours. The
                                                           // dots keep their
                                                           // size and the
                                                           // cluster opens up
                                                           // around them. At 0
                                                           // they touch, and
                                                           // the arrival has
                                                           // no room to turn
                                                           // in -- it closes
                                                           // itself down to
                                                           // suit
      opacity:    [DEFAULTS.opacity,    0.05, 1,   0.01],  // every dot at once:
                                                           // they are one path
                                                           // and one fill
      lineWidth:  [DEFAULTS.lineWidth,  0.2,  3,   0.05],  // css px. Stops
                                                           // at 3 because the
                                                           // pitch caps it there

      // A nested object becomes a folder, collapsed so the panel still opens
      // on the dials that shape the field. The order here is guseul's paint
      // order, so reading down the folder is reading the stack.
      glass: {
        _collapsed:  true,
        covers: { type: "select", default: glass.covers,
                  options: ["test", "work"] },
        dots:   { type: "select", default: GLASS.dots,
                  options: ["picture", "plain"] },
        // glass.dotCovers, not GLASS.dotCovers — the same as covers above.
        // GLASS is the shippable default; glass is it AFTER the gate has
        // had its say. Reading the frozen one here hands the panel "work"
        // and the first subscribe writes it straight back over the gate.
        dotCovers: { type: "select", default: glass.dotCovers,
                     options: ["photo", "made", "env", "work"] },
        bubble: { type: "select", default: GLASS.bubble,
                  options: ["logo", "picture"] },
        logoHue:     [GLASS.logoHue,     0,    359, 1],
        logoSize:    [GLASS.logoSize,    0.15, 0.8, 0.01],
        logoSat:     [GLASS.logoSat,     0,    0.9,  0.01],
        bubbleFill:  [GLASS.bubbleFill,  0,    0.45, 0.005],
        tooltip:   { type: "select", default: GLASS.tooltip,
                     options: ["on", "off"] },
        tooltipGap:  [GLASS.tooltipGap,  0.1,  1.6,  0.02],
        tooltipLag:  [GLASS.tooltipLag,  3,    30,   0.5],
        wave:        [GLASS.wave,        0, 1,    0.01],
        bubbleSize:  [GLASS.bubbleSize,  1.5, 6,  0.1],
        flashMs:     [GLASS.flashMs,     60,   1200, 20],
        detail:      [GLASS.detail,      0.5,  2,    0.1],
        waveSpeed:   [GLASS.waveSpeed,   0, 3,    0.05],
        waveScale:   [GLASS.waveScale,   0.4, 6,  0.1],
        shade:       [GLASS.shade,       0, 1,    0.01],
        chromatic:   [GLASS.chromatic,   0, 0.25, 0.002],
        chromaticEdge: [GLASS.chromaticEdge, 1, 8, 0.25],
        fieldOver:   [GLASS.fieldOver,   0, 1,    0.01],
        fieldBlend: { type: "select", default: GLASS.fieldBlend,
                      options: ["off", "soft-light", "overlay", "screen",
                                "multiply", "source-over"] },
        outerStroke: [GLASS.outerStroke, 0, 4,    0.05],
        outerStrokeOpacity: [GLASS.outerStrokeOpacity, 0, 1, 0.01]
      },

      // The sphere the field scrolls into. Its own folder rather than more
      // of the one above: nothing here paints a bubble, it all places one.
      globe: {
        _collapsed: true,
        globeSize:  [ORB.globeSize,  0.15,  0.60, 0.005],
        orbSize:    [ORB.orbSize,    0.03,  0.30, 0.002],
        orbVary:    [ORB.orbVary,    0,     1,    0.01],
        depth:      [ORB.depth,      0,     1,    0.01],
        limb:       [ORB.limb,       0.02,  1,    0.01],
        backFade:   [ORB.backFade,   0,     1,    0.01],
        spinSecs:   [ORB.spinSecs,   8,     300,  1],
        enterTurn:  [ORB.enterTurn,  0,     6.3,  0.05],
        scrollSpin: [ORB.scrollSpin, 0,     0.01, 0.0002],
        morphSecs:  [ORB.morphSecs,  0.15,  2.5,  0.05],
        scrollTrip: [ORB.scrollTrip, 30,    400,  5],
        hoverSize:  [ORB.hoverSize,  0.3,   3,    0.05],
        hoverLift:  [ORB.hoverLift,  0,     1,    0.01],
        hoverPause: [ORB.hoverPause, 0,     1,    0.01]
      },

      // The beam. Its own folder for the same reason the globe has one:
      // nothing here paints a bubble or places one, it all lights one.
      beam: {
        _collapsed: true,
        run:      { type: "select", default: BEAM.run, options: ["on", "off"] },
        side:     { type: "select", default: BEAM.side,
                    options: ["inside", "outside"] },
        strength: [BEAM.strength, 0,    2.5,  0.02],
        opacity:  [BEAM.opacity,  0,    1,    0.01],
        reach:    [BEAM.reach,    0,    1.2,  0.01],
        bleed:    [BEAM.bleed,    0,    0.5,  0.005],
        spinSecs: [BEAM.spinSecs, 0.4,  10,   0.02],
        wash:     [BEAM.wash,     0,    1.5,  0.01],
        rim:      [BEAM.rim,      0,    1.5,  0.01],
        bloom:    [BEAM.bloom,    0,    1.5,  0.01],
        blur:     [BEAM.blur,     0,    0.4,  0.005],
        edge:     [BEAM.edge,     0,    1,    0.01],
        blob:     [BEAM.blob,     0.2,  2,    0.05],
        seat:     [BEAM.seat,     0.7,  1.4,  0.01],
        hueDrift: [BEAM.hueDrift, 0,    180,  1],
        hueSecs:  [BEAM.hueSecs,  2,    60,   0.5],
        sat:      [BEAM.sat,      0,    2.5,  0.05],
        minOpen:  [BEAM.minOpen,  0,    0.95, 0.01]
      }
    }, {
      onAction: function (path) {
        if (path === "reload") location.reload();
      }
    });

    // Handy from the console: ASCIIControls.dials.setValue('dotSize', 9)
    window.ASCIIControls.dials = dials;

    // ---- getting the values back out ----------------------------------
    // DialKit's "Copy parameters" goes through the async clipboard API.
    // A page opened from file:// has an OPAQUE origin and Chrome refuses
    // that call — so in the one build whose whole point is being opened by
    // double-clicking, the one button whose whole job is handing the
    // numbers back is the one button that does nothing, silently.
    //
    // This takes the click first and copies the old way, which has no
    // origin rule. If that is refused too, the text is left on the page
    // and selected, so there is always SOME way to get it out.
    function paramText() {
      const v = dials.getValues();
      const parts = [];
      // A folder arrives as a nested object and there are two of them now,
      // so this walks whatever it is handed rather than naming them —
      // the next folder needs no change here.
      (function walk(o, path) {
        Object.keys(o).forEach(function (k) {
          const val = o[k];
          // A button is not a setting. If DialKit hands its action back
          // among the values, it does not belong in a list of numbers to
          // paste into the source.
          if (val && val.type === "action") return;
          if (val && typeof val === "object" && !Array.isArray(val))
            walk(val, path + k + ".");
          else parts.push(path + k + " " + val);
        });
      })(v, "");
      return 'Update the createDialKit configuration for "Dots" with these '
           + "values: {" + parts.join(", ") + "} Apply these values as the new "
           + "defaults in the createDialKit call.";
    }

    function say(msg) {
      const t = document.createElement("div");
      t.textContent = msg;
      t.style.cssText = "position:fixed;left:12px;bottom:12px;z-index:2147483647;"
        + "padding:7px 11px;border-radius:6px;background:#0b0b12;color:#e2e8f0;"
        + "border:1px solid #334155;font:12px/1.4 ui-monospace,Menlo,monospace";
      document.body.appendChild(t);
      setTimeout(function () { t.remove(); }, 1600);
    }

    function handOver(text) {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.cssText = "position:fixed;left:12px;bottom:12px;z-index:2147483647;"
        + "width:min(640px,92vw);height:112px;padding:8px;border-radius:6px;"
        + "border:1px solid #334155;background:#0b0b12;color:#e2e8f0;"
        + "font:12px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace";
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      let ok = false;
      try { ok = document.execCommand("copy"); } catch (err) { ok = false; }
      if (ok) { ta.remove(); say("Parameters copied"); return; }
      // Still here, still selected: Cmd+C works. Escape takes it away.
      ta.addEventListener("keydown", function (e) {
        if (e.key === "Escape") ta.remove();
      });
    }

    // Capture, so DialKit's own handler never runs and the clipboard is
    // not written twice with two different ideas of what the text is.
    document.addEventListener("click", function (e) {
      const el = e.target && e.target.closest && e.target.closest("button");
      if (!el || !/copy\s*parameters/i.test(el.textContent || "")) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const text = paramText();
      console.log(text);      // a third way out, for anyone with devtools
      handOver(text);
    }, true);

    let tick = 0;
    dials.subscribe((v) => {
      values = v;
      // The folder arrives as a nested object (its dotted paths are
      // DialKit's own internal addressing). Its numbers are copied into the
      // one glass object bubbles.js already holds a reference to, rather
      // than swapping the object out from under it.
      if (v.glass) Object.assign(glass, v.glass);
      if (v.globe) Object.assign(orb, v.globe);
      if (v.beam) Object.assign(beam, v.beam);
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
