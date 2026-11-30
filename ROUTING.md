# Clean routes on the static host

For adding or updating posts, follow [BLOGGING.md](BLOGGING.md). On Windows, `.\scripts\build-site.cmd` selects the available runtimes and rebuilds the site.

Run `python scripts/build_routes.py` after changing page HTML or adding or editing a post in `blog/`. The build uses Node.js and the bundled Marked renderer to include every blog card and full article in the HTML, so reading does not wait for JavaScript or Markdown requests. Set `NODE_BINARY` or pass `--node /path/to/node` if Node is not on PATH. No package install is required. Commit `blog.html`, the generated directories and `js/routes.js` with the sources. No server rewrite configuration is required: each known clean route has a static index document. GitHub Pages serves the root `404.html` with a 404 response for unknown paths.

`js/router.js` intercepts ordinary internal navigation, loads page content without reloading the document, manages metadata and styles, and restores history scroll positions. Page scopes release animation frames, observers, event handlers, WebGL contexts, and scene resources when a visitor leaves a page.

`/bouncy-buttons.html` is a standalone demo; the SPA preserves its `.html` path and uses native document navigation to keep its inline styles and script intact.

Legacy `.html` URLs and `/blog?post=slug` links normalize to clean paths. Articles use `/blog/slug`. Modified clicks and external links retain native behavior. Unknown URLs show the forest 404 with primary navigation and home/back actions.

Preview with `python scripts/serve.py --port 8766`; this serves the same custom 404 for invalid direct requests.

## Three-dimensional scenes

The home camera follows the lake, landing, sliding doors, and desk in one scene. Roadmap derives its terrain, gravel path, and physical signposts from the same coordinates. About retains the original editable Blender workbench and its exported GLB. The scenes share the original vendored Three.js runtime and have no runtime CDN dependencies.

Camera tracks and geometry are authored in `js/spatial/`. The WebP assets in `assets/spatial/` are surface color and relief maps, foliage, and fallback renders. The laptop, notebook, and sign faces are textures painted from page content. The home notebook reads the same local draft as the browser writing form.

Browser regression checks: start the preview on port 8766, then run `node scripts/check-browser.cjs` with Playwright available. Optional `PLAYWRIGHT_MODULE` and `CHROMIUM_PATH` variables select an existing installation. Checks measure the home camera crossing the lake and entering the cabin, the mountain camera climbing past signposts, and the About camera moving between the original desk objects. They also cover local writing and export, article features and URLs, reduced motion, WebGL failure, and direct 404 recovery.
