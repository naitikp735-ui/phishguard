# PhishGuard — "Signal Room" prototype

A hackathon showcase for **PhishGuard**, a concept tool that explains a link's warning signs in plain language. The site pairs a dark, radar-room visual identity with a live demo dashboard, a procedural Three.js hero, a five-step "anatomy of a verdict" story, and a Phase 2 architecture + roadmap.

**Live demo:** https://naitikp735-ui.github.io/phishguard/ — rebuilt and deployed from `main` by GitHub Actions (GitHub Pages).

> **Simulated only.** PhishGuard is a visual prototype, not a security product. Every verdict, score, confidence value, signal and ledger entry is illustrative. The demo never opens, fetches, resolves, crawls or scans the URL you type, and it makes **zero network requests** while analyzing.

---

## Run it

Requires Node.js 20.19+ (developed on Node 24) and npm.

```bash
npm install
npm run dev        # http://127.0.0.1:5173
```

Production build + local preview:

```bash
npm run build
npm run preview    # http://127.0.0.1:4173
```

Tests (deterministic analyzer):

```bash
npm test           # node --test → 14/14 passing
```

All fonts are bundled locally through `@fontsource` packages and the build is fully static (`dist/`). There are no runtime CDN calls.

---

## What's on the page

| Section | What it does |
| --- | --- |
| **Hero — "Know before you click."** | Headline + intro, plus a procedural Three.js scene: shader globe with a dot-matrix shell and atmosphere, connecting arcs carrying travelling packets, tilted orbit rings and a sweeping shader radar disc. DOM annotation cards and telemetry frame it. If WebGL fails or the context is lost, a static inline SVG illustration takes over (`.is-fallback`). |
| **Marquee** | Rotating strip of prototype labels between hero and demo. |
| **Live demo** (`#demo`) | URL input + **Analyze link**, three sample chips (Safe / Suspicious / Phishing), busy veil, inline validation, and a result card with verdict pill, 270° risk gauge, confidence bar, plain-language summary and weighted signal list. Side panel: session stats + a 12-entry scan ledger saved in `localStorage`, where any entry can be reopened. |
| **How it works** (`#how-it-works`) | Five steps (URL received → Normalised → Signals inspected → Risk scored → Verdict issued). On desktop the left "verdict stack" assembles in sync with the active step via ScrollTrigger; on smaller screens the steps read as a plain vertical list. |
| **Architecture** (`#architecture`) | Phase 2 reference blueprint (browser client → PhishGuard API → threat intelligence / heuristics / isolated sandbox / ML), the `scanUrl()` swap-seam snippet, and non-negotiables for a real build. |
| **Roadmap** (`#roadmap`) | Four phases from this prototype through real parsing, live reputation, and detonation/ML — clearly marked as plans. |
| **Footer + ribbon** | Final CTA, site links, disclaimer, and a fixed bottom ribbon that keeps "simulated results only" on screen at all times. |

### Demo behaviour worth knowing

- **First visit:** the safe sample runs automatically after ~0.4 s so the dashboard opens with a worked example.
- **Returning visit:** the newest saved ledger entry is shown without re-scanning or adding duplicates.
- **Same link in, same verdict out:** results depend only on the normalized URL. The ledger allows re-scanning duplicates (each is its own scan), and `Clear` wipes the ledger, stats and result card.
- **Validation:** empty input, whitespace, non-http(s) schemes, single-label hosts and malformed domains produce inline, announced errors — no scan runs.
- **Keyboard:** the whole flow (chips, input, ledger entries, clear, mobile menu, skip link) is operable without a mouse; reopening a ledger entry keeps focus on that entry.

---

## Simulated vs. real

| Part | Status |
| --- | --- |
| URL→result engine (`src/lib/analyzer.js`) | **Simulated.** Pure function: normalise the address, collect structural signals, add a hash-seeded "reputation pulse", clamp the sum. |
| Reputation pulse | **Simulated.** An FNV-1a hash of the normalized URL mapped to `1–8` points. No threat feed, blocklist or API is queried. |
| Confidence | **Simulated.** Derived from the score's distance to the nearest verdict boundary plus hash bits (rounded, 72–97%). |
| "Network calls 0" claim | **Real.** The scan path makes no requests; the value is static copy and was verified in-browser. |
| Form validation | **Real** client-side validation of URL shape (not a check of whether the site exists or is safe). |
| Ledger + stats | **Real** browser `localStorage` (`phishguard.demo.ledger.v1`), validated on read, capped at 12, local to the device. |
| Three.js hero, motion, layout, a11y | **Real** code — this is the actual product surface being pitched. |
| Architecture, roadmap, Phase 2 backend | **Concept only.** Nothing in the API/sandbox/ML diagram exists in this repo. |

### How the mock score works

1. **Normalize** — trim, add `https://` when no scheme is given, lowercase the host, drop fragments; reject invalid input with a friendly message.
2. **Collect signals** — structural checks with integer weights. Examples: plain HTTP `+14` vs HTTPS `−10`, raw IP host `+26`, embedded `@` userinfo `+24`, punycode `+22`, brand name on an unrelated registered domain `+22`, watch-listed TLD `+14`, shortener `+14`, deep subdomains `+7`, hyphenated host `+7`, digits in host `+6`, non-standard port `+9`, credential/urgency wording in path/query `+4` per word (max 3), long URL `+7`/`+12`, digits in target `+3`, reserved `example.*` domains `−8`, baseline `+14`, plus the hash pulse `+1…+8`.
3. **Score** — sum the weights, clamp to `0–100`.
4. **Verdict** — `0–29` **Safe**, `30–64` **Suspicious**, `65–100` **Phishing**. Confidence and a summary sentence built from the leading signals are attached.

The bundled samples land at: Safe `https://example.com/welcome` → **0** (87% confidence); Suspicious `http://example.com:8080/login/verify-account?id=4821` → **45** (87%); Phishing `http://paypal-secure-login.example-account.xyz/verify/account?session=839201` → **96** (93%).

---

## Phase 2: where real checking plugs in

The UI only ever calls one function:

```js
// src/services/threatService.js
import { analyzeUrl } from '../lib/analyzer.js';

export async function scanUrl(input) {
  const result = analyzeUrl(input);                    // mock engine
  await new Promise((resolve) => setTimeout(resolve, 560));
  return { ...result, checkedAt: new Date().toISOString() };
}
```

A real build swaps the body for an API call and keeps the `ScanResult` shape (`simulated`, `engine`, `normalizedUrl`, `host`, `score`, `verdict`, `verdictLabel`, `confidence`, `summary`, `signals[{ id, label, detail, weight }]`, `checkedAt`). Every verdict in this prototype carries `simulated: true`, so removing the "simulated" labels has to be a deliberate, visible change in the UI and copy too.

The architecture section lists the non-negotiables for that phase: never execute inspected links in the browser or API host, fetch only from an isolated egress-only sandbox (with SSRF guards against private/link-local addresses), explain every verdict with weighted signals, rate-limit and cache, and return "unknown" (not "safe") when a check cannot complete.

---

## Project structure

```
index.html                 Semantic markup, inline SVG icon sprite, WebGL fallback SVG
public/                    favicon.svg, noise.png (film-grain texture)
src/
  main.js                  Entry: fonts, CSS, mobile nav, motion, demo, hero scene
  motion.js                Lenis + GSAP ScrollTrigger: hero intro, reveals, how-it-works sync, anchors
  demo.js                  Dashboard controller: validation, scan flow, gauge, ledger, stats, live region
  lib/
    analyzer.js            Deterministic offline mock engine (pure)
    analyzer.test.js       14 node:test unit tests
    samples.js             Single source of truth for sample chips
  services/
    threatService.js       scanUrl() — the Phase 2 swap seam
  three/
    heroScene.js           Procedural Three.js hero (shaders, arcs, rings, radar, lifecycle)
  styles/
    index.css              Imports base, hero, demo, demo-result, how, architecture, footer, responsive
    base.css               Tokens, reset, typography, buttons, skip link, reveal state
    hero.css … footer.css  Section styles ("Signal Room": near-black green, lime/mint/amber/coral)
    responsive.css         Breakpoints (<=1180, <=900, <=620, <=420 …)
vite.config.js             Minimal Vite config (single-bundle size threshold for three.js)
```

### Design and motion notes

- **Palette:** `#050b09` base, `#0a1612` panels, `#eef5ea` ink; lime `#c7f45d` for action, mint `#5fe3b3` Safe, amber `#ffc55c` Suspicious, coral `#ff6b5f` Phishing, blue `#8fc7ff` accents.
- **Type:** Bricolage Grotesque (display), Instrument Serif italic (accents), Instrument Sans (body), IBM Plex Mono (labels, data, code) — all self-hosted via Fontsource.
- **Hero scene:** all geometry and textures are generated in code (no model or image assets loaded). Uses a seeded PRNG, capped pixel ratio (`min(devicePixelRatio, 2)`), additive shaders with `toneMapped: false` to match the CSS palette, and a cached static SVG fallback.
- **Performance:** the WebGL loop pauses when the hero is offscreen or the tab is hidden; `prefers-reduced-motion` renders one static frame and disables Lenis, intro tweens, count-ups and scroll reveals. `ResizeObserver` refits the camera so the globe + radar fit from 390 px to ultrawide.
- **Accessibility:** landmarks (`header`/`main`/`footer`/`section`s with accessible names), skip link, labelled required input, `role="alert"` errors, `aria-busy` on the scan button/stage, `role="status"` live verdict announcements, `aria-pressed` ledger buttons, labelled stat bar and gauge, visible focus rings, and Escape/outside-click handling for the mobile menu.

---

## Verification

- **Unit tests:** `npm test` → 14/14 passing (normalization, validation, deterministic hashing, verdict thresholds, each sample's band, signal weights, clamping, false-positive guards for brand words/subdomains).
- **Real-browser check (site-check):** Chromium and WebKit at 1440, 768 and 390 px, plus a reduced-motion pass at 1440 → **8 shots, 0 problems** (no console/page errors, no blank canvases, no horizontal overflow, no WebGL context loss, 60 fps frame pacing on desktop, 126 draw calls / 60,640 triangles). Reduced-motion shots report 0 draw calls because the hero stays on its single static frame.
- **Interaction checks (Playwright, Chromium + WebKit):** 80 scripted checks covering auto-scan, sample chips, Enter submit, determinism, invalid/empty input, busy state, ledger reopen (mouse + keyboard focus retention), reload persistence, clear + reload, **zero network requests during scans**, mobile menu (Escape, outside click, link click, resize), 390 px canvas backing store at DPR 3 capped to 2×, anchor offsets under the fixed header, skip link, and reduced-motion behaviour. Chromium passes 80/80; WebKit passes 78/80, the two exceptions being the skip-link Tab test because WebKit on macOS skips links when pressing Tab by default (it works with Option+Tab or when full keyboard access is enabled).
- Measured layout: no horizontal overflow at 1440 / 768 / 390; document heights ~8700 / 7954 / 9843 px; all `[data-reveal]` elements end fully visible after scrolling.

---

## Known limits

- Not a security tool and not connected to any real intelligence source; do not use the output to judge real links.
- The WebGL2 hero requires a working WebGL context; otherwise the SVG fallback is shown. On reduced motion or when offscreen, animation stops.
- Ledger lives in `localStorage` only (clearing browser data clears it; private mode may block persistence and the ledger then lasts for the session).
- The Phase 2 architecture, timelines and metrics on the page are illustrative plans, not shipped functionality.
- Production JS is a single ~740 kB bundle (~205 kB gzipped), dominated by Three.js; code-splitting the hero scene is the obvious next step if bundle size matters more than simplicity.
