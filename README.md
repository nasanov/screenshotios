<img src="assets/icon.svg" width="64" height="64" alt="">

# screenshotios

Create App Store and Google Play marketing screenshots in your browser. No account, no build step, and your projects stay on your machine.

## Features

- **Output sizes:** iPhone (5.5", 6.5", 6.7", 6.9"), iPad, Android phones and tablets, web and social images, or a custom size.
- **Backgrounds:** gradients with draggable color stops, solid colors, or images, with optional blur, overlay and noise.
- **Devices:** 2D screenshots with shadow, border and rotation, or 3D iPhone 15 Pro Max and Samsung Galaxy S25 Ultra models you can drag to rotate. Position presets include centered, bleed, tilt and perspective.
- **Phones across slides:** one phone can span two neighboring slides, with a continuous background, the way many App Store listings show it.
- **Text:** headline and subheadline from 1500+ Google Fonts, with vertical and horizontal offsets.
- **Languages:** headlines in many languages, AI translation (Claude, OpenAI or Google, using your own API key), and localized screenshots detected from filenames like `home_de.png`.
- **Export:** one PNG, or a ZIP of every slide in one or all languages.
- **Projects:** saved automatically in your browser (IndexedDB), with backup export and import as JSON.

## Run locally

The app needs a local web server; opening `index.html` directly breaks saving.

```bash
npm start            # python3 -m http.server 8000
# or
npx serve .
```

Then open http://localhost:8000.

## Tests

```bash
npm test
```

## Credits

Based on [appscreen](https://github.com/YUZU-Hub/appscreen) by [YuzuHub](https://yuzuhub.com). MIT licensed; see [LICENSE](LICENSE).
