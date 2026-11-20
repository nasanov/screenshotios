# Phone across slides — design

Date: 2026-11-20
Status: approved 2026-11-20

## Intent

App Store screenshot sets often use one large, tilted phone that crosses the
boundary between two adjacent screenshots, so the slides read as one continuous
image when shown side by side in the store (reference: a travel app where slide 1
holds a big phone whose right side continues on slide 2, and slide 2 also has its
own second phone and a "Trusted by 50k" badge).

Today every slide is rendered in isolation. A phone pushed past the right edge is
simply clipped; the hidden part is lost. Users fake it by duplicating the phone on
slide 2 and shifting it, which repeats content instead of continuing it, and the
3D tilt and background never line up at the seam.

## Goals

- A slide's phone can extend past its left or right edge, and the part that sticks
  out is drawn on the adjacent slide, pixel-aligned at the seam.
- Works for both 2D and 3D devices. In 3D, perspective must match across the seam
  (it must look like one phone photographed once, not two renders).
- The receiving slide keeps its own phone, text, elements and popouts, editable as
  today.
- The background can optionally run continuously across the two slides.
- The editor shows linked slides joined (no gap) so the seam is visible while
  editing, and editing one slide live-updates its neighbor.
- Export stays one PNG per slide at App Store size, for every language.

## Non-goals

- More than one "own" phone per slide.
- Spilling more than one slide away (a phone only reaches its direct neighbors).
- A wide panorama editing mode or new project data structure.
- Hands, landmark photos, badges — these remain regular elements.

## Anti-goals (failure even if it "works")

- A visible seam: misaligned edges, mismatched perspective, or a gradient that
  restarts at the boundary when "Continue background" is on.
- The incoming phone covering the receiving slide's own phone or text.
- Breaking existing projects: projects saved before this feature must render
  exactly as before (new flags default off).
- Export of slide N+1 that depends on slide N being the selected/current slide.

## User-facing behavior

Device tab (per slide):

```
[x] Continue onto neighboring slides
    Shift across edge  ──────●────  +0.45 slides
[x] Continue background
```

1. With **Continue onto neighboring slides** on, the part of this slide's phone that
   lies beyond the right edge is drawn on slide N+1; beyond the left edge, on slide
   N−1. With it off, behavior is exactly today's (clipped).
2. Positioning past the edge: the existing X control can't push a large phone far
   enough (2D moves only `max(W − phoneW, 0.15W)` per 100% of X; in 3D at scale 100
   X has no effect at all). So when the toggle is on, a **Shift across edge** slider
   appears: a horizontal offset measured in slide widths, range −1..+1, added on top
   of the normal position in both 2D and 3D. At +0.5 the phone's centre moves half a
   slide to the right, regardless of scale. The existing X slider keeps its current
   meaning. The 3D Alt+drag, when the toggle is on, adjusts this shift instead of
   being clamped to 0..100 at the edge.
   Requirement: at any scale, the user can place at least half of the phone on the
   neighbor (the reference designs have roughly half a large phone on each slide).
3. **Continue background** (on slide N): slide N+1 is rendered with slide N's
   background, computed over a virtual canvas two slides wide, so gradients and
   background images flow across the seam. Slide N+1's own background settings are
   kept but ignored while this is on (turning it off restores them). Noise is drawn
   per slide on top, as now.
4. Layering on the receiving slide: background → noise → incoming phone(s) from
   neighbors, each followed by that source slide's popouts → this slide's
   behind-screenshot elements → own phone → the rest as today. Incoming content
   never draws above the slide's own content.
5. Popouts of the source slide continue across the edge with its phone (same
   offset), so a popout sitting on a spanning phone isn't cut at the seam. Text and
   elements do not continue; they stay per-slide.
6. Links are properties of the slide, not of a pair: after reordering, the overflow
   goes to whichever slide is now adjacent. Deleting a neighbor just means the
   overflow goes to the new neighbor or is clipped if there is none.

## Approaches considered

- **A. Overflow continues onto neighbor (chosen).** Each slide keeps one phone; a
  per-slide flag makes the overflow render on adjacent slides. Smallest change to
  the data model and editor; covers both reference designs.
- **B. Multiple phones per slide.** Phones become a list (like popouts), any of which
  can span. More flexible but reworks the device UI for a need the user doesn't have.
- **C. Panorama groups.** Group slides into one wide canvas, place phones anywhere,
  export as slices. Most powerful; requires a new editing mode and project format.

User picked A.

## Technical design

### Data

Added to per-slide settings, defaulting to `false` (old projects unaffected):

- `screenshot.screenshot.continueAcross` — phone overflow onto neighbors.
- `screenshot.screenshot.seamShift` — number, slide widths, default 0; only applied
  while `continueAcross` is on (so turning the toggle off returns the phone to its
  normal place without losing the value).
- `screenshot.background.continueToNext` — background spans this slide and N+1.

Add them to `state.defaults` (app.js ~31–55) and to whatever copies/migrates
settings (`createNewScreenshot`, `setCurrentScreenshotAsDefault`, `transferStyle`).

Builder's call: whether `transferStyle` copies these flags.

### A slide renderer that doesn't depend on selection

Today export runs `updateCanvas()` on the selected slide, and the 3D path reads
`getScreenshotSettings()` (the selected slide). Introduce one function that renders
slide *i* into a given context at full size purely from slide *i*'s data plus its
neighbors' data, and use it for the main canvas, side previews and export. Existing
`renderScreenshotToCanvas` / `drawScreenshotToContext` / `renderThreeJSForScreenshot`
are the starting point; the duplicated `drawScreenshot()` main-canvas path should be
folded into it so there is one 2D path.

### Drawing a neighbor's phone on slide i

Model the pair as a virtual strip: slide N occupies x ∈ [0, W), slide N+1 occupies
[W, 2W). Slide N's phone is positioned in slide N's coordinates as today.

- **2D:** draw slide N's device onto slide N+1's context translated by −W, and
  slide N+1's device onto slide N's context translated by +W. Same transforms,
  shadow, frame, corner radius. Skip if the device's bounding box (after rotation
  and perspective) doesn't cross the shared edge.
- **3D:** the perspective must be identical to the single-slide render of slide N.
  Use `PerspectiveCamera.setViewOffset` with a virtual image **three slides wide,
  centred on slide N** (fullWidth=3W, offsets 0 / W / 2W for N−1 / N / N+1). The
  middle window is exactly today's view, so slide N renders unchanged, and each
  neighbor gets its own third, which also handles a phone crossing both edges.
  `seamShift` moves the phone in world space by the distance that corresponds to
  that many slide widths at the phone's depth.
  Must render with the neighbor slide's screen texture, frame color and device
  type (renderThreeJSForScreenshot already swaps these temporarily).
- Shadow in 3D (if any) follows the same rule.

Requirements: (a) a slide with the flag off renders identically to today; (b)
turning the flag on with `seamShift` = 0 doesn't move the phone at all.

### Background continuation

When slide N has `continueToNext`, render the background of N and N+1 over a 2W×H
virtual canvas using N's background settings; slide N shows [0,W), slide N+1 shows
[W,2W). Gradients use the 2W geometry (angle relative to the whole strip); image
backgrounds are fitted to 2W×H. Blur/overlay applied on the strip so edges match.

Chains: a slide whose background is inherited from N−1 cannot also continue its
background to N+1 (toggle disabled with a hint). Phone continuation has no such
restriction.

### Editor

- When slide N has either flag on, the side preview of N+1 (and N−1 for a left
  overflow) sits flush against the main canvas — no 10px gap — so the seam is
  visible. Other neighbors keep the gap.
- Any change to slide N re-renders the affected neighbor previews (already
  `updateSidePreviews()`; ensure it uses the new renderer so the incoming phone shows).
- The side preview canvases are rendered at reduced size; seam alignment must hold
  at any scale (render at full size and scale, as today).

### Export

`exportCurrent`, `exportAllForLanguage`, `exportAllLanguages` produce identical
output to what the editor shows, using the selection-independent renderer. All
languages: each slide's phone uses its localized image; an incoming phone uses the
*source* slide's localized image for the same language.

## Constraints

- Vanilla JS, no build step; Three.js r128 (setViewOffset is available).
- Single shared WebGLRenderer/scene; renders are sequential. 3D models load
  asynchronously — export must wait for the neighbor's device model, not just the
  current slide's.
- Must not regress existing per-slide rendering, presets, popouts, elements, or
  multi-language export.

## Calls made during design review (not discussed with the user)

- Reach: a dedicated "Shift across edge" control in slide widths, rather than
  widening the X slider, because X's step size depends on scale and does nothing in
  3D at scale 100.
- Popouts continue with their phone; text and elements don't.
- 3D uses a three-slide-wide view centred on the source slide.

## Left to the builder

- Internal naming and module boundaries.
- Whether to keep `drawScreenshot()` and `drawScreenshotToContext()` separate after
  unifying behavior (preferably not).
- Toggle labels/tooltips wording; where in the Device tab the toggles sit.
- Performance tactics (e.g. caching the neighbor's 3D render while dragging).
