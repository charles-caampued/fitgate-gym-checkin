# Hero media contract

## Current media: rendered barbell (original CGI)

The repository ships three rendered clips and two posters made with `tools/hero-render/`:
a physically based raymarching renderer (one GLSL shader) run in headless Chromium. The scene is
an Olympic barbell with bumper plates, chrome sleeves, steel collars and real knurl geometry on a
rubber gym floor, lit by a top spotlight, a cool fill and a volt rim light. Each frame averages
several samples for anti-aliasing, depth of field and motion blur.

| Clip | What happens |
|---|---|
| `hero-idle.mp4` (5 s loop) | Barbell at rest under the spotlight, slow camera drift |
| `hero-transition.mp4` (2.6 s) | The bar leaves the floor, swings toward the lens, camera drives in onto the knurl |
| `hero-reveal.mp4` (5 s loop) | Macro of the chalked knurl, bar crossing the frame diagonally |

Re-render after changing `scene.html` (materials, lights) or `shots.js` (camera moves). The renderer is plain Node.js 22 (no npm packages): it drives headless Chrome over the DevTools protocol and averages the samples inside the page. It needs Google Chrome or Chromium (set `CHROME_PATH` if it is not found) and ffmpeg.

```bash
node tools/hero-render/render.js --preview                          # quick check: 640x360, 1 sample
node tools/hero-render/render.js                                    # full quality, 1280x720 (several minutes)
node tools/hero-render/render.js --only idle --limit 3 --no-encode  # smoke test: 3 frames, videos untouched
```

The renderer was ported from Python to Node.js in v1.1.0 (ELEC3 systems must be JavaScript only); the committed clips were made with the original version and the port reproduces the same frames.

Replace these with filmed or Google Flow footage at any time by overwriting the same file names.


The landing page switches from the built-in placeholder scene to real footage automatically when **all three** videos exist. Check with:

```bash
npm run media:check
```

No file is ever referenced unless it exists, so missing media never causes broken requests.

## Files

| Path | Role | Aspect | Duration | Loop | Notes |
|---|---|---|---|---|---|
| `public/videos/hero-idle.mp4` | Opening scene: athlete beside a loaded barbell, subtle idle motion (breathing, chalk drifting) | 16:9, 1920×1080 | 6–10 s | yes, seamless | First frame = last frame. Subject in the right 55–75% of the frame; left 45% darker for the headline |
| `public/videos/hero-transition.mp4` | The motivated move: athlete grips and lifts / drives toward the camera; chalk and camera push bridge into the close-up | 16:9, 1920×1080 | 2.5–4 s | no | **Frame 1 must match the idle loop's frame**; last frame must match `hero-reveal.mp4` frame 1 |
| `public/videos/hero-reveal.mp4` | Close-up: intense face/eyes, chalked hands or knurling | 16:9, 1920×1080 | 6–10 s | yes, seamless | Left 45% and bottom 30% darker for text |
| `public/images/hero-opening.webp` | Poster for idle; shown while loading, if autoplay is refused, or if video fails | 16:9, 1920×1080 | — | — | Export frame 1 of `hero-idle.mp4` |
| `public/images/hero-reveal.webp` | Poster for reveal | 16:9, 1920×1080 | — | — | Export frame 1 of `hero-reveal.mp4` |

Continuity for Google Flow generation: same athlete, wardrobe, lighting direction, lens and colour grade across all three clips. Neutral-cool grade, deep blacks, one hard top-light. No on-screen text, no logos, no audio needed (videos always play muted).

On phones the video is cropped to the centre-right (`object-position: 62% 50%`, adjustable with the `--focal` CSS variable on `.hero__layer--video`), so keep the subject between 45% and 80% of the frame width.

## Compression (ffmpeg)

Target under ~2.5 MB per loop and ~1.5 MB for the transition.

```bash
# Loops and transition: H.264, no audio, web-optimised
ffmpeg -i idle_master.mov -an -vf "scale=1920:-2,fps=30" -c:v libx264 -preset veryfast -crf 26 \
  -pix_fmt yuv420p -movflags +faststart public/videos/hero-idle.mp4

ffmpeg -i transition_master.mov -an -vf "scale=1920:-2,fps=30" -c:v libx264 -preset veryfast -crf 24 \
  -pix_fmt yuv420p -movflags +faststart public/videos/hero-transition.mp4

ffmpeg -i reveal_master.mov -an -vf "scale=1920:-2,fps=30" -c:v libx264 -preset veryfast -crf 26 \
  -pix_fmt yuv420p -movflags +faststart public/videos/hero-reveal.mp4

# Posters from the first frame
ffmpeg -i public/videos/hero-idle.mp4 -frames:v 1 -c:v libwebp -quality 78 public/images/hero-opening.webp
ffmpeg -i public/videos/hero-reveal.mp4 -frames:v 1 -c:v libwebp -quality 78 public/images/hero-reveal.webp
```

`+faststart` lets playback begin before the whole file downloads. The transition clip is preloaded; the reveal loop loads metadata only until needed.

## Runtime behaviour

| Situation | What the visitor sees |
|---|---|
| All videos present | idle loop → transition clip (swapped in on its first decoded frame) → reveal loop |
| Autoplay refused | Poster image; the CTA still runs the sequence (playback after a click is allowed) |
| A video fails to load/decode | Crossfade between layers using posters; never stuck |
| Transition clip stalls | Moves to reveal after `transitionTimeoutSeconds` (8 s, `src/config/media.js`) |
| Reduced motion | No clip playback, short crossfade, text appears without movement |
| Hero scrolled away / tab hidden | Video and particles pause |
| No JavaScript | Static opening state; "Discover your potential" links to plans; Join and Log in always work |

## Credits

- Rendered clips: original, produced with `tools/hero-render/` for this project.
- SVG fallback scene (used only if the videos are removed): original (`views/partials/scene-*.ejs`).
- Fonts: Archivo and Big Shoulders Display, SIL Open Font License, via Fontsource, self-hosted.
- Footage: to be supplied by the project team (Google Flow). Record the generation source and licence here when added.


## Site-wide scenes (v1.2)

Rendered from the same scene as the hero (`tools/hero-render/scene.html`), so the whole site is one gym: same rubber floor, spotlight haze, volt rim light and chalked steel. Three extra objects live in that gym: a stack of bumper plates, a row of barbell stations and a pair of hex dumbbells (`uScene` 1–3 in the shader). Shots and output names are in the `CLIPS` registry in `tools/hero-render/shots.js`; `src/config/media.js` lists what the site uses, and only files that exist are referenced (`mediaService.getSceneMedia`).

| Scene | Where | Files | Behaviour |
|---|---|---|---|
| `auth-login` (6 s loop, 1200×1000) | Login page, left panel | `videos/auth-login.mp4`, `images/auth-login.webp` | Slow loop around the plates and collar |
| `auth-join` (3.5 s, plays once) | Join page, left panel | `videos/auth-join.mp4`, `images/auth-join-start.webp`, `images/auth-join.webp` (last frame) | A spring collar slides along the sleeve and locks; holds the last frame |
| `home-floor` (still, 1280×548) | Inside the app, behind section headings | `images/home-floor.webp` | Row of lit barbell stations |
| `home-plans` (still, 1280×548) | Inside the app, behind section headings | `images/home-plans.webp` | Three stacked bumper plates (one per plan) |
| `home-crowd` (still, 1280×548) | Inside the app, behind section headings | `images/home-crowd.webp` | Looking down the row of stations |
| `home-faq` (still, 880×1100) | Inside the app, behind section headings | `images/home-faq.webp` | Pair of hex dumbbells |
| `app-plate`, `app-dumbbells`, `app-stack` (stills, 640×480) | Check-in success, empty states | `images/app-*.webp` | Still images |

Scene videos are `preload="none"` with no `src` in the HTML; `public/js/scenes.js` attaches the file when the scene is within 200 px of the viewport, pauses it when it scrolls away, and adds a GSAP scroll parallax when GSAP is present. With reduced motion, or without JavaScript, the posters are shown as still images.

```bash
node tools/hero-render/render.js --all                         # hero + every site scene and still
node tools/hero-render/render.js --only home-plans,auth-join   # just these
node tools/hero-render/render.js --only home-how --preview --start 48 --limit 1 --no-encode   # check one frame
```


> v1.3.1: the home-page scene bands and their videos were removed (the moving fine detail, knurling especially, shimmered on screen and strained the eyes). The `home-*` posters are reused as still backdrops inside the app. Clips can be re-rendered with `node tools/hero-render/render.js --only home-floor` if ever needed again.

## Filmed athlete clip (AI-generated, v1.3.1)

| File | Where | Made with | Notes |
|---|---|---|---|
| `videos/athlete-login.mp4` (6 s loop, 16:9) | Login page, left panel | Creative Claw: key frame with Nano Banana 2 (image), clip with MiniMax H3 Max (image-to-video, same first and last frame so it loops) | Fictional athlete, not a real person. Replaces the rendered login loop when present. |
| `images/athlete-login.jpg` | Poster for the clip (no JS, reduced motion); also the Join clip's end frame | Creative Claw, Nano Banana 2 | The approved key frame |
| `videos/athlete-join.mp4` (5 s, plays once) | Join page, left panel | Creative Claw: MiniMax H3 Max Turbo, first frame `athlete-join-start.jpg`, last frame `athlete-login.jpg` | He chalks his hands, steps in and sets up over the bar; holds on the login clip's first frame |
| `images/athlete-join-start.jpg` | Poster for the Join clip | Creative Claw, Nano Banana 2 (edited from the login key frame) | Same athlete standing behind the bar, chalking up |

Known flaw: at the top of the lift (about 2.4–3.6 s) the athlete's head leaves the top of the frame. If both files are missing, the login page falls back to the rendered `auth-login` clip.

## In-app moving scenes (v1.4.0)

| Clip | Where | Files | What it shows |
|---|---|---|---|
| `app-kettlebells` (8 s loop, 1280×548, encoded at 1024 px) | Members | `videos/app-kettlebells.mp4`, `images/app-kettlebells.webp` | A row of kettlebells, light to heavy; the camera glides slowly along it |
| `app-bench` (8 s loop) | Payments, Settings | `videos/app-bench.mp4`, `images/app-bench.webp` | A flat bench with a medicine ball and two kettlebells; slow push in and out |
| `app-dumbbells-wide` (8 s loop) | Analytics, Reports | `videos/app-dumbbells-wide.mp4`, `images/app-dumbbells-wide.webp` | The hex dumbbells; slow orbit |

Overview and the member pages use the athlete login loop, Check in and Front desk the athlete Join clip (plays once). To re-render: `node tools/hero-render/render.js --only app-kettlebells,app-bench,app-dumbbells-wide`.
