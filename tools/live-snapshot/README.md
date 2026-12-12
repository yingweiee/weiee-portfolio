# Live snapshot

What www.weieeying.com was serving on **3 December 2026**, downloaded whole:
`index.html` and the four scripts and stylesheet it loads.

This is the *previous* design — the rippling field of dots in five sizes,
before the hexagon of project covers. It is kept because `waves.html` at the
project root is built from it, and without it that page could be re-rendered
only by downloading the site again, which by then may have changed.

Nothing here is served or deployed: `.vercelignore` excludes all of `tools/`.
Nothing here is edited either. It is a copy of what was published, and the
only reason to replace it is to take a newer snapshot.

To rebuild the page from it, from the project root:

    node tools/bundle.mjs --root tools/live-snapshot --out waves.html

To take a fresh snapshot, from this folder:

    curl -s https://www.weieeying.com/ -o index.html
    for f in style.css shape.js controls.js bubbles.js ascii-wake.js; do
      curl -s "https://www.weieeying.com/wake/$f" -o "wake/$f"
    done
