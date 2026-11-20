// Pure helpers for phones and backgrounds that continue across adjacent slides.
// Loaded as a browser global (index.html) and as a CommonJS module (tests).
(function (root) {
    const continuesAcross = (s) => s?.screenshot?.continueAcross === true;
    const continuesBackground = (s) => s?.background?.continueToNext === true;

    // Neighbors whose phone overflows onto slide `index`. `viewWindow` is which
    // third of the source slide's three-slides-wide view this slide shows.
    function getIncomingSources(screenshots, index) {
        const sources = [];
        if (index - 1 >= 0 && continuesAcross(screenshots[index - 1])) {
            sources.push({ sourceIndex: index - 1, viewWindow: 1 });
        }
        if (index + 1 < screenshots.length && continuesAcross(screenshots[index + 1])) {
            sources.push({ sourceIndex: index + 1, viewWindow: -1 });
        }
        return sources;
    }

    // Whether slide `index`'s background really continues onto index+1: its own
    // flag only counts when it has a next slide and isn't itself inheriting.
    function backgroundContinues(screenshots, index) {
        let effective = false;
        for (let i = 0; i <= index; i++) {
            effective = continuesBackground(screenshots[i]) && !effective && i + 1 < screenshots.length;
        }
        return effective;
    }

    // Which slide's background to draw on slide `index`, which part of the
    // strip it shows, and how many slides wide the strip is.
    function getBackgroundSource(screenshots, index) {
        if (index - 1 >= 0 && backgroundContinues(screenshots, index - 1)) {
            return { sourceIndex: index - 1, part: 1, span: 2 };
        }
        if (backgroundContinues(screenshots, index)) {
            return { sourceIndex: index, part: 0, span: 2 };
        }
        return { sourceIndex: index, part: 0, span: 1 };
    }

    function canContinueBackground(screenshots, index) {
        if (index + 1 >= screenshots.length) return false;
        return !(index - 1 >= 0 && backgroundContinues(screenshots, index - 1));
    }

    // True when slides `leftIndex` and `leftIndex + 1` share a seam.
    function isLinkedPair(screenshots, leftIndex) {
        const left = screenshots[leftIndex];
        const right = screenshots[leftIndex + 1];
        if (!left || !right) return false;
        return continuesAcross(left) || continuesAcross(right) || backgroundContinues(screenshots, leftIndex);
    }

    // World-space distance equal to `seamShift` slide widths at the object's depth.
    function seamShiftToWorldX(seamShift, fovDeg, cameraZ, objectZ, aspect) {
        if (!seamShift) return 0;
        const visibleHeight = 2 * Math.tan((fovDeg / 2) * Math.PI / 180) * (cameraZ - objectZ);
        return seamShift * visibleHeight * aspect;
    }

    function formatSeamShift(value) {
        const fixed = Math.abs(value).toFixed(2);
        if (Number(fixed) === 0) return '0.00 slides';
        return (value > 0 ? '+' : '-') + fixed + ' slides';
    }

    // Mean absolute RGB difference between left's last column and right's first.
    function seamColumnDiff(left, right) {
        const rows = Math.min(left.height, right.height);
        let total = 0;
        for (let y = 0; y < rows; y++) {
            const li = (y * left.width + left.width - 1) * 4;
            const ri = (y * right.width) * 4;
            for (let c = 0; c < 3; c++) total += Math.abs(left.data[li + c] - right.data[ri + c]);
        }
        return rows ? total / (rows * 3) : 0;
    }

    // Settings that describe how a slide joins its neighbors. They are layout,
    // not style, so copying a style between slides must not move them.
    const SPAN_SCREENSHOT_KEYS = ['continueAcross', 'seamShift'];
    const SPAN_BACKGROUND_KEYS = ['continueToNext'];

    // Put `previous`'s values for `keys` back onto `copied` (deleting keys
    // `previous` didn't have). Returns `copied`.
    function keepSpanLayout(copied, previous, keys) {
        for (const key of keys) {
            if (previous && key in previous) copied[key] = previous[key];
            else delete copied[key];
        }
        return copied;
    }

    const api = {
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
    };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else Object.assign(root, api);
})(this);
