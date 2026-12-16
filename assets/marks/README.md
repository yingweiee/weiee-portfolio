# Client logomarks

Each file here is ONE company's logomark, with the brand's own square
background and wordtype removed, so the art is the mark alone on
transparency. The wake draws them flooded with a single ink over a gradient
of ours, which only works if nothing in the file paints a background.

Taken from each company's own site on 2026-12-07, except orchestra.svg,
replaced on 2026-12-16 with a file wei-ee supplied. orchestra.bio itself
no longer carries the mark as a vector -- it serves an acquisition notice
with only a PNG of the full lockup on an opaque background, which is the
one thing a file here must not be -- so the supplied file is the source
of record for that mark now.

orchestra.svg is also the one mark drawn in STROKES rather than fills.
Nothing in the wake cares: the mark is flooded with a single ink through
`source-in`, which keeps whatever alpha was painted, stroked or filled.
But its weight is tied to the viewBox, so rescaling that file without
rescaling `stroke-width` with it would quietly change how heavy the mark
reads against the other six.

| file           | source                                   | what was removed |
|----------------|------------------------------------------|------------------|
| voiceflow.svg  | voiceflow.com header lockup              | the wordtype (the lockup is one path; the mark is its first nine subpaths) |
| david-ai.svg   | withdavid.ai app icon                    | the `#0D0D0C` rounded background rect |
| reducto.svg    | reducto.ai header lockup                 | the wordtype (the mark is the lockup's first path) |
| colosseum.svg  | colosseum.com app icon                   | the black rounded background wrapper |
| orchestra.svg  | supplied by wei-ee, 2026-12-16           | nothing; it arrived as the mark alone, in strokes |

These are third-party trademarks, used to identify the work in a portfolio.
They are not ours. If that is not a use you want to make on the live site,
set the `bubble` dial to "picture" and the bubbles go back to project
screenshots; nothing here is loaded in that mode.
