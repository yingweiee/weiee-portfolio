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
  const LINE_W     = 1.0;   // css px — fallback when no panel is loaded
  const LINE_MIN   = 1.3;   // dot radius below which there is no room at all
  const LINE_END   = 0.12;  // how much of its chord an end may give up
  const ZOOM       = 1.35;  // how far every dot swells while the pointer is
                            //     in the field. Only the globe and the wave
                            //     ever see it: the circle is the project
                            //     ring, which opens a bubble instead and
                            //     leaves before this runs

  // Integer hash — deterministic, so the ragged stroke ends hold still
  // instead of crawling from frame to frame.
  function ih(a, b) {
    let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) * 2.3283064365386963e-10;
  }


  // ---- the covers ----------------------------------------------------------
  // The real photographs, drawn into the bubble as photographs. They used to
  // be screened into vertical strokes to match the dots' own ink, but a
  // screen is a flat mark and the thing this is now is a sphere of glass with
  // a picture suspended in it — fleetai.com's marbles hold actual
  // environment photographs, and that is what reads as being inside
  // something rather than printed on it.
  // Each project is a LIST, not one picture. v1 of this site cut between a
  // project's stills while you were reading it — cuts, never crossfades,
  // because at that speed a blend only reads as mud — and the bubble does
  // the same now: the cover is the first frame, and while the bubble is
  // open the rest of the set goes past behind the glass.
  //
  // The first entry of each list is the file the bubble used to show on its
  // own, and each of those is byte-for-byte that project's asset-01, so
  // nothing at rest looks any different. A list one entry long simply sits
  // there — which is what v1 did with a project that had no set.
  // What each bubble is called, in the same order. The tooltip is the only
  // place the work is ever named, so these are the display spellings the
  // companies use themselves, not the slugs the files are keyed on.
  // In the order the site lists them, so the two cannot drift apart.
  const NAMES = ["Voiceflow", "Reducto", "Colosseum", "David AI",
                 "Orchestra Bio", "Receiptor", "Compositions"];
  // What each piece of work actually was, in the same order. Shown after
  // the name in the lighter of the label's two inks, so the pair reads as
  // one line with a subject and a qualifier rather than as two facts of
  // equal weight.
  //
  // An empty string draws the name on its own, with no separator, for any
  // entry that has no category to give.
  const WORK = ["Brand, Website",   // Voiceflow
                "Brand, Website",   // Reducto
                "Brand, Website",   // Colosseum
                "Website",          // David AI
                "Website",          // Orchestra Bio
                "Tool",             // Receiptor
                "Motion"];          // Compositions

  // Where each one goes, in the same order again. The work is the
  // client's, so the destination is the client's own site rather than a
  // case study of ours: the piece names the project and then hands you
  // over to it.
  //
  // An empty string makes that bubble inert -- it still opens and is
  // still named, it just has nowhere to send you.
  const LINKS = ["https://www.voiceflow.com",   // Voiceflow
                 "https://www.reducto.ai",      // Reducto
                 "https://www.colosseum.com",   // Colosseum
                 "https://www.withdavid.ai",    // David AI
                 "https://www.orchestra.bio",   // Orchestra Bio
                 "https://receiptor-app.vercel.app",   // Receiptor
                 ""];                           // Compositions, nowhere to go

  const IMG_SETS = [
    ["/wake/assets/work-voiceflow.webp",
     "/assets/works/voiceflow/voiceflow-asset-02.webp",
     "/assets/works/voiceflow/voiceflow-asset-03.webp",
     "/assets/works/voiceflow/voiceflow-asset-04.webp",
     "/assets/works/voiceflow/voiceflow-asset-05.webp",
     "/assets/works/voiceflow/voiceflow-asset-06.webp"],
    ["/wake/assets/work-reducto.webp",
     "/assets/works/reducto/reducto-asset-02.webp",
     "/assets/works/reducto/reducto-asset-03.webp",
     "/assets/works/reducto/reducto-asset-04.webp",
     "/assets/works/reducto/reducto-asset-05.webp"],
    ["/wake/assets/work-colosseum.webp",
     "/assets/works/colosseum/colosseum-asset-02.webp",
     "/assets/works/colosseum/colosseum-asset-03.webp",
     "/assets/works/colosseum/colosseum-asset-04.webp",
     "/assets/works/colosseum/colosseum-asset-05.webp",
     "/assets/works/colosseum/colosseum-asset-06.webp"],
    ["/wake/assets/work-david-ai.webp",
     "/assets/works/david-ai/davidai-asset-02.webp",
     "/assets/works/david-ai/davidai-asset-03.webp",
     "/assets/works/david-ai/davidai-asset-04.webp",
     "/assets/works/david-ai/davidai-asset-05.webp"],
    // The one project whose cover is NOT its asset-01. The teaser only
    // shows a bubble whose cover clears TEASE_LIT, and Orchestra's first
    // shot is a dark hero: 0.119 against the 0.15 it needs. Its third is
    // the same page in full daylight at 0.613, so that one leads and the
    // rest follow in order -- all five still show, and the piece can
    // actually offer the project in its opening run.
    ["/wake/assets/work-orchestra.webp",            // = asset-03
     "/assets/works/orchestra/orchestra-asset-01.webp",
     "/assets/works/orchestra/orchestra-asset-02.webp",
     "/assets/works/orchestra/orchestra-asset-04.webp",
     "/assets/works/orchestra/orchestra-asset-05.webp"],
    // Receiptor. Not a client: a thing of our own, so the link goes to the
    // app itself rather than to somebody's site, and the WORK line says so
    // instead of naming a service.
    //
    // Three pictures, and the cycle is back. It ran to nine once -- the
    // panel, the settings, the paper slips -- and that set was the problem
    // rather than the cycling: nine views of a product's furniture played
    // at you is a demo reel, and the bubble was right to be cut to one.
    //
    // These three are not that. They are one receipt, followed through:
    // the flower someone was sent, what it says when you read it, and the
    // moment it lands on the person it was for. That is a thing happening,
    // and a sequence is the only way to show it -- a single still can hold
    // the artifact or the delight, never both.
    //
    // coverFor indexes IMG_SETS[pic] by the flash clock and flashes() steps
    // it on, so the order here is the order they come round in. The flower
    // leads because it is the one that has to read instantly and because
    // leaving a bubble puts the set back to its cover.
    //
    // All three are paper at 0.904, 0.930 and 0.852 against the 0.15 the
    // teaser asks, so whichever is showing, this stays among the likeliest
    // to be picked for the opening run.
    ["/assets/works/receiptor/receiptor-cover.webp",
     "/assets/works/receiptor/receiptor-memories.webp",
     "/assets/works/receiptor/receiptor-confetti.webp"],
    // Compositions, the motion studies, back from the earlier site. Its
    // assets there were four clips and nothing still, so these three are
    // frames pulled out of them to sit beside the cover that already
    // existed.
    //
    // It will never appear in the opening teaser and there is no version of
    // it that would. TEASE_LIT wants 0.15 and this work is shaders on black:
    // the cover is 0.018, the frames 0.019 / 0.017 / 0.093, and sampling all
    // four clips at thirteen points each put the brightest moment anywhere
    // in the series at 0.111. Orchestra had the same trouble and a daylight
    // shot to fix it; this one has no bright moment to find. It opens on
    // hover like everything else.
    // Ordered brightest first, the same trick Orchestra uses, because the
    // bubble shows the picture itself and the cover at 0.018 opened as a
    // black disc on the light page -- a hole in the ring rather than a
    // project. still-03 at 0.093 is five times the light and is what leads
    // now. It still does not reach the teaser; nothing here does. It just
    // stops the one bubble a visitor actually opens from being a void.
    ["/assets/works/compositions/compositions-still-03.webp",
     "/wake/assets/work-compositions.jpg",
     "/assets/works/compositions/compositions-still-01.webp",
     "/assets/works/compositions/compositions-still-02.webp"]
  ];
  // ---- how the ring answers a bubble, the way Dock does --------------------
  // Two things at once, which is what made Dock read in the original: the
  // dots near the bubble GROW, and their distance from it scales by the same
  // factor so they spread as they grow and the gaps keep up. Magnification
  // alone would have them swell into each other.
  //
  // The magnification does not make room, though — at 1.1 it never could
  // against a bubble three times a dot. The room comes from CRUSHING what
  // the bubble reaches: a dot it would cover is pushed out until its inner
  // edge rests on the rim, and shrunk by however far it had to travel to
  // get there. Deep enough in and that reaches nothing and the dot is gone,
  // but the ones at the boundary stay, small, parked against the glass.
  //
  // Measured off the reference capture, in units of a resting dot (42.3px
  // there, against a 150px bubble):
  //
  //   magnification   1.05-1.12, mild taper with distance
  //   outward step    a flat 21px — 0.50 of a dot radius — at every
  //                   distance alike, 182px out to 278px
  //   rim gap         6.4px, 0.16 of a dot radius
  //   crushed dots    0.28 of full size at the boundary, nothing deeper in,
  //                   sitting with their inner edge on the rim
  //
  // The one place this deliberately parts company with the capture. There
  // the crushed dots survive as specks parked against the glass; here they
  // are taken all the way to nothing, because around a bubble of this size
  // they read as grit on the rim rather than as dots. DOCK_CRUSH is what
  // decides it: at 2.3 a dot short by 1.3 radii keeps a fifth of itself,
  // at 1.0 anything short by a full radius is gone. The collapse is still
  // animated, so they shrink out rather than blink out — which is the part
  // of the capture that mattered.
  //
  // Everything here is a share of a dot radius, so the ring behaves the
  // same at any dot size.
  const DOCK_MAG   = 0.15;  // how much a neighbour grows, at the peak
  const DOCK_SIGMA = 5.2;   // how far that reaches, in dot radii
  const DOCK_STEP  = 0.50;  // flat outward nudge, as a share of a dot radius
  const DOCK_GAP   = 0.16;  // clear space a bubble keeps around it, the same
  const DOCK_CRUSH = 1.0;   // how short a dot may fall, in dot radii,
                            //     before it is gone altogether
  // ...and the whole lot is chased rather than snapped to. In the capture
  // the bubble is already gone at 3.267s while its neighbours are still at
  // 0.75 and growing, reaching full size around 3.4 — a tenth of a second
  // behind. That lag is the jiggle: the dots are never quite where the
  // pointer says they should be, so the cluster wobbles as it moves.
  // 20/s puts a crushed dot back to 90% about 110ms after the bubble has
  // gone, which is what the capture does. Slower and the ring feels like
  // treacle; faster and the lag stops reading at all and the dots simply
  // teleport, which is where this started.
  //
  // Getting OUT of the way is a different matter and much quicker. The
  // capture has its neighbours already crushed to 0.07 while the bubble
  // is only at 117 of its eventual 150 — they are gone well before it
  // arrives. They have to be: the bubble is still part transparent while
  // it opens, so a dot that has not moved yet shows through the glass.
  // Ducking fast and returning slowly is also what makes the ring read as
  // flinching from the pointer rather than breathing with it.
  // Clear space. The dock shoves neighbours aside and crushes the ones it
  // cannot shove; past a certain bubble size that only piles them up on the
  // rim as grit, which is exactly what a mark in the middle does not want
  // behind it. So the dots inside a bubble's margin leave instead, and the
  // dock is left to handle the few on the boundary.
  //
  // Measured from the GLASS outward in dot radii, and from each dot's own
  // resting place rather than wherever the dock has pushed it to: read off
  // the docked position, a dot shoved out of the margin would un-fade,
  // drift back in, fade again, and hunt there forever.
  //
  const DOCK_RATE  = 20;    // per second, on the way back
  const DOCK_DUCK  = 48;    // and on the way out of the way
  // A dot gets out of the way of where the glass is ABOUT to be, not where
  // it is. Without this the slow zoom leaves a standing chase error all
  // the way up — the bubble is never far enough ahead in one frame to make
  // the dot duck hard, so it creeps over it instead. Aiming a few frames
  // ahead costs nothing at rest, since the lead runs out at full open.
  const DOCK_LEAD  = 0.15;  // how far ahead, as a share of the opening

  const SHOW_SWELL = 3.6;   // how far a dot grows while it shows its cover,
                            //     unless the dial says otherwise

  // See all: every dot opens at once. They cannot open to the hover size —
  // the lattice pitch is 2.5 dot radii, so a bubble of 3 would swallow its
  // neighbours and there would be no neighbours left to swallow, since all
  // nineteen are bubbles now and the dock has nothing to push aside. So
  // they open to whatever fits the pitch instead: 1.15 leaves a fifth of a
  // dot radius of black between each pair, which is what stops it reading
  // as one sheet of glass. Growth is not what makes this a bubble anyway —
  // the strokes closing into a photograph under a rim is.
  const SEEALL_SWELL   = 1.15;
  // ...and then it leaves the lattice altogether. "See all" is the orbs
  // page in bubble form: the nineteen come off the hexagon and onto the
  // surface of one sphere, which turns. Every number here is read straight
  // off orbs.html so the two pieces are the same object seen twice.
  //
  //   GLOBE_R     screen radius, as a share of the short side
  //   GLOBE_ORB   a bubble's radius, as a share of that
  //   GLOBE_VARY  how far the biggest and smallest sit either side
  //   GLOBE_T     seconds for a full turn
  //   GLOBE_DEPTH how much larger a near bubble is drawn than a far one
  //   GLOBE_LIMB  the depth over which one fades as it goes round
  //   GLOBE_BACK  how faintly it is drawn once it is behind
  //
  // The one thing that does NOT carry over is how the far side is held
  // back. There it sets stroke width, because every orb shares one path
  // and one fill and there is no alpha to be had. A bubble is a drawn
  // image, so here it can simply be the alpha it always wanted to be.
  //
  // These are the fallbacks the piece runs on with no panel loaded. They
  // started as the orbs page's own numbers and have since been tuned here,
  // so the two are no longer the same sphere: this one is smaller, its
  // orbs are larger and all one size, and depth does the whole of the work
  // that size variety used to share.
  const GLOBE_R     = 0.25;
  // GLOBE_R was measured off a nineteen-dot ring. Dots spread over a
  // sphere go as its area, so holding the radius fixed while the ring
  // shrank to seven would keep the same sphere with a third of the dots
  // on it -- which does not read as a globe, it reads as a scatter.
  // Scaling by the square root of the count keeps the spacing the
  // arrangement was tuned at, whatever the ring is.
  const GLOBE_N0    = 19;
  const GLOBE_ORB   = 0.2;
  // How far the largest and smallest sit either side of that. This was 0
  // for a while, on the argument that nineteen bubbles carrying nineteen
  // pictures are compared with one another constantly, so a size that
  // means nothing reads as a mistake. Half-way is the middle of that
  // argument and the orbs page's 0.61, where the spread reads as surface
  // texture: enough variety that the sphere has a grain to it, not so
  // much that one picture looks picked out. Depth stays at 0.8 and still
  // carries most of the distance.
  const GLOBE_VARY  = 0.5;
  // ---- solo, the phone artifact --------------------------------------------
  // One project at a time, carried round to you by the globe, with a button
  // under it. The field's ordinary manner is a thing you explore: nineteen
  // dots, and what you get is what you point at. That asks for a pointer
  // and a lot of screen, and a phone has neither, so this mode turns the
  // piece into something that presents itself instead -- the sphere turns,
  // whichever orb is nearest the front is open, and the one under it hands
  // over to the next as it comes round.
  //
  // On a phone this is now what you get. Not because the field is broken
  // there -- it works -- but because what it asks of you is the part a
  // phone cannot give: a pointer to hover with, and enough screen that
  // nineteen dots are each worth aiming at.
  //
  // SOLO_ON stays false even so, because it is not the phone switch. It
  // forces solo at EVERY size, which is right for the artifact (looked at
  // on a desktop as often as a phone) and wrong for the site. The bundler
  // flips this one; the site is decided by the width below.
  const SOLO_ON = false;
  // The site's own definition of a phone, not a second one: 640 css px is
  // the breakpoint style.css lays out to and shape.js boosts the ring at
  // (its RING_PHONE). Read straight off window rather than through the
  // shape module's phoneBoost(), which answers the same question -- solo()
  // is asked at module scope, before that module is reachable, and the
  // answer below is cached for good. A late, confident, wrong answer is
  // worse than a duplicated constant.
  const SOLO_PHONE = 640;
  let soloSaid = null;
  function solo() {
    if (soloSaid === null) {
      let asked = false, refused = false;
      try {
        const q = location.search;
        // ?solo=0 and ?nosolo both get you the field back on a phone. The
        // order matters: ?solo=0 also matches the asking pattern, since
        // the boundary sits happily before the "=".
        refused = /[?&](nosolo\b|solo=(0|off|no)\b)/.test(q);
        asked   = /[?&]solo\b/.test(q);
      } catch (e) {}
      const narrow = (window.innerWidth || SOLO_PHONE + 1) <= SOLO_PHONE;
      soloSaid = refused ? false : (SOLO_ON || asked || narrow);
    }
    // Deliberately settled once and kept. A viewport can cross 640 mid-visit
    // -- a rotation, a desktop window dragged narrow -- and swapping the
    // whole manner of the piece underneath someone is worse than being a
    // little wrong about their screen. They reload if they want the other.
    return soloSaid;
  }
  // A revolution takes this instead of GLOBE_T. Seven orbs share it, so the
  // figure that matters is the quotient: 28 gives each project about four
  // seconds at the front, which is long enough to read a name and look at a
  // picture and short enough that waiting for the next one is no wait. At
  // the 50 the sphere uses otherwise it is seven, and seven is a pause.
  const SOLO_SPIN   = 28;
  // How much of the orb-size spread survives in solo. See buildOrbs.
  // 0.65, up from 0.4. At 0.4 the closed orbs ran 0.5 to 0.9 of the share
  // and no longer competed with the open one -- but they had stopped being
  // the same kind of object as it, which is a different fault from the one
  // it fixed. This keeps the gap and closes some of it: 0.5 to 1.15.
  const SOLO_FLAT   = 0.65;
  const GLOBE_T     = 50;
  const GLOBE_DEPTH = 0.8;
  // A hard terminator rather than a soft one: an orb is at full strength
  // until it reaches the edge and is gone just past it, so the sphere has
  // a rim instead of a haze. What keeps the far side readable is BACK,
  // which is high enough that behind is dim rather than absent.
  const GLOBE_LIMB  = 0.02;
  const GLOBE_BACK  = 0.6;
  // ---- the one that is open ----------------------------------------------
  // A hovered bubble is the thing being looked AT, so it need not keep the
  // sphere's rules. Both of these are 1 and 0 — no change — until dialled.
  //
  // Its open size, as a multiple of the size it opens to on the hexagon.
  // That size is deliberately the same in both arrangements so a project
  // is never shown larger on one than the other; this is the dial for
  // saying the globe is the exception.
  const GLOBE_HOVER = 1.05;
  // And how far opening lifts it out of the limb and back fade. At 0 it
  // opens at whatever strength its place on the sphere had earned, so an
  // orb near the rim opens dim; at 1 it comes up to full however far round
  // it had got.
  const GLOBE_LIFT  = 0;
  // How much of its turn the globe gives up while one is hovered. 1 brings
  // it to a stop, 0 leaves it turning under your pointer, and between the
  // two it slows without settling.
  const GLOBE_PAUSE = 0.9;
  // How long the field takes to cross between the two arrangements, and
  // it twirls in 1.6 radians ahead of where it lands, the way the orbs
  // page enters.
  //
  // A duration, not a rate. This eased exponentially toward the target,
  // which never actually arrives: the visible part was over in about a
  // second but the last of it crept in for another, and the whole of that
  // creep counted as in-flight -- the field looked settled while it still
  // had somewhere to be. Crossing a fixed distance in a fixed time has an
  // end, and the smoothstep below does the easing the exponential was
  // there for, from a standstill to a standstill.
  // 0.55, down from 0.8. Both ways: the crossing is one trip and the dial
  // is one number, and a field that takes longer to come back than it took
  // to go is a field that has an opinion about which way you are scrolling.
  const MORPH_SECS  = 0.55;
  const ENTER_TURN  = 1.1;
  // ---- the arrival ---------------------------------------------------------
  // The field comes forward out of the dark: back a little, soft and
  // small, travelling up to the glass as it resolves.
  //
  // What makes a moving arrival possible at all is the lattice the strokes
  // stand on (see picStrokes). A dot here is a PICTURE screened into
  // columns at a fixed 1.7px pitch, and while those columns were centred on
  // the dot, anything that moved or grew re-counted them and slid the
  // picture half a pitch sideways several times on the way in. That is why
  // the earlier passes at this jittered: not the curve driving them, the
  // screen under them.
  const ENTER_TIME  = 0.62;   // seconds for the arrival to settle. Every
                              //     other number here is a SHARE of this,
                              //     so the whole move keeps its proportions
                              //     when this changes -- only the teaser's
                              //     open rate is in real seconds and has to
                              //     be brought along by hand
  const ENTER_FADE  = 0.22;   // share of that spent coming up to full light.
                              //     Short, and that is the point: this is
                              //     the fade on the WHOLE field, and every
                              //     dot is already fading in on its own
                              //     underneath it. Run long, the two
                              //     multiply and the first third of the
                              //     arrival is an empty screen -- which is
                              //     not restraint, it is a wait
  const ENTER_BLUR  = 13;     // px the field is out of focus at the start
  const ENTER_SHARP = 0.72;   // share of the arrival spent coming into focus
  let   entT = 0;             // seconds since the first frame
  const entP = () => (ENTER_TIME > 0 ? Math.min(1, entT / ENTER_TIME) : 1);

  // The field arrives by coming FORWARD. It stands a little way back --
  // smaller, soft, dark -- and travels up to the glass, resolving as it
  // comes. There is no turn in it any more: a rotation is a thing the
  // field DOES, and anything the field does is a performance the page has
  // to sit through. A move toward the viewer is something that happens to
  // the camera instead, which is why it reads as arriving rather than as
  // animating.
  //
  // It is two moves, not one, and keeping them apart is the whole trick:
  //
  //   the DOLLY    one number for the entire field, position and size
  //                together, so the hexagon is rigid while it travels
  //   the WAKING   each dot coming up in size and in light on its own
  //                clock, handed out from the middle outward
  //
  // Because the dolly scales places and radii by the same factor, it can
  // never close the gaps between dots -- a uniform scale keeps every
  // clearance in proportion -- and because the waking only ever makes a
  // dot SMALLER than the dolly has already allowed for, the two together
  // cannot collide either. That is worth having in one sentence: the
  // arrangement this replaced needed its spacing solved numerically.
  const ENTER_DEPTH = 0.62;   // how far back it starts, as a scale of the
                              //     whole field. This used to say 0.82 and
                              //     warn that much under it the travel
                              //     reads as a zoom -- which was right
                              //     when the field then went on to perform
                              //     an opening run. With the run gone the
                              //     arrival is the only move the page has,
                              //     and it should be worth watching, so it
                              //     now starts a good way further back and
                              //     takes the longer journey. Below about
                              //     0.5 the first frame is a huddle too
                              //     small to read as the hexagon
  const ENTER_SEED  = 0.24;   // and the size one dot starts at, within
                              //     that, as a share of its own. Smaller
                              //     than it was for the same reason as the
                              //     depth: more of each dot's growing
                              //     happens where you can see it
  const ENTER_POP   = 0.30;   // share of the arrival spent handing out the
                              //     dots' starts. The rest of it, below,
                              //     is how long one dot takes -- so a dot
                              //     is still coming up while the next are
                              //     being handed theirs, and the field
                              //     reads as one thing waking rather than
                              //     as nineteen things taking turns
  const ENTER_GROW  = 0.70;   // share of the arrival one dot spends waking.
                              //     This plus the handing out is exactly
                              //     1, so the furthest dot finishes on the
                              //     same frame the camera does

  // Two curves, and they are different on purpose. Nothing overshoots.
  //
  // A dot WAKING is a light coming on: it should start at once and ease
  // only into its rest, so a cubic out.
  const entEase = (u) => 1 - Math.pow(1 - u, 3);
  // The field TRAVELLING is a camera, and a camera eased only at the end
  // has already arrived by the time you notice it left -- measured, a
  // cubic out had seven eighths of the journey behind it at the halfway
  // mark, which left the dots still waking over a field that had stopped.
  // Eased at both ends it leans in, crosses, and settles, and it finishes
  // on the same frame the last dot does.
  const entGlide = (u) => u * u * (3 - 2 * u);

  // The dolly. One number, read per dot per frame but the same for all of
  // them, so the field travels as a body.
  function entDepth() {
    const e = entP();
    if (e >= 1) return 1;
    return ENTER_DEPTH + (1 - ENTER_DEPTH) * entGlide(e);
  }

  // Which dot wakes when: ordered by how far out it sits, so the middle
  // lights first and the corners last. The old order was a per-dot hash,
  // which scattered the starts about and read as sparkle -- fine over a
  // turn, wrong under a move this plain, where the only structure left to
  // show is the hexagon's own. Distances are normalised once per layout:
  // the ring is nineteen fixed places, and measuring them every frame
  // would be nineteen square roots for an answer that cannot change.
  let entWho = null;
  function entDelays(ring, cx, cy) {
    if (entWho && entWho.n === ring.length) return entWho;
    const out = [];
    let far = 0;
    for (const d of ring) {
      const q = Math.hypot(d.x - cx, d.y - cy);
      out.push(q);
      if (q > far) far = q;
    }
    for (let i = 0; i < out.length; i++) out[i] = far > 0 ? out[i] / far : 0;
    out.n = ring.length;
    entWho = out;
    return out;
  }
  // How far along one dot's own waking is, 0 to 1.
  function entUp(i, ring, cx, cy) {
    const e = entP();
    if (e >= 1) return 1;
    const delay = ENTER_POP * (entDelays(ring, cx, cy)[i] || 0);
    const u = (e - delay) / ENTER_GROW;
    return u <= 0 ? 0 : u >= 1 ? 1 : entEase(u);
  }

  // Seeded off the index alone, so it is the same on every load: a field
  // that reshuffles every refresh is not a design, it is a random number
  // generator with a view. The waking has no use for it now that it goes
  // in rings; the teaser's own order still does.
  const jitter = (n) => {
    const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return v - Math.floor(v);
  };
  // Alongside the waking, the field comes into FOCUS. One blur on one
  // fill -- the dots are a single path, so this costs one pass and not one
  // per dot -- and it is what makes the first moment read as something
  // resolving rather than as a field that was simply switched on dim.
  function entBlur() {
    const e = entP();
    if (e >= ENTER_SHARP || ENTER_BLUR === 0) return 0;
    const k = 1 - e / ENTER_SHARP;
    return ENTER_BLUR * k * k;
  }
  // A ramp off the mark -- a fade that eases IN as well arrives twice and
  // reads as a hesitation -- eased only at the END, because a brightness
  // that climbs at full rate and then stops is a corner, and a corner in
  // light is the easiest thing here to see.
  function entFade() {
    const f = Math.min(1, entP() / ENTER_FADE);
    return f * (2 - f);
  }
  // ---- the glimpses --------------------------------------------------------
  // Once the field has arrived and nobody has touched it, it shows itself:
  // one project at a time, each held about as long as a glance, flicking
  // from dot to dot and then stopping.
  //
  // It runs AFTER the arrival, not inside it. Inside, it was competing
  // with the thing it was laid over -- the dots were still waking and a
  // picture arriving on one of them was the only event in a field that
  // was meant to read as one move. After, it has the stage: the hexagon
  // is settled and still, and the only thing happening is the work.
  //
  // Its clock is its own, in seconds, and not a share of the arrival.
  // That coupling was the source of three separate retunings as the
  // arrival got shorter: a glance is a glance whatever the load did.
  //
  // It shows COVERS only, never waking the full sets. A hover wakes a
  // project's other stills because somebody is looking at it; glimpsing
  // every dot would fetch every picture in the place unasked, which is
  // the exact spend the lazy sets exist to avoid.
  // Off. The run's only remaining effect was the dot dropout, and that is
  // gone; with nothing left for it to drive, the clock would only hold the
  // field in a half-second dead zone after the arrival.
  const TEASE_ON   = false;
  const TEASE_WAIT = 0.06;    // seconds after the field settles before the
                              //     first one. It was 0.22 -- a beat, to
                              //     let the arrival be over before the
                              //     work started -- and a beat is a
                              //     STOP. The load is 0.45s of dots
                              //     coming forward; a quarter of a second
                              //     of a motionless field after that is
                              //     half the arrival again spent on
                              //     nothing, and the run that follows
                              //     reads as a second event rather than
                              //     as the rest of the first one.
                              //     0.06 is one dot's rise: long enough
                              //     that the first picture lands after
                              //     the field rather than with it, short
                              //     enough that it is the next beat and
                              //     not a new bar
  const TEASE_HOLD = 0.09;    // seconds each one is held. Eleven a second:
                              //     fast enough that the run reads as one
                              //     continuous flicking rather than as a
                              //     series of separate events
  const TEASE_RUN  = 5;       // how many of them, then it hands over.
                              //     Twelve once, with the last two run
                              //     short so the sequence accelerated
                              //     away rather than stopping on a held
                              //     picture; those went, then three
                              //     more off the end, then two more.
                              //     Five at an even 0.09 is a little
                              //     under half a second of field, and
                              //     the run ends where the beat does.
                              //     Five is also the number of ROWS,
                              //     which changes what the field can
                              //     do rather than just how long it
                              //     does it for: five dots fit the
                              //     hexagon one to a row, and five can
                              //     be placed with no two of them
                              //     neighbours, which seven could not
  const TEASE_LET  = 0.14;    // seconds the hand-over takes, so a bubble
                              //     the pointer catches mid-glimpse grows
                              //     into a hover rather than snapping
  let   teaseT     = 0;       // seconds since the field settled
  let   teaseGo    = true;    // until the pointer takes the field
  let   teaseMix   = 0;       // 1 while glimpsing, easing out when done
  // The two sides of the hand-off, in SECONDS, and deliberately unequal.
  //
  // They were equal and matched, on the reasoning that what one loses the
  // other gains and so the field always has a picture in it. The sum does
  // hold -- measured flat at 0.999 across the whole run -- and the run
  // still read as separate flashes with gaps, because the sum is the
  // wrong quantity. A dot does not carry a photograph in proportion to
  // how open it is: it resolves from strokes into the picture between
  // MORPH_FILL0 and MORPH_FILL1, 0.40 and 0.93. At the crossing both dots
  // sit near half, and half is NINE PER CENT of a photograph. Two of
  // those is a fifth of a picture spread over two places -- which is what
  // the eye was reporting as a hole, and it was right.
  //
  // So they do not cross at half. The incoming one is at the picture
  // before the outgoing has left it: full in 35ms, while the one before
  // it takes 75ms to go. At the thinnest moment, 17ms in, the pair carry
  // 0.79 of a photograph between them, and the quantity that matters
  // never approaches zero.
  //
  // Linear and in seconds, not a chase: the chase steps by dt x rate
  // clamped at 1, so any rate past 60 is a hard cut on a 60Hz screen and
  // a fade on a 120Hz one. The same two numbers should not describe two
  // different moves on two machines.
  const TEASE_RISE = 0.035;   // seconds to come up to the picture
  const TEASE_SNAP = 0.045;   // and the fall of the very last one, which
                              //     has nothing coming to take the eye
                              //     off it. Mid-run a picture is only
                              //     half gone before the next is up and
                              //     the fade is never watched; at the
                              //     end it is the only thing on screen,
                              //     so the same 75ms is seen in full and
                              //     reads as the run holding its breath
  const TEASE_FALL = 0.075;   // and for the one before it to go, trailing
                              //     behind the walk like the tail of it
  let   teaseKs    = null;
  function teaseList(ring) {
    if (teaseKs && teaseKs.n === ring.length) return teaseKs;
    // EVERY dot, not just the middle seven. A hover is confined to those
    // because the surround carries repeats and opening one would promise
    // a project and deliver a second helping of one already on the board
    // -- but the teaser is not a promise, it is the field showing what it
    // holds, and eight pictures scattered over nineteen places read as
    // the whole piece waking rather than as something happening in the
    // middle of it.
    const ks = [];
    let cold = false;          // something is still decoding: do not cache
    for (let k = 0; k < ring.length; k++) {
      const lit = howLit(coverFor(ring[k].pic));
      if (lit < 0) { cold = true; continue; }
      if (lit >= TEASE_LIT) ks.push(k);
    }
    // Nothing clears the floor: show everything rather than nothing. A
    // field of uniformly dark covers is a different piece, and this is
    // not the place to decide it has no run at all.
    if (!ks.length) for (let k = 0; k < ring.length; k++) ks.push(k);
    // Shuffled off the same stable hash the arrival's starts use. This
    // used to be what made the run identical on every load, and it is
    // not any more -- the set is drawn at random below. What it still
    // does is keep the SEARCH from favouring one side of the hexagon:
    // the draw is over whatever the search collected, so the order the
    // candidates are walked in must not be ring order.
    ks.sort((a, b) => jitter(a * 3 + 1) - jitter(b * 3 + 1));
    // For a long time the order was a WALK: every glimpse went to a
    // dot touching the last, so the picture stepped across the field
    // and the run read as one thing moving rather than as a list of
    // flashes in unrelated places. That was the right fix for the
    // complaint it answered -- a single step longer than the rest was
    // being read as the motion stalling -- but it answered it by
    // deciding WHERE the run goes as a side effect of HOW it travels,
    // and dots that each touch the next are a streak through one part
    // of a nineteen-dot field, never the field.
    //
    // The places are picked for themselves now, far apart, and the
    // order is decided afterwards over the places chosen. What made
    // the old jump read as a lag was that it was an outlier -- six
    // steps of one pitch and then one of nearly three. A run whose
    // hops are all long is not an outlier anywhere in it.
    //
    // Nineteen dots over four projects, so a plain shuffle puts the same
    // project next to itself again and again, and the same picture twice
    // running reads as a stutter rather than as a second project. So one
    // rule survives from the walk: a candidate carrying the picture that
    // just went is passed over, and taken only if there is nothing else
    // left.
    const pic = (k) => picOf(ring[k].pic);
    const gap = (a, b) => { const p = ring[a], q = ring[b];
      return Math.hypot(p.x - q.x, p.y - q.y); };

    // WHERE first, then in what order. Those are two questions and
    // they were being answered as one, by a walk that went from each
    // dot to a neighbour -- which fixes where the run goes as a side
    // effect of how it travels, and a path of adjacent dots can only
    // ever be a streak across one part of the field. Seven dots that
    // each touch the next are seven dots in a huddle, however the
    // huddle is scored.
    //
    // Two things were tried for WHERE before this one, and both are
    // worth keeping on the record because they are the obvious ones.
    //
    // Farthest-point -- take the dot furthest from everything taken so
    // far -- is how you spread a handful of points, and here it picked
    // 2, 0, 3, 0, 2 across the hexagon's five rows: it maximises the
    // gaps, so it fills the extremes and the middle and skips what
    // lies between. Spread out, certainly, but as a pattern, not a
    // scattering.
    //
    // COVERING -- add the dot where the field is least attended to --
    // got the rows right and the reach wrong, and wrong for a reason
    // that took a measurement to see. Minimising how far the field is
    // from its nearest glimpse REWARDS THE MIDDLE: a dot near the
    // centre of mass serves more of the field than a dot at an edge.
    // Searched to its true optimum it drew the seven in to 62% of the
    // field's width with six of the twenty-one pairs touching. The
    // greedy version of it reached 87% only by being bad at its own
    // objective.
    //
    // So the thing wanted is scored directly instead of hoped for as a
    // by-product. Reach is the mean distance between the chosen dots,
    // and more of it is better. Nothing else is a proxy for it.
    const want = Math.min(TEASE_RUN, ks.length);
    // The pitch is measured, not written down -- it is the closest any
    // two dots in the field come, whatever the dials have made of the
    // spacing -- so what counts as touching holds when the field is
    // tightened or spread.
    let pitch = Infinity;
    for (let a = 0; a < ring.length; a++)
      for (let b = a + 1; b < ring.length; b++) {
        const d = gap(a, b); if (d < pitch) pitch = d;
      }
    // Rows, because a row the run never touches is a part of the piece
    // that stays asleep -- and covering, left to itself, skipped the
    // top one every time: those three dots sit close to the four below
    // them, so attending to the second row attends to both.
    const rowY = [];
    for (let k = 0; k < ring.length; k++) {
      const y = Math.round(ring[k].y);
      if (rowY.indexOf(y) < 0) rowY.push(y);
    }
    rowY.sort((a, b) => a - b);
    const rowOf = (k) => rowY.indexOf(Math.round(ring[k].y));

    // Two touching dots lighting one after the other are one event in
    // two halves, not two places, and they spend a seventh of the run
    // on ground the other already covered. A floor under the gap was
    // the obvious answer and it does not work here: among the fourteen
    // dots bright enough to show, the largest set with no two of them
    // neighbours is SIX. Nineteen places in a hexagon cannot seat
    // seven that are all strangers -- measured, and true at every
    // threshold from just over a pitch to the hexagon's own diagonal.
    // A hard floor therefore either refuses to fill the run or
    // switches itself off, and switching off is what it did.
    //
    // So crowding is counted, not forbidden, and the count is driven
    // down as far as seven dots can take it -- which is to one pair,
    // because geometry allows no fewer.
    //
    // One more term, and it is about what the run SHOWS rather than
    // where it goes. Nineteen dots carry four projects and five of
    // them are too dark to use, so a set chosen for reach alone took
    // four of its seven glimpses from one project: the no-repeat rule
    // kept them apart, so nothing stuttered, and the run still said
    // two things where it had three to say. Reach is a property of the
    // places; this is a property of the work, and the work is the
    // point of the run. So the counts are levelled first and the last
    // of the reach is taken afterwards, out of whatever that leaves.
    //
    // Levelled across the projects actually ON the board, not all
    // four -- one of them is dark and no arrangement of bright dots
    // can show it.
    //
    // The balance comes BEFORE the crowding, and that order was
    // settled by looking at everything the field can actually do
    // rather than by argument. Tabulated, every one of the 3432 sets
    // by how many pairs touch and how lopsided the billing is: the
    // only way to hold the touching pairs down to one is to take four
    // of seven glimpses from a single project. Allow a second touching
    // pair and the billing evens out to 3-2-2 AND the reach goes up,
    // 154 to 169. One pair of neighbours bought with a worse run in
    // every other respect is not a bargain.
    //
    // In order: no row left asleep, then the projects shown as evenly
    // as seven slots allow, then as few touching pairs as the field
    // permits, then as much reach as is left to be had. Scored
    // means SEARCHED, not walked: seven of fourteen is 3432 sets and
    // every one is looked at outright. Greedy cannot do this -- it
    // commits to its early dots and corners itself into a set no later
    // choice can rescue, which is how a floor of one pitch came to
    // look impossible when six dots clear it comfortably. The worst
    // this field could ever ask is nineteen choose nine.
    //
    // And the winner is no longer taken. The run used to be the same
    // every load, deliberately -- a field that deals a different hand
    // each time is not a sequence anybody designed -- and the brief
    // changed: it should be a different seven now. So the search is
    // run for the BAR rather than for the answer. The first pass finds
    // what the field is capable of; the second collects every set
    // within reach of it; and one of those is drawn. Every load still
    // lights all five rows and still shows the projects as evenly as
    // seven slots allow -- those two are held exactly, because a dark
    // row or a project shown twice as often as another is visible on
    // a single viewing. The crowding and the reach are allowed the
    // slack set out at TEASE_VARY, which is bounded by what the run
    // already on the site was doing rather than by how it feels.
    //
    // Two passes over 3432 sets rather than one, so the distances are
    // computed once into a table first and looked up after. That is
    // cheaper than the single pass was.
    const touch = pitch * 1.05;
    const lit = [];                      // the projects the field can show
    for (const k of ks) if (lit.indexOf(pic(k)) < 0) lit.push(pic(k));
    const D = [];                        // every distance, once
    for (let a = 0; a < ring.length; a++) {
      const row = [];
      for (let b = 0; b < ring.length; b++) row.push(gap(a, b));
      D.push(row);
    }
    const judge = (c) => {
      const seen = {};
      for (const k of c) seen[rowOf(k)] = 1;
      let empty = 0;
      for (let r = 0; r < rowY.length; r++) if (!seen[r]) empty++;
      const got = {};
      for (const k of c) got[pic(k)] = (got[pic(k)] || 0) + 1;
      let hi = 0, lo = Infinity;
      for (const q of lit) {
        const n = got[q] || 0;
        if (n > hi) hi = n;
        if (n < lo) lo = n;
      }
      let near = 0, reach = 0, pairs = 0;
      for (let i = 0; i < c.length; i++)
        for (let j = i + 1; j < c.length; j++) {
          const d = D[c[i]][c[j]];
          if (d < touch) near++;
          reach += d; pairs++;
        }
      return { empty: empty, tilt: hi - lo, near: near, reach: reach / pairs };
    };
    const every = (take) => {
      const c = [];
      const rec = (from) => {
        if (c.length === want) { take(c); return; }
        // Not enough left to finish: stop rather than recurse into it.
        if (ks.length - from < want - c.length) return;
        for (let x = from; x < ks.length; x++) {
          c.push(ks[x]); rec(x + 1); c.pop();
        }
      };
      rec(0);
    };
    // What the field can do.
    let bestEmpty = Infinity, bestTilt = Infinity,
        bestNear = Infinity, bestReach = -Infinity;
    every((c) => {
      const q = judge(c);
      // Strictly in order, each term only consulted when everything
      // above it has tied. Written as a chain of ORs this silently
      // took a set that was better on one term and worse on a term
      // that outranks it.
      if (q.empty !== bestEmpty) { if (q.empty > bestEmpty) return; }
      else if (q.tilt !== bestTilt) { if (q.tilt > bestTilt) return; }
      else if (q.near !== bestNear) { if (q.near > bestNear) return; }
      else if (q.reach < bestReach + 1e-6) return;
      bestEmpty = q.empty; bestTilt = q.tilt;
      bestNear = q.near; bestReach = q.reach;
    });
    // Everything that matches it.
    const floor = bestReach * (1 - TEASE_VARY);
    const pool = [];
    every((c) => {
      const q = judge(c);
      if (q.empty === bestEmpty && q.tilt === bestTilt
          && q.near <= bestNear + TEASE_NEAR
          && q.reach >= floor) pool.push(c.slice());
    });
    let set = pool.length
      ? pool[Math.floor(teaseDraw * pool.length)]
      : null;
    if (!set) set = ks.slice(0, want);

    // Now the order, over those places and no others. They are far
    // apart by construction, so the run cannot creep and there is no
    // point pretending otherwise -- what is left to decide is only
    // that it never jumps further than it has to, and never shows one
    // project twice running. Nearest unused, from every start, keeping
    // the order whose longest hop is shortest.
    let out = null, top = null;
    for (const from of set) {
      const pool = set.filter((k) => k !== from);
      const r = [from];
      let here = from, last = pic(from);
      while (pool.length) {
        let b = -1, bq = Infinity;
        for (let x = 0; x < pool.length; x++) {
          if (pic(pool[x]) === last) continue;
          const q = gap(here, pool[x]);
          if (q < bq) { bq = q; b = x; }
        }
        if (b < 0) b = 0;          // nothing but the one just shown left
        here = pool[b]; last = pic(here);
        r.push(here); pool.splice(b, 1);
      }
      let worst = 0, late = 0, repeats = 0, final = 0;
      for (let x = 1; x < r.length; x++) {
        const q = gap(r[x - 1], r[x]);
        if (q > worst + 1e-6) { worst = q; late = x; }
        if (pic(r[x]) === pic(r[x - 1])) repeats++;
        final = q;
      }
      // Whether the longest hop is the LAST one, and this outranks how
      // long the longest is. The end of the run is the one place a
      // reader is already watching for something to stop -- the last
      // picture has nothing coming after it to take the eye off, which
      // is why the final fade had to be shortened twice. A biggest hop
      // in the first half is the run opening out; the same hop last is
      // the run stalling on the way to the finish.
      //
      // It was a tie-break under the length for as long as the run was
      // the same every load, and that was enough, because the one
      // route it was choosing for did not end on its longest hop.
      // Across the 39 the draw can now deal, eight of them did. Ranked
      // above the length instead it is two, and the price is 2% on the
      // mean longest hop with the worst case unchanged -- which is the
      // right way round: a hop being long is a quality of the motion,
      // a hop being long AT THE END is the complaint.
      //
      // Two remain, and they are sets where every order ends on its
      // longest hop; there is no arrangement left to prefer.
      const ends = final >= worst - 1e-6 ? 1 : 0;
      let take;
      if (!top) take = true;
      else if (repeats !== top.repeats) take = repeats < top.repeats;
      else if (ends !== top.ends) take = ends < top.ends;
      else if (worst < top.worst - 1e-6) take = true;
      else if (worst > top.worst + 1e-6) take = false;
      else take = late < top.late;
      if (take) {
        top = { worst: worst, repeats: repeats, late: late, ends: ends };
        out = r;
      }
    }
    if (!out) out = ks.slice();
    // Only remembered once every cover has been seen. Built while one was
    // still decoding, the list would have written that project off as dark
    // for the rest of the session on the strength of not existing yet.
    out.n = ring.length;
    if (!cold) teaseKs = out;
    return out;
  }
  // ---- the opening run ------------------------------------------------------
  // There isn't one any more, and that is the design.
  //
  // It flicked through the project covers once -- five bubbles opening and
  // closing in turn, a portfolio playing itself -- and when that was taken
  // out it was replaced by a scatter of dots dropping to nothing and coming
  // back, a couple at a time. Quieter, but the same idea wearing a smaller
  // hat: the field performing for somebody who has not asked it to.
  //
  // So the field now arrives and stops. Everything it has to say about
  // being alive it says on the way in, which is where a first impression
  // belongs; after that it waits, and the first thing that moves is the
  // thing you pointed at. The run's machinery below (teaseList, teaseAt,
  // TEASE_LIT and the scoring behind them) is left standing but switched
  // off at TEASE_ON -- turning it back on is one word, and working out
  // again which covers are bright enough to lead with would not be.
  const TEASE_END = () => TEASE_WAIT + TEASE_RUN * TEASE_HOLD;
  function teasing() {
    if (!TEASE_ON || !teaseGo || entP() < 1) return false;
    // The globe and see all both take the field somewhere else. The
    // glimpses do not follow it there and do not wait for it to come
    // back -- a run resumed halfway through, after a scroll down and up,
    // would be the field picking up a sentence nobody was still
    // listening to. Scrolling is also the clearest sign there is that
    // somebody is here, which is the one thing that ends them.
    if (globeT > 0.002 || seeAll) { teaseGo = false; return false; }
    return teaseT >= TEASE_WAIT && teaseT < TEASE_END();
  }
  // How bright a picture is, 0..1, measured once off an 8x8 draw of it and
  // remembered against the image itself. -1 means it has not decoded yet,
  // which is not the same as dark and must not be cached as if it were.
  const LIT_N = 8;
  const litOf = new WeakMap();
  // One canvas for all of them, made once. Twenty-three of these measured
  // on twenty-three fresh canvases cost 40ms in a frame; the readback is
  // 64 pixels and is not the expensive part -- making the canvas is.
  let litPad = null;
  function howLit(im) {
    if (!im) return -1;
    const hit = litOf.get(im);
    if (hit !== undefined) return hit;
    let v = 1;
    try {
      if (!litPad) {
        litPad = document.createElement('canvas');
        litPad.width = litPad.height = LIT_N;
      }
      const c = litPad;
      const g2 = c.getContext('2d', { willReadFrequently: true });
      g2.clearRect(0, 0, LIT_N, LIT_N);
      g2.drawImage(im, 0, 0, LIT_N, LIT_N);
      const d = g2.getImageData(0, 0, LIT_N, LIT_N).data;
      let t = 0;
      for (let i = 0; i < d.length; i += 4)
        t += (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) / 255;
      v = t / (LIT_N * LIT_N);
    } catch (e) { v = 1; }     // unreadable for any reason: let it through
    litOf.set(im, v);
    return v;
  }
  // The floor a picture has to clear to be worth a glimpse. Measured, not
  // picked: the covers come in at 0.377, 0.353, 0.269 and 0.076, and the
  // last of those is the whole complaint. A glimpse is a dot lighting up
  // for a tenth of a second, and a picture darker than the field it sits
  // in does the opposite -- the spot goes BLACKER than the dots around
  // it, which is a hole in the field, and a hole between two flashes is
  // read as the pause between them. It is not a gap in the timing: the
  // run is continuous either side of it, and it still looks like a gap.
  //
  // So the dark one is left out of the RUN. It is not left out of the
  // piece: it is there on its dot, where the tone grid stretches it to
  // the same range as the others, and it is there on hover, where you
  // are looking at it long enough for your eye to come to it. It is only
  // the tenth of a second that it cannot carry.
  const TEASE_LIT = 0.15;
  // How much reach a load may give up to be a different load, and how
  // many touching pairs over the best it may carry. Both were set by
  // counting what each one buys rather than by taste, and both were
  // counted again when the run went from seven glimpses to five,
  // because five is a different problem and not a smaller one.
  //
  // Seven dots could not be placed on this hexagon without two of them
  // landing next to each other -- the largest set of mutual strangers
  // among the fourteen usable dots is six. Five can, so the pair that
  // used to be unavoidable became a choice, and the choice is to not
  // take it. No two glimpses are ever neighbours. The whole point of
  // scattering them was that a dot lighting next to the one just lit
  // is one event in two halves rather than two places, and at five
  // glimpses each one is a fifth of the run -- the waste costs more,
  // not less, for the run being shorter.
  //
  // The price is nearly all the variety, and it is worth being exact
  // about how little is left. Every row lit, the billing level, and
  // nothing adjacent: the entire hexagon holds SIX such hands. Not
  // six hundred, six. Their reaches are 176, 173, 171, 170, 155 and
  // 140 against a best possible of 176.
  //
  // Five of those six are dealt. The sixth is dropped because 140 is
  // below where this run already was before any of this work -- the
  // version on the site reached 153 -- and the rule held throughout
  // has been that no load may be worse than the one it replaces. So
  // the tolerance is set at the twelve per cent that keeps the 155
  // and excludes the 140, rather than at a round number. Five hands
  // is thin for a shuffle. It is what not-touching costs, and it was
  // asked for in full knowledge of the count.
  const TEASE_VARY = 0.12;
  const TEASE_NEAR = 0;       // touching pairs allowed over the best
  // Drawn ONCE, at load, and the draw is made against it rather than
  // against Math.random() at the point of choosing. teaseList is built
  // again on any frame where a cover is still decoding -- it refuses to
  // cache a list made while a project was missing -- and a fresh random
  // number inside it would deal a different seven on each of those
  // frames. One number per load, so the hand is dealt once however
  // many times the list is worked out.
  const teaseDraw = Math.random();
  let teaseOn = -1;           // the dot a glimpse is actually up on
  // Whether a dot has a PICTURE to show, asked of the same thing the draw
  // will ask: a picture dot resolves through its tone grid and an ordinary
  // one through its cover, and either can be missing while the file is
  // still decoding. Testing the cover alone was not enough -- in the
  // workshop build the cover falls back to a drawn pattern and so is never
  // missing, while the grid behind the dots still was.
  const teaseSees = (ring, k) => (gl().dots === 'picture'
    ? !!toneGrid(ring[k].pic, k)
    : !!coverFor(ring[k].pic));
  function teaseAt(ring) {
    if (!teasing()) return -1;
    const ks = teaseList(ring);
    if (!ks.length) return -1;
    const k = ks[Math.floor((teaseT - TEASE_WAIT) / TEASE_HOLD) % ks.length];
    // Only move to it if there is a picture to move to. A cover that has
    // not finished decoding draws NOTHING -- not a dot, not a pattern,
    // nothing -- so a slot that lands on one puts a hole in the middle of
    // the run, and a hole is read as a pause however well the two
    // pictures either side of it cross. On a warm load there are none; on
    // a cold one, where the covers are still coming up, there were two
    // in twelve, 67ms and 100ms long, which is exactly what the run
    // looked like it had.
    //
    // So the clock goes on and the picture does not: the one that IS up
    // holds its place until a slot comes round with something to show.
    // The run loses a glimpse rather than the field going dark, and
    // losing one is invisible where going dark is the whole complaint.
    if (teaseSees(ring, k)) teaseOn = k;
    return teaseOn;
  }
  const ENTER_STALL = 0.1;    // a frame longer than this was not a frame
  let   entSaid = false;      // whether the arrival has announced itself

  // Where the dolly puts a dot. It writes its answer into two variables
  // rather than returning a point: this runs for every dot of every frame
  // of the arrival, and a short-lived object per dot would put a
  // collection pause in the half second of the page anybody is certain to
  // be watching.
  //
  // A scale about the middle of the stage, and nothing else. What stood
  // here before -- two rings counter-turning, an iris to let them past
  // each other, a loop for the dot in the centre that had no arc of its
  // own -- has gone with the turn it existed to serve.
  let entX = 0, entY = 0;
  function entPlace(ctx, x, y, k) {
    if (k >= 1) { entX = x; entY = y; return; }
    const W = ctx.canvas.clientWidth || ctx.canvas.width;
    const H = ctx.canvas.clientHeight || ctx.canvas.height;
    const cx = W / 2, cy = H / 2;
    entX = cx + (x - cx) * k;
    entY = cy + (y - cy) * k;
  }
  // Scroll turns it, the way the orbs page is turned. The angle is READ
  // OFF the scroll position rather than integrated from it, so scrolling
  // back unwinds the globe to exactly where it was — the sphere is a thing
  // the page is scrolled past, not a flywheel the wheel spins up.
  //
  // That page gave itself something to scroll through. This one is a single
  // screen and has none, so a wheel or a two-finger drag is accumulated
  // into the number window.scrollY would otherwise have carried. Both are
  // added, so if the page ever grows a real scroll, it simply works.
  const SPIN_PER_PX = 0.0016;  // radians of globe turn per pixel scrolled
  // The morph already existed behind "See all"; the scroll is its second
  // handle, and reaches the same two ends.
  // How much scrolling in one direction it takes to ASK for the other
  // arrangement. A trip, not a span: the gesture chooses a side and the
  // morph then plays out on its own clock.
  //
  // Short enough that one flick does it, long enough that the tail of a
  // trackpad's momentum or a twitch on the way past does not.
  const SCROLL_TRIP = 110;
  let wheelPx = 0;
  // Which arrangement the scroll has asked for: 0 the hexagon, 1 the
  // sphere, and never anything in between.
  //
  // This was a continuous accumulator, and the morph read its position as
  // a fraction -- the arrangement WAS the scroll offset. Every partial
  // scroll was therefore a state of its own, and stopping in one left the
  // field disassembled: dots off the hexagon's rows but not yet onto the
  // sphere, both readings half-stated and neither legible. Scroll is a
  // coarse, momentum-laden instrument and there are only two things here
  // worth looking at, so it picks between them rather than scrubbing a
  // track laid out between them.
  //
  // It is NOT the number that drives the spin: that one keeps the running
  // total, so scrolling on past the globe still turns it.
  // Solo opens on the globe rather than travelling to it.
  let morphTo = solo() ? 1 : 0;
  // ...and how far the current push has got toward asking for the other
  // one. Direction is what you mean by "back", so a reversal starts the
  // count again and the total is never consulted: scroll up anywhere, from
  // any depth, and one trip of it returns the hexagon.
  let trip = 0;
  let globeT    = 0;    // 0 the hexagon, 1 the sphere
  let globeSpin = 0;
  // Whether the pointer is on a bubble, and how much of its turn the globe
  // is currently taking. Picking something out of a moving arrangement and
  // then having it carry on moving means reading it and tracking it at the
  // same time, so the sphere comes to rest around whatever you are looking
  // at and picks the turn back up when you let it go. Eased rather than
  // switched: a sphere that stops dead has been paused, one that settles
  // has been attended to.
  let hoverOn  = false;
  // When the wheel last moved the field, and when the pointer last moved
  // itself. Which of the two is more recent is the whole question below.
  let scrollAt = 0, pointAt = 0, lastHx = NaN, lastHy = NaN;
  // And a count of wheel events, so the test below does not rest on the
  // clock alone. A frame longer than SCROLL_MUTE would otherwise let the
  // mute lapse between two wheel events and pop one bubble open; a page
  // throttled to one frame a second did exactly that. Nobody is watching
  // a page at one frame a second, but a stalled frame on a real one is
  // the same shape of thing, and counting is cheaper than trusting the
  // frame rate.
  let scrollSeq = 0, lastScrollSeq = -1;
  const SCROLL_MUTE = 250;   // ms of wheel-quiet before hover comes back
  let spinRate = 1;
  const SPIN_SETTLE = 0.45;   // seconds to come to rest, and to pick up again
  let orbU      = [];   // one entry per picture: its place on the sphere
  let orbOf     = [];   // which of those a dot claims, or -1 to stay behind
  let orbN      = 0;    // how many there are, so a change in covers rebuilds
  let orbVaryAt = -1;   // and the spread they were built at, likewise
  let place     = [];   // and where all that puts it this frame
  const SEEALL_STAGGER = 0.18;  // seconds between the middle opening and
                                //     the corners, so it blooms outward
                                //     rather than flicking on in one frame
  let seeAll = false;       // the toggle
  let seeT   = 0;           // and how long it has been on, for the stagger
  // Held at 1 until the last bubble has shut, not dropped the moment the
  // toggle goes off: swell() feeds every radius, and letting it snap back
  // to the dial's 3 mid-close would have nineteen bubbles grow on their
  // way out.
  let seeMix = 0;
  let seeDelay = [];

  const swell = () => {
    // Nothing swells while the field is arriving, and nothing swells for a
    // glimpse either. A glimpse shows its project at the DOT's own size,
    // so it reads as that dot turning into the work -- the same move the
    // field makes on a hover, minus the zoom -- rather than as a bubble
    // opening over a field nobody asked anything of. The zoom is the
    // field answering, and a glimpse is not an answer.
    //
    // Everything that needs a radius comes through here, so the dots
    // clearing out of the way, the shadow and the label all agree there is
    // nothing to clear out of the way for.
    if (entP() < 1) return 1;
    const v = gl().bubbleSize;
    const dial = v === undefined ? SHOW_SWELL : v;
    const base = seeMix > 0 ? dial + (SEEALL_SWELL - dial) * seeMix : dial;
    // Eased rather than switched, so a bubble the pointer catches partway
    // through a glimpse grows into a hover from wherever it had got to.
    return teaseMix > 0 ? 1 + (base - 1) * (1 - teaseMix) : base;
  };
  // A bubble's radius and its alpha, from how far open it is. The radius
  // takes the overshoot; the alpha does not, since a bubble that fades past
  // solid and back reads as a flicker.
  const bubbleR = (r0, open, SW) => r0 * (1 + (SW - 1) * openEase(open));
  const bubbleA = (open) => (open > 1 ? 1 : open);
  const SHOW_IN    = 15;    // how fast it opens. Slower than it closes on
                            //     purpose: the opening is a zoom and has to
                            //     be watchable, the closing is a release
  const SHOW_OUT   = 26;    // and closes — faster than it opens, so letting
                            //     go reads as a pop rather than a sag
  const SHOW_SWAP  = 46;    // and faster still when the pointer has already
                            //     found another dot. Two half-open bubbles
                            //     crossing is the one thing that looks
                            //     wrong here: both are translucent, so they
                            //     print through each other instead of one
                            //     being in front
  const SHOW_GONE  = 0.02;  // below this a bubble is a ghost, so it is not
                            //     drawn at all rather than drawn faintly
  // Opening overshoots and settles, the way a bubble does when it is blown.
  // Everything that needs the bubble's size reads it through here, so the
  // shadow under it, the dots clearing out of its way and the sphere
  // itself can never disagree about how big it is mid-flight — which is
  // exactly when a disagreement shows.
  const POP_C1 = 1.10, POP_C3 = 2.10;
  // The gamma is the whole of it. `shown` is an exponential chase, so it
  // is already front-loaded — a third of the way there after one frame —
  // and ease-out-back is front-loaded too. Multiplied together the dot hit
  // 87% of full radius in 16ms: not a zoom, an appearance with a wobble on
  // the end. Raising `shown` to a power before the ease cancels that, and
  // what comes out starts slow, accelerates, overshoots and settles, which
  // is what growing into something looks like.
  const POP_GAMMA = 2.4;
  const openEase = (t) => {
    if (t <= 0) return 0;
    const u = Math.pow(t, POP_GAMMA) - 1;
    return 1 + POP_C3 * u * u * u + POP_C1 * u * u;
  };
  // How the dot becomes the bubble. Not a crossfade: the picture is clipped
  // to the dot's own strokes, so a pixel is either in a stroke or it is
  // not and the two never average. What changes is how much of the disc
  // the strokes cover — they start as the line art that was already on
  // screen and widen until they meet.
  //
  // The tint comes first and almost immediately: the strokes stop being
  // white and take the photograph's own colour, over geometry that has not
  // moved. Nothing about the shape changes, so there is nothing to see.
  //
  // Then the merge, and it wants the whole rest of the opening. The size
  // and the substance are deliberately on different clocks here. openEase
  // is front-loaded — one frame in, a dot is already 87% of the way to
  // full radius — which is the pop, and worth keeping. But a morph needs
  // to be watched, and keyed to the same curve it would be over before
  // the eye caught it. So the disc snaps to size and then resolves from
  // lines into the photograph, across about a fifth of a second.
  //
  // The window therefore starts late and runs almost to the end: `open`
  // spends six frames between 0.45 and 0.985 and only one below 0.45.
  const MORPH_TINT0 = 0.02, MORPH_TINT1 = 0.30;
  // Retimed onto the zoom: the strokes now close over the frames the dot
  // is actually growing, finishing as it reaches full size and begins to
  // settle. Held at the old window they would have merged long after the
  // bubble had arrived, which is the two clocks drifting apart again.
  const MORPH_FILL0 = 0.40, MORPH_FILL1 = 0.93;

  // Drawn a little larger than the bubble, so the picture runs off the edge
  // instead of sitting inside a visible border. Glass compresses what you see
  // through it toward the middle; this is the cheap version of that.
  const IMG_BLEED  = 1.10;

  // One list of Images per project, but only the first of each is asked for
  // up front. The rest are what a hover is for, and fetching twenty pictures
  // nobody has pointed at yet would spend the first paint on nothing.
  const covers = IMG_SETS.map(function (list) {
    const im = new Image();
    im.src = list[0];
    const set = [im];
    set.srcs = list;
    return set;
  });

  function wakeSet(k) {
    const p = picOf(k);
    const set = covers[p];
    if (!set || set.woke || set.srcs.length < 2) return;
    set.woke = true;
    for (let i = 1; i < set.srcs.length; i++) {
      const im = new Image();
      im.src = set.srcs[i];
      set[i] = im;
    }
  }

  // ---- the flashes ----------------------------------------------------------
  // One clock, because only one bubble is ever being read. It belongs to the
  // project under the pointer; everything else is back on its cover, which is
  // the frame that reads as the project.
  // v1 called this --work-cycle and set it to 800ms, but v1 was cutting a
  // frame that filled half the screen and that you sat in front of while you
  // read it. A bubble is about 96px across and you are over it for a second,
  // maybe two — at 800ms that is one cut, which reads as a glitch rather
  // than as a set of stills going past. So: much faster here, and on a dial.
  // At 100ms a six-still set goes round in under a second, which is about
  // as long as a bubble is open for.
  const SHOT_MS = 100;        // ms a still is held, when no panel says
  const shotIx  = [];         // which still each project is on
  let   shotFor = -1;         // the project being flicked through, or -1
  let   shotT   = 0;          // seconds since the last cut
  // The ring numbers its dots 0..n-1 straight through (shape.js), not by
  // project, so a dot's `pic` runs past the end of this list and has to be
  // wrapped the way coverFor already wraps it. Every read and write of the
  // flash state goes through here: keying the clock on the raw number left
  // it writing to shotIx[7] while the disc cache read shotIx[2], so the
  // sets woke for the first few dots only and nothing ever cut.
  const picOf   = (k) => { const n = covers.length;
                           return ((k | 0) % n + n) % n; };
  const shotOf  = (p) => shotIx[picOf(p)] || 0;

  // A logo bubble does not stay a logo. Hold on it and the mark gives way
  // to the project's own stills -- the same cut-through the orb page does,
  // and the same thing the live site's disc does on its own.
  //
  // There used to be a dwell here — the mark held for a couple of seconds
  // before the stills came up, on the reasoning that "whose is this" is
  // the question you answer before "what is it". Its dial was turned to
  // nothing, so the two fire together and the crossing is all that is
  // left of it.
  const LOGO_CUT  = 0.18;     // how long the crossing to the stills takes
  // 0 the mark, 1 the stills. Eased rather than switched: this is the one
  // handover here that is a dissolve and not a cut, because a cut between
  // two completely unlike images reads as a glitch where a cut between two
  // stills of the same shoot reads as a flick.
  let   playMix   = 0;
  const playing   = () => playMix > 0.001;

  function flashes(dt, raw, coverOnly) {
    const pic = raw < 0 ? -1 : picOf(raw);
    if (pic !== shotFor) {
      // Leaving a bubble puts every set back to its cover, so opening one
      // again starts where it started last time rather than halfway in.
      shotFor = pic;
      shotT = 0;
      for (let i = 0; i < covers.length; i++) shotIx[i] = 0;
      // Not on a phone. The extra stills exist to be flicked through
      // inside an open bubble, and a phone's bubble is a mark on a plain
      // ground that never shows one. The DOTS still need their cover, but
      // that is the first of each set and toneGrid asks for it by slot,
      // not through this; waking the rest fetched about thirty images
      // nothing would ever draw.
      if (pic >= 0 && !coverOnly && !solo()) wakeSet(pic);
      // The mark comes back, but on the same easing as everything else --
      // snapping back to the logo the instant the pointer leaves undoes
      // the dissolve that just ran.
      playMix = Math.max(0, playMix - dt / LOGO_CUT);
      return;
    }
    if (pic < 0) { playMix = Math.max(0, playMix - dt / LOGO_CUT); return; }

    playMix += (1 - playMix) * Math.min(1, dt / LOGO_CUT);
    if (playMix > 0.999) playMix = 1;

    // The teaser gets the cover and nothing else: no set woken, no stills
    // cut. At the speed it goes a cut would not read anyway.
    if (coverOnly) return;

    const set = covers[pic];
    if (!set || set.srcs.length < 2) return;
    shotT += dt;
    const held = gl().flashMs;
    const step = (held === undefined ? SHOT_MS : held) / 1000;
    if (!(step > 0)) return;
    while (shotT >= step) {
      shotT -= step;
      const next = (shotOf(pic) + 1) % set.srcs.length;
      const im = set[next];
      // A still that has not decoded yet is not cut to. Holding the one on
      // screen is right where falling back to the cover would be wrong: at
      // this speed that reads as the set stuttering back to the start.
      if (im && im.complete && im.naturalWidth) shotIx[picOf(pic)] = next;
    }
  }

  // ---- test covers ----------------------------------------------------------
  // The real covers are two near-black ones, a dark purple and a photograph,
  // which is honest content and hopeless for judging glass: there is nothing
  // in them bright or regular enough to show what the stack is doing to it.
  //
  // These five are drawn, not loaded, and each is chosen to expose one thing.
  // Straight lines are the whole point — the soluna reference was only
  // legible as a sphere because one of its spheres happened to be striped,
  // and a stripe that bends tells you where the surface went. A photograph
  // never does.
  const TEST_N = 5;
  const testCache = [];
  function testCover(k) {
    if (testCache[k]) return testCache[k];
    const S = 512;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d');
    const spin = (i, n) => 'hsl(' + Math.round(360 * i / n) + ' 95% 55%)';

    if (k === 0) {
      // Vertical bars: longitude. They should crowd toward the left and
      // right limbs and stay straight down the middle.
      const n = 14;
      for (let i = 0; i < n; i++) {
        g.fillStyle = spin(i, n);
        g.fillRect(Math.round(i * S / n), 0, Math.ceil(S / n), S);
      }
    } else if (k === 1) {
      // Checker: both axes at once, so the corners show the shear.
      const n = 10, t = S / n;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        g.fillStyle = (i + j) % 2 ? spin(i * n + j, n * n) : '#0b0b12';
        g.fillRect(i * t, j * t, t + 1, t + 1);
      }
    } else if (k === 2) {
      // Conic spectrum: every hue at every angle, so the specular and the
      // rim light have nowhere to hide.
      const n = 36;
      for (let i = 0; i < n; i++) {
        g.beginPath();
        g.moveTo(S / 2, S / 2);
        g.arc(S / 2, S / 2, S, (i / n) * Math.PI * 2, ((i + 1) / n) * Math.PI * 2);
        g.fillStyle = spin(i, n);
        g.fill();
      }
    } else if (k === 3) {
      // Concentric rings: the radial mapping, read straight off. Evenly
      // spaced here, they should bunch hard at the limb.
      const n = 16;
      for (let i = n; i >= 1; i--) {
        g.beginPath();
        g.arc(S / 2, S / 2, S * 0.70 * i / n, 0, Math.PI * 2);
        g.fillStyle = spin(i, n);
        g.fill();
      }
    } else {
      // A smooth saturated field: nothing to distract from the shading, so
      // shade, gloss and fresnel can be judged on their own.
      const grd = g.createLinearGradient(0, 0, S, S);
      grd.addColorStop(0,    '#ff2d95');
      grd.addColorStop(0.35, '#ff9500');
      grd.addColorStop(0.65, '#20e3b2');
      grd.addColorStop(1,    '#2d6cff');
      g.fillStyle = grd; g.fillRect(0, 0, S, S);
      const r = g.createRadialGradient(S * 0.3, S * 0.3, 0, S * 0.3, S * 0.3, S * 0.8);
      r.addColorStop(0, 'rgba(255,255,255,0.55)');
      r.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = r; g.fillRect(0, 0, S, S);
    }
    testCache[k] = c;
    return c;
  }

  // Fleet's environment maps (fleetai.com), the pictures that sit inside
  // their marbles. Square already, which is what the sphere wants, and a
  // real environment rather than a pattern — the thing that made their
  // marbles read as glass in the first place.
  //
  // One per dot, and the ring is nineteen: at five, four dots in every
  // row carried the same room and the field read as a pattern repeating
  // rather than as nineteen separate things. Fleet publishes twenty-seven
  // and these are the nineteen that sit furthest apart from one another —
  // see the README in that folder.
  //
  // They are not ours. They are gitignored and vercelignored, so they live
  // on one machine and cannot reach the repo or the build, and this loads
  // them lazily so nobody who never opens the dials ever asks for them.
  // Missing, the drawn patterns take over and nothing breaks — which is
  // exactly what happens for everyone else.
  const ENV_N = 19;
  let envs = null, envOut = false, envAsk = false;

  function envBuild() {
    if (envs) return;
    envs = [];
    for (let i = 1; i <= ENV_N; i++) {
      const im = new Image();
      im.src = '/wake/assets/env/env-' + i + '.webp';
      envs.push(im);
    }
  }

  // One question before nineteen. The comment above is only true if
  // somebody checks: these files are Fleet's and are vercelignored, so the
  // DEPLOYED page does not have them, and building the set there spent
  // nineteen 404s on every visit -- measured, not feared. So the first one
  // goes up alone, and the other eighteen follow only if it comes back.
  //
  // The workshop build carries all nineteen inlined as data URIs, so there
  // is nothing to ask and ENV_URIS says so.
  function envCover(k) {
    if (envOut) return null;
    if (!envs && !envAsk) {
      envAsk = true;
      let inline = false;
      try { inline = typeof ENV_URIS !== 'undefined'; } catch (e) {}
      if (inline) envBuild();
      else {
        const probe = new Image();
        probe.onload  = function () { envBuild(); };
        probe.onerror = function () { envOut = true; };
        probe.src = '/wake/assets/env/env-1.webp';
      }
    }
    if (!envs) return null;
    const im = envs[k];
    return im && im.complete && im.naturalWidth ? im : null;
  }

  // How many distinct pictures there are to show. The ring carries more
  // dots than that and wraps, so on the globe — where every bubble is open
  // at once and a repeat would be plain to see — only one dot per picture
  // goes up.
  const coverCount = () => gl().covers === 'test' ? TEST_N : covers.length;

  const coverFor = (k) => {
    if (gl().covers === 'test') {
      const i = ((k | 0) % TEST_N + TEST_N) % TEST_N;
      return envCover(i) || testCover(i);
    }
    const n = covers.length;
    const p = ((k | 0) % n + n) % n;
    const set = covers[p];
    const ok = (x) => (x && x.complete && x.naturalWidth) ? x : null;
    // A still that has not finished decoding holds the cover rather than
    // blinking the bubble empty for a frame.
    return ok(set[shotOf(p)]) || ok(set[0]);
  };

  // A dot and the bubble it opens into no longer have to carry the same
  // picture. A dot is a few pixels of disc screened into vertical strokes:
  // what reads at that size is TEXTURE, and Fleet's environment maps — a
  // real room, out of focus — give one where a UI screenshot gives a grey
  // smudge. The work itself belongs in the bubble, where there is room for
  // it, and opening a dot is then a cut to the work rather than a zoom.
  //
  // Those pictures are not ours. They are gitignored and vercelignored, so
  // anywhere they are absent — every machine but this one, and the live
  // site — this falls through to the work cover and the dots look exactly
  // as they shipped. The fallback is deliberately the WORK cover and not
  // the drawn test patterns: a visitor must never get rainbow spheres
  // because a folder is missing.
  // Two different numbers, and which one is wanted depends on what the
  // dots are screened from. On "work" a dot must carry the cover of the
  // bubble it opens into, so it goes by PIC and several dots sharing a
  // project rightly share a texture. On "env" the texture has nothing to
  // do with any project, so it goes by SLOT — and then no two dots on the
  // ring are the same, which is the whole reason for having nineteen of
  // them. Passing pic here was leaving five pairs of twins, because the
  // holders number themselves and the placeholders number by slot, so the
  // two runs overlap at the low end.
  // ---- the dot textures, made here -----------------------------------------
  // Nineteen of them, generated rather than photographed, so the ring has a
  // texture of its own on every machine and nothing in it belongs to anybody
  // else. Six families, three or four instances each, every instance given its
  // own parameters and not just its own noise seed -- varying only the seed
  // came back as the same figure nineteen times with different grain on it.
  //
  // They are built as 128px canvases and handed to gridFrom like any other
  // cover, so the tone curve that makes the dots is the same one the work
  // covers go through. The size is chosen against that curve: gridFrom reduces
  // whatever it is given to 256 and then to a 64x64 grid, so there is nothing
  // to be had from drawing more than this.
  const MADE_N = 19;
  const MADE = [
    ['caustics', 1], ['caustics', 6], ['caustics', 19],
    ['halftone', 18], ['halftone', 22], ['halftone', 12],
    ['burst', 9], ['burst', 22], ['burst', 15],
    ['marble', 6], ['marble', 1], ['marble', 16],
    ['bloom', 11], ['bloom', 7], ['bloom', 9],
    ['weave', 9], ['weave', 22], ['weave', 17], ['weave', 5]
  ];
  const MADE_SZ = 128;

  function mRnd(seed) {
    let s = seed >>> 0;
    return function () {
      s = (Math.imul(1664525, s) + 1013904223) >>> 0;
      return s / 4294967295;
    };
  }
  function mPerm(seed) {
    const r = mRnd(seed), p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = ((r() * (i + 1)) | 0) % (i + 1);
      const t = p[i]; p[i] = p[j]; p[j] = t;
    }
    return p;
  }
  function mFade(t) { return t * t * t * (t * (t * 6 - 15) + 10); }
  function mNoise(p, x, y) {
    const fx = Math.floor(x), fy = Math.floor(y);
    const xi = fx & 255, yi = fy & 255;
    const u = mFade(x - fx), v = mFade(y - fy);
    const h = (a, b) => p[(p[a & 255] + b) & 255] / 255;
    const n00 = h(xi, yi), n10 = h(xi + 1, yi);
    const n01 = h(xi, yi + 1), n11 = h(xi + 1, yi + 1);
    return (n00 * (1 - u) + n10 * u) * (1 - v) + (n01 * (1 - u) + n11 * u) * v;
  }
  function mFbm(p, x, y, oct) {
    let a = 1, f = 1, s = 0, n = 0;
    for (let i = 0; i < oct; i++) {
      s += a * mNoise(p, x * f, y * f); n += a; a *= 0.5; f *= 2.03;
    }
    return s / n;
  }
  const mCl = (v) => v < 0 ? 0 : v > 1 ? 1 : v;

  const MADE_FAM = {
    caustics: function (p, k, u, v) {
      const wx = mFbm(p, u * k.w, v * k.w, 4) - 0.5;
      const wy = mFbm(p, u * k.w + 5.3, v * k.w + 9.1, 4) - 0.5;
      const x = u + wx * k.amp, y = v + wy * k.amp;
      const am = [1.0, 0.5, 0.24];
      let s = 0;
      for (let i = 0; i < 3; i++)
        s += am[i] * Math.abs(Math.sin((x * k.f[i] + y * k.f[i] * k.sh + i * 2.1) * Math.PI));
      return mCl(0.15 + 0.9 * Math.pow(1 - s / 1.74, 2.2));
    },
    halftone: function (p, k, u, v) {
      const b = mCl((mFbm(p, u * k.bf, v * k.bf, 4) - 0.35) / 0.42);
      const sx = (u * Math.cos(k.ang) - v * Math.sin(k.ang)) * k.scr;
      const sy = (u * Math.sin(k.ang) + v * Math.cos(k.ang)) * k.scr;
      const cx = sx - Math.floor(sx) - 0.5, cy = sy - Math.floor(sy) - 0.5;
      const rad = 0.12 + 0.62 * b;
      return mCl(0.10 + 0.88 * (1 - Math.min(1, Math.hypot(cx, cy) / Math.max(1e-6, rad))));
    },
    burst: function (p, k, u, v) {
      const dx = u - k.ox, dy = v - k.oy;
      const ang = Math.atan2(dy, dx), d = Math.hypot(dx, dy);
      const j = mFbm(p, Math.cos(ang) * 2.2, Math.sin(ang) * 2.2, 4);
      const sp = Math.pow(Math.abs(Math.sin(ang * k.n + j * k.j)), 0.55);
      return mCl(0.05 + 0.95 * (Math.exp(-d * k.core) * 0.75
        + sp * Math.exp(-d * k.fall) * 0.6 + mFbm(p, u * 15, v * 15, 3) * 0.18));
    },
    marble: function (p, k, u, v) {
      const q1 = mFbm(p, u * k.s, v * k.s, 5);
      const q2 = mFbm(p, u * k.s + 3.7, v * k.s + 1.9, 5);
      const w = mFbm(p, u * k.s + k.warp * q1, v * k.s + k.warp * q2, 5);
      return mCl(0.5 + 0.5 * Math.sin((w * k.bands + u * k.tilt) * Math.PI * 2));
    },
    bloom: function (p, k, u, v) {
      let s = 0;
      for (let i = 0; i < k.n; i++) {
        const t = i * 2.39996 + k.turn, rr = Math.sqrt((i + 1) / k.n) * k.spread;
        const cx = 0.5 + rr * Math.cos(t) + (mNoise(p, i * 3.1, 0.5) - 0.5) * 0.16;
        const cy = 0.5 + rr * Math.sin(t) + (mNoise(p, 0.5, i * 3.1) - 0.5) * 0.16;
        const rad = k.r0 + k.r1 * mNoise(p, i * 1.7, i * 0.9);
        const d2 = (u - cx) * (u - cx) + (v - cy) * (v - cy);
        s += Math.exp(-d2 / (2 * rad * rad));
      }
      return mCl(s / k.norm + (mFbm(p, u * k.gf, v * k.gf, 4) - 0.5) * k.gamt);
    },
    weave: function (p, k, u, v) {
      const w = mFbm(p, u * 1.3, v * 1.3, 4) - 0.5;
      const p1 = Math.sin(((u * Math.cos(k.a1) + v * Math.sin(k.a1)) + w * 0.45) * k.f1);
      const p2 = Math.sin(((u * Math.cos(k.a2) + v * Math.sin(k.a2)) - w * 0.45) * k.f2);
      return mCl(0.5 + 0.42 * (p1 * 0.6 + p2 * 0.6) + 0.12 * (mFbm(p, u * 6, v * 6, 3) - 0.5));
    }
  };

  function madeParams(fam, seed) {
    const r = mRnd(Math.imul(seed, 2654435761) >>> 0);
    r(); r(); r();
    const mx = (a, b) => a + (b - a) * r();
    if (fam === 'caustics') {
      // f0 is drawn FIRST. The order these come off the generator is part of
      // the instance: shuffle it and every caustics texture is a different one.
      const f0 = mx(2.4, 3.6);
      const w = mx(1.6, 2.4), amp = mx(0.7, 1.1), sh = mx(0.35, 0.85);
      return { w: w, amp: amp, sh: sh,
               f: [f0, f0 * mx(1.5, 1.75), f0 * mx(2.3, 2.8)] };
    }
    if (fam === 'halftone')
      return { bf: mx(1.8, 2.8), ang: mx(0, 1.57), scr: mx(3.8, 5.6) };
    if (fam === 'burst')
      return { ox: mx(.34, .62), oy: mx(.34, .62), n: mx(7, 15),
               j: mx(3.5, 6.5), core: mx(4.2, 6.4), fall: mx(1.9, 3.1) };
    if (fam === 'marble')
      return { s: mx(1.3, 2.0), warp: mx(3.0, 5.0), bands: mx(2.0, 3.1),
               tilt: mx(-1.4, 1.4) };
    if (fam === 'bloom') {
      const n = mx(13, 22) | 0;
      return { n: n, turn: mx(0, 6.28), spread: mx(.38, .50), r0: mx(.045, .07),
               r1: mx(.06, .11), norm: mx(1.5, 2.2), gf: mx(6, 9), gamt: mx(.8, 1.1) };
    }
    const a1 = mx(0.1, 1.4);
    return { a1: a1, a2: a1 + mx(1.3, 1.9), f1: mx(15, 23), f2: mx(21, 30) };
  }

  // Built on the dot that asks for one, and kept. 128px because gridFrom
  // reduces whatever it is handed to 256 and then to a 64x64 grid, so
  // drawing more than this buys nothing the tone curve would keep.
  let madeSet = null;
  function madeBuild(fam, seed) {
    const S = MADE_SZ;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g2 = c.getContext('2d');
    const img = g2.createImageData(S, S), d = img.data;
    const p = mPerm(seed), k = madeParams(fam, seed), fn = MADE_FAM[fam];
    const rnd = mRnd(seed ^ 0xA5A5);
    let o = 0;
    for (let y = 0; y < S; y++) {
      const v = (y + 0.5) / S;
      for (let x = 0; x < S; x++) {
        let t = fn(p, k, (x + 0.5) / S, v) + (rnd() - 0.5) * 0.045;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const q = (t * 255) | 0;
        d[o++] = q; d[o++] = q; d[o++] = q; d[o++] = 255;
      }
    }
    g2.putImageData(img, 0, 0);
    return c;
  }
  function madeCover(k) {
    if (!madeSet) madeSet = new Array(MADE_N);
    // One at a time, and only the one asked for. Measured: the whole set is
    // 110ms, which is a tenth of a second dropped into the frame where the
    // field is supposed to be waking up. The dots arrive staggered, so built
    // on demand they cost about six milliseconds each and land in different
    // frames, where nothing can see them.
    if (!madeSet[k]) madeSet[k] = madeBuild(MADE[k][0], MADE[k][1]);
    return madeSet[k] || null;
  }

  // ---- the twelve, as what the dots are screened from ----------------------
  // A dot is 21px of disc cut into stroke columns, so what survives of a
  // picture here is its TONE and nothing else: not its colour, which
  // gridFrom discards, and not its subject, which twelve strokes cannot
  // hold. That is the whole reason a photograph does this job where a
  // screenshot does not, and it is why these files are 256px. gridFrom
  // reduces anything it is handed to 256 before it touches it, so beyond
  // that is bytes a visitor pays for and no dot ever sees -- 118KB for the
  // twelve rather than 805KB.
  // Written out rather than built from a counter, because tools/bundle.mjs
  // finds what to inline by scanning this file for QUOTED absolute paths.
  // A path assembled at runtime is invisible to it, and the self-contained
  // page would ask the disk root for twelve files that are not there.
  const PHOTO_SRCS = [
    "/wake/assets/dots/dot-01.webp", "/wake/assets/dots/dot-02.webp",
    "/wake/assets/dots/dot-03.webp", "/wake/assets/dots/dot-04.webp",
    "/wake/assets/dots/dot-05.webp", "/wake/assets/dots/dot-06.webp",
    "/wake/assets/dots/dot-07.webp", "/wake/assets/dots/dot-08.webp",
    "/wake/assets/dots/dot-09.webp", "/wake/assets/dots/dot-10.webp",
    "/wake/assets/dots/dot-11.webp", "/wake/assets/dots/dot-12.webp"
  ];
  const PHOTO_N = PHOTO_SRCS.length;
  let photos = null;
  function photoCover(k) {
    if (!photos) {
      photos = PHOTO_SRCS.map(function (src) {
        const im = new Image();
        im.src = src;
        return im;
      });
    }
    const im = photos[k];
    return im && im.complete && im.naturalWidth ? im : null;
  }

  const dotCoverFor = (pic, slot) => {
    if (gl().covers === 'test') return coverFor(pic);
    const k = slot === undefined ? pic : slot;
    const n = ((k | 0) % MADE_N + MADE_N) % MADE_N;
    if (gl().dotCovers === 'photo') {
      // Twelve pictures into nineteen places, by cycling rather than by
      // filling the last seven with made textures. That was the first
      // arrangement and it was wrong: a repeat two rows away goes unseen,
      // while a texture of a DIFFERENT KIND sits there and announces
      // itself -- the bottom four read as woven against photographic and
      // were spotted straight off. Twins are the cheaper defect.
      const im = photoCover(n % PHOTO_N);
      if (im) return im;
    }
    if (gl().dotCovers === 'made') {
      const im = madeCover(n);
      if (im) return im;
    }
    if (gl().dotCovers === 'env') {
      const im = envCover(((k | 0) % ENV_N + ENV_N) % ENV_N);
      if (im) return im;
    }
    return coverFor(pic);
  };
  // ---- the dots as pictures -------------------------------------------------
  // Before a dot opens it is not a blank disc: it is its own cover, screened
  // into vertical strokes whose width follows the brightness underneath.
  // The same mark the hatch already makes, and the same mark the orbs page
  // makes its beads from — so a dot reads as a thumbnail of the thing it
  // opens into, and opening it is a zoom rather than a substitution.
  const TONE_N    = 64;     // luminance grid, a side
  const TONE_SRC  = 256;    // the cover is reduced to this first
  const TONE_MIN  = 0.08;   // narrowest stroke, as a share of the widest
  const TONE_EQ   = 0.62;   // how far toward the equalised curve, at most
  const TONE_KEEP = 0.5;    // share of a block's brightest pixel kept
  const TONE_CLIP = 0.02;   // share burnt off each end before stretching
  // An ABSOLUTE pitch, not one scaled to the dot. A dot is 21px at rest and
  // has to carry a whole picture, so it runs finer than the 3px the old
  // hatch topped out at: the picture gains columns as a dot grows instead
  // of the same few strokes getting fatter.
  const PIC_P     = 1.7;
  // The wave the orb page runs over its beads, brought over to ride on the
  // picture rather than replace it. Two octaves of sinusoids at rates that
  // do not divide into each other, so the lobes merge and part without ever
  // settling into a pattern, and a finer one over the top that gives the
  // bands a coastline instead of smooth arcs.
  const WAVE_SPEED = 0.85;  // fallbacks; the dials drive these
  const WAVE_AMT   = 0.42;  // how far it pushes the picture's tone either way,
                            //     unless the dial says otherwise
  // Higher than the orb page's rates. There a bead is the wave and two thirds
  // of a ripple across it is the whole point; here a dot is 21px and carries
  // a picture, so at that frequency the dot simply pulses light and dark
  // instead of having anything travel over it.
  const WAVE_FREQ  = 2.3;
  const WAVE_FINE  = 0.45;
  function field(lx, ly, lz, t, F) {
    const coarse = Math.sin(lx * 1.7 * F + t * 0.90)
                 + Math.sin(ly * 2.1 * F - t * 0.70) * 0.9
                 + Math.sin((lx + ly) * 1.3 * F + t * 1.10) * 0.8
                 + Math.sin((lx - lz) * 1.9 * F - t * 0.55) * 0.7;
    const fine = Math.sin(lx * 5.3 * F - t * 0.60)
               + Math.sin(ly * 6.1 * F + t * 0.45) * 0.9
               + Math.sin(lz * 5.9 * F - t * 0.80) * 0.8;
    // A sum of sinusoids almost never reaches its extremes, so dividing by
    // the theoretical maximum bunches everything around the middle. tanh
    // spreads the part of the range it occupies across the whole of 0..1.
    return 0.5 + 0.5 * Math.tanh((coarse + fine * WAVE_FINE) / 1.9);
  }
  const toneCache = new Map();

  // Equalised per picture, because these are nowhere near each other
  // tonally — one is a saturated gradient, several are near-black with a
  // wordmark. Strength follows how peaked the histogram is: the more of a
  // picture sits on one tone, the less there is worth spreading, and pushed
  // all the way a dark picture comes back a flat mid-grey.
  function equalise(a) {
    const hist = new Uint32Array(256);
    for (let i = 0; i < a.length; i++) hist[(a[i] * 255) | 0]++;
    let peak = 0;
    for (let k = 0; k < 256; k++) if (hist[k] > peak) peak = hist[k];
    const eq = TONE_EQ * (1 - peak / a.length);
    const map = new Float32Array(256);
    let run = 0;
    for (let k = 0; k < 256; k++) {
      map[k] = (run + hist[k] / 2) / a.length;   // the MIDDLE of its share
      run += hist[k];
    }
    for (let i = 0; i < a.length; i++) {
      a[i] = eq * map[(a[i] * 255) | 0] + (1 - eq) * a[i];
    }
    return a;
  }

  // The reduction, lifted out of toneGrid so that something which is not one
  // of the four covers can be put through the identical curve. The avatar in
  // the corner is the reason: a second implementation of this would be a
  // second thing to keep in step, and the tone curve IS the house style.
  function gridFrom(im) {
    const iw = im.naturalWidth || im.width, ih2 = im.naturalHeight || im.height;
    const side = Math.min(iw, ih2);
    if (!side) return null;
    let a = null;
    try {
      const S = TONE_SRC;
      const oc = document.createElement('canvas');
      oc.width = oc.height = S;
      const g2 = oc.getContext('2d', { willReadFrequently: true });
      g2.drawImage(im, (iw - side) / 2, (ih2 - side) / 2, side, side, 0, 0, S, S);
      const d = g2.getImageData(0, 0, S, S).data;
      a = new Float32Array(TONE_N * TONE_N);
      const bs = S / TONE_N;
      for (let j = 0; j < TONE_N; j++) {
        const y0 = (j * bs) | 0, y1 = Math.max(y0 + 1, ((j + 1) * bs) | 0);
        for (let i = 0; i < TONE_N; i++) {
          const x0 = (i * bs) | 0, x1 = Math.max(x0 + 1, ((i + 1) * bs) | 0);
          let sum = 0, mx = 0, n = 0;
          for (let y = y0; y < y1; y++) {
            const row = y * S;
            for (let x = x0; x < x1; x++) {
              const o = (row + x) * 4;
              const L = (d[o] * 0.299 + d[o + 1] * 0.587 + d[o + 2] * 0.114) / 255;
              sum += L; if (L > mx) mx = L; n++;
            }
          }
          const mean = sum / n, keep = mx * TONE_KEEP;
          a[j * TONE_N + i] = mean > keep ? mean : keep;
        }
      }
      const h2 = new Uint32Array(256);
      for (let i = 0; i < a.length; i++) h2[(a[i] * 255) | 0]++;
      const cut = a.length * TONE_CLIP;
      let lo = 0, hi = 255, acc = 0;
      for (let k = 0; k < 256; k++) { acc += h2[k]; if (acc > cut) { lo = k; break; } }
      acc = 0;
      for (let k = 255; k >= 0; k--) { acc += h2[k]; if (acc > cut) { hi = k; break; } }
      const span = (hi - lo) / 255;
      if (span > 0.02) {
        const l0 = lo / 255;
        for (let i = 0; i < a.length; i++) {
          const t = (a[i] - l0) / span;
          a[i] = t < 0 ? 0 : t > 1 ? 1 : t;
        }
      }
      equalise(a);
    } catch (e) { a = null; }      // a tainted canvas, if it ever came to that
    return a;
  }

  function toneGrid(pic, slot) {
    const im = dotCoverFor(pic, slot);
    if (!im) return null;
    // Still refused before the picture has a size, and refused WITHOUT
    // being cached: a null pinned under this key would outlive the decode.
    if (!Math.min(im.naturalWidth || im.width, im.naturalHeight || im.height))
      return null;
    const key = gl().covers + '|' + gl().dotCovers + '|' + pic + '|' + slot;
    const hit = toneCache.get(key);
    // Keyed on the SOURCE, not just the slot. coverFor falls back to a drawn
    // pattern while a cover is still decoding, so the first frame after a
    // load builds a grid of the fallback — and caching that by slot alone
    // pins the drawn pattern in place for good, however long the real
    // picture takes to arrive.
    if (hit !== undefined && hit.src === im) return hit.g;

    const a = gridFrom(im);
    toneCache.set(key, { src: im, g: a });
    return a;
  }

  const toneAt = (g, u, v) => {
    const i = u < 0 ? 0 : u > 0.999 ? TONE_N - 1 : (u * TONE_N) | 0;
    const j = v < 0 ? 0 : v > 0.999 ? TONE_N - 1 : (v * TONE_N) | 0;
    return g[j * TONE_N + i];
  };

  // The same columns strokes() lays down — same pitch, same centring, same
  // chord test — but each column is cut into segments and each segment's
  // width follows the tone behind it. Ragged ends are left off: at this size
  // they read as noise in the picture rather than as a drawn edge.
  //
  // `fill` closes the gaps. At 0 the widths are the tone and nothing else,
  // which is the resting dot. At 1 every column is a little over a pitch
  // wide, so they overlap their neighbours and the union is a solid disc.
  // Between the two the picture fills itself in, stroke by stroke, and
  // because this is one path filled once there is never a frame where a
  // stroke is half-present — it is wider, or it is not.
  //
  // Whenever fill is on, the caller has already clipped to the circle, so
  // the chord is taken at each column's centre instead of its outer edge
  // and the columns are allowed to overhang: the clip trims them to a true
  // silhouette. Left inscribed, a merged disc would have a staircase for
  // an edge exactly where the glass rim lands on it.
  function picStrokes(ctx, x, y, r, g, weight, t, amt, fill) {
    const C = window.ASCIIControls;
    const P = PIC_P;
    const F = fill || 0;
    const wFull = P * 1.06;
    // Nearly solid where the picture is brightest and nothing where it is
    // darkest, because at 21px there is no room for a half-tone to read:
    // what carries the shape is which strokes are there at all.
    // The theme's ink multiplier rides on the width CEILING, not on the
    // width itself. Multiplying w clips: everything over wMax flattens to a
    // single width and the highlights lose their shape, which on a picture
    // made of nothing but width is the picture going. Lifting the ceiling
    // rescales the whole range instead, so darks and lights grow together
    // and the ordering between them survives.
    //
    // A second control rather than a bigger gamma, because gamma cannot do
    // this. Measured on the field: against the 1.55 baseline, pushing gamma
    // to 2.5 / 4 / 6 / 9 / 14 buys 1.11 / 1.19 / 1.25 / 1.31 / 1.37 times
    // the ink and is still crawling towards an asymptote short of 1.5.
    // Gamma redistributes tone within a fixed range; only the ceiling makes
    // the range itself larger.
    //
    // Off for the small avatar orb on the same gamOff flag as the gamma, and
    // for the same reason: at 22px the extra weight closes the gaps to mud.
    const inkX = gamOff ? 1 : themeSkin().dotInk;
    const wMax = Math.min(P * 0.96, P * 0.92 * inkX *
      (C && C.lineWidth ? C.lineWidth() : LINE_W));
    const hw = wMax / 2;
    const usable = r - hw;
    if (usable <= 0) { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, Math.PI * 2); return; }
    const S = P * 0.80;
    const fq = gl().waveScale;
    const freq = fq === undefined ? WAVE_FREQ : fq;
    const span = 1 - TONE_MIN;
    // The tone curve, and it is the one thing on the dot that is not the
    // same in both themes.
    //
    // Measured rather than guessed at, because the obvious explanation was
    // wrong: light mode is NOT painting less ink. Tone here is carried by
    // how WIDE a stroke is, not by what colour it is, so the geometry is
    // identical in the two modes -- same coverage to within a fifth of a
    // per cent, same contrast against the page, 221 either way. The dots
    // still read fainter on the light page, and they read fainter because
    // of the eye rather than because of the canvas: a pale mark on a dark
    // ground spreads into it and a dark mark on a pale ground does not, so
    // equal ink is not equal weight.
    //
    // So the compensation is deliberate and it is a GAMMA, not a wider
    // stroke. Scaling the width up clips: everything above wMax flattens
    // to one width and the highlights lose their shape, which on a picture
    // made of nothing but width is the picture going. Lifting the tone
    // instead widens the mid-greys, leaves the brightest where they
    // already were, and saturates smoothly at the top.
    //
    // Through a 256-step table, because this runs for every cell of a
    // 64x64 grid on nineteen dots at sixty frames a second, and Math.pow
    // is not free at that rate.
    const gam = gamOff ? 1 : themeSkin().dotGamma;
    if (gam !== 1 && gamLUTg !== gam) {
      gamLUT = new Float32Array(256);
      for (let q = 0; q < 256; q++) gamLUT[q] = Math.pow(q / 255, 1 / gam);
      gamLUTg = gam;
    }
    const lut = gam !== 1 ? gamLUT : null;
    // The columns stand on a lattice fixed to the STAGE rather than one
    // centred on the dot. Centred, how many there are is a floor() of the
    // radius, so it steps as a dot grows -- and because the set is then
    // re-centred, every step slides that dot's whole picture half a pitch
    // sideways. Nineteen dots each stepping at its own moment is a field
    // that crawls, and that is what made an arrival with any size or travel
    // in it jitter however smooth the curve driving it was.
    //
    // On a fixed lattice a dot that grows or moves uncovers the next column
    // at its rim, out of nothing, and every stroke already standing stays
    // exactly where it is. What moves is the picture read off them -- which
    // is the thing that is actually moving.
    const k0 = Math.ceil((x - usable) / P);
    const k1 = Math.floor((x + usable) / P);
    for (let k = k0; k <= k1; k++) {
      const bx = k * P;
      const off = Math.abs(bx - x) + hw * (1 - F);
      if (off >= r) continue;
      const h = Math.sqrt(r * r - off * off);
      const yTop = y - h, yEnd = y + h, dxn = (bx - x) / r;
      const dxs = dxn * dxn;
      // One rect per RUN of equal width, not one per sample. Widths are
      // rounded to a quarter pixel first, so a flat stretch — sky, or the
      // black a wordmark sits on — merges into a single tall mark. That is
      // most of the cost: the maths here is nothing next to ctx.rect, and
      // it draws better too, as an unbroken stroke rather than a stack of
      // chips with seams between them.
      // Sampled on a lattice too, for the same reason: a stroke's width
      // should not change because the dot it belongs to slid half a pixel.
      // The RUNS still begin and end on the dot's true edge, so the
      // silhouette stays exact and moves smoothly -- only where the tone is
      // read is pinned.
      let yy = Math.ceil(yTop / S) * S;
      if (yy >= yEnd) yy = yTop;     // a sliver at the rim still gets one
      let runY = yTop, runW = -1;
      for (; yy < yEnd; yy += S) {
        const dyn = (yy + S / 2 - y) / r;
        let v = toneAt(g, dxn * 0.5 + 0.5, dyn * 0.5 + 0.5);
        if (amt > 0) {
          // Read on the dot's own surface, not in screen space: sampled flat
          // the pattern slides across a still ball, which is the one thing it
          // must not do. Added either side of the picture's own tone rather
          // than multiplied, so the wave lifts the dark parts as well as
          // cutting the light ones and reads as something travelling over
          // the dot instead of the dot breathing.
          const rr = dxs + dyn * dyn;
          const nz = rr >= 1 ? 0 : Math.sqrt(1 - rr);
          v += amt * (field(dxn, dyn, nz, t, freq) - 0.5);
          v = v < 0 ? 0 : v > 1 ? 1 : v;
        }
        if (lut) v = lut[v <= 0 ? 0 : v >= 1 ? 255 : (v * 255) | 0];
        let w = wMax * (TONE_MIN + span * v) * weight;
        if (F > 0) w += (wFull - w) * F;
        w = w < 0.14 ? 0 : Math.round(w * 4) / 4;
        if (w !== runW) {
          if (runW > 0) ctx.rect(bx - runW / 2, runY, runW, yy - runY + 0.04);
          runY = runW < 0 ? yTop : yy;    // the first run reaches the edge
          runW = w;
        }
      }
      if (runW > 0) ctx.rect(bx - runW / 2, runY, runW, yEnd - runY + 0.04);
    }
  }

  let shown = [];           // one entry per ring dot, 0 closed, 1 open
  let phase = [];           // and where each one is in the wave
  // Where the dock has actually got each dot to, as opposed to where it
  // wants it. Chased, not assigned — see DOCK_RATE.
  let dockR = [];           // size, as a multiple of the dot's own radius
  let dockX = [], dockY = [];   // and how far it has been shoved, in px
  let ringNow = null;       // where they are this frame
  // The pointer, in canvas coordinates, kept for the reflection to follow.
  let hx = 0, hy = 0;
  // The project under the pointer, or -1. Written by the draw, read by the
  // click handler and by the cursor, which is why it lives up here.
  let tipWi = -1, tipWas = -2;
  const LINK_OPEN = 0.5;    // how far a bubble must be open to be a door
  let ascCache = null;
  const ascEl = () => (ascCache && ascCache.isConnected)
    ? ascCache : (ascCache = document.querySelector('.asc'));

  const smooth = (a, b, v) => {
    const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };

  // ---- the sphere, in pixels ------------------------------------------------
  // guseul's stack, read off its own layer panel, is: circle strokes,
  // refraction, chromatic, inner shade, glass milk, top wash, rim, hard rim,
  // CA rim, specular, outer stroke, shadow — in that order, and its presets
  // are strictly cumulative, which is how the order was confirmed rather
  // than guessed.
  //
  // The first layers cannot be done with gradients, because they move and
  // light the picture rather than tint it, so they are a pixel pass.
  //
  // WRAP. The first version of this took "refraction" literally and sampled
  // OUTWARD at the rim, the way a solid ball of glass pulls in the world
  // behind it. That is a real optical effect and it is the wrong one: it
  // minifies the middle, so the result reads as a flat picture behind a
  // porthole. Both references — guseul's own refraction layer and the
  // soluna spheres — do the opposite. Guseul magnifies its middle and hooks
  // its blobs into the edge; soluna's striped spheres show plain longitude
  // lines bunching at the limb. They are textures ON a sphere, not a lens in
  // front of one.
  //
  // So the picture is laid over the front hemisphere at equal arc: a texture
  // point at radius p sits at arc p(pi/2) from the pole and therefore at
  // screen radius sin(p pi/2). Inverting, a screen pixel at r samples
  // (2/pi)asin(r) — about 0.64r in the middle, rising to r itself at the
  // limb. The middle is magnified about 1.57x and the outer third of the
  // texture is crushed into the last sliver of radius, which is exactly the
  // sweep guseul shows. wrap blends from flat (0) to that full hemisphere.
  //
  // SHADE. The other half of reading as a sphere is a light direction. A
  // radially symmetric vignette says "hole"; a terminator that runs
  // diagonally says "ball". Every sphere in the soluna reference is plainly
  // lit from the upper left, so the same Lambert term is applied here, in
  // the same pass, since the surface normal is already in hand.
  //
  // CHROMATIC is the same mapping run at three slightly different radii, one
  // per channel, strongest at the rim and nothing at the centre.
  // What is left of the stack is a dial each, so it can still be taken
  // apart a layer at a time, the way guseul's own panel does it.
  // The fallback is only for a page that loads bubbles.js without controls.js.
  // On everywhere now. It was off here while the beam was being built, so
  // that an ordinary commit could not put a half-tuned effect on
  // weieeying.com, and the artifact flipped this one word after bundling.
  // The switch stays rather than going away with the reason for it: one
  // constant is how you turn the beam off for a build without commenting
  // out a call, and a commented-out call is the thing that rots. The dial
  // panel, where there is one, overrides it -- see beamGo.
  const BEAM_ON = true;
  const GLASS_OFF = { shade: 0.2, chromatic: 0.01, outerStroke: 1,
                      covers: 'work', dots: 'picture', wave: 0.66,
                      bubbleSize: 3, waveSpeed: 1.25, waveScale: 0.4 };
  const gl = () => (window.ASCIIControls && window.ASCIIControls.glass)
    ? window.ASCIIControls.glass() : GLASS_OFF;
  // The globe's numbers, the same way. No OFF object to pair with
  // GLASS_OFF: every one of these has its constant a few hundred lines up,
  // written where the reasoning for the value is, and gv falls back to it
  // key by key. So a build with no panel runs on exactly those constants,
  // and adding a dial later is one line here rather than two objects kept
  // in step.
  const gb = () => (window.ASCIIControls && window.ASCIIControls.orb)
    ? window.ASCIIControls.orb() : null;
  const gv = (k, dflt) => {
    const o = gb();
    const v = o ? o[k] : undefined;
    return v === undefined ? dflt : v;
  };

  // The beam's numbers, the same arrangement again.
  const bm = () => (window.ASCIIControls && window.ASCIIControls.beam)
    ? window.ASCIIControls.beam() : null;
  const bv = (k, dflt) => {
    const o = bm();
    const v = o ? o[k] : undefined;
    return v === undefined ? dflt : v;
  };

  const STEP = 12;         // px the built disc's size is rounded up to

  // The disc used to be built at the bubble's size in CSS px and then drawn
  // into a canvas that is twice that in real pixels, so on any retina screen
  // every picture arrived at half the resolution of the screen it was on —
  // which is the whole of why the covers looked soft. It is built in DEVICE
  // pixels now, and drawn into exactly as many as it has.
  //
  // detail is the dial on that: 1 is one built pixel per screen pixel, below
  // 1 buys back the build cost, above 1 is supersampling. The cost is the
  // square of it, so this is the expensive dial on the panel.
  const DETAIL = 1;
  //
  // The rounding to STEP stays in CSS px and the scaling happens after it,
  // so a bubble opening still sweeps the same three or four distinct sizes
  // it always did. Quantising in device px instead would double the number
  // of builds at the same time as quadrupling what each one costs, and an
  // opening bubble is exactly when there is no spare frame for that.
  const discPx = (R) => {
    const k = gl().detail === undefined ? DETAIL : gl().detail;
    const base = Math.max(8, Math.ceil(R * 2 / STEP) * STEP);
    return Math.max(8, Math.round(base * (window.devicePixelRatio || 1) * k));
  };

  // Upper left and toward the viewer. Normalised, so N.L is a plain cosine.
  const LX = -0.45, LY = -0.62, LZ = 0.65;
  const LN = Math.sqrt(LX * LX + LY * LY + LZ * LZ);
  const AMB = 0.42;        // how lit the shadow side still is at shade = 1

  // Built once per picture and size, because it is the same every frame once
  // a bubble has finished opening — and during the opening it is a handful
  // of sizes, not a continuum.
  const lensCache = new Map();
  const LENS_BYTES = 24e6;   // what the built discs may hold between them

  function sphereDisc(im, pic, D) {
    const g0 = gl();
    // How tightly the channel split hugs the rim. 2 is the r-squared this
    // was fixed at; higher pins it to the very edge, 1 spreads it across
    // the whole face.
    const CA_P = g0.chromaticEdge === undefined ? 2 : g0.chromaticEdge;
    const CHROMA = g0.chromatic, SHADE = g0.shade;
    // Both move pixels rather than tint them, so each belongs in the key:
    // a cached disc built at one of them is the wrong picture, not merely
    // the wrong colour.
    const key = [g0.covers, pic, shotOf(pic), D, CHROMA, SHADE, CA_P].join('|');
    const hit = lensCache.get(key);
    if (hit) return hit;
    // Nineteen bubbles each want their own angle, and every angle is a
    // different map, so the cache has to hold a frame's worth with room to
    // spare or it would clear itself mid-frame and build nothing twice.
    //
    // Counted in BYTES rather than entries: a disc at device resolution is
    // four times the pixels it used to be, and the detail dial can square
    // that again, so a flat count of 160 would be holding tens of megabytes.
    if (lensCache.size * D * D * 4 > LENS_BYTES) lensCache.clear();

    // An <img> reports naturalWidth, a drawn test cover is a <canvas> and
    // reports width. Both are legal sources for drawImage.
    const iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height;
    const side = Math.min(iw, ih);
    const src = document.createElement('canvas');
    src.width = src.height = D;
    const sg = src.getContext('2d', { willReadFrequently: true });
    // The cover, centre-cropped square, fills the texture disc exactly:
    // texture radius 1 is the canvas edge, and nothing is ever sampled
    // beyond it, so there is no need to draw it oversized.
    sg.drawImage(im, (iw - side) / 2, (ih - side) / 2,
                 side, side, 0, 0, D, D);

    const a = sg.getImageData(0, 0, D, D).data;

    const out = document.createElement('canvas');
    out.width = out.height = D;
    const og = out.getContext('2d');
    const img = og.createImageData(D, D);
    const b = img.data;
    const half = D / 2;
    const TWO_PI = 2 / Math.PI;
    const HALF_PI = Math.PI / 2;

    for (let y = 0; y < D; y++) {
      const ny = (y + 0.5 - half) / half;
      for (let x = 0; x < D; x++) {
        const nx = (x + 0.5 - half) / half;
        const r = Math.sqrt(nx * nx + ny * ny);
        const o = (y * D + x) * 4;
        if (r >= 1) { b[o + 3] = 0; continue; }
        const nz = Math.sqrt(1 - r * r);

        // The cover is read flat: the texture's radius IS the disc's, so
        // a pixel at r takes the source at r. The equal-arc wrap that used
        // to live here, and the rotation that read it from a turned frame,
        // both went out with the dials that drove them — and both were at
        // rest anyway, which is the only reason this is the same picture.
        const ux = r > 0 ? nx / r : 0, uy = r > 0 ? ny / r : 0;
        const p = r;
        const ca = CHROMA * (CA_P === 2 ? r * r : Math.pow(r, CA_P));
        for (let ch = 0; ch < 3; ch++) {
          const pr = Math.min(0.9995, p * (1 + (ch - 1) * ca));
          const sx = Math.min(D - 1, Math.max(0, Math.round(half + ux * pr * half)));
          const sy = Math.min(D - 1, Math.max(0, Math.round(half + uy * pr * half)));
          b[o + ch] = a[((sy * D + sx) * 4) + ch];
        }

        // Lambert. The light comes from the upper left and the surface
        // turns away from it, which is the whole of what makes a flat crop
        // read as a ball.
        if (SHADE > 0) {
          const lam = Math.max(0, (nx * LX + ny * LY + nz * LZ) / LN);
          const k = 1 - SHADE + SHADE * (AMB + (1 - AMB) * lam);
          b[o]     = Math.min(255, b[o]     * k);
          b[o + 1] = Math.min(255, b[o + 1] * k);
          b[o + 2] = Math.min(255, b[o + 2] * k);
        }
        b[o + 3] = 255;
      }
    }
    og.putImageData(img, 0, 0);
    lensCache.set(key, out);
    return out;
  }

  // The cover, already wrapped, lit and split by sphereDisc, clipped to the
  // bubble.
  // ---- the bubble as a logomark ---------------------------------------------
  // A bubble does not have to hold a photograph. This fills it with a
  // ground of its own and sets THAT PROJECT'S mark in the middle.
  //
  // The ground is the same thing a dot is: a flat wash of white at low
  // opacity, no gradient and no hue. That is the point of it -- on a page
  // of monochrome dots a bubble that arrives in colour is a different
  // piece of design arriving, and the mark is what should be read, not the
  // disc behind it. logoSat brings the colour back if it is ever wanted,
  // and logoHue and logoSpread are waiting underneath for when it is.
  //
  // Laid flat rather than run through the sphere map. A mark that bulges
  // is a mark you read as a texture.
  //
  // One file per entry in IMG_SETS, in the same order. Each is the brand's
  // own logomark with its square background and its wordtype taken off, so
  // nothing in the file paints a ground of its own and the art survives
  // being flooded with our ink — see assets/marks/README.md for where each
  // came from and what was removed.
  //
  // Double-quoted on purpose: tools/bundle.mjs finds the files it has to
  // inline by matching "/assets/..." literals, and a single-quoted one
  // would be left as a path the standalone file cannot follow.
  const LOGO_SRCS = [
    "/assets/marks/voiceflow.svg",
    "/assets/marks/reducto.svg",
    "/assets/marks/colosseum.svg",
    "/assets/marks/david-ai.svg",
    "/assets/marks/orchestra.svg",
    "/assets/marks/receiptor.svg",
    ""                            // Compositions has no mark, and logoMark
                                  // returns null on an empty src, so the
                                  // bubble simply opens on its stills.
  ];
  const LOGO_HUE    = 265;    // where the set starts on the wheel
  const LOGO_SIZE   = 0.4;    // the mark's long side, as a share of the disc
  const LOGO_SAT    = 0;      // 0 is monochrome; above it the hue returns
  const LOGO_FILL   = 0.1;    // how solid the ground is
  const LOGO_INK    = '#f8fafc';

  const logoIms = [];
  function logoMark(i) {
    let im = logoIms[i];
    if (!im) {
      const src = LOGO_SRCS[i];
      if (!src) return null;
      im = logoIms[i] = new Image();
      im.src = src;
    }
    return (im.complete && im.naturalWidth) ? im : null;
  }

  const logoCache = new Map();
  function logoDisc(pic, D) {
    const g0 = gl();
    const hue0   = g0.logoHue    === undefined ? LOGO_HUE    : g0.logoHue;
    const size   = g0.logoSize   === undefined ? LOGO_SIZE   : g0.logoSize;
    const sat    = g0.logoSat    === undefined ? LOGO_SAT    : g0.logoSat;
    const fill   = g0.bubbleFill === undefined ? LOGO_FILL   : g0.bubbleFill;
    const n = Math.max(1, covers.length);
    const i = ((pic | 0) % n + n) % n;
    const mark = logoMark(i);
    // The mark's presence is in the key: it arrives a frame or two late and
    // a disc built without it must not be the one that sticks.
    const key = [pic, D, hue0, size, sat, fill, !!mark].join('|');
    const hit = logoCache.get(key);
    if (hit) return hit;
    if (logoCache.size > 48) logoCache.clear();

    const c = document.createElement('canvas');
    c.width = c.height = D;
    const g = c.getContext('2d');
    const h = (hue0 % 360 + 360) % 360;
    // Flat, and translucent, so the field shows through it. Any ramp at
    // all across a circle reads as a lit sphere however little glass is
    // over the top, and this is meant to read as a dot that has grown --
    // the same white, the same low opacity, just bigger.
    //
    // Lightness rises with saturation so that turning the colour up does
    // not also turn the brightness down: at sat 0 this is plain white.
    const L = 100 - 42 * Math.min(1, Math.max(0, sat));
    g.fillStyle = 'hsl(' + h + ' ' + (sat * 100) + '% ' + L + '% / ' + fill + ')';
    g.fillRect(0, 0, D, D);

    if (mark) {
      // Fitted by the LONG side, not by height. The five marks run from
      // square (David AI, Colosseum) to a third wider than tall
      // (Voiceflow); fitting them all by height would make the wide ones
      // visibly bigger than the square ones in the same set.
      const box = Math.max(1, D * size);
      const ar  = mark.naturalWidth / mark.naturalHeight;
      const mw  = Math.max(1, Math.round(ar >= 1 ? box : box * ar));
      const mh  = Math.max(1, Math.round(ar >= 1 ? box / ar : box));
      const t = document.createElement('canvas');
      t.width = mw; t.height = mh;
      const tg = t.getContext('2d');
      tg.drawImage(mark, 0, 0, mw, mh);
      // The file paints currentColor, which in an <img> resolves to black.
      // Keeping only where it painted and flooding that with the ink is the
      // only way it gets a colour at all.
      tg.globalCompositeOperation = 'source-in';
      tg.fillStyle = LOGO_INK;
      tg.fillRect(0, 0, mw, mh);
      g.drawImage(t, (D - mw) / 2, (D - mh) / 2);
    }
    logoCache.set(key, c);
    return c;
  }

  // The phone's bubble: the same wave sphere as the eighteen around it,
  // a little bigger, faded to SOLO_WAVE, on an opaque ground of its own,
  // wearing the project's mark. No photograph, no tone, no glass, no
  // beam. What picks it out is the mark and the name under it.
  //
  // (This note used to describe a flat disc marked out by a beam. Both
  // of those are gone; the note was not, until it was caught on the way
  // into a commit. A comment above a cache is still a comment.)
  const soloCache = new Map();
  // The mark alone, flooded and on transparency, ready to lay over a
  // sphere. Not a disc: the phone's bubble has no ground of its own any
  // more, so what goes over it must be only the mark and the holes in it.
  // A mark rasterised once, big, with its ink located on that raster.
  //
  // Not measured in the file's own coordinates, and this matters. Two of
  // the six files -- voiceflow.svg and reducto.svg -- carry no width or
  // height on their <svg>, only a viewBox. An <img> of such a file has no
  // intrinsic size, so the browser invents one (200x150 and 133x150 here,
  // against viewBoxes of 24.45x18.37 and 16x18), and a drawImage source
  // rectangle expressed in naturalWidth units then does not line up with
  // where the mark actually lands on the raster. Those two drew at 57%
  // and 69% of the size they were asked for while the four files that do
  // declare width and height drew exact -- which is precisely the pair
  // that looked small.
  //
  // So: draw the whole image with no source rectangle, which is the one
  // form that is unambiguous, and crop from the CANVAS afterwards. Canvas
  // pixels are canvas pixels. It also means the ink's aspect is measured
  // rather than taken from a file box the art may not fill.
  const plateCache = new Map();
  function markPlate(mark, i) {
    const hit = plateCache.get(i);
    if (hit) return hit;
    const P = 512;             // comfortably above any size we draw at
    const ar0 = (mark.naturalWidth / mark.naturalHeight) || 1;
    const pw = Math.max(1, Math.round(ar0 >= 1 ? P : P * ar0));
    const ph = Math.max(1, Math.round(ar0 >= 1 ? P / ar0 : P));
    const c = document.createElement('canvas');
    c.width = pw; c.height = ph;
    const g = c.getContext('2d');
    g.drawImage(mark, 0, 0, pw, ph);
    let d;
    try { d = g.getImageData(0, 0, pw, ph).data; } catch (e) { return null; }
    let x0 = pw, x1 = -1, y0 = ph, y1 = -1;
    let mass = 0, sx = 0, sy = 0;
    for (let y = 0; y < ph; y++)
      for (let x = 0; x < pw; x++) {
        const a = d[(y * pw + x) * 4 + 3];
        if (a > 12) {
          if (x < x0) x0 = x; if (x > x1) x1 = x;
          if (y < y0) y0 = y; if (y > y1) y1 = y;
          const w = a / 255;
          mass += w; sx += x * w; sy += y * w;
        }
      }
    if (x1 < 0) return null;
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    // Where the ink's weight sits inside that box, as a fraction of it.
    // Positive means the mark is heavier to the right and lower than the
    // box's own middle, which is the difference between centring a mark
    // and balancing it.
    const out = { c: c, x: x0, y: y0, w: bw, h: bh,
                  mx: (sx / mass - (x0 + bw / 2)) / bw,
                  my: (sy / mass - (y0 + bh / 2)) / bh };
    plateCache.set(i, out);
    return out;
  }

  function soloMark(pic, box, ink) {
    const n = Math.max(1, covers.length);
    const i = ((pic | 0) % n + n) % n;
    const mark = logoMark(i);
    if (!mark || !mark.naturalWidth) return null;
    const pl = markPlate(mark, i);
    if (!pl) return null;
    // The ink's own proportions, measured off the raster.
    const ar = pl.w / pl.h;
    if (!ar) return null;
    // Sized so every mark covers the same AREA, not so every mark has the
    // same longest side. Long-side fitting is what logoDisc does and it
    // is wrong for a set this mixed: orchestra is nearly twice as wide as
    // it is tall, so matching its width to a square mark's left it with
    // about half the ink on screen and it read as the small one. Matching
    // area is what "the same size" means to an eye. Proportions are never
    // touched -- each mark keeps its own aspect exactly.
    const k = box / Math.sqrt(ar);
    const w = k * ar, h = k;                   // css, what it is drawn AT
    // ...and what it is BURNT at, which is not the same thing. The stage
    // context is scaled by the device ratio, so a mark rasterised at its
    // css size and handed to drawImage is blown up by that ratio on the
    // way to the screen -- a bitmap stretched over twice as many real
    // pixels, which is the mark going soft while everything drawn as
    // geometry around it stays sharp. Burn at device size, draw at css.
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const mw = Math.max(1, Math.round(w * dpr));
    const mh = Math.max(1, Math.round(h * dpr));
    const key = [i, mw, mh, ink].join('|');
    const hit = soloCache.get(key);
    if (hit) return hit;
    if (soloCache.size > 24) soloCache.clear();
    const t = document.createElement('canvas');
    t.width = mw; t.height = mh;
    const tg = t.getContext('2d');
    // Only the inked part of the file, blown up to fill the whole canvas:
    // the source rect is the ink box in the file's own pixels.
    tg.drawImage(pl.c, pl.x, pl.y, pl.w, pl.h, 0, 0, mw, mh);
    // The file paints currentColor, which in an <img> resolves to black;
    // keeping only where it painted and flooding that is the only way it
    // takes a colour at all.
    tg.globalCompositeOperation = 'source-in';
    tg.fillStyle = ink;
    tg.fillRect(0, 0, mw, mh);
    // mx/my ride along from the plate: where this mark's ink is heavy
    // inside its own box, which is what balances it when it is placed.
    const out = { c: t, w: w, h: h, mx: pl.mx, my: pl.my };
    soloCache.set(key, out);
    return out;
  }

  // The mark over the sphere, in the page's ink and nothing else. It used
  // to carry a one-pixel ground skirt, because an ink mark at the weight
  // of the strokes under it merged straight into them. The skirt was the
  // wrong fix: it answered a crowded background by outlining the subject,
  // which is what you do when you cannot touch the background. Here we
  // can -- the sphere under this one bubble drops to SOLO_WAVE -- and
  // once it does the mark is the only solid thing in the disc, so an
  // outline would only be a line nobody asked for.
  function soloMarkOver(ctx, pic, x, y, R, a) {
    if (a <= 0.01) return;
    const g0 = gl();
    const size = g0.logoSize === undefined ? LOGO_SIZE : g0.logoSize;
    const fix = SOLO_MARK_FIX[pic] || null;
    const sc = (fix && fix.k) || 1;
    const m = soloMark(pic, Math.max(1, R * 2 * size * SOLO_MARK_K * sc),
                       themeSkin().ink);
    if (!m) return;
    const a0 = ctx.globalAlpha;
    ctx.globalAlpha = a0 * Math.min(1, a);
    // Not rounded. The orb is moving a fraction of a pixel a frame, and
    // snapping the mark to whole css pixels on a 2x screen would step it
    // two device pixels at a time while the sphere under it slid.
    // Balanced on the ink's weight where a mark asks for it; the rest
    // stay on the middle of their box. Then the nudge, if any.
    let dx = 0, dy = 0;
    if (fix && fix.balance) { dx = -m.mx * m.w; dy = -m.my * m.h; }
    if (fix && fix.dy) dy += fix.dy * m.h;
    ctx.drawImage(m.c, x - m.w / 2 + dx, y - m.h / 2 + dy, m.w, m.h);
    ctx.globalAlpha = a0;
  }

  // What a bubble is filled with, whichever mode it is in. Null means there
  // is nothing to draw yet — a cover still decoding — and the caller skips.
  // In logo mode a bubble that has been held long enough is crossing from
  // its mark to its stills, so there can be TWO faces up at once -- the
  // mark underneath, the still over it at the mix. Everywhere else, one.
  //
  // The mark stays at full strength under the still rather than fading out
  // as it fades in. Two layers both at half opacity over a dark page sag
  // in the middle of the crossing, which is the usual way a dissolve goes
  // grey; holding the lower one solid and bringing the upper one up over
  // it keeps the bubble the same weight the whole way across.
  function bubbleFaces(im, pic, D) {
    const shot = () => (im ? sphereDisc(im, pic, D) : null);
    if (gl().bubble !== 'logo') { const f = shot(); return f ? [[f, 1]] : []; }
    const mark = logoDisc(pic, D);
    const m = picOf(pic) === shotFor ? playMix : 0;
    if (m <= 0.001) return mark ? [[mark, 1]] : [];
    const f = shot();
    if (!f) return mark ? [[mark, 1]] : [];     // stills still decoding
    if (m >= 0.999 || !mark) return [[f, 1]];
    return [[mark, 1], [f, m]];
  }

  // Both bubble paths paint the same way: clip to the circle, then lay the
  // faces in at the alpha the caller is working at.
  function paintFaces(ctx, faces, x, y, R, a) {
    for (let i = 0; i < faces.length; i++) {
      ctx.globalAlpha = a * faces[i][1];
      ctx.drawImage(faces[i][0], x - R, y - R, R * 2, R * 2);
    }
  }

  function coverDisc(ctx, im, pic, R, cx, cy, a) {
    // The pass costs about 2.5ms to build and nothing to reuse, and a
    // bubble opening sweeps through every radius on the way up, so the
    // build size is rounded up to a step and the result scaled to the true
    // radius. That turns a dozen builds per opening into three, and lets
    // two bubbles of the same cover share them.
    const D = discPx(R);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.clip();
    paintFaces(ctx, bubbleFaces(im, pic, D), cx, cy, R, a);
    ctx.restore();
  }


  // ---- the glass, one pass per guseul layer ---------------------------------
  // 05 inner shade, 06 glass milk + top wash, 07 rim + hard rim + CA rim,
  // 08 specular, 09 outer stroke — plus the contact shadow, which guseul
  // paints last but which has to go under the sphere here.
  // Where the rim features sit, as a share of the radius. These are the
  // shape of the stack rather than its strength, so they stay fixed and the
  // dials move only how strongly each layer prints.
  //

  // What is left of guseul's stack once every layer that was turned off
  // has gone with its setting: the outer stroke, on its own. The inner
  // shade, the milk, the top wash, the rim, the hard rim, the CA rim, the
  // specular and its crescent were all painted at zero alpha — a clip, a
  // save, nine gradients and nine disc fills a bubble a frame, to put down
  // nothing. The reflection that followed the pointer went too: it existed
  // only to place a highlight that was not being drawn.
  function glassOver(ctx, x, y, R, a) {
    const g0 = gl();
    const G_OUTER  = g0.outerStroke;
    const G_OUTERA = g0.outerStrokeOpacity === undefined
                       ? 1 : g0.outerStrokeOpacity;
    // Width and opacity are separate: a hairline at full strength and a
    // thick line at a tenth are both "a faint edge", and they do not look
    // remotely alike. The single dial this used to have could only ever
    // give the second.
    if (G_OUTERA <= 0 || G_OUTER <= 0) return;
    // The page's own ground, not white.
    //
    // White was a highlight, and a highlight is the wrong JOB for this
    // line. It rides the last ring of the disc, where the picture is
    // already being cut by the arc's antialiasing -- so a pale line laid
    // over a soft edge gave a second soft edge half a pixel in, and two
    // blurred edges a hair apart is exactly what reads as a fuzzy,
    // pixellated rim rather than as a ball. On the light page it was also
    // simply wrong: white on #f6f5f1 is a smear, not a rim.
    //
    // In the ground colour it stops being a highlight and becomes a trim.
    // It knocks the ragged outermost column-ends back into the page, so
    // the silhouette the eye gets is the clean arc this line draws
    // instead of the stepped ends of sixty vertical strokes.
    //
    // Through globalAlpha rather than an rgba() string, because --ground
    // is a hex and the alpha has to survive whatever the caller is
    // already fading the whole bubble by.
    ctx.save();
    ctx.globalAlpha *= G_OUTERA * a;
    ctx.strokeStyle = themeSkin().ground;
    ctx.lineWidth = Math.max(0.3, R * 0.016 * G_OUTER);
    ctx.beginPath();
    ctx.arc(x, y, R - ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }


  // ---- the beam -------------------------------------------------------------
  // The border-beam effect, rebuilt for a circle on a canvas. Not the package:
  // that one is CSS on a DOM element -- two pseudo-elements, a conic gradient
  // in a mask, a stack of radial gradients -- and there is no DOM element here
  // to put it on. A bubble is an arc painted on one shared canvas, so this is
  // the same construction done with the same pieces, in the one medium this
  // field has.
  //
  // The construction was read off the library's own stylesheet rather than
  // guessed from a video, because guessing got the central fact backwards:
  //
  //   The COLOURS DO NOT MOVE. They are a fixed set of radial gradients
  //   pinned at stations around the edge -- green at the left, amber at the
  //   top right, violet along the bottom -- and they never travel. What
  //   travels is a white conic band, and that band is a MASK. The colours
  //   appear where it passes and vanish behind it, so a station seems to
  //   light up and die back while the hues stay where they are. A band that
  //   carries its own colour around the rim paints every hue over every part
  //   of the edge, and then the edge stops having places.
  //
  // Three layers, as in the original: the wash, the rim, and the rim again
  // blurred, which is what makes it read as light rather than as a drawn
  // line. Timings are the library's -- 1.96s a lap, and a 12s hue drift of
  // plus and minus 30 degrees, so the colours are never quite the same twice.
  //
  // INSIDE the bubble, as the original is: its glow is clipped to the inside
  // of its card, and this is clipped to the inside of the disc.
  //
  // It was thrown outward for a while, and that version is still here on the
  // side dial. Outward is the easier picture to light -- the page around a
  // bubble is empty the way the card is empty, so the glow has somewhere to
  // land and nothing to argue with. Inward it has to share the disc with a
  // photograph, which is what made the early attempts either invisible on a
  // pale cover or a colour cast on a dark one. What makes inward work is not
  // more ink but less spread: the light is held in a band near the rim
  // rather than washed across the face, so it reads as an edge catching
  // light instead of as a tint over somebody's work.
  //
  // Every number here is on a dial. The constants are the defaults and the
  // reasoning for them; bv() reads the panel when there is one and falls
  // back to the constant key by key, so a build with no panel runs on
  // exactly these values.
  const BEAM_MIN   = 0.5;  // openness below which there is no beam
  const BEAM_SPIN  = 6.66;  // seconds for one lap of the sweep
  const BEAM_HUE_T = 60;    // seconds for the hue to drift out and back
  const BEAM_HUE_A = 180;    // degrees either way
  const BEAM_SAT   = 1;   // the library's saturate()
  // The library's brightness(1.3) is deliberately absent. There it sits on a
  // layer already down at a quarter opacity; applied to the source colour it
  // just drives the strong channel to 255 and the weak one to 0, and every
  // station turns into a screaming primary.
  const BEAM_INNER = 1.5;  // the wash
  const BEAM_RIM   = 1.5;  // the hairline
  const BEAM_BLOOM = 1.5;  // the hairline again, blurred
  const BEAM_EDGE  = 0.4;  // the white lit edge under all of it
  const BEAM_OP    = 0.4;  // and how much of the finished thing shows
  // Which side of the rim the light falls on, how far it reaches on that
  // side, and how little of it crosses to the other. reach is measured on
  // the lit side whichever side that is, so the two dials simply swap roles
  // when side does -- one geometry, read from either end.
  const BEAM_SIDE  = 'inside';
  const BEAM_REACH = 0.41;  // extent on the lit side, share of R
  const BEAM_BLEED = 0;  // and on the other side
  const BEAM_BLUR  = 0.2;  // bloom blur, share of R
  // Where a station sits. Just inside the rim, because a blob centred
  // exactly on the edge loses half of itself to the clip before the band
  // mask and the sweep have taken their cuts too, and three cuts in a row
  // over the faintest part of a gradient is why the first attempts could be
  // turned all the way up and still barely show.
  const BEAM_SEAT  = 1.38;
  // Blobs bigger than the perimeter arithmetic alone suggests. Scaled purely
  // by perimeter the nine stations do not touch, and a rim with gaps in it is
  // not a glow -- most of the edge has no colour to reveal when the sweep
  // arrives. They want to overlap, the way the library's do.
  const BEAM_BLOB  = 2;
  const BEAM_PAD   = 3;     // slack in the buffer so a blur has room

  // The stations. Angles are the library's percentage positions on the card
  // box, converted to angles on a circle (0 = east, clockwise); the sizes are
  // its pixel ellipses as a share of the radius, aspect kept.
  //            angle    w     h     r    g    b
  const BEAM_AT = [
    [253.5,  0.47, 0.27, 255,  50, 100],   // rose
    [235.4,  0.40, 0.23,  40, 140, 255],   // blue
    [159.1,  0.27, 0.47,  50, 200,  80],   // green
    [159.1,  0.13, 0.23,  30, 185, 170],   // teal, inside the green
    [ 64.0,  1.20, 0.21, 100,  70, 255],   // violet, long
    [ 84.3,  0.57, 0.17,  40, 140, 255],   // blue
    [311.3,  0.49, 0.21, 255, 120,  40],   // orange
    [335.4,  0.17, 0.28, 240,  50, 180],   // magenta
    [335.4,  0.35, 0.32, 180,  40, 240]    // purple, over the magenta
  ];

  // The two sweeps, as [position around the circle, alpha], straight from the
  // stylesheet: the narrow one is the beam, the wide one is the wash it drags.
  const BEAM_NARROW = [[0,0],[0.54,0],[0.57,0.10],[0.60,0.30],[0.63,0.60],
                       [0.66,0.75],[0.69,0.60],[0.72,0.30],[0.75,0.10],
                       [0.78,0],[1,0]];
  const BEAM_WIDE   = [[0,0],[0.30,0],[0.36,0.10],[0.44,0.35],[0.52,1],
                       [0.80,1],[0.86,0.35],[0.92,0.10],[0.95,0],[1,0]];

  let beamA = null, beamB = null;   // the blobs, and the masked copy

  // Hue drift and saturation done to the numbers rather than with a filter,
  // so it costs nothing and behaves the same everywhere.
  function beamShift(r, g, b, deg, sat) {
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 510;
    let h = 0, s = 0;
    const c = mx - mn;
    if (c) {
      s = c / (255 - Math.abs(mx + mn - 255));
      h = mx === r ? ((g - b) / c + 6) % 6 : mx === g ? (b - r) / c + 2 : (r - g) / c + 4;
      h *= 60;
    }
    h = (h + deg + 360) % 360;
    s = Math.min(1, s * sat);
    const C = (1 - Math.abs(2 * l - 1)) * s, X = C * (1 - Math.abs((h / 60) % 2 - 1)), m = l - C / 2;
    const k = Math.floor(h / 60);
    const rgb = k === 0 ? [C, X, 0] : k === 1 ? [X, C, 0] : k === 2 ? [0, C, X]
              : k === 3 ? [0, X, C] : k === 4 ? [X, 0, C] : [C, 0, X];
    return rgb.map(v => Math.max(0, Math.min(255, Math.round((v + m) * 255))));
  }

  function beamSweep(g2, stops) {
    for (const [p, a] of stops) g2.addColorStop(p, 'rgba(255,255,255,' + a + ')');
    return g2;
  }

  // Is the beam running at all? BEAM_ON is the hard gate, and it is TRUE:
  // the beam ships. This comment used to say the opposite and went stale
  // when the flag was turned on, which is the worst way for a note about a
  // gate to be wrong -- it reads as "the live site cannot have this" beside
  // a line that gives it to everyone. The panel, which exists only on a
  // local build or with ?dials, can still turn it off to tune against.
  function beamGo() {
    // Not on a phone. "Remove beams" was asked of the phone, and this flag
    // is not the phone's -- turning it off took the beam from the desktop
    // field and from the avatar as well, which nobody asked for. The gate
    // belongs here, where solo() can be consulted, rather than in a
    // constant that every view reads.
    if (solo()) return false;
    // ASCIIControls.beam() exists in every build, panel or no panel -- the
    // object is declared when controls.js loads and the panel is a separate
    // thing that may never mount. Asking it alone would hand the live site
    // the dial's default of "on" and the gate would mean nothing. dials is
    // only ever set inside start(), which runs only when the panel really
    // mounts, so it is the honest test for "someone is tuning this".
    const C = window.ASCIIControls;
    if (C && C.dials && C.beam) return C.beam().run !== 'off';
    return BEAM_ON;
  }

  function beamRing(ctx, x, y, R, open, t, a) {
    const minOpen = bv('minOpen', BEAM_MIN);
    if (!(open > minOpen) || a <= 0.01 || R < 10) return;
    if (!ctx.createConicGradient) return;        // older engine: no beam
    // Eased in over the top of the opening, so it arrives with the picture
    // rather than snapping on behind it.
    const amt = (open - minOpen) / (1 - minOpen || 1);
    const str = amt * amt * (3 - 2 * amt) * a * bv('strength', 1);
    // Kept out of str on purpose. str goes through Math.min(1, ...) at every
    // composite below, and at the shipping values the wash and rim layers
    // already come out past 1 and are cut back to it -- so anything folded
    // into str there is simply clipped off again and the dial would do
    // nothing until strength itself dropped under about two thirds. Applied
    // outside the clamp it scales what is actually on screen.
    const beamOp = bv('opacity', BEAM_OP);
    if (str <= 0.01 || beamOp <= 0.002) return;

    const reach = bv('reach', BEAM_REACH), bleed = bv('bleed', BEAM_BLEED);
    const seat  = bv('seat',  BEAM_SEAT),  blob  = bv('blob',  BEAM_BLOB);
    const out   = bv('side',  BEAM_SIDE) === 'outside';
    const inward  = Math.max(0, out ? bleed : reach);
    const outward = Math.max(0, out ? reach : bleed);
    // The buffer holds whatever crosses the rim, which on the inside setting
    // is almost nothing and on the outside setting is the whole throw.
    const S = Math.ceil(R * (1 + outward) + R * blob * 0.5 + BEAM_PAD);
    const C = S, D = S * 2;
    if (!beamA) { beamA = document.createElement('canvas'); beamB = document.createElement('canvas'); }
    if (beamA.width !== D) { beamA.width = beamA.height = D; beamB.width = beamB.height = D; }
    const A = beamA.getContext('2d'), B = beamB.getContext('2d');

    // 1. the colours, at their stations, in a buffer of their own
    const hueT = Math.max(0.1, bv('hueSecs', BEAM_HUE_T));
    const deg  = bv('hueDrift', BEAM_HUE_A) * Math.sin(t / hueT * Math.PI * 2);
    const sat  = bv('sat', BEAM_SAT);
    A.setTransform(1, 0, 0, 1, 0, 0);
    A.globalCompositeOperation = 'source-over';
    A.clearRect(0, 0, D, D);
    for (const [ang, bw, bh, r0, g0, b0] of BEAM_AT) {
      const rad = ang * Math.PI / 180;
      const px = C + Math.cos(rad) * R * seat, py = C + Math.sin(rad) * R * seat;
      const [r, g, b] = beamShift(r0, g0, b0, deg, sat);
      A.save();
      A.translate(px, py);
      A.scale(Math.max(1, bw * R * blob), Math.max(1, bh * R * blob));
      const gr = A.createRadialGradient(0, 0, 0, 0, 0, 1);
      gr.addColorStop(0, 'rgba(' + r + ',' + g + ',' + b + ',0.78)');
      gr.addColorStop(1, 'rgba(' + r + ',' + g + ',' + b + ',0)');
      A.fillStyle = gr;
      A.fillRect(-1, -1, 2, 2);
      A.restore();
    }

    const turn = (t / Math.max(0.05, bv('spinSecs', BEAM_SPIN))) * Math.PI * 2;

    // A ring of alpha that peaks ON the rim and falls away on both sides --
    // a long way on the lit side, almost at once on the other. Which side is
    // which is the only thing the side dial changes; everything below is the
    // same light either way.
    const ringMask = (bl, re, soft) => {
      const r0 = Math.max(0, R * (1 - Math.max(0.01, bl))), r1 = R * (1 + Math.max(0.005, re));
      const g2 = B.createRadialGradient(C, C, r0, C, C, r1);
      const p  = Math.min(0.98, Math.max(0.02, (R - r0) / (r1 - r0)));
      g2.addColorStop(0, 'rgba(255,255,255,0)');
      g2.addColorStop(p * (1 - soft), 'rgba(255,255,255,0.8)');
      g2.addColorStop(p, 'rgba(255,255,255,1)');
      g2.addColorStop(p + (1 - p) * soft, 'rgba(255,255,255,0.55)');
      g2.addColorStop(1, 'rgba(255,255,255,0)');
      return g2;
    };

    // Two cuts over the same colours: once radially, to say how far from the
    // edge the light lives, and once by the sweep, to say where around the
    // edge it is lit.
    const pass = (mask, stops, alpha, blur) => {
      if (alpha <= 0.002) return;
      B.setTransform(1, 0, 0, 1, 0, 0);
      B.globalCompositeOperation = 'source-over';
      B.clearRect(0, 0, D, D);
      B.drawImage(beamA, 0, 0);
      B.globalCompositeOperation = 'destination-in';
      B.fillStyle = mask;  B.fillRect(0, 0, D, D);
      B.fillStyle = beamSweep(B.createConicGradient(turn, C, C), stops);
      B.fillRect(0, 0, D, D);
      ctx.save();
      ctx.globalAlpha = Math.min(1, alpha * str) * beamOp;
      if (blur && 'filter' in ctx) ctx.filter = 'blur(' + blur + 'px)';
      ctx.drawImage(beamB, x - C, y - C);
      ctx.restore();
    };

    pass(ringMask(inward, outward, 0.45), BEAM_WIDE, bv('wash', BEAM_INNER), 0);
    const tight = () => ringMask(inward * 0.35, outward * 0.35, 0.5);
    pass(tight(), BEAM_NARROW, bv('rim', BEAM_RIM), 0);
    pass(tight(), BEAM_NARROW, bv('bloom', BEAM_BLOOM),
         Math.max(1.5, R * bv('blur', BEAM_BLUR)));

    // The white lit edge the stylesheet puts under all of it, so the rim
    // reads as catching light and not only as coloured.
    const edge = bv('edge', BEAM_EDGE);
    if (edge > 0.002) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, edge * str) * beamOp;
      ctx.strokeStyle = beamSweep(ctx.createConicGradient(turn, x, y), BEAM_NARROW);
      ctx.lineWidth = Math.max(0.8, R * 0.012);
      ctx.beginPath();
      ctx.arc(x, y, R - ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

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

  const isRing = () => window.ASCIIShape && window.ASCIIShape.ring
    && window.ASCIIControls && window.ASCIIControls.shape
    && window.ASCIIControls.shape() === "circle";

  // Everything the open bubbles do to the dots around them, worked out once
  // a frame for the whole ring. It used to live inside dot(), which cannot
  // be right: dot() is called per dot per frame and holds nothing between
  // calls, and the lag is the whole character of this.
  //
  // Each dot gets a target from the geometry, then moves a fraction of the
  // way there. Chasing rather than snapping is what makes the ring feel
  // like a thing being pushed around instead of a diagram being redrawn.
  function dock(dt) {
    const n = ringNow.length, SW = swell();
    if (dockR.length !== n) {
      dockR = new Array(n).fill(1);
      dockX = new Array(n).fill(0);
      dockY = new Array(n).fill(0);
    }
    // Nothing docks while the field is arriving, or for a glimpse. The
    // dock chases its targets rather than being assigned them, so when a
    // glimpse hands over it finds its way in on its own. The dock grows a
    // bubble's neighbours by DOCK_MAG and steps them outward whatever
    // size the bubble is, so one open dot used to leave the twelve around
    // it swelled by up to an eighth and slid apart -- that is the field
    // reacting to a pointer, and neither arriving nor glimpsing is the
    // field reacting to anything.
    if (entP() < 1 || teaseMix > 0) {
      for (let i = 0; i < n; i++) { dockR[i] = 1; dockX[i] = 0; dockY[i] = 0; }
      return false;
    }
    let busy = false;
    for (let i = 0; i < n; i++) {
      const r0 = ringNow[i].r;
      let tx = ringNow[i].x, ty = ringNow[i].y, tr = 1;
      for (let j = 0; j < n; j++) {
        const open = shown[j];
        if (open <= 0 || j === i) continue;
        // The larger of now and soon: openEase overshoots, so near the top
        // of the swing "soon" is actually smaller and would under-reach.
        const Rb = Math.max(bubbleR(ringNow[j].r, open, SW),
                            bubbleR(ringNow[j].r, Math.min(1, open + DOCK_LEAD), SW));
        const ax = tx - ringNow[j].x, ay = ty - ringNow[j].y;
        const d = Math.max(1e-4, Math.hypot(ax, ay));

        // Grow, and step out by a flat amount — not a scaled one. Scaling
        // the distance moves the outer dots furthest and tears the cluster
        // open; the capture shows the same 21px at 182px out and at 278.
        const sig = DOCK_SIGMA * r0;
        const mag = 1 + DOCK_MAG * Math.exp(-(d * d) / (2 * sig * sig)) * open;
        let r = r0 * tr * mag;
        const gap  = DOCK_GAP * r0;
        const have = d + DOCK_STEP * r0 * open;

        // Then the crush. `need` is how far out the dot would have to be
        // to clear the glass whole; whatever it is short by, it pays for
        // in size. A dot only just inside loses a little and parks on the
        // rim, one near the middle loses everything.
        const short = (Rb + gap + r) - have;
        if (short > 0) r *= Math.max(0, 1 - short / (DOCK_CRUSH * r0));
        const nd = Math.max(have, Rb + gap + r);

        tr = r / r0;
        tx = ringNow[j].x + ax / d * nd;
        ty = ringNow[j].y + ay / d * nd;
      }
      // One rate for all three, picked by which way the size is going, so
      // a dot never shrinks at one speed while sliding at another.
      const f = Math.min(1, dt * (tr < dockR[i] ? DOCK_DUCK : DOCK_RATE));
      dockR[i] += (tr - dockR[i]) * f;
      dockX[i] += (tx - ringNow[i].x - dockX[i]) * f;
      dockY[i] += (ty - ringNow[i].y - dockY[i]) * f;
      if (Math.abs(dockR[i] - 1) > 0.002 ||
          Math.abs(dockX[i]) > 0.05 || Math.abs(dockY[i]) > 0.05) busy = true;
    }
    return busy;
  }

  // Where each dot sits on the sphere. The sunflower spiral, lifted whole:
  // equal-area latitudes, the golden angle round, and a seeded wobble so it
  // is not a perfect lattice. Seeded because a field that reshuffles every
  // refresh is not a design.
  // Rebuilt when the ring changes size, and when the set of pictures does —
  // flipping the covers between work and test can change how many there
  // are, and with it which dots go up. Called from both the frame's opening
  // pass and its positional one, because the first reads orbOf to decide
  // what opens and the second builds it.
  function ensureOrbs() {
    const n = ringNow.length;
    if (!n) return;
    // The size spread is baked into the sphere when it is built, so a
    // change to it has to rebuild — otherwise the dial would do nothing
    // until the ring happened to change size.
    const vary = gv('orbVary', GLOBE_VARY);
    if (orbOf.length !== n || orbN !== n || orbVaryAt !== vary)
      buildOrbs(n, vary);
  }

  function buildOrbs(n, vary) {
    const C = n;
    orbN = C;
    orbVaryAt = vary;

    // EVERY dot takes a place on the sphere, not one per picture. This
    // used to lift only as many as there were projects and shrink the
    // rest away where they stood, which was right when the hexagon was
    // nineteen dots and the sphere would otherwise have been a crowd --
    // but the ring is seven now, and four orbs with three dots quietly
    // deleting themselves is a thinner figure than the one you started
    // from, not a richer one.
    //
    // The orb page does the same thing: several orbs per project, the
    // cover repeating round the set. A dot already carries the right
    // picture through its own index, so the mapping is the identity.
    orbOf = new Array(n);
    for (let k = 0; k < n; k++) orbOf[k] = k;

    let seed = 20261201;
    const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
                        return ((seed >>> 0) % 100000) / 100000; };
    const GOLD = Math.PI * (3 - Math.sqrt(5));
    orbU = [];
    for (let k = 0; k < C; k++) {
      const uy  = 1 - (k + 0.5) / C * 2;
      const rad = Math.sqrt(Math.max(0, 1 - uy * uy));
      const a   = k * GOLD + rnd() * 0.25;
      // Biased toward the small end, but only gently — squared, the mean
      // drops to a quarter of the range and the sphere fills with gravel.
      let f = (1 - vary) + 2 * vary * Math.pow(rnd(), 0.8);
      // In solo the spread is pulled down toward its own small end, so the
      // closed orbs run 0.5 to 0.9 of the share instead of 0.5 to 1.5.
      //
      // The variety is what makes the sphere read as a sphere, and this
      // keeps it -- the orbs are still unequal, just not by so much that
      // the big ones look opened. That is the whole point here: one orb at
      // a time is being offered, and a near orb at 1.5 was close enough to
      // the open one's size to read as a second offer.
      //
      // It costs the open bubble nothing. Its radius lands on
      // d.r * SW * HOVER, which has no f in it -- an open bubble is one
      // size whichever orb it was, as the comment there explains. So this
      // lowers the floor the open one stands out against and leaves the
      // open one where it was.
      // On a phone they are all one size. The spread is what makes the
      // sphere read as a sphere when a bubble is going to swell out of it,
      // and this piece no longer does that -- the open one stays exactly
      // the size it was, so a spread would only read as some dots being
      // nearer than others with nothing to pay it off. Flat, and the one
      // that is open is marked by the beam rather than by its size.
      if (solo()) f = 1;
      orbU.push({ ux: Math.cos(a) * rad, uy: uy, uz: Math.sin(a) * rad, f: f });
    }
    if (solo()) { evenTurns(); spaceOut(); }
  }

  // Solo only: give the seven dots that carry pictures an even share of the
  // turn. Everything else about them is left alone -- latitude, size, and
  // the order they come round in -- so the sphere still looks like the
  // scatter it is; only the angle between one project and the next changes.
  //
  // The spiral spaces NINETEEN dots evenly, and the seven that hold
  // pictures are a subset of it, which is not the same thing at all: their
  // gaps measured 20 degrees at the tightest and 105 at the widest, and on
  // the clock that was one project getting 1.9 seconds at the front and
  // another 5.5. For a field you explore that is nothing -- you point at
  // what you want. For a carousel it is the whole of the experience, and an
  // even four seconds each is what makes it feel like a rotation rather
  // than a stutter.
  //
  // Their cyclic ORDER is preserved: each keeps its rank among the seven,
  // so the sequence is the one the sphere already had, evenly paced.
  // Projects the phone leaves out. Compositions has no mark and no link,
  // and on the phone a bubble IS its mark on a plain ground -- so it came
  // round as a blank disc that led nowhere, which reads as a hole in the
  // set rather than as restraint. It stays in the field as a dot, its
  // cover still supplying a texture; it just never takes the front.
  const SOLO_SKIP = [6];

  // How much bigger the open one gets on a phone, as a share of its own
  // size. 0.38 is the first 20% with a further 15% on top of it, which is
  // what "bigger by 15%" asks for when it is already a fifth up: 1.2 x
  // 1.15. Still a lean forward rather than the desktop's swell, where an
  // open bubble is several times its dot.
  const SOLO_SWELL = 0.38;

  // ...and what the OTHER eighteen come down to, so that the one on show
  // is prominent without growing any further. Prominence is a ratio, and
  // there are two ways to move it: push the subject up or bring the field
  // down. The subject is already as big as it should be against a 375px
  // screen -- any more and it stops being one of the field -- so the move
  // is downward. 1.38 against 0.75 reads as a sphere a little under twice
  // its neighbours.
  const SOLO_SMALL = 0.75;

  // What the open sphere keeps of its waves. Enough that the ball is still
  // there behind the mark and still turning, not so much that it competes
  // with it. The eighteen closed ones are untouched -- this is the one
  // being read, and only while it is being read.
  const SOLO_WAVE  = 0.25;
  // The mark's share of the disc on a phone, against the logoSize the
  // desktop uses. A twentieth off. Kept as a factor here rather than by
  // moving LOGO_SIZE, because that number is also what logo-mode bubbles
  // are built from on the desktop and there is no reason for the phone's
  // taste to reach over there.
  const SOLO_MARK_K = 0.8123;   // three steps: 0.95 x 0.95 x 0.90

  // Two marks, adjusted one at a time, because the eye caught them.
  //
  //   k        scales this mark alone, on top of SOLO_MARK_K
  //   balance  places it on its ink's weight rather than on the middle
  //            of its box, which is a measured correction, not a taste
  //   dy       a nudge after all that, as a fraction of the mark's own
  //            height, positive down -- taste, and only taste
  //
  // Orchestra Bio is an arch and carries its weight 5.1% of the box
  // below the box's own middle, so placed on the box it hung low. It is
  // balanced, and that is the whole of it: no nudge on top.
  //
  // Reducto is the opposite case. It needs no correction -- traced
  // against its own disc, mark centre and disc centre agreed to 0.01px,
  // the clip circle and the ground fill with them -- so what it carries
  // is a judgement: two 5% steps down in size, and a nudge of 4% of its
  // height downward because that is where it looks right. Written as
  // taste so it reads as taste, and so the next person does not go
  // hunting for the measurement that justifies it.
  //
  // Colosseum, David AI, Voiceflow and Receiptor are not in here on
  // purpose. Colosseum and David AI measure 7.4% and 11.7% high in their
  // boxes, so balancing them would drop them noticeably, and nothing is
  // wrong with where they sit.
  const SOLO_MARK_FIX = {
    1: { k: 0.9025, dy: 0.04 },   // Reducto
    4: { balance: true }          // Orchestra Bio
  };
  // The ramp both the fade and the mark ride, so they are one move. Edges,
  // not a lerp: smooth() is a smoothstep, so the mark is fully there by
  // the time open reaches 0.75 and the waves are fully down with it.
  const SOLO_MARK0 = 0.15, SOLO_MARK1 = 0.75;

  // Does this slot hold a project the view will actually open? The phone
  // asks a narrower question than the desktop does, and everything that
  // paces the carousel -- which orbs get evened, which stay pinned, which
  // may be chosen -- has to ask the SAME one. Ask it in only some of them
  // and the sphere spaces six while the chooser still reaches for seven,
  // which is a gap in the rotation where nothing opens.
  function holding(d) {
    return !!(d && d.holds && !(solo() && SOLO_SKIP.indexOf(d.pic) >= 0));
  }

  function evenTurns() {
    if (!ringNow) return;
    const hs = [];
    for (let k = 0; k < orbU.length && k < ringNow.length; k++) {
      if (holding(ringNow[k])) hs.push(k);
    }
    if (hs.length < 2) return;
    const az = {};
    hs.forEach((k) => { az[k] = Math.atan2(orbU[k].uz, orbU[k].ux); });
    const order = hs.slice().sort((p1, p2) => az[p1] - az[p2]);
    const step = 2 * Math.PI / order.length;
    order.forEach((k, rank) => {
      const o = orbU[k];
      const rad = Math.hypot(o.ux, o.uz);
      const a2 = rank * step;
      o.ux = Math.cos(a2) * rad;
      o.uz = Math.sin(a2) * rad;
    });
  }

  // Evening the seven leaves the other twelve where the spiral put them,
  // and the spiral is jittered on purpose (the rnd() on its azimuth), so
  // between a holder moved onto an exact seventh and a neighbour left on
  // a jittered one you get pairs that sit too close and gaps beside them.
  // That reads as clumping rather than as a scatter.
  //
  // So the twelve settle: each is pushed off whichever orbs are nearest
  // it, a few times, and put back on the sphere. Nothing is pushed TOWARD
  // anything, so it never arrives anywhere regular -- it only stops being
  // crowded. Eight passes at this strength move a dot a few degrees, which
  // is the difference between a clump and a scatter and nothing like the
  // difference between a scatter and a lattice.
  //
  // The seven are pinned. Their azimuths are what give each project its
  // equal four seconds at the front, and a settle that moved them would
  // buy slightly better spacing with a carousel that limps.
  function spaceOut() {
    if (!ringNow) return;
    const n = orbU.length;
    const pin = [];
    for (let k = 0; k < n; k++) pin[k] = holding(ringNow[k]);
    //
    // Two settlings, and only the phone's is new.
    //
    // The desktop keeps the short-range push: a pair closer than REACH
    // moves apart, linearly in how far inside it they are. An inverse
    // square there makes the near pairs fly apart and leaves the rest
    // sitting still, which is a rearrangement, not a settle.
    //
    // That push is blind to a hole, though. The orbs around a gap are,
    // by definition, not close to anything, so nothing moves them into
    // it. On a desktop the field is wide and it hardly shows; on a phone
    // it is a third of the screen and it shows as a tear -- measured at
    // a 375 viewport, the largest empty circle ran to a radius of 57
    // against a field radius of 132, and swung between 34 and 57 as the
    // globe turned, which is what made it look like a fault rather than
    // a texture.
    //
    // So the phone relaxes against the whole field: every pair pushes,
    // and an orb with space on one side is carried into it by everything
    // on the other. The near pairs are what that gets wrong, so the core
    // is softened -- SOFT bounds the force as the distance goes to zero,
    // leaving the far field to do the work.
    //
    // Chord distance throughout, not arc: both are monotonic in the
    // angle and this one needs no trigonometry inside the loop.
    //
    const wide = solo();
    const REACH = 0.95;   // desktop: the range of the push
    const SOFT  = 0.40;   // phone: how hard the core is allowed to get
    const PASSES = wide ? 44 : 8;
    const PUSH0  = wide ? 0.038 : 0.06;
    for (let s = 0; s < PASSES; s++) {
      // The phone's passes anneal, and stop deliberately short. Nineteen
      // points under a repulsion run to convergence are a solved
      // polyhedron, and this is meant to look scattered rather than
      // solved: the early passes close the holes, the late ones barely
      // move, and it is left before it crystallises.
      const push = wide ? PUSH0 * (1 - 0.65 * s / (PASSES - 1)) : PUSH0;
      const mx = new Float64Array(n);
      const my = new Float64Array(n);
      const mz = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        if (pin[i]) continue;
        const a = orbU[i];
        for (let j = 0; j < n; j++) {
          if (j === i) continue;
          const b = orbU[j];
          const vx = a.ux - b.ux, vy = a.uy - b.uy, vz = a.uz - b.uz;
          const d2 = vx * vx + vy * vy + vz * vz;
          const d = Math.sqrt(d2);
          if (d < 1e-6) continue;
          let w;
          if (wide) {
            w = 1 / (d2 + SOFT * SOFT);
          } else {
            if (d >= REACH) continue;
            w = (REACH - d) / REACH;
          }
          mx[i] += vx / d * w; my[i] += vy / d * w; mz[i] += vz / d * w;
        }
      }
      for (let i = 0; i < n; i++) {
        if (pin[i]) continue;
        const o = orbU[i];
        const x = o.ux + mx[i] * push;
        const y = o.uy + my[i] * push;
        const z = o.uz + mz[i] * push;
        // Back onto the sphere. Everything downstream reads these as a
        // unit vector -- the depth fade, the limb, the facing test.
        const L = Math.sqrt(x * x + y * y + z * z) || 1;
        o.ux = x / L; o.uy = y / L; o.uz = z / L;
      }
    }
  }

  // Everything positional, once a frame: where each dot is, how big, how
  // strongly drawn, and how deep. At globeT 0 this is exactly the ring and
  // the dock, so the hexagon is just the sphere's zero.
  function places(ctx, dt) {
    const n = ringNow.length;
    ensureOrbs();
    if (place.length !== n) place = new Array(n);

    const scroll = (window.scrollY || document.documentElement.scrollTop || 0)
                 + wheelPx;
    // Two handles on the same morph. "See all" asks for the whole thing at
    // once; the scroll asks for however much of it you have scrolled. The
    // larger wins, so the toggle still works mid-scroll and neither can
    // undo the other.
    //
    // Both are ends, not amounts: each is 0 or 1 and the easing below is
    // the only thing that ever puts globeT between them. Nothing the
    // viewer does holds it there -- let go mid-morph and it keeps going to
    // whichever arrangement was asked for.
    const want = Math.max(seeAll ? 1 : 0, morphTo);
    // Travelled at a flat rate and shaped by the smoothstep below, so it
    // leaves and arrives at a standstill and lands exactly, on a frame you
    // could name. Turning round part way is simply a shorter trip back.
    const step = dt / gv('morphSecs', MORPH_SECS);
    if (globeT < want)      globeT = Math.min(want, globeT + step);
    else if (globeT > want) globeT = Math.max(want, globeT - step);
    if (globeT !== want) moving = true;
    const t = globeT * globeT * (3 - 2 * globeT);

    const W = ctx.canvas.clientWidth || ctx.canvas.width;
    const H = ctx.canvas.clientHeight || ctx.canvas.height;
    // The globe takes the phone boost too, and for the same reason the
    // hexagon does: both are drawn against the stage, the stage scales with
    // the viewport, and on a phone that left the sphere at about a third of
    // the size of the hexagon it rises out of. The two are one field in two
    // arrangements and they should agree about how big a dot is.
    //
    // Clamped, because the boost is a wish and the screen is not. An orb at
    // the near pole is drawn orbShare * (1 + DEPTH) of Rs beyond the centre,
    // which at the tuned 0.2 and 0.8 is 0.36 of Rs: at GLOBE_MAX 0.36 the
    // sphere would reach 160 of the 163 it has on a 375px phone, and an orb
    // that OPENS at the rim grows again on top of that -- its open radius
    // comes off the dot, not off Rs, so the extent sum does not see it.
    // 0.33 keeps a dozen pixels in hand for that and still lands the orbs
    // within a pixel or two of the hexagon's dots, which is the whole point
    // of the boost. The hexagon's own room clamp in shape.js does the same
    // job the same way.
    const GLOBE_MAX = 0.33;   // of the short side, orbs and depth included
    // And a little more of it on a phone. The clamp above is what the globe
    // actually runs into there -- the phone boost asks for 0.425 of the
    // short side and gets 0.33 -- so raising the wish alone would change
    // nothing, and this has to lift the ceiling with it or it is not a
    // change at all.
    //
    // Twelve per cent of 0.33 is 0.37, and it fits, but it spends the whole
    // of the room the 0.33 was keeping. Measured on a 375px phone by turning
    // the sphere a full revolution and opening the outermost orb at each
    // step: the closest the field ever came to the canvas edge was 6 css px
    // before and 1 after, and neither setting ever actually cut an orb.
    // Everything here is a share of the stage, so that margin is the same
    // fraction on any phone and a narrower screen does not make it worse --
    // but there is nothing left for a change that makes an open orb bigger,
    // and bubbleSize is the dial that would do it.
    //
    // 1.1592: a tenth off the 1.288 above. The reasoning that set 1.288
    // still holds -- it was measured against an open orb out at the limb,
    // and it fit -- so this is not a correction of it but a smaller sphere
    // asked for on purpose, which gives back the margin that paragraph
    // said there was none of.
    const GLOBE_PHONE = 1.1592;
    // What a phone's orbs may grow to when one is opened, as a share of
    // the hoverSize dial. The dial is one number for every screen and it
    // wants to be: an open bubble is a photograph you are looking at, and
    // it is the same photograph on a laptop and on a phone. But a phone
    // has 375px to put it in and a desktop has 680, and the globe above
    // now claims almost all of the phone's. Measured by opening eight
    // orbs at each of six rotations: at the dial's own 1.05 the bubble
    // ran off the canvas on 42% of them, with up to 110 css px of its
    // edge flattened against the border. Trimmed to this it never does.
    // Desktop is untouched -- it opened thirty-two without once reaching
    // the edge -- so this multiplies nothing there.
    const GLOBE_PHONE_OPEN = 0.38;
    // Except in solo, where that trim is measuring the wrong risk. It was
    // set against a phone where ANY of nineteen bubbles might be the one
    // the thumb opened, including the ones out at the limb with half their
    // width past the edge. Solo only ever opens the orb nearest the front,
    // and the front of a sphere is its middle -- X is smallest exactly
    // where Z is largest -- so the bubble is always near the centre line
    // and has the width to spare. It is also the only thing on the screen
    // worth looking at, and 0.38 of a phone globe is a thumbnail.
    //
    // 0.984: a fifth more than the 0.82 this ran at. The room is there --
    // what follows below measures it rather than trusts it -- and the
    // bubble is the subject of the whole screen here, not an element on it.
    const SOLO_OPEN = 0.984;
    const gBoost = (function () {
      try {
        const S = window.ASCIIShape;
        return S && S.phoneBoost ? S.phoneBoost() : 1;
      } catch (e) { return 1; }
    })();
    // The boost is 1 on anything wider than a phone, so this leaves the
    // desktop globe exactly where it was rather than scaling everything
    // and clamping the difference back off.
    const phone = gBoost > 1 ? GLOBE_PHONE : 1;
    const Rs = Math.min(
      Math.min(W, H) * GLOBE_MAX * phone,
      Math.min(W, H) * gv('globeSize', GLOBE_R) * gBoost * phone
        * Math.min(1, Math.sqrt(n / GLOBE_N0)));
    // Only ever a hold on the globe: in the hexagon there is no turn to
    // take, and leaving it held there would freeze the sphere's first
    // moment the next time one is asked for.
    const hold = hoverOn && globeT > 0.002 ? 1 - gv('hoverPause', GLOBE_PAUSE) : 1;
    const dsp  = dt / SPIN_SETTLE;
    if (spinRate < hold)      spinRate = Math.min(hold, spinRate + dsp);
    else if (spinRate > hold) spinRate = Math.max(hold, spinRate - dsp);
    if (globeT > 0)
      // Solo takes SOLO_SPIN outright rather than as a default under gv().
      // gv() returns the dial's value whenever the key exists, and the orb
      // dial ships spinSecs: 50 -- so passing SOLO_SPIN as the fallback
      // set it to a number nothing would ever read, and the carousel ran
      // at the sphere's contemplative fifty seconds. Measured: in thirty
      // seconds two of the seven projects had not finished turning to
      // face the front even once. This is a fixed presentation, so the
      // dial is not its business.
      globeSpin += (2 * Math.PI / (solo() ? SOLO_SPIN : gv('spinSecs', GLOBE_T)))
                 * dt * spinRate;
    const A  = globeSpin + scroll * gv('scrollSpin', SPIN_PER_PX)
             + gv('enterTurn', ENTER_TURN) * (1 - t);
    const ca = Math.cos(A), sa = Math.sin(A);
    const SW = swell();
    // Read once for the whole pass rather than per dot: these are the same
    // for every orb on the sphere and the loop below runs through all of
    // them every frame.
    const orbShare = gv('orbSize',  GLOBE_ORB);
    const DEPTH    = gv('depth',    GLOBE_DEPTH);
    const LIMB     = gv('limb',     GLOBE_LIMB);
    const BACK     = gv('backFade', GLOBE_BACK);
    const HOVER    = gv('hoverSize', GLOBE_HOVER)
                   * (phone > 1 ? (solo() ? SOLO_OPEN : GLOBE_PHONE_OPEN) : 1);
    const LIFT     = gv('hoverLift', GLOBE_LIFT);

    for (let k = 0; k < n; k++) {
      const d = ringNow[k];
      if (t <= 0) {
        place[k] = { x: d.x, y: d.y, r: bubbleR(d.r, shown[k], SW),
                     dot: d.r, a: 1, z: 0 };
        continue;
      }
      // A dot with no place on the sphere shrinks away where it stands, so
      // the hexagon dissolves as the five rise out of it rather than being
      // left standing with five holes in it.
      if (orbOf[k] < 0) {
        // Its bubble shrinks with it rather than being cut to nothing: one
        // of these can still be open when the toggle is hit, and a radius
        // snapped to zero is both a visible blink and a degenerate circle
        // for the glass stack to build its gradients on.
        place[k] = { x: d.x, y: d.y,
                     r: bubbleR(d.r, shown[k], SW) * (1 - t),
                     dot: d.r * (1 - t), a: 1, z: -2, fz: -2 };
        continue;
      }
      const o = orbU[orbOf[k]];
      const X =  o.ux * ca + o.uz * sa;
      const Z = -o.ux * sa + o.uz * ca;
      // Z says how near the glass an orb is; fz says how squarely it is
      // FACING, with its latitude divided out. The two are the same thing
      // on the equator and nothing like it near the poles, where the whole
      // circle an orb travels is small: such an orb is never the nearest
      // thing to the glass, however far round it has come, because an
      // equatorial one is always nearer. Solo picks on fz for exactly that
      // reason -- see the loop that reads it. Nothing else uses it.
      const rad = Math.hypot(o.ux, o.uz);
      const gx = W / 2 + X * Rs;
      const gy = H / 2 + o.uy * Rs;
      const depth = 1 - DEPTH + DEPTH * (Z + 1) / 2;
      // The orb page's size, which is the whole of why its sphere reads as
      // one: a share of the globe's radius, spread wide either side of it,
      // and then scaled by depth. This used to be carried only by the OPEN
      // radius, so a closed dot went up at the size it had on the hexagon
      // -- nineteen identical discs, every one the same, which is a crowd
      // and not a sphere. The variety is the thing. Both radii come off
      // the same number now, so a dot does not change size at the moment
      // it opens.
      const ob = Rs * orbShare * o.f * depth;
      // An open bubble is ONE size, and it is the size it is on the
      // hexagon. The orbs are deliberately unequal -- that spread is what
      // makes the sphere read as a sphere -- but a bubble is something to
      // look at a photograph in, and if it inherited the spread then the
      // same project would come up half the size on the small orbs and
      // half again as big on the near ones. So the orb's own radius is
      // where the open BEGINS and the hexagon's open size is where it
      // ends: continuous at the closed end, identical at the open one, no
      // matter which orb it was or where on the sphere it had got to.
      // ...which the globe may overrule, since a bubble that is open is
      // the one being looked at and no longer really part of the sphere.
      const op2 = openEase(shown[k]);
      // ...and on a phone it does not grow at all. ob already carries the
      // depth, so the open one still breathes with the perspective as it
      // comes round, which is the sphere's doing and not the opening's.
      // SOLO_OPEN and the HOVER factor below it stop applying here; they
      // are still what the desktop and the wide-phone field use.
      // ...and on a phone it swells by a fifth and no more. ob already
      // carries the depth, so the open one still breathes with the
      // perspective as it comes round, and the fifth rides on op2 so it
      // arrives with the opening rather than snapping on. SOLO_OPEN and
      // the HOVER factor below it stop applying here; they are still what
      // the desktop and the wide-phone field use.
      // Closed orbs sit at SOLO_SMALL and the open one rises to the full
      // swell, on op2, so an orb coming round grows into the front and
      // the one leaving settles back without either of them stepping.
      const gr = solo()
        ? ob * (SOLO_SMALL + (1 + SOLO_SWELL - SOLO_SMALL) * op2)
        : ob + (d.r * SW * HOVER - ob) * op2;
      const kk = Z <= -LIMB ? 0
               : Z >=  LIMB ? 1
               : (Z + LIMB) / (2 * LIMB);
      let face = BACK + (1 - BACK) * kk * kk * (3 - 2 * kk);
      // Opening can bring it back out of that fade. The lift rides the
      // same curve as the opening, so the brightening IS the opening
      // rather than a second thing happening alongside it.
      if (LIFT > 0) face += (1 - face) * LIFT * op2;
      const r0 = bubbleR(d.r, shown[k], SW);
      place[k] = {
        x: d.x + (gx - d.x) * t,
        y: d.y + (gy - d.y) * t,
        r: r0 + (gr - r0) * t,
        dot: d.r + (ob - d.r) * t,
        a: 1 + (face - 1) * t,
        z: Z,
        fz: rad > 1e-4 ? Z / rad : -2
      };
    }
  }

  function begin(ctx, state) {
    const dt = Math.min(0.05, state.dt || 1 / 60);
    const cols = state.cols, rows = state.rows;
    ensure(cols, rows);
    focusOn = state.near || 0;
    if (state.inside) { hx = state.hx; hy = state.hy; }


    // The circle is six project dots on a ring, and they do not get shoved
    // about — hovering one opens it. Hit-tested against where the ring says
    // they are, not against the grid's lattice: these are not on the lattice,
    // and testing against it would open the wrong one.
    if (isRing()) {
      ringNow = window.ASCIIShape.ring();
      if (shown.length !== ringNow.length) shown = ringNow.map(() => 0);
      // Each dot starts somewhere else in the wave, or nineteen of them
      // crest together and the ring pulses as one thing.
      if (phase.length !== ringNow.length) {
        phase = ringNow.map((_, k) => ih(k + 1, 7) * 12);
      }
      // How late each dot joins a "see all", by how far out it sits. Built
      // from the ring's own geometry rather than its index, so the bloom
      // follows the hexagon instead of the order the rows were listed in.
      if (seeDelay.length !== ringNow.length) {
        let far = 1e-4;
        const cx = ringNow.reduce((a, d) => a + d.x, 0) / ringNow.length;
        const cy = ringNow.reduce((a, d) => a + d.y, 0) / ringNow.length;
        const ds = ringNow.map((d) => Math.hypot(d.x - cx, d.y - cy));
        for (const d of ds) if (d > far) far = d;
        seeDelay = ds.map((d) => SEEALL_STAGGER * (d / far));
      }
      // Hit-tested where the dot IS, not where the hexagon says it would
      // be. place is last frame's -- places() runs further down -- and a
      // frame's lag at these speeds is nothing, where testing the flat
      // ring through the morph is everything: the dots are halfway to a
      // sphere and the targets are still sitting in a hexagon, so the
      // pointer opens a bubble it is nowhere near and two of them fight
      // over the same patch of screen.
      //
      // What counts as a target is not the same in the two arrangements.
      //
      // The hexagon is a composition: a middle seven that carry the work
      // and a surround that is there to give them a field to sit in. The
      // surround is not hoverable because it is not ABOUT anything --
      // opening one would promise a project and deliver a repeat.
      //
      // The sphere is not a composition, it is a crowd. Nineteen orbs,
      // every one the same kind of thing, turning; there is no middle and
      // no surround, so a dead orb is just a hole you find by pointing at
      // it. So on the globe they all carry a project, repeating round the
      // set -- four projects over nineteen orbs was always going to
      // repeat, and a repeat is a smaller problem than a gap.
      //
      // Front only, though. The far side is readable but it is BEHIND the
      // sphere, and letting the pointer reach through to it would mean
      // two orbs under the same pixel with nothing to say which you
      // meant.
      //
      // The reach travels with the dot. On the hexagon it is the old
      // two-and-a-bit radii, because a ring dot is small and the gaps
      // between them are wide; on the sphere it is the orb's own radius,
      // because they are large and touching and anything more would be
      // several at once.
      //
      // And only once the field has ARRIVED. Mid-morph every dot is in
      // transit, so a pointer that never moves is swept over one after
      // another and opens each as it passes: a pile of bubbles nobody
      // asked for, stacked over a field that is not yet where it is
      // going. There is nothing to point at during a transition -- you
      // are pointing at a patch of screen things happen to be crossing.
      const flight = globeT !== 0 && globeT !== 1;
      // The same thing again, about the spin rather than the morph.
      //
      // A hover is the pointer arriving at a thing. Scrolling the globe
      // makes the things arrive at the POINTER instead, and with a hand
      // resting still on a trackpad every orb that crossed under it opened
      // and shut as it went by -- measured on the live page at forty-four
      // times the closed area, once per orb. That is the jumping you get
      // when you spin the globe and do not move your hand, and it is not
      // a hover by any reading: nobody pointed at anything.
      //
      // It is not a lockout. The pointer only loses while IT is the thing
      // standing still, so moving it a pixel puts pointAt past scrollAt
      // and hover is back the same frame; and a quarter second after the
      // last wheel event the field has settled, so whatever is under the
      // pointer may open on its own. The fling on a phone keeps calling
      // scrolled() while it glides, which is right -- the orbs are still
      // sliding past under the thumb.
      if (state.inside && (state.hx !== lastHx || state.hy !== lastHy)) {
        lastHx = state.hx; lastHy = state.hy; pointAt = performance.now();
      }
      // Wheel events since the last frame, however long that frame was,
      // or the quarter second of quiet after the last one.
      const turning = scrollSeq !== lastScrollSeq;
      lastScrollSeq = scrollSeq;
      const swept = scrollAt > pointAt
                 && (turning || performance.now() - scrollAt < SCROLL_MUTE);
      let over = -1;
      // Solo chooses for you, and it chooses by depth: the orb with the
      // largest Z is the one nearest the glass, and that is the one open.
      // Because Z changes continuously as the sphere turns, the choice
      // changes exactly when one orb overtakes another at the front, and
      // the handoff below -- a close at SHOW_SWAP against an open at
      // SHOW_IN -- is the same one the pointer gets moving between dots.
      // Nothing here is a timer: the globe's rotation IS the clock, so
      // slowing the spin slows the carousel and they cannot drift apart.
      if (solo()) {
        if (globeT > 0.5) {
          let front = -2;
          for (let k = 0; k < ringNow.length; k++) {
            const p = place[k];
            if (!p || orbOf[k] < 0 || !holding(ringNow[k])) continue;
            // fz, not z. Picking the orb NEAREST the glass sounds like the
            // same thing and is not: the orbs sit on a sunflower spiral
            // over every latitude, and one near a pole travels a small
            // circle whose furthest point forward is still behind an
            // equatorial orb's. Measured over a full revolution, choosing
            // on z showed five of the seven projects and gave one of them
            // eleven seconds while the others had three. Dividing the
            // latitude out asks which orb has turned to face you, which
            // every orb does, once a revolution, in azimuth order.
            if (p.fz > front) { front = p.fz; over = k; }
          }
        }
      } else if (state.inside && !flight && !swept) {
        const gt = globeT > 0.002 ? globeT * globeT * (3 - globeT * 2) : 0;
        // Exact, not a threshold: hover only runs when the field has
        // arrived, and arriving lands globeT on 0 or 1 and nothing else.
        const onGlobe = globeT === 1;
        let best = Infinity;
        for (let k = 0; k < ringNow.length; k++) {
          const p = place[k];
          if (onGlobe) { if (!p || p.z <= 0) continue; }
          else if (!ringNow[k].holds) continue;
          const px = p ? p.x : ringNow[k].x;
          const py = p ? p.y : ringNow[k].y;
          const flat = ringNow[k].r * 2.1;
          const hit = p ? flat + (p.dot - flat) * gt : flat;
          const d = Math.hypot(state.hx - px, state.hy - py);
          if (d < hit && d < best) { best = d; over = k; }
        }
      }
      // The field flicks through the work on its own until somebody asks
      // it not to. The pointer wins the instant it is over a dot -- and
      // for good, not just for that frame: a glimpse is the field showing
      // itself while nobody is looking, and somebody is now.
      // The pointer still ends the run the instant it is over a dot -- a
      // run is the field showing itself while nobody is looking, and
      // somebody is now. What it no longer does is open anything: teaseAt
      // and the choosing behind it (teaseList, the reach and spacing it
      // scores on, TEASE_LIT) are left in place but unused, because which
      // bubbles to glimpse is a hard question that was answered carefully
      // and would have to be answered again to go back.
      if (teasing() && over >= 0) teaseGo = false;
      // See all opens every bubble at once, and five sets cutting together
      // would be a strobe rather than a reading of any of them.
      // "See all" is not a hover: everything is open, nothing has been
      // singled out, and the globe should go on turning.
      // Not in solo. hoverOn is what hoverPause reads to slow the sphere
      // while somebody is looking at a dot, and in solo something is
      // ALWAYS open -- so left alone it would brake on the first orb and
      // never let go, and the carousel would stop before it started.
      // Nobody is pointing at anything here; the globe is doing the
      // choosing, and it should go on turning while it does.
      hoverOn = !solo() && over >= 0 && !seeAll;
      if (solo()) soloBar(over >= 0 ? ringNow[over].pic : -1);
      flashes(dt, (over >= 0 && !seeAll) ? ringNow[over].pic : -1, teasing());
      // seeMix before anything reads a radius, since swell() feeds them all.
      if (seeAll) { seeMix = 1; seeT += dt; }
      else if (seeMix > 0) {
        seeT = 0;
        let any = false;
        for (let k = 0; k < shown.length; k++) if (shown[k] > 0) { any = true; break; }
        if (!any) seeMix = 0;
      }

      // Before anything reads orbOf to decide what opens.
      ensureOrbs();
      moving = false;
      const waving = gl().dots === 'picture' && gl().wave > 0;
      const wsp = gl().waveSpeed === undefined ? WAVE_SPEED : gl().waveSpeed;
      for (let k = 0; k < shown.length; k++) {
        // See all overrides the pointer: the dots that have a place on the
        // sphere are on their way open, each after its own delay. The rest
        // stay shut and shrink away where they stand — they carry a repeat
        // of a picture that is already up there.
        const want = seeAll
          ? ((orbOf[k] >= 0 && seeT >= (seeDelay[k] || 0)) ? 1 : 0)
          : (k === over ? 1 : 0);
        // A bubble the pointer has left closes quickly; one it has left FOR
        // ANOTHER DOT closes quicker still, so the outgoing one is gone
        // before the incoming one is worth looking at.
        // A bubble that was open when the field started moving is in the
        // way of what comes next, so it goes at the swap rate too: gone
        // before the dot under it has travelled far enough to notice.
        // The run's own ramps, and they outlast the run: a picture still
        // on its way out when the last slot ends keeps the 75ms fade the
        // eleven before it had. Handed back to SHOW_OUT at that moment it
        // took 150ms instead -- twice as long, and exponentially, so it
        // trailed off rather than going -- and the last glimpse of the
        // run sat there for two slots' worth of time while the field
        // waited for it. Eleven even beats and then one long one is a
        // stop at the end, and a stop at the end is the part anybody
        // watching remembers.
        //
        // Only on the way OUT. A dot the pointer has taken opens at the
        // hover's own rate, because by then it is a hover.
        if (teasing() || (teaseMix > 0 && !want)) {
          const fall = teasing() ? TEASE_FALL : TEASE_SNAP;
          shown[k] += want ? dt / TEASE_RISE : -dt / fall;
          shown[k] = shown[k] > 1 ? 1 : shown[k] < 0 ? 0 : shown[k];
        } else {
          const rate = want ? SHOW_IN
                            : (!seeAll && (over >= 0 || flight) ? SHOW_SWAP
                                                                : SHOW_OUT);
          shown[k] += (want - shown[k]) * Math.min(1, dt * rate);
        }
        if (shown[k] < SHOW_GONE) shown[k] = 0;
        if (shown[k] > 0) moving = true;
        if (waving) phase[k] += wsp * dt;
      }
      // A waving ring never settles, so it has to keep asking for frames.
      if (waving) moving = true;
      // Nor does a bloom that has not finished handing out its delays: the
      // outermost dots are still closed and still 0, so nothing else here
      // would notice there is more to come.
      if (seeAll && seeT < SEEALL_STAGGER) moving = true;
      // The dots lag the bubble, so they are still moving after it has
      // gone. Without this the loop stops with the ring half shoved aside.
      // On the globe there is nothing to dock: every dot is a bubble and
      // the ones still closed are in flight, not standing their ground.
      places(ctx, dt);
      if (globeT > 0.002) {
        for (let k = 0; k < dockR.length; k++) { dockR[k] = 1; dockX[k] = 0; dockY[k] = 0; }
        moving = true;        // it turns for as long as it is up
      } else if (dock(dt)) moving = true;
      if (entP() < 1) {
        // A frame long enough to have been a stall -- the browser away
        // doing something else -- moves the arrival on by a nominal frame
        // rather than by what it missed. Credited the whole gap, the field
        // lurches forward the instant the thread comes back, which is worse
        // than the stall was: the stall is a pause, the lurch is a fault.
        entT += (state.dt || 0) > ENTER_STALL ? 1 / 60 : dt;
        moving = true;
        if (entP() >= 1 && !entSaid) {
          entSaid = true;
          window.dispatchEvent(new Event('wake:arrived'));
        }
      } else if (TEASE_ON && teaseGo && teaseT < TEASE_END()) {
        // The glimpses' own clock, started the moment the field settles
        // and stopped for good once they have all been shown. Same stall
        // guard as the arrival, for the same reason: a tab coming back
        // from the background should not spend its whole backlog in one
        // frame and skip four projects.
        teaseT += (state.dt || 0) > ENTER_STALL ? 1 / 60 : dt;
        moving = true;
      }
      // What is left of a flick after the finger has gone.
      flingStep(dt);
      // Held at 1 while they run and eased out afterwards, so the swell
      // and the dock come back to the pointer rather than snapping on.
      //
      // But not while the last glimpse is still closing. A bubble's radius
      // is its openness TIMES the swell, so letting the swell climb back
      // to 3 under a picture that is on its way out makes it grow as it
      // goes -- measured at about 40% bigger halfway through the close,
      // which is the one moment in the whole sequence anybody would call
      // a pop. So: wait for the field to be empty. Unless the pointer is
      // the reason the glimpses stopped, in which case there is a bubble
      // that WANTS to be big and waiting for it to close would mean
      // waiting forever.
      if (teasing()) teaseMix = 1;
      else if (teaseMix > 0) {
        let top = 0;
        for (let k = 0; k < shown.length; k++) if (shown[k] > top) top = shown[k];
        if (hoverOn || seeAll || top <= 0) {
          teaseMix = Math.max(0, teaseMix - dt / TEASE_LET);
        }
        moving = true;
      }
      tipChase(dt);
      if (tipBusy) { moving = true; tipBusy = false; }
      // The contact shadow under each bubble used to go down here, before
      // the grid's path, so the covers would sit on top of it. It was at
      // zero and its dial is gone, and with it the only reason this pass
      // existed.
      ctx.beginPath();
      return;
    }
    ringNow = null;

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

    if (ringNow) {
      const k = i < shown.length ? shown[i] : 0;
      const grow = gl().dots === 'picture';
      // A picture dot that has started to open leaves the shared path
      // altogether and is redrawn in render() as a path of its own. It has
      // to: here it is one mark among nineteen in a single fill, and the
      // morph needs the dot's own strokes as a clip for the photograph
      // coming up inside them. There is nothing to hand over to — the dot
      // IS the bubble from the first frame of the open, at the same size
      // and in the same place, so nothing moves as it changes hands.
      //
      // A plain dot has no picture to resolve into, so it keeps the old
      // behaviour and gets out of the way by shrinking.
      if (grow ? k > 0 : k > 0.985) return;
      if (!grow) r *= 1 - k;
      if (r < 0.15) return;

      // Wherever the dock has got this dot to by now. The crush already
      // guarantees it clears the glass, so there is nothing left to test
      // here — a dot the bubble has swallowed arrives with no radius.
      if (i < dockR.length) { r *= dockR[i]; x += dockX[i]; y += dockY[i]; }
      // Shrunk away rather than faded: the whole ring is one path and one
      // fill, so there is no per-dot alpha here to fade with. Going to
      // nothing on the spot is what a plain dot already does when its own
      // bubble opens, so the two read as the same gesture.
      // On the way to the globe a dot that has not opened yet still has to
      // travel: the stagger means some are closed while the sphere is
      // already forming, and they would otherwise stay behind on the
      // hexagon and snap across when their turn came.
      // How strongly it is drawn, which on the sphere is how far round it
      // has gone. Every dot in this pass is one mark in a single shared
      // path and one fill, so there is no alpha to fade with: the marks
      // themselves are weighted instead, which comes out as the same
      // thing -- a far orb is drawn in hairlines and a near one in solid
      // strokes. This is the orb page's limb fade, by the only means a
      // batched path leaves open.
      let fade = 1;
      if (globeT > 0 && place[i]) {
        x = place[i].x; y = place[i].y; r = place[i].dot;
        fade *= place[i].a;
      }
      // Applied last, over the dock and the globe both, so the arrival
      // carries whatever arrangement the field happens to be in.
      if (r < 0.15) return;
      if (entP() < 1) {
        const W = ctx.canvas.clientWidth || ctx.canvas.width;
        const H = ctx.canvas.clientHeight || ctx.canvas.height;
        const k = entDepth();
        const u = entUp(i, ringNow, W / 2, H / 2);
        // The dolly takes the place and the size together; the waking only
        // ever takes more off the size, never puts any back, which is why
        // nothing here can run into anything else.
        r *= k * (ENTER_SEED + (1 - ENTER_SEED) * u);
        if (r < 0.15) return;
        entPlace(ctx, x, y, k);
        x = entX; y = entY;
        // And the dot's own light. In a batched path there is no alpha per
        // dot -- nineteen dots are one fill -- so what fades is the WIDTH
        // of the strokes the dot is screened into, which is the same lever
        // the globe's limb fade pulls. Under about a seventh they fall
        // below the quarter-pixel floor and the dot is simply not there
        // yet, which is exactly what a dot that has not woken should be.
        // A field of plain discs has no strokes to thin and comes up on
        // the one shared fade below instead.
        fade *= u;
      }

      if (grow && r >= LINE_MIN) {
        // Both numbers: the ring has more dots than there are projects, so
        // the slot and the cover are different things, and which one picks
        // the texture is dotCoverFor's business rather than this one's.
        const g = toneGrid(ringNow[i] ? ringNow[i].pic : i, i);
        // At full strength and full wave: a dot only reaches this line
        // while it is closed, and the opening ones are drawn by morphDot.
        if (g) {
          const amt = gl().wave;
          picStrokes(ctx, x, y, r, g, fade, phase[i] || 0,
                     amt === undefined ? WAVE_AMT : amt, 0);
          return;
        }
      }
      // A plain dot carries no tone to thin, so the far side recedes by
      // getting smaller instead. Not to nothing: it is still part of the
      // sphere's silhouette.
      if (fade < 1) r *= 0.55 + 0.45 * fade;
      if (r < 0.15) return;
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, Math.PI * 2);
      return;
    }

    if (i >= 0 && i < count) { x += dx[i]; y += dy[i]; }

    // The whole field swells while the pointer is in it. Only the dots grow —
    // their places do not — so the circle keeps its size and its outline.
    if (focusOn > 0.002) r *= 1 + (ZOOM - 1) * focusOn;

    if (r < 0.15) return;
    ctx.moveTo(x + r, y);          // lift the pen, or arcs chain together
    ctx.arc(x, y, r, 0, Math.PI * 2);
  }

  // The dot does not hand over to the bubble, it becomes it. Two clips,
  // nested: the circle first, so the silhouette is exact no matter what
  // the columns do at the edge, and then the dot's own strokes, so the
  // photograph can only land where a stroke already is. Nothing is ever
  // averaged against anything — the murk in a crossfade comes from half a
  // white line over half a photograph, and there is no such pixel here.
  // What moves is the mask: hairlines at the start, a solid disc at the
  // end, and the picture appearing through the gaps as they close.
  // The field, laid back over the bubble it opened into. A bubble is a
  // photograph and everything around it is a screen of strokes, and at
  // full size that difference is a seam: the bubble stops looking like one
  // of these dots that grew and starts looking like a window cut into the
  // page. Putting the same screen back over it at low strength closes the
  // seam without taking the picture away.
  //
  // It is the bubble's OWN tone grid, at the bubble's radius and on the
  // bubble's phase, so the strokes run with the picture under them rather
  // than across it -- the pattern is the same drawing, just enlarged.
  //
  // soft-light by default. The strokes are white and carry the picture's
  // own tone, so: screen only ever lightens and washes the darks out flat;
  // overlay squares the contrast that is already there and the bubble goes
  // harsh; multiply throws away everything the glass just did. soft-light
  // leans the tone the way the strokes lean without clipping either end,
  // which is the one that still reads as a picture afterwards.
  function fieldOver(ctx, x, y, R, pic, slot, t, a) {
    const g0 = gl();
    const amt = g0.fieldOver === undefined ? FIELD_OVER : g0.fieldOver;
    const blend = g0.fieldBlend || FIELD_BLEND;
    // Tested before the tone grid is asked for, so switching it off costs
    // nothing per bubble per frame rather than costing a grid lookup and
    // a clip to then draw at zero.
    if (blend === 'off' || !(amt > 0) || !(a > 0) || R < 2) return;
    const g = toneGrid(pic, slot);
    if (!g) return;
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, R, 0, Math.PI * 2);
    ctx.clip();
    ctx.globalCompositeOperation = blend;
    ctx.globalAlpha = amt * a;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    const wv = g0.wave === undefined ? WAVE_AMT : g0.wave;
    picStrokes(ctx, x, y, R, g, 1, t, wv, 0);
    ctx.fill();
    ctx.restore();
  }

  function morphDot(ctx, d, open, SW, t, g, im, op, R, A) {
    // On a phone the bubble does not morph. fill is what merges the
    // strokes into a solid disc and tint is what fades a face in over it,
    // and the phone wants neither: its open bubble is the SAME wave
    // sphere as the nineteen around it, only bigger and wearing a mark.
    // Holding both at zero also takes out, by arithmetic rather than by
    // another gate, the glass rim (drawn at fill), the cover (painted at
    // tint) and the screen texture (laid at tint) -- so there is one
    // place that decides this, not four.
    const fill = solo() ? 0 : smooth(MORPH_FILL0, MORPH_FILL1, open);
    const tint = solo() ? 0 : smooth(MORPH_TINT0, MORPH_TINT1, open);
    // 0 unless this is the phone's open one, 1 when it is fully open.
    const show = solo() ? smooth(SOLO_MARK0, SOLO_MARK1, open) : 0;
    const amt0 = gl().wave;
    // The wave goes out as the strokes merge. Kept on, it would be
    // modulating the widths of columns whose whole job by then is to meet
    // their neighbours, so it would read as the disc failing to close.
    const amt  = (amt0 === undefined ? WAVE_AMT : amt0) * (1 - fill);

    ctx.save();
    if (A < 1) ctx.globalAlpha *= A;    // the far side of the globe
    ctx.beginPath();
    ctx.arc(d.x, d.y, R, 0, Math.PI * 2);
    ctx.clip();

    // A ground of its own, under the phone's open one only. Its waves are
    // down at SOLO_WAVE, which left it see-through: the orbs behind it
    // read straight through the disc and crossed the mark, so the thing
    // on show was the one you could see other things inside. The page's
    // own ground, at the same ramp, gives it an opaque disc to be faint
    // ON. Clipped already, so the rect is a circle; and painted at the
    // ramp rather than flat, or a closed orb would carry a hard disc the
    // instant the carousel reached it.
    if (show > 0) {
      const ag = ctx.globalAlpha, fs = ctx.fillStyle;
      ctx.globalAlpha = ag * show;
      ctx.fillStyle = themeSkin().ground;
      ctx.fillRect(d.x - R, d.y - R, R * 2, R * 2);
      ctx.globalAlpha = ag;
      // Put it back. The strokes below are laid with the same ctx.fill(),
      // and leaving the ground on the brush painted them in the ground's
      // own colour -- not faint, gone, and measurably so: every pixel in
      // the disc came back at the page's luma to the unit.
      ctx.fillStyle = fs;
    }

    ctx.beginPath();
    picStrokes(ctx, d.x, d.y, R, g, 1, t, amt, fill);
    // Filled before it is clipped with — the same path doing both jobs.
    // The white is what the strokes were a frame ago and what still shows
    // through wherever the photograph has not arrived.
    //
    // It also has to LEAVE, now that a bubble's ground is translucent. The
    // strokes merge into a solid white disc by the end of the morph, and a
    // ten-percent wash laid over solid white is solid white — the bubble
    // came out opaque and the field behind it disappeared. So the fill
    // hands over on the tint's own clock: full white while the dot is
    // still a dot, nothing at all once the disc it would sit under has
    // arrived. A picture is opaque and hides it either way, so only the
    // logo pays for this.
    // How much of the sphere is left under the mark. On a phone the open
    // one goes down to SOLO_WAVE on the same ramp the mark comes up on,
    // so the ball thins out exactly as the mark lands on it -- the mark
    // is then the only solid thing in the disc and needs nothing drawn
    // around it to be read. The other eighteen are at full strength.
    const under = (gl().bubble === 'logo' ? op * (1 - tint) : op)
                * (1 - (1 - SOLO_WAVE) * show);
    if (under < 1) { const a0 = ctx.globalAlpha; ctx.globalAlpha = a0 * under;
                     ctx.fill(); ctx.globalAlpha = a0; } else { ctx.fill(); }
    ctx.clip();

    // In logo mode there is no cover to wait for, so the test is on the
    // disc itself rather than on the picture that only one mode uses.
    if (tint > 0) {
      const D = discPx(R);
      paintFaces(ctx, bubbleFaces(im, d.pic, D), d.x, d.y, R, tint * A);
    }
    ctx.restore();

    // The glass on the same clock as the merge. A rim drawn around a set
    // of stripes reads as a ring with something behind it rather than as
    // a ball, so it arrives exactly as fast as there is a solid disc for
    // it to sit on.
    glassOver(ctx, d.x, d.y, R, fill * A);
    // The phone's mark, on top of the sphere and under nothing. Brought
    // in on its own ramp rather than on `open` raw, so it arrives with
    // the swell instead of the instant the carousel picks this one.
    if (solo()) soloMarkOver(ctx, d.pic, d.x, d.y, R, show * A);
    // Inside the rim, under the trim: the beam glows inward and is cut off
    // at the edge, the way the original is clipped to its card.
    if (beamGo()) beamRing(ctx, d.x, d.y, R, open, t, A);
    // Last, so it sits over the glass as well as the picture: the screen
    // is the page's own surface, and the glass is a thing on the page.
    fieldOver(ctx, d.x, d.y, R, d.pic, d.slot, t, tint * A);
  }

  // ---- the label ------------------------------------------------------------
  // The one place the work is ever named, and the only thing on this page
  // that is chrome rather than drawing. So it is built as chrome: a chip
  // in DialKit's own dark style, sitting over the field rather than
  // trying to belong to it.
  //
  // A chip, not bare text. Set against a field of dots, loose letters
  // read as one more thing scattered on the page; a solid shape with its
  // own edge reads as a label ABOUT something, which is what it is.
  //
  // Sans, not the monospace it started as: the mono was borrowed from the
  // nav, and the nav is chrome of a different kind. This names the work.
  //
  // Its arrival is deliberately late and small -- the bubble is the
  // gesture, and a name that races it is a second gesture competing with
  // the first. It waits until the bubble is better than half open, and
  // then only fades.
  // Defaults for the field-over-bubble screen, when no panel is loaded.
  const FIELD_OVER  = 0.18;
  const FIELD_BLEND = 'soft-light';

  const TIP_FONT  = '500 13px system-ui, -apple-system, "SF Pro Text", ' +
                    '"Helvetica Neue", sans-serif';
  const TIP_TRACK = '0';        // the pill does the separating now
  const TIP_PADX  = 10;         // px either side of the text
  const TIP_PADY  = 6;          //     and above and below it
  // DialKit's own dark tokens, read off the live panel rather than guessed
  // at: the panel ground, its hairline, and the two text weights it pairs
  // on every row -- the dimmer one for the label, the brighter for the
  // value. The same pairing carries the name against what the work was.
  //
  // 8px, which is the radius DialKit gives a CONTROL. The 14px is for the
  // panel shell, and a shell radius on a chip this size reads as a
  // lozenge; this is one row's worth of thing, so it takes a row's corner.
  // The pill's colours are NOT written here any more. There are two pills
  // on this page -- this one, drawn on canvas, and the theme toggle at the
  // bottom, drawn in the DOM -- and they are meant to be the same object in
  // two different media. Two copies of four colours is two copies that
  // drift, and the DOM one has to be CSS because it has to follow the
  // theme, so the canvas one reads the same custom properties rather than
  // keeping its own. --tip-bg in dark mode IS the #212121 that used to be
  // on this line.
  //
  // Resolved once per theme, not once per frame: getComputedStyle flushes
  // style on an element that is being animated sixty times a second, and
  // the answer only changes when the theme does. The key is what the theme
  // actually resolves to -- the attribute when one is set, the system
  // otherwise -- so following the system is a state it notices too.
  const TIP_DARK_Q = window.matchMedia('(prefers-color-scheme: dark)');
  const TIP_FALL = { bg: '#212121', edge: 'rgba(255,255,255,0.10)',
                     fg: '#f4f2ee', fg2: 'rgba(255,255,255,0.70)',
                     shadow: 'rgba(0,0,0,0.45)' };
  // Not only the pill's colours now: the dots' tone curve is a property of
  // the theme too, and it belongs in the same place for the same reason.
  // See dotGamma below, and the note on it in the stylesheet.
  let tipSkin = null, tipSkinKey = '';
  let gamLUT = null, gamLUTg = -1;
  // Raised around a call that wants the UNCOMPENSATED curve. The light
  // theme thickens its strokes to answer irradiation -- dark ink on a
  // bright ground looks thinner than it measures -- which is right for
  // nineteen dots at 130px and wrong for one at 22, where the extra
  // weight closes the gaps and the picture turns to mud.
  let gamOff = 0;
  function themeSkin() {
    const root = document.documentElement;
    const key = (root.dataset.theme || '') + (TIP_DARK_Q.matches ? 'd' : 'l');
    if (tipSkin && tipSkinKey === key) return tipSkin;
    let cs = null;
    try { cs = getComputedStyle(root); } catch (e) {}
    const get = (n, fb) => {
      if (!cs) return fb;
      const v = (cs.getPropertyValue(n) || '').trim();
      return v || fb;
    };
    tipSkin = {
      bg:     get('--tip-bg',     TIP_FALL.bg),
      edge:   get('--tip-edge',   TIP_FALL.edge),
      fg:     get('--tip-fg',     TIP_FALL.fg),
      fg2:    get('--tip-fg2',    TIP_FALL.fg2),
      shadow: get('--tip-shadow', TIP_FALL.shadow),
      dotGamma: parseFloat(get('--dot-gamma', '1')) || 1,
      dotInk:   parseFloat(get('--dot-ink',   '1')) || 1,
      ground: get('--ground', '#141515'),
      ink:    get('--ink',    '#f4f2ee')
    };
    tipSkinKey = key;
    return tipSkin;
  }
  const TIP_R     = 8;
  const TIP_SEP   = '  ';       // the pause on its own. A bullet between two
                                //   phrases is a mark doing a job that white
                                //   space already does at this size, so what
                                //   is left is the gap it was sitting in --
                                //   and once the mark has gone that gap no
                                //   longer has to hold one, so it closes to
                                //   about seven pixels, near enough the ten
                                //   of TIP_PADX that the space inside the
                                //   pill reads as one rhythm rather than as
                                //   a wide middle between tight ends.
  // The brand's own mark, in front of its name. Scaled to the cap height
  // of the text rather than to the chip, so it sits as a glyph in the
  // line instead of as a badge the line is arranged around.
  //
  // Flat white, no exceptions. These marks carry their companies' colours
  // and putting four of them in one label would make the tooltip the most
  // colourful thing on an otherwise grey page -- and they would stop
  // reading as one set. The same source-in flood logoDisc uses.
  const TIP_MARK   = 13;        // px on the long side
  const TIP_MARK_G = 7;         // px between it and the name
  const markCache = new Map();

  // Built in DEVICE pixels and reported in css ones. The stage context is
  // scaled by the pixel ratio, so a bitmap built at its css size is drawn
  // at twice that on a retina screen and comes out soft -- which is what
  // made this blurry when the text beside it, being glyphs rather than a
  // bitmap, stayed sharp and hid the cause.
  //
  // The mark itself is an svg, so it can be rasterised at any size for
  // nothing; the only thing that was wrong was which size.
  function markChip(i, px) {
    const mark = logoMark(i);
    if (!mark || !mark.naturalWidth) return null;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    // The ink is part of the key. The mark is burnt to a flat colour and
    // kept, and that colour is now the pill's foreground rather than a
    // fixed white -- so a chip cached in dark mode is the wrong chip in
    // light mode, where it would be white on a white pill, which is to
    // say nothing at all.
    const ink = themeSkin().fg;
    const key = i + '|' + px + '|' + dpr + '|' + ink;
    const hit = markCache.get(key);
    if (hit) return hit;
    if (markCache.size > 32) markCache.clear();
    // Long-side fit, the same rule the bubble uses, so a wide mark and a
    // square one read as the same size rather than the wide one looming.
    const ar = mark.naturalWidth / mark.naturalHeight;
    const w = ar >= 1 ? px : px * ar;          // css
    const h = ar >= 1 ? px / ar : px;
    const pw = Math.max(1, Math.round(w * dpr));   // device
    const ph = Math.max(1, Math.round(h * dpr));
    const c = document.createElement('canvas');
    c.width = pw; c.height = ph;
    const g = c.getContext('2d');
    g.drawImage(mark, 0, 0, pw, ph);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = ink;
    g.fillRect(0, 0, pw, ph);
    const out = { c: c, w: w, h: h };
    markCache.set(key, out);
    return out;
  }
  const TIP_IN0   = 0.55;       // how far into the open it starts
  const TIP_IN1   = 1.00;       //     and where it has finished
  // There is deliberately no travel on the way in. A label that slides as
  // it appears is a second gesture competing with the bubble's own, and
  // once the label is centred on the bubble there is nowhere for it to
  // come FROM that means anything -- it just drifts. It fades, and that
  // is all.
  const TIP_ALPHA = 1;          // a pill is opaque or it is a smudge
  // How far below the pointer it rides, in DOT RADII rather than pixels, so
  // it keeps the same distance whatever size the field is drawn at.
  const TIP_GAP   = 0.6;
  // And how hard it chases, per second. This is the whole of what makes it
  // read as floating: pinned exactly to the cursor it is part of the
  // cursor, and a label that arrives a beat late is a label with air under
  // it. Too slow and it is elastic, which is a toy.
  const TIP_LAG   = 11;
  const TIP_EDGE  = 10;         // px it keeps off the edge of the canvas

  // Where the label is right now, which is not where the pointer is. Kept
  // out here because it has to survive between frames; render() is the
  // only thing that reads it and begin() is the only thing that moves it,
  // since that is where dt lives.
  let tipX = 0, tipY = 0, tipA = 0, tipBusy = false;

  // Run once a frame, after the bubbles have their size for it. The label
  // follows the pointer left and right, and that is the whole of the
  // float: it is free horizontally, and vertically it is only ever allowed
  // BELOW the glass. Riding at a fixed offset under the cursor it would
  // sit on the mark, because the cursor is always in the middle of the
  // bubble it opened -- a tooltip for an element you are never beside.
  function tipChase(dt) {
    if (!ringNow || !ringNow.length) return;
    const g0 = gl();
    const r0  = ringNow[0].r;
    const gap = (g0.tooltipGap === undefined ? TIP_GAP : g0.tooltipGap) * r0;
    const lag = g0.tooltipLag === undefined ? TIP_LAG : g0.tooltipLag;

    let bi = -1, bo = 0;
    for (let k = 0; k < shown.length; k++) if (shown[k] > bo) { bo = shown[k]; bi = k; }

    // Centred on the bubble, not on the pointer. The pointer is always
    // somewhere inside the bubble it opened, so a label hung off it sat at
    // a different offset every time depending on where you came in from;
    // anchored to the bubble the label lands in the same place every
    // hover, which is what makes it read as that bubble's name rather than
    // as something attached to the cursor.
    //
    // It still chases, between bubbles -- the lag is the whole reason this
    // reads as one label moving rather than five blinking on and off.
    let tx = hx, ty = hy + gap;
    if (bi >= 0) {
      const d = ringNow[bi], pl = place[bi];
      const cx = pl ? pl.x : d.x;
      const cy = pl ? pl.y : d.y;
      const R  = pl ? pl.r : bubbleR(d.r, bo, swell());
      tx = cx;
      ty = cy + R + gap;
    }

    // Snapped rather than chased when the label is not up: faded out, its
    // last position is wherever the pointer left the ring, and sliding in
    // from there on the next hover is a label crossing the page for no
    // reason. Once it is up it only ever chases, including from one dot to
    // the next, which is the one time the trail is worth seeing.
    if (tipA < 0.01) { tipX = tx; tipY = ty; return; }
    const f = Math.min(1, dt * lag);
    tipX += (tx - tipX) * f;
    tipY += (ty - tipY) * f;
    // A trail still running is a reason to draw another frame. Nothing
    // else here knows about it: with the wave off the ring settles and the
    // loop would stop with the label stranded mid-flight.
    if (Math.abs(tx - tipX) > 0.3 || Math.abs(ty - tipY) > 0.3) tipBusy = true;
  }

  function label(ctx, text, kind, pic, open, ink) {
    tipA = 0;
    if (!text) return;
    // Nothing is named during a glimpse. Each one is up for about an
    // eighth of a second, which is not long enough to read a name off,
    // and the pill chases from bubble to bubble -- so eight of them would
    // be a label crossing the field over and over, naming things nobody
    // pointed at. The pictures are the glimpse; the names are what a
    // hover is for.
    if (entP() < 1 || teaseMix > 0) return;
    const t = smooth(TIP_IN0, TIP_IN1, open);
    const a = t * TIP_ALPHA;
    if (a < 0.01) return;
    tipA = a;
    ctx.save();
    ctx.globalAlpha *= a;
    ctx.font = TIP_FONT;
    if ('letterSpacing' in ctx) ctx.letterSpacing = TIP_TRACK;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Measured before anything is drawn, because the pill is sized from the
    // text and the text is then centred in the pill -- doing it the other
    // way round leaves the label sitting off-centre at long names.
    //
    // The two inks are two fillText calls, so the pair has to be measured
    // as three pieces and laid out from the left edge rather than drawn
    // centred: canvas can only centre one string at a time, and centring
    // each half separately would put them both over the middle.
    const tail = kind ? TIP_SEP + kind : '';
    const wName = ctx.measureText(text).width;
    const wTail = tail ? ctx.measureText(tail).width : 0;
    // The mark is measured into the block like a fourth piece of text. It
    // may be null for a frame or two while the svg decodes, and the label
    // simply lays out without it rather than reserving a hole.
    const chip = pic >= 0 ? markChip(pic, TIP_MARK) : null;
    const wMark = chip ? chip.w + TIP_MARK_G : 0;
    const tw = wMark + wName + wTail;
    const pw = Math.round(tw + TIP_PADX * 2);
    const ph = Math.round(13 * 1.25 + TIP_PADY * 2);
    const rr = Math.min(TIP_R, ph / 2);

    // Held inside the canvas. A floating label is the one thing here that
    // can wander off the edge -- everything else is anchored to the ring --
    // and half a project name running off the side is worse than no label.
    // The pill is clamped by its own box, not by the text's, or the shape
    // would hang over the edge with the words still tucked inside it.
    const W = ctx.canvas.clientWidth  || ctx.canvas.width;
    const H = ctx.canvas.clientHeight || ctx.canvas.height;
    const half = pw / 2;
    const x = Math.max(TIP_EDGE + half, Math.min(W - TIP_EDGE - half, tipX));
    const y = Math.min(H - TIP_EDGE - ph / 2, tipY + ph / 2);

    const L = x - half, T = y - ph / 2;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(L, T, pw, ph, rr);
    else {
      // Safari before 16 has no roundRect. Four quarter-turns and four
      // sides; arcTo takes the corner without needing the angles worked
      // out, which is the part that is easy to get wrong by hand.
      ctx.moveTo(L + rr, T);
      ctx.arcTo(L + pw, T,      L + pw, T + ph, rr);
      ctx.arcTo(L + pw, T + ph, L,      T + ph, rr);
      ctx.arcTo(L,      T + ph, L,      T,      rr);
      ctx.arcTo(L,      T,      L + pw, T,      rr);
    }
    ctx.closePath();
    // The panel's own lift. Softer than DialKit's 0 8px 32px, because that
    // is sized for a shell four hundred pixels tall and this is one row.
    ctx.save();
    const skin = themeSkin();
    ctx.shadowColor = skin.shadow;
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 3;
    ctx.fillStyle = skin.bg;
    ctx.fill();
    ctx.restore();
    // Inset by half a line so the hairline sits ON the edge rather than
    // straddling it and coming out two soft pixels wide.
    ctx.lineWidth = 1;
    ctx.strokeStyle = skin.edge;
    ctx.stroke();

    // Laid out from the left edge of the text block. +0.5 is optical
    // centring: 12px sans sits high in its own box.
    ctx.textAlign = 'left';
    const tx = x - tw / 2;
    // Placed on css pixels, drawn at its css size: the context's own dpr
    // transform takes it back to the device grid it was built on.
    if (chip) ctx.drawImage(chip.c, tx, y - chip.h / 2, chip.w, chip.h);
    ctx.fillStyle = skin.fg;
    ctx.fillText(text, tx + wMark, y + 0.5);   // 13px sans sits high in its box
    if (tail) {
      ctx.fillStyle = skin.fg2;
      ctx.fillText(tail, tx + wMark + wName, y + 0.5);
    }
    ctx.restore();
  }

  function render(ctx) {
    // The dots first — they are the path that has been building all frame.
    // Opacity goes on here rather than on each mark: they are one path and
    // one fill, so this is the only place a per-dot alpha could have been
    // applied anyway, and doing it here costs nothing.
    const C = window.ASCIIControls;
    const op = (C && C.opacity ? C.opacity() : 1) * entFade();
    const bl = entBlur();
    if (bl > 0) { ctx.save(); ctx.filter = 'blur(' + bl.toFixed(2) + 'px)'; }
    if (op < 1) {
      const a0 = ctx.globalAlpha;
      ctx.globalAlpha = a0 * op;
      ctx.fill();
      ctx.globalAlpha = a0;
    } else {
      ctx.fill();
    }
    if (bl > 0) ctx.restore();

    // Then each open bubble: its cover, then the glass over it. The covers
    // are drawn images now rather than marks in the path, so they cannot
    // share the fill; a handful of bubbles is a handful of draws.
    if (ringNow) {
      const keep = ctx.fillStyle;
      const alpha = ctx.globalAlpha;
      const SW = swell();
      // Back to front once there is a sphere, so a near bubble is laid
      // over a far one instead of under it. They are drawn images, not
      // marks in a shared path, so this is a real occlusion and the cheap
      // tricks the orbs page needs — dropping a far orb that lands inside
      // a near one — are not wanted here.
      let order = ringNow.map((_, k) => k);
      if (globeT > 0.002) order.sort((a, b) => place[a].z - place[b].z);
      // On a phone the one on show goes last, whatever its depth. It is
      // picked on fz, which divides the latitude out, so the orb facing
      // you is often NOT the orb with the largest z -- and back-to-front
      // by z then draws some near neighbour over the top of it. Giving it
      // an opaque ground only fixed what was behind it; this is what was
      // in front. Depth still orders the other eighteen among themselves.
      if (solo()) {
        let top = -1, best = 0;
        for (const k of order) if (shown[k] > best) { best = shown[k]; top = k; }
        if (top >= 0) { order = order.filter((k) => k !== top); order.push(top); }
      }

      for (const k of order) {
        const open = shown[k];
        if (open <= 0) continue;
        const d = ringNow[k], p = place[k];
        const at = p ? { x: p.x, y: p.y, pic: d.pic, r: d.r, slot: k }
                     : { x: d.x, y: d.y, pic: d.pic, r: d.r, slot: k };
        // A bubble opened during the arrival travels with its dot, or it
        // would sit at the place that dot is still on its way to.
        const depth = entP() < 1 ? entDepth() : 1;
        if (depth < 1) {
          entPlace(ctx, at.x, at.y, depth);
          at.x = entX; at.y = entY;
        }
        // Scaled by the dolly too, or a bubble opened under the pointer
        // mid-arrival would sit at its full size in a field that is still
        // standing back.
        const R  = (p ? p.r : bubbleR(d.r, open, SW)) * depth;
        // Nothing below here survives a degenerate radius: the glass stack
        // divides by it to place its highlight, and an infinity reaches
        // createLinearGradient as a non-finite stop. The test is written
        // this way round so that a NaN fails it too.
        if (!(R > 0.25)) continue;
        const A  = p ? p.a : 1;
        const im = coverFor(d.pic);
        // A picture dot morphs; anything else still fades a cover in over
        // a shrinking dot, which is all there is to do when the dot was
        // never a picture in the first place.
        const g = gl().dots === 'picture' ? toneGrid(d.pic, k) : null;
        if (g) {
          ctx.fillStyle = keep;   // glassOver leaves its own behind
          morphDot(ctx, at, open, SW, phase[k] || 0, g, im, op, R, A);
          continue;
        }
        const a = bubbleA(open) * A;
        if (im || gl().bubble === 'logo')
          coverDisc(ctx, im, d.pic, R, at.x, at.y, a);
        glassOver(ctx, at.x, at.y, R, a);
        fieldOver(ctx, at.x, at.y, R, d.pic, k, phase[k] || 0, a);
      }

      // After every bubble, so no bubble is ever printed over it, and only
      // ever one of them. On the globe there are nineteen up at once, and
      // nineteen names is a legend rather than a label.
      {
        let best = -1, bo = 0;
        for (let k = 0; k < shown.length; k++) {
          if (shown[k] > bo) { bo = shown[k]; best = k; }
        }
        const wi = best >= 0 ? ringNow[best].pic % NAMES.length : -1;
        // Which project the pointer is over, kept where the click handler
        // can reach it. The tooltip is one reading of this fact and the
        // link is another, so the two cannot disagree: the only project
        // you can open is the one you can see named.
        //
        // Never on the globe. Nineteen bubbles are up at once there and
        // the piece is being thrown around rather than read, so there is
        // no one project under the pointer to go to.
        tipWi = (!seeAll && wi >= 0 && bo >= LINK_OPEN) ? wi : -1;
        // Solo says all of this in the button instead, and says it where a
        // thumb can reach it. Drawn as well, the pill sat under the open
        // bubble repeating the name the button was already showing, on the
        // one screen size with no room to repeat anything.
        if (seeAll || solo() || gl().tooltip === 'off') tipA = 0;
        else if (wi >= 0) label(ctx, NAMES[wi], WORK[wi] || '', wi, bo, keep);
        else tipA = 0;
        if (tipWi !== tipWas) {
          tipWas = tipWi;
          const host = ascEl();
          if (host) host.style.cursor = tipWi >= 0 && LINKS[tipWi] ? 'pointer' : '';
        }
      }
      ctx.fillStyle = keep;
      ctx.globalAlpha = alpha;
    }
  }

  // Kicked off as soon as the page settles, but only where the dials are
  // on. Left until the first hover, the load would start at the moment the
  // cover is first wanted and the drawn pattern would show for a frame or
  // two before the photograph replaced it — a visible flicker on the very
  // first bubble, and only on that one, which is the most confusing kind.
  // ---- a bubble is a door ---------------------------------------------------
  // Hovering names the work; clicking goes to it. The target is read at the
  // moment of the click rather than remembered from the moment of the
  // press, so what opens is always what the label was saying.
  //
  // Bound on .asc, which is also the thing shape.js throws the globe by, so
  // a fling must not land as a click: the pointer has to come back up
  // within LINK_SLOP of where it went down. A touch that drifts is a drag.
  //
  // New tab. This field takes a second to settle and the dots carry state
  // a reload would throw away, so leaving the page is not a small thing to
  // do to someone who only wanted to look at the client's site.
  // Two slops, because a mouse and a finger are not the same instrument. A
  // mouse sits where it is put and 6px of travel really is a drag. A finger
  // is 9mm of soft tissue: it lands, flattens, and the reported point walks
  // ten or fifteen pixels before it lifts, on a tap the person would swear
  // held perfectly still. At 6px nearly every real tap was read as a drag
  // and the phone had no way to open a project at all -- the bubble would
  // swell under the thumb, name the work, and do nothing when let go.
  //
  // Being generous here costs little, because the drag this guard exists
  // for cannot open anything anyway: throwing the field is a globe gesture,
  // and on the globe tipWi is held at -1 deliberately (nineteen bubbles are
  // up at once, so there is no one project under the pointer). What is left
  // to protect against is a deliberate swipe across the hexagon, and 24px
  // still tells that apart from a tap.
  const LINK_SLOP = 6;        // mouse: px of travel still read as a click
  const LINK_SLOP_TOUCH = 24; // finger: the same, allowing for the roll
  function bindLinks() {
    const el = ascEl();
    if (!el) return false;
    let px = 0, py = 0, down = false, slop = LINK_SLOP;
    el.addEventListener('pointerdown', function (e) {
      down = true; px = e.clientX; py = e.clientY;
      slop = e.pointerType === 'mouse' ? LINK_SLOP : LINK_SLOP_TOUCH;
    });
    el.addEventListener('pointercancel', function () { down = false; });
    el.addEventListener('pointerup', function (e) {
      const was = down; down = false;
      if (!was) return;
      if (Math.hypot(e.clientX - px, e.clientY - py) > slop) return;
      // Read at the moment of release, so what opens is whichever bubble
      // was actually open under the finger when it lifted.
      const href = tipWi >= 0 ? LINKS[tipWi] : '';
      if (href) window.open(href, '_blank', 'noopener');
    });
    return true;
  }
  if (!bindLinks()) {
    const tryBind = setInterval(function () {
      if (bindLinks()) clearInterval(tryBind);
    }, 120);
    setTimeout(function () { clearInterval(tryBind); }, 8000);
  }

  setTimeout(function () {
    if (gl().covers === 'test' || gl().dotCovers === 'env') envCover(0);
    // Asking for a picture is not the same as being able to draw one: the
    // fetch finishes and the DECODE still has to happen, and the first
    // draw is where it happens if nobody asked sooner. That put the cost
    // of every cover inside the run that shows them. decode() moves it
    // off the draw and onto the idle moment the arrival already is.
    // Decode, then measure how light it is, both off the draw. Measuring
    // costs an 8x8 read per picture and the first run was paying for all
    // of them in one frame -- 34ms, two frames dropped on a 60Hz screen,
    // right at the moment the glimpses start. Chained onto the decode it
    // happens while the field is still arriving and nothing is waiting.
    const warm = (im) => {
      if (!im || !im.decode) return;
      im.decode().then(function () { howLit(im); }).catch(function () {});
    };
    for (const set of covers) warm(set[0]);
    if (envs) for (const im of envs) warm(im);
  }, 0);

  // The wheel, read as scroll. Passive, because there is nothing to block:
  // the page does not scroll, and where it does the real scrollY is added
  // One place both the wheel and the finger report to, so the two cannot
  // drift apart. The spin keeps the running total; the morph takes only a
  // direction from it.
  // ---- solo's button ------------------------------------------------------
  // The piece's own labels are drawn on the canvas, which is right for a
  // tooltip that follows a pointer and wrong for the one thing on a phone
  // that has to be TAPPED. A target you can hit needs to be an element: it
  // wants the tap area, the focus ring and the open-in-new-tab that an <a>
  // has already, and none of those can be painted on.
  //
  // Its stylesheet is injected rather than added to wake/style.css, because
  // that file is shared with the live site and with _ref/work.html, and
  // nothing there has this class. The whole mode stays in one place.
  let soloEl = null, soloTip = null;
  let soloNm = null, soloWk = null, soloMk = null, soloGo = null;
  let soloPic = -2;
  // The canvas tooltip's own recipe, and now the whole of the control: the
  // label IS the link. A separate Open button beside it was saying the same
  // thing twice -- both went to the same place, and the name of the project
  // is the more obvious of the two to reach for. On a phone it was also the
  // smaller target sitting next to the larger one.
  //
  // 13px type at weight 500, 10 and 6 of padding, an 8px corner, a 13px
  // mark, 7px between each piece, and the four custom properties
  // themeSkin() resolves through, so the pill and the canvas tooltip it is
  // built from follow the theme together.
  function soloSkin() {
    if (document.getElementById('wake-solo-css')) return;
    const st = document.createElement('style');
    st.id = 'wake-solo-css';
    st.textContent =
      '.wake-solo{position:fixed;z-index:5;left:50%;bottom:88px;' +
      'transform:translateX(-50%) translateY(6px);' +
      'display:inline-flex;max-width:calc(100vw - 24px);' +
      'opacity:0;pointer-events:none;' +
      'transition:opacity .28s ease,transform .28s ease}' +
      '.wake-solo.is-up{opacity:1;transform:translateX(-50%) translateY(0);' +
      'pointer-events:auto}' +
      '.wake-solo-tip{display:inline-flex;align-items:center;' +
      'box-sizing:border-box;min-height:30px;gap:7px;padding:6px 10px;' +
      'min-width:0;border-radius:8px;' +
      'background:var(--tip-bg);color:var(--tip-fg);' +
      'border:1px solid var(--tip-edge);' +
      'box-shadow:0 2px 10px var(--tip-shadow);' +
      'font:500 13px system-ui,-apple-system,"SF Pro Text",' +
      '"Helvetica Neue",sans-serif;' +
      'text-decoration:none;white-space:nowrap;' +
      '-webkit-tap-highlight-color:transparent;' +
      'position:relative;transition:transform .12s ease}' +
      // Not tall enough to be a tap target at label size, so the hit area
      // is grown past it invisibly rather than the pill fattened until it
      // stops matching the tooltip it is copied from.
      '.wake-solo-tip::after{content:"";position:absolute;left:-6px;' +
      'right:-6px;top:50%;transform:translateY(-50%);height:44px}' +
      '.wake-solo-tip:active{transform:scale(.97)}' +
      '.wake-solo-mark{width:13px;height:13px;flex:0 0 auto;' +
      'background:var(--tip-fg);' +
      '-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat;' +
      '-webkit-mask-position:center;mask-position:center;' +
      '-webkit-mask-size:contain;mask-size:contain;display:none}' +
      '.wake-solo-mark.has-mark{display:block}' +
      '.wake-solo-name{overflow:hidden;text-overflow:ellipsis;min-width:0}' +
      // What the work was, in the pill's second ink: the same pairing the
      // tooltip makes, so the name stays the subject of the line.
      '.wake-solo-work{color:var(--tip-fg2);overflow:hidden;' +
      'text-overflow:ellipsis}' +
      // The pill is the link, and on a phone there is no cursor to turn
      // into a hand over it, so it has to say so. It sits after the work
      // in the pill's first ink, behind a separator, so the line still
      // reads name-then-work and this is the thing you do about it. It
      // never shrinks: if the pill runs out of room the work ellipses,
      // because a half-written "Vie..." would be worse than a short
      // category.
      '.wake-solo-go{color:var(--tip-fg);flex:0 0 auto}' +
      '.wake-solo-go::before{content:"\\00b7";margin-right:7px;' +
      'color:var(--tip-fg2)}' +
      // Nowhere to go, so it does not offer.
      '.wake-solo.is-flat .wake-solo-go{display:none}' +
      // Nowhere to go: it stops being a link and stops answering a press,
      // rather than looking like one that does nothing.
      '.wake-solo.is-flat .wake-solo-tip{pointer-events:none}' +
      '@media (prefers-reduced-motion:reduce){' +
      '.wake-solo,.wake-solo-tip{transition:none}}';
    document.head.appendChild(st);
  }
  // pic is the project the front orb carries, or -1 for none yet.
  function soloBar(pic) {
    if (!soloEl) {
      soloSkin();
      soloEl = document.createElement('div');
      soloEl.className = 'wake-solo';
      soloTip = document.createElement('a');
      soloTip.className = 'wake-solo-tip';
      soloTip.target = '_blank';
      soloTip.rel = 'noopener';
      soloMk = document.createElement('span');
      soloMk.className = 'wake-solo-mark';
      soloNm = document.createElement('span');
      soloNm.className = 'wake-solo-name';
      soloWk = document.createElement('span');
      soloWk.className = 'wake-solo-work';
      soloGo = document.createElement('span');
      soloGo.className = 'wake-solo-go';
      soloGo.textContent = 'View';
      soloTip.appendChild(soloMk);
      soloTip.appendChild(soloNm);
      soloTip.appendChild(soloWk);
      soloTip.appendChild(soloGo);
      soloEl.appendChild(soloTip);
      document.body.appendChild(soloEl);
    }
    if (pic === soloPic) return;
    soloPic = pic;
    const has = pic >= 0 && pic < NAMES.length;
    soloEl.classList.toggle('is-up', has);
    if (!has) return;
    const href = LINKS[pic] || '';
    const src  = LOGO_SRCS[pic] || '';
    soloNm.textContent = NAMES[pic];
    soloWk.textContent = WORK[pic] || '';
    soloMk.classList.toggle('has-mark', !!src);
    if (src) {
      soloMk.style.webkitMaskImage = 'url("' + src + '")';
      soloMk.style.maskImage = 'url("' + src + '")';
    }
    soloEl.classList.toggle('is-flat', !href);
    const said = NAMES[pic] + (WORK[pic] ? ', ' + WORK[pic] : '');
    if (href) {
      soloTip.setAttribute('href', href);
      // Read as one phrase: the spans are a sentence and a screen reader
      // should not have to infer that from their order.
      soloTip.setAttribute('aria-label', 'Open ' + said);
    } else {
      soloTip.removeAttribute('href');
      soloTip.setAttribute('aria-label', said);
    }
  }

  function scrolled(dy) {
    if (!dy) return;
    scrollAt = performance.now();
    scrollSeq++;
    wheelPx = Math.max(0, wheelPx + dy);
    // Turning around starts the count over, so a long scroll down never
    // has to be unwound before scrolling up registers.
    if ((dy > 0) !== (trip >= 0)) trip = 0;
    trip += dy;
    // In solo the scroll still turns the sphere -- the running total above
    // is what the angle reads -- but it cannot put the field back into the
    // hexagon, because in solo there is no hexagon to go back to.
    if (solo()) return;
    const TRIP = gv('scrollTrip', SCROLL_TRIP);
    if (trip >=  TRIP) { morphTo = 1; trip = 0; }
    if (trip <= -TRIP) { morphTo = 0; trip = 0; }
  }

  // in anyway. A wheel inside the tuning panel belongs to the panel.
  const PANEL = '.dialkit-root';
  const mine = (e) => !(e.target && e.target.closest && e.target.closest(PANEL));
  window.addEventListener('wheel', function (e) {
    if (!mine(e)) return;
    // deltaMode: 0 pixels, 1 lines, 2 pages. A line is about one row of
    // text; a page, the window.
    const unit = e.deltaMode === 1 ? 16
               : e.deltaMode === 2 ? window.innerHeight : 1;
    scrolled(e.deltaY * unit);
    moving = true;
  }, { passive: true });

  // A finger drag is the same gesture without a wheel: dragging up is
  // scrolling down, so the globe turns the same way under the thumb.
  //
  // Three things this has to do that the wheel does not.
  //
  // It has to take the gesture away from the browser. The page has nothing
  // to scroll, so a drag the browser still owns becomes an overscroll
  // bounce: the whole site rubberbands under the thumb while the globe
  // sits there not turning. Only preventDefault on a non-passive touchmove
  // stops that, which is why these are the one pair of non-passive
  // listeners in the file -- and why the CSS now says touch-action: none
  // on the body rather than on the canvas alone, since a drag that starts
  // on bare background is a drag the browser would otherwise claim before
  // the first move event ever arrives.
  //
  // It has to turn more per pixel. A thumb crosses a few hundred pixels in
  // one stroke where a wheel runs as far as you keep spinning it, so at
  // the desktop's rate the globe barely moves for the effort.
  //
  // And it has to keep going after the finger leaves. A flick that stops
  // dead the instant you let go feels like a gear catching; the last of
  // the speed is spent over the following second instead.
  const TOUCH_GAIN = 2.2;   // thumb pixels to scroll pixels
  const FLING_KEEP = 0.94;  // of the speed left after a sixtieth of a second
  const FLING_MIN  = 8;     // px/s under which the glide has ended
  const FLING_MAX  = 4200;  // and the fastest flick worth honouring
  let touchY = null, touchT = 0, touchV = 0, fling = 0;

  window.addEventListener('touchstart', function (e) {
    const ok = mine(e) && e.touches.length;
    touchY = ok ? e.touches[0].clientY : null;
    touchT = ok ? (e.timeStamp || performance.now()) : 0;
    touchV = 0;
    fling  = 0;   // a finger down stops the glide, which is what a hand
                  //   reaching for a moving thing is asking for
  }, { passive: true });

  window.addEventListener('touchmove', function (e) {
    if (touchY === null || !e.touches.length) return;
    if (e.cancelable) e.preventDefault();
    const y  = e.touches[0].clientY;
    const ts = e.timeStamp || performance.now();
    const dy = (touchY - y) * TOUCH_GAIN;
    const dt = Math.max(1, ts - touchT) / 1000;
    // Smoothed. One frame's pair of samples is noisy enough that a steady
    // drag would hand the flick a speed it never had.
    touchV = touchV * 0.7 + (dy / dt) * 0.3;
    scrolled(dy);
    touchY = y;
    touchT = ts;
    moving = true;
  }, { passive: false });

  window.addEventListener('touchend', function () {
    if (touchY !== null) {
      fling = Math.max(-FLING_MAX, Math.min(FLING_MAX, touchV));
      if (Math.abs(fling) < FLING_MIN) fling = 0;
    }
    touchY = null;
    if (fling) moving = true;
  }, { passive: true });
  window.addEventListener('touchcancel', function () {
    touchY = null; fling = 0;
  }, { passive: true });

  // The glide, stepped from the frame loop beside everything else that
  // moves. The decay is written per sixtieth of a second and raised to
  // however many of those the frame actually took, so a slow frame costs
  // the same speed as the quick frames it stands in for rather than less.
  function flingStep(dt) {
    if (!fling) return;
    scrolled(fling * dt);
    fling *= Math.pow(FLING_KEEP, dt * 60);
    if (Math.abs(fling) < FLING_MIN) fling = 0;
    moving = true;
  }

  // ---- coming back ----------------------------------------------------------
  // Leave the tab and return, and the field arrives again: the dolly from
  // the back, the waking from the middle out, then the glimpse run. The
  // page's opening is the piece, not a loading screen to be got past, and
  // a visitor who comes back to the tab gets to see it rather than finding
  // the thing already settled and still.
  //
  // Both clocks are simply wound back. They are the same two the arrival
  // and the teaser already run on, and both carry a stall guard that keeps
  // them from spending a whole background backlog in one frame, so nothing
  // here has to care how long the tab was away.
  //
  // AWAY_MIN, because a visibilitychange pair is not always a visit
  // elsewhere. Switching tabs in this very browser fires hidden and
  // visible 27ms apart, and a window that briefly loses focus can do the
  // same; replaying a 0.45s arrival on a 27ms blink is a stutter, not an
  // entrance. Under a second away, nothing happens.
  //
  // Not while the piece is being USED. Mid-gesture the arrival is an
  // interruption rather than a welcome: the globe is a thing a visitor is
  // holding, and a bubble open under the pointer is a project being read.
  const AWAY_MIN = 1000;    // ms hidden before a return counts as a return
  let awayAt = 0;
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { awayAt = Date.now(); return; }
    if (!awayAt || Date.now() - awayAt < AWAY_MIN) return;
    awayAt = 0;
    if (seeAll || globeT > 0.002) return;     // on the sphere, or on the way
    if (tipWi >= 0) return;                   // a bubble is open and being read
    entT = 0; entSaid = false;
    teaseT = 0; teaseGo = true;
    moving = true;
  });

  // ---- the avatar ---------------------------------------------------------
  // A twentieth dot, off in the corner beside the name.
  //
  // It is not a CSS impression of the dots' treatment, it IS the treatment:
  // the same reduction through gridFrom, the same picStrokes laying the same
  // lattice at the same 1.7px pitch, the same travelling wave on the widths,
  // the same ink. At a tenth of the area that comes out at about fifteen
  // columns, which is few enough that the face reads as tone rather than as
  // a photograph -- which is the point. The dots are pictures you cannot
  // quite see yet; so is this.
  //
  // Frozen at rest. The wave is in the geometry, sampled at a fixed instant,
  // so the shape is there without a second animation loop running behind a
  // 22px ornament for as long as the page is open. It starts moving when the
  // pointer arrives and stops again when the scale has fallen back to rest.
  const AV_BOX   = 34;      // the canvas. Absolutely positioned, so none
                            //   of its slack is in the layout.
  const AV_DOT   = 11;      // the drawn radius: the 22px orb, and that is
                            //   the only size it is ever drawn at
  const AV_RISE  = 0.16;    // seconds for the beam to come up under the
                            //   pointer, and rather longer to go back out,
  const AV_FALL  = 0.3;     //   so leaving reads as a light fading
  // How much faster the orb's wave runs than the field's. The corner orb
  // is 22px against the field's 80-odd, and a wave crossing it covers a
  // quarter of the distance in the same time -- at the field's rate it
  // reads as a slow shimmer rather than as water. Nearly four times over
  // gives the small disc the same sense of travel the big ones have.
  //
  // It is a RATE on the wave's own clock, not a multiplier on t, because
  // t also turns the beam: multiplying the shared clock would spin the
  // sweep up with it, and the beam's speed is a dial the user set.
  const AV_WAVE  = 3.8;

  function avatar(host) {
    if (!host) return;
    const img = host.querySelector('img');
    if (!img) return;
    const cv = document.createElement('canvas');
    cv.className = 'wake-avatar-dot';
    cv.setAttribute('aria-hidden', 'true');
    host.appendChild(cv);
    const g = cv.getContext('2d');
    const hit = host.closest('.wake-corner') || host;

    let face = null;          // the portrait's tone grid
    let dpr = 0, hot = false, raf = 0, t0 = 0, last = 0, held = 0;
    let lift = 0;             // how far the beam is up, 0 at rest
    // The wave's phase, accumulated rather than read off t. Advancing it by
    // dt * AV_WAVE each frame keeps it continuous: a rate that is applied to
    // the elapsed time instead would move the whole wave the moment the rate
    // changed, and freezing between visits would land it somewhere it had
    // never been. This only ever moves forward, by whatever the last frame
    // was worth, so it is in the same place when the pointer comes back.
    let wavT = 0;

    const size = () => {
      const d = window.devicePixelRatio || 1;
      if (d === dpr) return;
      dpr = d;
      cv.width = cv.height = Math.round(AV_BOX * d);
      cv.style.width = cv.style.height = AV_BOX + 'px';
    };

    const ink = () => {
      try { return getComputedStyle(host).color || '#888'; }
      catch (e) { return '#888'; }
    };

    // The disc the portrait sits on. Both colours come off the host in CSS
    // so the palette stays in one file; see the note beside them there.
    const ground = () => {
      try {
        const v = getComputedStyle(host).getPropertyValue('--avatar-ground');
        return (v && v.trim()) || '#141515';
      } catch (e) { return '#141515'; }
    };

    // Drawn in the page's own ink, always. The orb is the portrait reduced
    // to where the strokes thicken and thin, and that is the whole of what
    // it shows -- the beam is light laid over it, not a picture under it.
    const draw = (grid, t, alpha) => {
      if (!grid || alpha <= 0.002) return;
      const amt0 = gl().wave;
      const amt = amt0 === undefined ? WAVE_AMT : amt0;
      const c = AV_BOX / 2;
      g.save();
      g.globalAlpha = alpha;
      g.beginPath();
      g.arc(c, c, AV_DOT, 0, Math.PI * 2);
      g.clip();
      g.beginPath();
      gamOff++;
      picStrokes(g, c, c, AV_DOT, grid, 1, t, amt, 0);
      gamOff--;
      g.fillStyle = ink();
      g.fill();
      g.restore();
    };

    const paint = (t) => {
      size();
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, AV_BOX, AV_BOX);
      if (!face) return;
      // The ground first, as a disc rather than a square: the canvas is
      // 34px so the wave has somewhere to travel, and the orb is 22 of
      // them in the middle of it.
      const c0 = AV_BOX / 2;
      g.save();
      g.beginPath();
      g.arc(c0, c0, AV_DOT, 0, Math.PI * 2);
      g.fillStyle = ground();
      g.fill();
      g.restore();
      draw(face, wavT, 1);
      // The same beam the bubbles get, around the same kind of disc. It is
      // the one thing in the corner that is not a smaller copy of the field
      // -- it is the field's own light on the field's own twentieth dot --
      // so it goes through beamRing rather than through an imitation of it,
      // and every dial that moves the bubbles' beam moves this one.
      //
      // beamRing refuses anything under ten pixels, because below that the
      // nine colour stations land on top of each other and the sweep has no
      // room to read; AV_DOT is eleven, which clears it by one. Openness
      // stands in for the swell: the orb never opens, so the hover IS the
      // openness, eased so the light arrives rather than snapping on.
      if (beamGo()) beamRing(g, AV_BOX / 2, AV_BOX / 2, AV_DOT, lift, t, 1);
    };

    // Frozen between visits, and frozen WHERE IT STOPPED rather than at
    // phase zero: the wave is a travelling thing, and snapping it back to
    // the start the instant the pointer leaves is a jump the eye catches
    // even on a 22px orb.
    const rest = () => { lift = 0; paint(held); };

    // Advanced by ELAPSED TIME, not a fixed slice per frame: counted in
    // frames, these durations would only be durations on a 60Hz display,
    // and on a 121Hz one everything here runs at half the length.
    const frame = (ms) => {
      raf = 0;
      if (!t0) { t0 = ms; last = ms; }
      const dt = Math.min(0.05, (ms - last) / 1000) || 0;
      last = ms;
      const t = held + (ms - t0) / 1000;
      // Up while the pointer is on it, down when it leaves. Both directions
      // run on the clock rather than on a frame count, for the reason the
      // wave does: a frame is not a duration anywhere but on a 60Hz screen.
      wavT += dt * AV_WAVE;
      lift += (hot ? dt / AV_RISE : -dt / AV_FALL);
      if (lift > 1) lift = 1;
      if (lift < 0) lift = 0;
      paint(t);
      // Awake while the pointer is on it, so the wave runs and the sweep
      // turns, and afterwards only until the light has gone back out.
      if (hot || lift > 0) raf = requestAnimationFrame(frame);
      else { held = t; t0 = 0; }
    };

    const wake = () => { if (!raf) { t0 = 0; raf = requestAnimationFrame(frame); } };

    const ready = () => {
      face = gridFrom(img);
      if (!face) { setTimeout(ready, 120); return; }
      rest();
    };

    if (img.complete && (img.naturalWidth || 0) > 0) ready();
    else img.addEventListener('load', ready, { once: true });

    hit.addEventListener('pointerenter', () => { hot = true;  wake(); });
    hit.addEventListener('pointerleave', () => { hot = false; wake(); });

    // The ink is a theme value, and a frozen frame does not repaint itself.
    try {
      TIP_DARK_Q.addEventListener('change', () => { if (!raf) rest(); });
    } catch (e) {}
    new MutationObserver(() => { if (!raf) rest(); })
      .observe(document.documentElement, { attributes: true,
                                           attributeFilter: ['data-theme'] });
    window.addEventListener('resize', () => { if (!raf) rest(); });
  }

  window.ASCIIBubbles = {
    avatar: avatar,
    begin: begin,
    dot: dot,
    render: render,
    // Keeps the frame loop alive while the field is still settling, so the
    // wake finishes closing after the pointer has gone.
    active: function () { return moving; },
    dotsOnly: function () { return true; },
    // The toggle. Returns what it is now, so a caller can drive a label
    // without keeping its own copy of the state.
    seeAll: function (on) {
      if (on !== undefined && !!on !== seeAll) { seeAll = !!on; seeT = 0; moving = true; }
      return seeAll;
    }
  };
})();
