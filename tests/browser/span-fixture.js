// Dev-only helper for checking slide rendering in a browser (e.g. Playwright).
// Not loaded by index.html. Inject into a running app page, then use
// window.spanFixture. It replaces the current project's slides, so run it in
// a throwaway browser profile.
(function () {
    function makeTestImage(width, height) {
        const c = document.createElement('canvas');
        c.width = width;
        c.height = height;
        const g = c.getContext('2d');
        const colors = ['#e63946', '#f1c453', '#2a9d8f', '#264653', '#8338ec', '#ff006e'];
        const stripe = width / colors.length;
        colors.forEach((col, i) => {
            g.fillStyle = col;
            g.fillRect(i * stripe, 0, stripe + 1, height);
        });
        g.strokeStyle = '#ffffff';
        g.lineWidth = 12;
        for (let d = -height; d < width + height; d += 160) {
            g.beginPath();
            g.moveTo(d, 0);
            g.lineTo(d + height, height);
            g.stroke();
        }
        return new Promise((resolve) => {
            const src = c.toDataURL('image/png');
            const img = new Image();
            img.onload = () => resolve({ img, src });
            img.src = src;
        });
    }

    function waitFor(predicate, timeoutMs = 15000) {
        return new Promise((resolve, reject) => {
            const start = Date.now();
            (function poll() {
                if (predicate()) return resolve();
                if (Date.now() - start > timeoutMs) return reject(new Error('waitFor timed out'));
                setTimeout(poll, 50);
            })();
        });
    }

    async function setup({ count = 2, use3D = false } = {}) {
        state.screenshots.length = 0;
        state.selectedIndex = 0;
        const { img, src } = await makeTestImage(1290, 2796);
        for (let i = 0; i < count; i++) {
            createNewScreenshot(img, src, `fixture-${i + 1}.png`, 'en');
        }
        state.selectedIndex = 0;
        showThreeJS(use3D);
        if (use3D) {
            state.screenshots.forEach((s) => { s.screenshot.use3D = true; s.screenshot.device3D = 'iphone'; });
            await waitFor(() => phoneModelLoaded);
            updateScreenTexture();
        }
        updateCanvas();
    }

    function renderSlide(index) {
        const dims = getCanvasDimensions();
        const c = document.createElement('canvas');
        renderScreenshotToCanvas(index, c, c.getContext('2d'), dims, 1);
        return c.getContext('2d').getImageData(0, 0, dims.width, dims.height);
    }

    async function hashSlide(index) {
        const digest = await crypto.subtle.digest('SHA-256', renderSlide(index).data);
        return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
    }

    // Hash of the main editor canvas (the path export uses) for slide `index`.
    async function hashMain(index) {
        state.selectedIndex = index;
        updateCanvas();
        const c = document.getElementById('preview-canvas');
        const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
        const digest = await crypto.subtle.digest('SHA-256', data);
        return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
    }

    // The fixed scenario the baseline hashes in baseline-hashes.json come from:
    // two slides, slide 0 tilted, all span flags off.
    async function baseline(use3D) {
        await setup({ use3D });
        if (use3D) state.screenshots[0].screenshot.rotation3D = { x: 10, y: -20, z: 5 };
        else Object.assign(state.screenshots[0].screenshot, { rotation: 8, perspective: 5 });
        updateCanvas();
        return {
            side: [await hashSlide(0), await hashSlide(1)],
            main: [await hashMain(0), await hashMain(1)],
        };
    }

    // Bytes that differ between drawScreenshot() (main path) and
    // drawScreenshotToContext() on the same canvas. Must be 0 once unified.
    function mainVsContextDiff(index) {
        state.selectedIndex = index;
        updateCanvas();
        const c = document.getElementById('preview-canvas');
        const g = c.getContext('2d');
        const dims = getCanvasDimensions();
        g.clearRect(0, 0, c.width, c.height);
        drawScreenshot();
        const a = g.getImageData(0, 0, c.width, c.height).data;
        g.clearRect(0, 0, c.width, c.height);
        drawScreenshotToContext(g, dims, getScreenshotImage(state.screenshots[index]), getScreenshotSettings());
        const b = g.getImageData(0, 0, c.width, c.height).data;
        let n = 0;
        for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++;
        updateCanvas();
        return n;
    }

    // Count of bytes differing by more than 10 levels (anti-aliasing of rotated
    // images varies slightly with position) between slide `index` rendered with seamShift
    // `shift` and the unshifted render moved right by shift * width pixels.
    // Uses a solid background so only the phone moves.
    function shiftMismatch(index, shift) {
        const s = state.screenshots[index];
        const saved = { bg: JSON.stringify(s.background), ss: JSON.stringify(s.screenshot) };
        s.background.type = 'solid';
        s.background.solid = '#202020';
        s.screenshot.continueAcross = true;
        s.screenshot.seamShift = 0;
        const a = renderSlide(index);
        s.screenshot.seamShift = shift;
        const b = renderSlide(index);
        s.background = JSON.parse(saved.bg);
        s.screenshot = JSON.parse(saved.ss);
        const dx = Math.round(shift * a.width);
        let n = 0;
        for (let y = 0; y < a.height; y++) {
            for (let x = Math.max(0, dx); x < Math.min(a.width, a.width + dx); x++) {
                const ib = (y * a.width + x) * 4, ia = (y * a.width + x - dx) * 4;
                for (let c = 0; c < 4; c++) if (Math.abs(a.data[ia + c] - b.data[ib + c]) > 10) n++;
            }
        }
        return n;
    }

    // Slide 0's tilted phone continues onto slide 1 with a continued, contrasting
    // gradient; slide 1 keeps its own smaller phone.
    async function spanScenario({ use3D = false } = {}) {
        await setup({ use3D });
        const s0 = state.screenshots[0];
        Object.assign(s0.screenshot, { continueAcross: true, seamShift: 0.5 });
        if (use3D) Object.assign(s0.screenshot, { rotation3D: { x: 10, y: -20, z: 5 }, scale: 85, seamShift: 0.45 });
        else Object.assign(s0.screenshot, { rotation: 8, perspective: 5 });
        Object.assign(s0.background, {
            type: 'gradient',
            continueToNext: true,
            gradient: { angle: 135, stops: [{ color: '#ff5500', position: 0 }, { color: '#0033ff', position: 100 }] },
        });
        Object.assign(state.screenshots[1].screenshot, { x: 70, scale: 50 });
        updateCanvas();
    }

    // Rows of slide index+1's first column that change when slide index stops
    // continuing across, i.e. how much of the incoming phone reaches the seam.
    function incomingRows(index) {
        const ss = state.screenshots[index].screenshot;
        const withPhone = renderSlide(index + 1);
        ss.continueAcross = false;
        const without = renderSlide(index + 1);
        ss.continueAcross = true;
        let rows = 0;
        for (let y = 0; y < withPhone.height; y++) {
            const i = y * withPhone.width * 4;
            if (Math.abs(withPhone.data[i] - without.data[i]) + Math.abs(withPhone.data[i + 1] - without.data[i + 1]) + Math.abs(withPhone.data[i + 2] - without.data[i + 2]) > 30) rows++;
        }
        return rows;
    }

    // Run an export function with the download intercepted; resolves to the
    // ZIP's files as { name: ImageData }.
    async function captureExport(run) {
        let blob = null;
        const origCreate = URL.createObjectURL;
        const origClick = HTMLAnchorElement.prototype.click;
        URL.createObjectURL = (b) => { blob = b; return origCreate.call(URL, b); };
        HTMLAnchorElement.prototype.click = function () {};
        try {
            await run();
            await waitFor(() => blob, 30000);
        } finally {
            URL.createObjectURL = origCreate;
            HTMLAnchorElement.prototype.click = origClick;
        }
        const zip = await JSZip.loadAsync(blob);
        const files = {};
        for (const name of Object.keys(zip.files)) {
            if (zip.files[name].dir) continue;
            const png = await zip.files[name].async('blob');
            const bmp = await createImageBitmap(png);
            const c = document.createElement('canvas');
            c.width = bmp.width;
            c.height = bmp.height;
            c.getContext('2d').drawImage(bmp, 0, 0);
            files[name] = c.getContext('2d').getImageData(0, 0, c.width, c.height);
        }
        return files;
    }

    // Run exportCurrent() with the download intercepted; resolves to ImageData.
    async function captureExportCurrent() {
        let href = null;
        const origClick = HTMLAnchorElement.prototype.click;
        HTMLAnchorElement.prototype.click = function () { href = this.href; };
        try {
            await exportCurrent();
            await waitFor(() => href, 30000);
        } finally {
            HTMLAnchorElement.prototype.click = origClick;
        }
        const bmp = await createImageBitmap(await (await fetch(href)).blob());
        const c = document.createElement('canvas');
        c.width = bmp.width;
        c.height = bmp.height;
        c.getContext('2d').drawImage(bmp, 0, 0);
        return c.getContext('2d').getImageData(0, 0, c.width, c.height);
    }

    async function hashImage(imageData) {
        const digest = await crypto.subtle.digest('SHA-256', imageData.data);
        return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
    }

    function seam(index) {
        return seamColumnDiff(renderSlide(index), renderSlide(index + 1));
    }

    window.spanFixture = { setup, renderSlide, hashSlide, hashMain, baseline, mainVsContextDiff, shiftMismatch, spanScenario, incomingRows, captureExport, captureExportCurrent, hashImage, seam, waitFor };
})();
