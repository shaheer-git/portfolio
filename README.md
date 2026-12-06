# Mohammed Shaheer — Portfolio

A black-and-white, one-page portfolio with glass panels, GSAP scroll animation and a Three.js background (slow-motion grey smoke on every section, plus particles that form a rippling wave from About to Stack and open into a starfield at Contact).

It is a hand-written static site (HTML, CSS and JS) bundled with esbuild. There's no framework and no third-party requests, so it loads fast on any static host or CDN.

## Run it

You need Node.js 18 or newer.

```powershell
npm install
```

```powershell
npm run dev
```

Open http://localhost:5173. Files in `src/` rebuild on save, so refresh to see changes.

```powershell
npm run build
```

This writes the finished site to `dist/` and prints what a first visit downloads. `npm run preview` does the same build, minified, and serves it.

## What loads, and when

| When | What | Gzipped |
| --- | --- | --- |
| First paint | HTML with the CSS inlined | ~10 KB |
| First paint | `main.js` (GSAP + ScrollTrigger + page motion) | ~45 KB |
| First paint | Archivo variable font, Latin set, preloaded | 88 KB |
| First paint | Portrait (480 / 720 / 960 px WebP; the browser picks one) | 10–29 KB |
| After the page has loaded and gone idle | `scene.js` (Three.js smoke + particles) | ~128 KB |

- The background canvas fades in when it's ready, so it never delays the first paint.
- Phones get fewer particles and a lower resolution.
- If a device can't keep up, the scene lowers its own resolution, up to twice.
- With **Data Saver** on, the scene is skipped.

## Change things

| What | Where |
| --- | --- |
| Text, projects, links | `src/index.html` |
| Colours, spacing, type, glass | `src/css/styles.css` (tokens at the top; glass is the `.glass` class) |
| Smoke strength | `data-smoke="0.6"` on `.page-wrapper` in `src/index.html`. `0` is off and `1` is dense. |
| Scroll / intro animation | `src/js/main.js`. Every hook is a `data-*` attribute: `data-rise`, `data-fade`, `data-stagger`, `data-card`, `data-fill`, `data-draw`, `data-count`, `data-big`, `data-magnet`, `data-tilt`. |
| Particle shapes per section | `F` and `P` in `src/js/scene.js` (one entry per section: Hero, About, Work, Experience, Stack, Contact) |
| Portrait | Replace `src/assets/portrait-480/720/960.webp` (480 × 580 ratio). The original is in `design-source/`. |

Motion is switched off for visitors whose system asks for reduced motion. Add `?motion=off` to the URL to see the page that way.

## Deploy

Upload the `dist/` folder to any static host. All of these are free for a site like this:

- **Netlify**: connect the repo and it deploys on every push. `netlify.toml` already sets the build command (`npm run build`), the publish directory (`dist`) and Node 20. You can also drag a built `dist/` onto app.netlify.com/drop.
- **Cloudflare Pages**: build command `npm run build`, output directory `dist`.
- **Vercel**: framework "Other", build command `npm run build`, output directory `dist`.

`dist/_headers` caches the hashed JS and the font for a year (Netlify and Cloudflare Pages read it). HTML isn't cached long, so a new deploy shows straight away.

## Project layout

```
src/
  index.html          page markup (Webflow-style class names: block_element)
  css/styles.css      all styles, inlined into the page at build
  js/main.js          GSAP + ScrollTrigger motion, loads scene.js lazily
  js/scene.js         Three.js smoke + particles
  assets/             portrait sizes, self-hosted font
scripts/
  build.mjs           esbuild bundle, CSS inline, asset copy, size report
  serve.mjs           local static server (localhost only)
design-source/        original portrait (not shipped)
```
