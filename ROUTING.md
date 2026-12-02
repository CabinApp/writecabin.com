# Clean routes on the static host

For adding or updating posts, follow [BLOGGING.md](BLOGGING.md). On Windows, `.\scripts\build-site.cmd` selects the available runtimes and rebuilds the site.

Run `python scripts/build_routes.py` after changing page HTML or adding or editing a post in `blog/`. The build uses Node.js and the bundled Marked renderer to include every blog card and full article in the HTML, so reading does not wait for JavaScript or Markdown requests. Set `NODE_BINARY` or pass `--node /path/to/node` if Node is not on PATH. No package install is required. Commit `blog.html`, the generated directories and `js/routes.js` with the sources. No server rewrite configuration is required: each known clean route has a static index document. GitHub Pages serves the root `404.html` with a 404 response for unknown paths.

`js/router.js` intercepts ordinary internal navigation, loads page content without reloading the document, manages titles/styles, and restores history scroll positions. Page scopes dispose animation, observers, event handlers, and WebGL resources. Roadmap deliberately uses native document navigation to preserve its existing world and Lenis lifecycle.

`/bouncy-buttons.html` is a standalone demo; the SPA preserves its `.html` path and uses native document navigation to keep its inline styles and script intact.

Legacy `.html` URLs and `/blog?post=slug` links normalize to clean paths. Articles use `/blog/slug`. Modified clicks and external links retain native behavior. The light 404 has no navigation bar and offers home/back actions.

Preview with `python scripts/serve.py --port 8766`; this serves the same custom 404 for invalid direct requests.

Browser regression checks: start the preview on port 8766, then run `node scripts/check-browser.cjs` with Playwright available. Optional `PLAYWRIGHT_MODULE` and `CHROMIUM_PATH` variables select an existing installation. Checks cover forward and reverse home video scrubbing, mobile renditions, video and poster fallback, article clicks, scroll restoration, repeated scene disposal, Roadmap navigation, reduced motion, model-load failure, and direct 404 status. The preview server supports byte ranges for cinematic media.
