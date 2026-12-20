# Modelage

**De la motte d'argile à l'œuvre.** Describe a sculpture, or give a reference
image, and Modelage imagines the finished clay piece, then works backwards to
show four stages of its making:

1. **Masse initiale / First mass**: one lump with the overall silhouette and no detail
2. **Structure**: crude geometric blocks pressed together, with the pose in place
3. **Émergence / Emergence**: the forms merge and details start to appear
4. **Œuvre finale / Finished work**: the completed sculpture

The finished work is generated first. Stages I–III are edits of it, so the
subject, pose, camera and lighting stay consistent across all four.

Live at **https://mco.dev/modelage/**. This is a rewrite of
[Modélisateur](https://github.com/mco-gh/modeler) (migal.netlify.app).

## Features

- French by default, with English, Spanish and German one tap away (saved per browser); the text is in `i18n.js`, and `node build/check-i18n.mjs` finds missing translations
- Text description with idea chips, or a reference image (upload, drag and drop, or paste)
- Choice of clay: grey clay, terracotta or white stoneware
- Full-screen viewer with arrows, swipe, per-image download, and a slideshow of the progression
- PDF export of all four stages
- Retry for any stage that fails
- Recent works kept in this browser (IndexedDB, last 12)
- Light, dark or system appearance; installable PWA

## Image engines

The images come straight from the browser, using the user's own API key, which
is kept in `localStorage` and sent only to the provider:

- **OpenAI GPT Image 2.6 Sunburst** (default): `gpt-image-2.6-sunburst` via
  `/v1/images/generations` and `/v1/images/edits`. In November 2026 it was at or
  near the top of the image-editing leaderboards, which matters here because three
  of the four stages are edits.
- **Google Gemini 3 Pro Image**: `gemini-3-pro-image-preview`, the original app's engine.

Add `?demo` to the URL to try the whole flow with locally drawn placeholder
images and no key.

## Development

Static HTML/CSS/JS modules with no build step. Serve the folder with any static server:

```sh
python3 -m http.server 8000
```

- `vendor/jspdf.umd.min.js` is jsPDF 2.5.2. To upgrade it: `cd build && npm install && npm run vendor`.
- App icons: edit `icons/icon.svg` and `build/icons/full-bleed.svg`, then run `bash build/icons/render.sh`.
- Bump `VERSION` in `sw.js` whenever a cached file changes.

## License

Code by Marc Cohen is licensed under the [Apache License 2.0](LICENSE). If you
redistribute it or build on it, keep the [NOTICE](NOTICE) file with your copy, as the
license requires. I'd also appreciate a credit in your README and on any website or app
you make from it, such as: *Based on [Modelage](https://github.com/mco-gh/modelage) by Marc Cohen.*
Third-party code and data keep their own licenses, as noted above and in `vendor/`.

© 2026 Marc Cohen
