# Phone Across Slides Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a slide's phone (2D or 3D) extend past its left/right edge and continue seamlessly onto the adjacent slide, with an optional background that runs across both slides.

**Architecture:** Pure link/geometry logic lives in a new `span-utils.js` (unit-tested with `node --test`). Rendering gains two shared layers used by both the main canvas (`updateCanvas`, which export also uses) and the per-slide renderer (`renderScreenshotToCanvas`, used by side previews): `drawSlideBackground` (own or continued background + noise) and `drawIncomingDevices` (neighbors' phones and popouts). 3D uses `PerspectiveCamera.setViewOffset` over a virtual image three slides wide centred on the source slide, so the source slide's own render is unchanged and each neighbor gets its exact third.

**Tech Stack:** Vanilla JS (no build step), HTML5 Canvas 2D, Three.js r128, Node 20 built-in test runner for pure functions, Playwright (MCP browser tools) for rendering checks.

**Spec:** `docs/superpowers/specs/2026-11-20-phone-across-slides-design.md`

## Global Constraints

- No build step, no new dependencies. Scripts load via `<script>` tags in `index.html`.
- New per-slide fields default off: `screenshot.continueAcross = false`, `screenshot.seamShift = 0`, `background.continueToNext = false`. Missing fields (old projects) must behave exactly like the defaults.
- With all new flags off, every slide must render pixel-identical to before this work (baseline hashes from Task 1).
- `seamShift` is in slide widths, range −1..+1, step 0.01, applied only while `continueAcross` is on.
- A phone only reaches its direct neighbors (index ± 1).
- Receiving-slide layer order: background → noise → incoming phones (each followed by its source slide's popouts) → own behind-screenshot elements → own phone → own above-screenshot elements → own popouts → own text → own above-text elements.
- A slide whose background is inherited from N−1 cannot continue its own background; if data says both, inheritance wins.
- UI copy, exactly: checkbox "Continue onto neighboring slides"; slider "Shift across edge" with value shown as `+0.45 slides` / `-0.30 slides` / `0.00 slides`; checkbox "Continue background"; disabled hint "Background already continues from the previous slide".
- Export: one PNG per slide at App Store size; output must equal what the editor shows; an incoming phone uses the source slide's image for the language being exported.

## Review Focus

1. **Old project with none of the new fields** → renders and exports exactly as before; toggles show off. (Task 2, Step 6.)
2. **First/last slide, reordered or deleted neighbor** → overflow goes to whatever slide is now adjacent; nothing is drawn (and nothing throws) when there is no neighbor. (Task 1 tests `getIncomingSources` edges; Task 4, Step 7.)
3. **3D neighbor using a different, not-yet-loaded device model during "Export All"** → export waits; the incoming phone is present in the PNG. (Task 6, Step 4.)
4. **Multi-language export** → slide N+1 shows slide N's phone with the *same language's* screenshot. (Task 6, Step 5.)
5. **Rotated / perspective-skewed 2D phone or tilted 3D phone crossing the seam** → no visible step at the boundary. (Seam diff checks in Task 4, Step 5 and Task 5, Step 6 use non-zero rotation/tilt.)

---

## File Structure

- Create `span-utils.js` — pure functions about slide links and seam geometry. Browser global + CommonJS export.
- Create `tests/span-utils.test.js` — Node unit tests.
- Create `tests/browser/span-fixture.js` — dev-only helper injected with Playwright to build a fixture project and render/hash slides. Not loaded by `index.html`.
- Modify `index.html` — script tag for `span-utils.js`; new Device-tab controls.
- Modify `app.js` — defaults, UI handlers/sync, shared render layers, unify 2D draw, side-preview gaps, export model preload.
- Modify `three-renderer.js` — shared pivot transform with seam shift, view-window rendering, Alt+drag on seam shift.
- Modify `package.json` — `"test": "node --test tests/"`.

---

### Task 1: Pure link & seam helpers, test harness, render baseline

**Files:**
- Create: `span-utils.js`, `tests/span-utils.test.js`, `tests/browser/span-fixture.js`
- Modify: `index.html` (add `<script src="span-utils.js"></script>` immediately before `three-renderer.js`, line ~1931), `package.json`

**Interfaces:**
- Produces (globals in browser, `module.exports` in Node):
  - `getIncomingSources(screenshots, index) -> Array<{ sourceIndex: number, viewWindow: -1 | 1 }>` — neighbors at index−1 / index+1 whose `screenshot.continueAcross === true`. `viewWindow` is which third of the source's 3-wide view this slide sees: source at index−1 → `1`; source at index+1 → `-1`. Order: left source first.
  - `getBackgroundSource(screenshots, index) -> { sourceIndex: number, part: 0 | 1, span: 1 | 2 }` — if `screenshots[index-1]?.background?.continueToNext` → `{ index-1, part 1, span 2 }`; else if own `continueToNext` and `index+1` exists → `{ index, part 0, span 2 }`; else `{ index, part 0, span 1 }`.
  - `canContinueBackground(screenshots, index) -> boolean` — false when last slide or when previous slide continues into this one.
  - `isLinkedPair(left, right) -> boolean` — true if `left.screenshot.continueAcross || right.screenshot.continueAcross || left.background.continueToNext` (each field optional).
  - `seamShiftToWorldX(seamShift, fovDeg, cameraZ, objectZ, aspect) -> number` — `seamShift * 2 * tan(fov/2) * (cameraZ - objectZ) * aspect`.
  - `formatSeamShift(value) -> string` — `"+0.45 slides"`, `"-0.30 slides"`, `"0.00 slides"`.
  - `seamColumnDiff(left, right) -> number` — `left`/`right` are `{ width, height, data }` (ImageData-like). Mean absolute RGB difference between `left`'s last column and `right`'s first column, 0..255.
- `tests/browser/span-fixture.js` produces `window.spanFixture` with:
  - `setup({ count = 2, use3D = false }) -> Promise<void>` — clears `state.screenshots`, creates `count` slides via `createNewScreenshot(img, src, 'fixture-N.png', 'en')` from a generated 1290×2796 test image (vertical colour stripes + diagonal lines so any misalignment shows), sets `use3D`, calls `updateCanvas()`.
  - `renderSlide(index) -> ImageData` — renders slide `index` at full `getCanvasDimensions()` size into an offscreen canvas via `renderScreenshotToCanvas(index, c, c.getContext('2d'), dims, 1)` and returns its ImageData.
  - `hashSlide(index) -> Promise<string>` — SHA-256 hex of `renderSlide(index).data` (via `crypto.subtle`).
  - `seam(index) -> number` — `seamColumnDiff(renderSlide(index), renderSlide(index + 1))`.

- [ ] **Step 1: Write failing tests** in `tests/span-utils.test.js` (`node:test`, `node:assert/strict`, `require('../span-utils.js')`):
  - `getIncomingSources`: `[{continueAcross:true}, {}, {}]` at index 1 → `[{sourceIndex:0, viewWindow:1}]`; at index 0 → `[]`; `[{}, {continueAcross:true}]` at 0 → `[{sourceIndex:1, viewWindow:-1}]`; both neighbors on, index 1 of 3 → left first; index 0 of a 1-slide list → `[]`; slides missing the `screenshot` object → `[]`.
  - `getBackgroundSource`: prev continues → `{sourceIndex: i-1, part:1, span:2}`; own continues with next present → `{i, 0, 2}`; own continues on last slide → `{i, 0, 1}`; prev and own both continue → prev wins.
  - `canContinueBackground`: last slide → false; prev continues → false; otherwise true.
  - `isLinkedPair`: each of the three fields alone → true; none → false; missing sub-objects → false.
  - `seamShiftToWorldX(0.5, 35, 6, 0, 0.5)` ≈ `0.5 * 2 * Math.tan(17.5°) * 6 * 0.5` (within 1e-9); `seamShift 0` → `0`.
  - `formatSeamShift(0.45)` → `"+0.45 slides"`, `(-0.3)` → `"-0.30 slides"`, `(0)` → `"0.00 slides"`.
  - `seamColumnDiff`: two 2×1 images whose touching columns are equal → `0`; touching columns differ by 30 in R,G,B → `30`.
- [ ] **Step 2:** Run `npm test` — expected FAIL (`Cannot find module '../span-utils.js'`).
- [ ] **Step 3:** Implement `span-utils.js` with the signatures above, wrapped as `(function (root) { const api = {...}; if (typeof module !== 'undefined' && module.exports) module.exports = api; else Object.assign(root, api); })(this);`. Add `"test": "node --test tests/"` to `package.json` scripts and the script tag to `index.html`.
- [ ] **Step 4:** Run `npm test` — expected all PASS.
- [ ] **Step 5:** Implement `tests/browser/span-fixture.js` per the Interfaces block.
- [ ] **Step 6: Capture the baseline.** With `npm start` running, open `http://localhost:8000` in the Playwright browser, inject the fixture (`browser_evaluate` with the file's contents), then record for both `setup({use3D:false})` and `setup({use3D:true})` (wait for `phoneModelLoaded`) with slide 0 settings `rotation: 8, perspective: 5` (2D) / `rotation3D: {x:10, y:-20, z:5}` (3D): `await spanFixture.hashSlide(0)` and `hashSlide(1)`. Save the four hashes to `tests/browser/baseline-hashes.json` as `{ "2d": [h0, h1], "3d": [h0, h1] }`.
- [ ] **Step 7: Commit**
```bash
git add span-utils.js tests/ package.json index.html
git commit -m "Add span utils, tests and render baseline for phone across slides"
```

---

### Task 2: Settings and Device-tab controls

**Files:**
- Modify: `app.js:31-55` (defaults), `app.js:~2196` (`syncUIWithState`), `app.js:~4358-4367` (handlers), `index.html:~634` (after Horizontal Position control group)

**Interfaces:**
- Consumes: `canContinueBackground`, `formatSeamShift` (Task 1).
- Produces: fields `screenshot.continueAcross: boolean`, `screenshot.seamShift: number`, `background.continueToNext: boolean`; DOM ids `continue-across` (checkbox), `seam-shift` (range −1..1 step 0.01), `seam-shift-value`, `seam-shift-group` (wrapper, hidden unless `continueAcross`), `continue-background` (checkbox), `continue-background-hint`.

- [ ] **Step 1:** Add `continueAcross: false, seamShift: 0` to `state.defaults.screenshot` and `continueToNext: false` to `state.defaults.background`.
- [ ] **Step 2:** Add the controls to `index.html` after the Horizontal Position group, using the existing `control-group` / `control-row` / toggle markup patterns. Copy per Global Constraints.
- [ ] **Step 3:** Wire handlers: `continue-across` → `setScreenshotSetting('continueAcross', checked)`, toggle `seam-shift-group` visibility; `seam-shift` → `setScreenshotSetting('seamShift', parseFloat(value))`, update `seam-shift-value` with `formatSeamShift`; `continue-background` → `setBackground('continueToNext', checked)`. Each calls `updateCanvas()`.
- [ ] **Step 4:** In `syncUIWithState`, set all three controls from the current slide using `?? false` / `?? 0`, set group visibility, and set `continue-background.disabled = !canContinueBackground(state.screenshots, state.selectedIndex)` with `continue-background-hint` visible only when disabled because the previous slide continues into this one (not for the last slide; there it's just disabled).
- [ ] **Step 5: Verify in browser.** Toggle each control on slide 0, reload the page: values persist. Select slide 1 while slide 0 has Continue background on: checkbox disabled and hint shown. Select the last slide: checkbox disabled, no hint.
- [ ] **Step 6: Verify old projects.** Inject fixture, `setup({use3D:false})` with the Task 1 rotation/perspective, delete the three new keys from every slide's objects (`delete s.screenshot.continueAcross` etc.), then `hashSlide(0)`, `hashSlide(1)` equal `baseline-hashes.json` `"2d"`. Toggles display off.
- [ ] **Step 7: Commit** — `git commit -am "Add continue-across settings and Device tab controls"`

---

### Task 3: One 2D device path with seam shift

**Files:**
- Modify: `app.js:7115-7199` (`drawScreenshotToContext`), `app.js:7693-7800` (`drawScreenshot`, `drawDeviceFrame`)

**Interfaces:**
- Produces: `drawScreenshotToContext(context, dims, img, settings)` — unchanged signature; when `settings.continueAcross`, the computed `x` gets `+ (settings.seamShift ?? 0) * dims.width`.
- `drawScreenshot()` becomes a thin wrapper: `drawScreenshotToContext(ctx, getCanvasDimensions(), getScreenshotImage(current), getScreenshotSettings())`. Delete `drawDeviceFrame` if it has no remaining callers.

- [ ] **Step 1:** Make `drawScreenshot()` delegate as above.
- [ ] **Step 2: Verify no regression.** Fixture 2D with baseline settings: both hashes equal baseline `"2d"`, and the main canvas (`canvas.toDataURL()` of slide 0 selected) visually matches the side render (screenshot both and compare).
- [ ] **Step 3:** Add the seam shift to `drawScreenshotToContext`.
- [ ] **Step 4: Verify.** `continueAcross:true, seamShift:0` → slide 0 hash still equals baseline. `seamShift:0.5` → phone centre moves right by `0.5 * dims.width` (check by screenshot: phone's right part is cut at the edge).
- [ ] **Step 5: Commit** — `git commit -am "Unify 2D device drawing and apply seam shift"`

---

### Task 4: Shared slide layers — continued background and incoming 2D phones

**Files:**
- Modify: `app.js:6730-6786` (`updateCanvas`), `app.js:6975-7032` (`renderScreenshotToCanvas`), `app.js:7623-7700` (`drawBackground`), `app.js:7941` (`drawNoise`)

**Interfaces:**
- Consumes: `getBackgroundSource`, `getIncomingSources` (Task 1); `drawScreenshotToContext` (Task 3); `renderThreeJSForScreenshot(targetCanvas, w, h, index, viewWindow)` (Task 5 — until then, skip 3D sources).
- Produces:
  - `drawSlideBackground(context, dims, index)` — gets `{sourceIndex, part, span}`; `context.save(); context.translate(-part * dims.width, 0); drawBackgroundToContext(context, { width: dims.width * span, height: dims.height }, source.background); context.restore();` then noise from the **source** background's `noise`/`noiseIntensity` via `drawNoiseToContext`.
  - `drawIncomingDevices(context, dims, index)` — for each `{sourceIndex, viewWindow}`: source slide `s`, `img = getScreenshotImage(s)`; if `!img` skip. 2D: `context.save(); context.translate(-viewWindow * dims.width, 0); drawScreenshotToContext(context, dims, img, s.screenshot); drawPopoutsToContext(context, dims, s.popouts || [], img, s.screenshot); context.restore();` 3D (when `s.screenshot.use3D && phoneModelLoaded`): `renderThreeJSForScreenshot(context.canvas, dims.width, dims.height, sourceIndex, viewWindow)` then the same translated popouts.

- [ ] **Step 1:** Implement both functions.
- [ ] **Step 2:** In `updateCanvas`, replace `drawBackground()` + `drawNoise()` with `drawSlideBackground(ctx, dims, state.selectedIndex)`, then call `drawIncomingDevices(ctx, dims, state.selectedIndex)` before the behind-screenshot elements. Do the same in `renderScreenshotToCanvas` with `index`. Delete `drawBackground` and `drawNoise` if no callers remain.
- [ ] **Step 3: Verify no regression** — fixture 2D, flags off: hashes equal baseline `"2d"`.
- [ ] **Step 4:** Set slide 0: `continueAcross:true, seamShift:0.5, rotation:8, perspective:5`, background gradient with two contrasting stops at angle 135, `continueToNext:true`. Slide 1: its own phone at `x:70, scale:50`.
- [ ] **Step 5: Verify the seam.** `spanFixture.seam(0)` `< 3` (noise off). Screenshot slides 0 and 1 side by side: one continuous phone and gradient; slide 1's own phone is drawn above the incoming one.
- [ ] **Step 6: Verify direction.** Set slide 1 `continueAcross:true, seamShift:-0.5` and slide 0 off: slide 1's phone appears on slide 0's right edge; `seam(0) < 3`.
- [ ] **Step 7: Verify edges and reorder.** 3 slides, slide 2 (last) `continueAcross:true, seamShift:0.5`: no error, slide 2 renders. Move slide 0 to the end via the list's drag-reorder: the overflow now lands on the new neighbor.
- [ ] **Step 8: Commit** — `git commit -am "Render continued background and incoming phones on neighboring slides"`

---

### Task 5: 3D — shared pivot transform, seam shift, view windows, Alt+drag

**Files:**
- Modify: `three-renderer.js:737-810` (`renderThreeJSToCanvas`), `three-renderer.js:813-973` (`renderThreeJSForScreenshot`), `three-renderer.js:~1096-1099` (Alt+drag)

**Interfaces:**
- Consumes: `seamShiftToWorldX` (Task 1).
- Produces:
  - `applyPhoneTransform(pivot, ss, config, aspect)` — sets scale, position (existing x/y formula + `basePositionOffset`) and rotation exactly as today; when `ss.continueAcross`, adds `seamShiftToWorldX(ss.seamShift ?? 0, threeCamera.fov, threeCamera.position.z, basePositionOffset.z, aspect)` to position.x. Both render functions use it (`aspect = width / height` of a single slide).
  - `renderThreeJSForScreenshot(targetCanvas, width, height, screenshotIndex, viewWindow = 0)` — when `viewWindow !== 0`: `threeCamera.aspect = (3 * width) / height; threeCamera.setViewOffset(3 * width, height, (viewWindow + 1) * width, 0, width, height); updateProjectionMatrix()` before rendering; `threeCamera.clearViewOffset()` and restore aspect after. `viewWindow === 0` path unchanged.

- [ ] **Step 1:** Extract `applyPhoneTransform` and use it in both functions.
- [ ] **Step 2: Verify no regression** — fixture 3D with baseline rotation, flags off: hashes equal baseline `"3d"`.
- [ ] **Step 3:** Add the `viewWindow` parameter; enable the 3D branch in `drawIncomingDevices` (Task 4).
- [ ] **Step 4:** Alt+drag: when `ss.continueAcross`, horizontal delta updates `ss.seamShift = clamp(ss.seamShift + deltaX * 0.002, -1, 1)` and refreshes `seam-shift`/`seam-shift-value`; vertical keeps the existing y behaviour. When off, behaviour unchanged.
- [ ] **Step 5: Verify own slide unchanged at shift 0** — `continueAcross:true, seamShift:0`: slide 0 hash equals baseline `"3d"[0]`.
- [ ] **Step 6: Verify the 3D seam.** Slide 0: 3D, `rotation3D {x:10, y:-20, z:5}`, `scale:85`, `continueAcross:true, seamShift:0.45`, continued gradient. `spanFixture.seam(0) < 6` (3D edges are anti-aliased). Screenshot both slides side by side: the phone's outline and screen content line up across the boundary with no change in angle. Repeat with slide 1 on a different `device3D` than slide 0.
- [ ] **Step 7: Commit** — `git commit -am "Render 3D phones across slides with matched perspective"`

---

### Task 6: Editor seam view and export

**Files:**
- Modify: `app.js:6788-6874` (`updateSidePreviews`), `app.js:8011-8170` (`exportCurrent`, `exportAllForLanguage`, `exportAllLanguages`)

**Interfaces:**
- Consumes: `isLinkedPair` (Task 1); `loadCachedPhoneModel(deviceType) -> Promise` (existing, three-renderer.js:465).
- Produces: `async ensureDeviceModelsLoaded() -> Promise<void>` — awaits `loadCachedPhoneModel` for every distinct `device3D` among slides with `use3D`, and waits until `phoneModelLoaded` is true if any slide uses 3D.

- [ ] **Step 1:** In `updateSidePreviews`, gap to the left preview = `0` when `isLinkedPair(prev, current)` else `10`; to the right = `0` when `isLinkedPair(current, next)` else `10`. Far previews: `farOffset = mainCanvasWidth / 2 + nearGap + mainCanvasWidth + farGap`, where `farGap` is `0` when the near and far slides are linked, else `10`.
- [ ] **Step 2: Verify.** Linked pair shows flush with no gap in the editor; changing slide 0's seam shift live-updates the right preview; unlinked neighbors keep the 10px gap.
- [ ] **Step 3:** Implement `ensureDeviceModelsLoaded` and `await` it at the start of `exportCurrent`, `exportAllForLanguage` and `exportAllLanguages`.
- [ ] **Step 4: Verify export with an unloaded neighbor model.** Reload page; slide 0 3D `device3D:'samsung'` (or the other available type) continuing into slide 1 which uses `'iphone'`; select slide 1 and immediately run `exportAllForLanguage('en')` with JSZip download intercepted (`browser_evaluate` overriding `URL.createObjectURL` to capture the blob, then `JSZip.loadAsync`): `screenshot-2.png` contains the incoming phone (compare against `renderSlide(1)` after load: identical hash).
- [ ] **Step 5: Verify multi-language.** Add language `de` with a different fixture image on slide 0; export all languages: in the `de` folder, slide 2's incoming phone shows the `de` image (sample a pixel inside the incoming phone's screen and compare with the `de` image colour at the same point).
- [ ] **Step 6:** Run `npm test` — all PASS. Fixture flags off: hashes still equal baseline for 2D and 3D.
- [ ] **Step 7: Commit** — `git commit -am "Show linked slides flush and wait for neighbor models on export"`
