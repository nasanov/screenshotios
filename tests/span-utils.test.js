const test = require('node:test');
const assert = require('node:assert/strict');
const {
    getIncomingSources,
    getBackgroundSource,
    canContinueBackground,
    isLinkedPair,
    backgroundContinues,
    seamShiftToWorldX,
    formatSeamShift,
    seamColumnDiff,
    keepSpanLayout,
    SPAN_SCREENSHOT_KEYS,
    SPAN_BACKGROUND_KEYS,
} = require('../span-utils.js');

const slide = ({ across, bg } = {}) => ({
    screenshot: across === undefined ? {} : { continueAcross: across },
    background: bg === undefined ? {} : { continueToNext: bg },
});

test('getIncomingSources: left neighbor continuing lands in its right window', () => {
    const s = [slide({ across: true }), slide(), slide()];
    assert.deepEqual(getIncomingSources(s, 1), [{ sourceIndex: 0, viewWindow: 1 }]);
});

test('getIncomingSources: a slide never receives its own phone', () => {
    const s = [slide({ across: true }), slide(), slide()];
    assert.deepEqual(getIncomingSources(s, 0), []);
});

test('getIncomingSources: right neighbor continuing lands in its left window', () => {
    const s = [slide(), slide({ across: true })];
    assert.deepEqual(getIncomingSources(s, 0), [{ sourceIndex: 1, viewWindow: -1 }]);
});

test('getIncomingSources: both neighbors, left first', () => {
    const s = [slide({ across: true }), slide(), slide({ across: true })];
    assert.deepEqual(getIncomingSources(s, 1), [
        { sourceIndex: 0, viewWindow: 1 },
        { sourceIndex: 2, viewWindow: -1 },
    ]);
});

test('getIncomingSources: single slide has no neighbors', () => {
    assert.deepEqual(getIncomingSources([slide({ across: true })], 0), []);
});

test('getIncomingSources: slides without a screenshot object are ignored', () => {
    assert.deepEqual(getIncomingSources([{}, {}], 1), []);
});

test('getBackgroundSource: inherits from a previous slide that continues', () => {
    const s = [slide({ bg: true }), slide()];
    assert.deepEqual(getBackgroundSource(s, 1), { sourceIndex: 0, part: 1, span: 2 });
});

test('getBackgroundSource: own continuation spans into the next slide', () => {
    const s = [slide({ bg: true }), slide()];
    assert.deepEqual(getBackgroundSource(s, 0), { sourceIndex: 0, part: 0, span: 2 });
});

test('getBackgroundSource: own continuation on the last slide has nothing to span into', () => {
    const s = [slide(), slide({ bg: true })];
    assert.deepEqual(getBackgroundSource(s, 1), { sourceIndex: 1, part: 0, span: 1 });
});

test('getBackgroundSource: inheritance wins over own continuation', () => {
    const s = [slide({ bg: true }), slide({ bg: true }), slide()];
    assert.deepEqual(getBackgroundSource(s, 1), { sourceIndex: 0, part: 1, span: 2 });
});

test('getBackgroundSource: after an inheriting slide, the next slide keeps its own background', () => {
    const s = [slide({ bg: true }), slide({ bg: true }), slide()];
    assert.deepEqual(getBackgroundSource(s, 2), { sourceIndex: 2, part: 0, span: 1 });
});

test('getBackgroundSource: plain slide uses its own background', () => {
    assert.deepEqual(getBackgroundSource([slide(), slide()], 1), { sourceIndex: 1, part: 0, span: 1 });
});

test('canContinueBackground: false on the last slide', () => {
    assert.equal(canContinueBackground([slide(), slide()], 1), false);
});

test('canContinueBackground: false when the previous slide continues into it', () => {
    assert.equal(canContinueBackground([slide({ bg: true }), slide(), slide()], 1), false);
});

test('canContinueBackground: true otherwise', () => {
    assert.equal(canContinueBackground([slide(), slide(), slide()], 1), true);
});

test('isLinkedPair: left phone continuing links the pair', () => {
    assert.equal(isLinkedPair([slide({ across: true }), slide()], 0), true);
});

test('isLinkedPair: right phone continuing links the pair', () => {
    assert.equal(isLinkedPair([slide(), slide({ across: true })], 0), true);
});

test('isLinkedPair: left background continuing links the pair', () => {
    assert.equal(isLinkedPair([slide({ bg: true }), slide()], 0), true);
});

test('isLinkedPair: right background continuing does not link to the left', () => {
    assert.equal(isLinkedPair([slide(), slide({ bg: true })], 0), false);
});

test('isLinkedPair: missing sub-objects are not linked', () => {
    assert.equal(isLinkedPair([{}, {}], 0), false);
});

test('isLinkedPair: an inheriting slide\'s own background flag does not link it onward', () => {
    assert.equal(isLinkedPair([slide({ bg: true }), slide({ bg: true }), slide()], 1), false);
});

test('backgroundContinues: a slide inheriting its background does not continue it', () => {
    const s = [slide({ bg: true }), slide({ bg: true }), slide()];
    assert.equal(backgroundContinues(s, 0), true);
    assert.equal(backgroundContinues(s, 1), false);
});

test('backgroundContinues: alternates along a chain of flags', () => {
    const s = [slide({ bg: true }), slide({ bg: true }), slide({ bg: true }), slide()];
    assert.deepEqual([0, 1, 2, 3].map((i) => backgroundContinues(s, i)), [true, false, true, false]);
});

test('backgroundContinues: false on the last slide even when flagged', () => {
    assert.equal(backgroundContinues([slide(), slide({ bg: true })], 1), false);
});

test('seamShiftToWorldX: one slide width at the object depth', () => {
    const expected = 0.5 * 2 * Math.tan((35 / 2) * Math.PI / 180) * 6 * 0.5;
    assert.ok(Math.abs(seamShiftToWorldX(0.5, 35, 6, 0, 0.5) - expected) < 1e-9);
});

test('seamShiftToWorldX: zero shift is zero', () => {
    assert.equal(seamShiftToWorldX(0, 35, 6, 0, 0.5), 0);
});

test('formatSeamShift: signed, two decimals, unit', () => {
    assert.equal(formatSeamShift(0.45), '+0.45 slides');
    assert.equal(formatSeamShift(-0.3), '-0.30 slides');
    assert.equal(formatSeamShift(0), '0.00 slides');
});

const img = (w, h, pixel) => {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const [r, g, b] = pixel(x, y);
        const i = (y * w + x) * 4;
        data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255;
    }
    return { width: w, height: h, data };
};

test('seamColumnDiff: matching touching columns give 0', () => {
    const left = img(2, 1, (x) => (x === 1 ? [10, 20, 30] : [200, 200, 200]));
    const right = img(2, 1, (x) => (x === 0 ? [10, 20, 30] : [0, 0, 0]));
    assert.equal(seamColumnDiff(left, right), 0);
});

test('seamColumnDiff: touching columns differing by 30 give 30', () => {
    const left = img(2, 1, () => [100, 100, 100]);
    const right = img(2, 1, () => [130, 130, 130]);
    assert.equal(seamColumnDiff(left, right), 30);
});

test('keepSpanLayout: restores the target slide\'s own layout values over copied ones', () => {
    const copied = { scale: 80, continueAcross: true, seamShift: 0.5 };
    const previous = { scale: 60, continueAcross: false, seamShift: 0 };
    assert.deepEqual(keepSpanLayout(copied, previous, SPAN_SCREENSHOT_KEYS), { scale: 80, continueAcross: false, seamShift: 0 });
});

test('keepSpanLayout: removes copied layout keys the target never had', () => {
    assert.deepEqual(keepSpanLayout({ type: 'solid', continueToNext: true }, {}, SPAN_BACKGROUND_KEYS), { type: 'solid' });
});
