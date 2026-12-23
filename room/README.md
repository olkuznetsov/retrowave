# The room

`/room` is a 3D night room where the catalog's games run on a CRT TV, and the picture on the TV really lights the room.
Everything is made here: no 3D library, no imported models, no texture files.

```
src/core.hpp      maths, signed distance fields, surface nets, quadric decimation
src/scene.hpp     the room and the seven consoles that have games, as SDFs in millimetres
src/consoles.hpp  the other fifteen consoles (only for their pictures)
src/light.hpp     BVH, lightmap atlas, path tracer, denoiser
src/main.cpp      build → cull what no camera can see → bake → export
src/icons.cpp     a small PBR path tracer for the console pictures on the home page
../src/room/      the browser side: WebGL2 renderer, shaders, printed art (Canvas 2D), sounds, STAR KITE
```

## How the light works

Light adds up. So instead of baking "the lighting", the path tracer bakes **transport**: nine lightmaps, each with one
light shining pure white and everything else off (four quarters of the TV screen, two neon tubes, the lamp, the window,
and one layer for lamps that never change). In the browser each layer is multiplied by that light's colour right now,
which for the TV is the average of that quarter of the game's picture. The sum is the correct light, bounces and soft
shadows included, for nine texture reads per pixel. Two reflection probes are baked the same way; the TV's own
reflection in glossy things is traced exactly.

## The cat

A separate model (`cat.bin`, `cat*.webp`) in four objects: body, head, eyes, tail. Its coat is shell-textured: the skin is
drawn 4-15 times, each time further out, keeping only the hairs that reach that far. `catPose()` in `engine.js` is its mind:
asleep until the cursor comes close, then it opens its eyes, turns its head and watches; it moves its tail off the screen
when a game starts. Eyelids are painted on the eyes in the shader.

## Commands

```bash
room/bake.sh 1024 16        # quick look (atlas size, samples per texel)
room/bake.sh 2048 44 128    # the real thing, 30-40 min on a laptop → public/room3d/
room/bake.sh cat             # only the cat (its own small light map and file), a few minutes
room/icons.sh 480 128       # console pictures → public/images/consoles/*.webp
node room/hero.mjs          # banner and link-preview pictures (dev server must run)
```

After changing `scene.hpp`, bake again: geometry and light are exported together. `ffmpeg` with libwebp is needed (`FFMPEG=…`).
A single look at a model without the browser: `room/roombake cam 0,1200,1900,0,880,-1600,48 studio 1 out /tmp/a.png`.

## In the page

- The game runs in the ordinary player (`emulator.html?…&tv=1`) in an almost transparent 640×480 frame; each frame the
  room copies its canvas to the TV texture. `tv=1` keeps the drawing buffer and turns off Retina scaling.
- Phones: copying the game into the 3D picture costs Safari ~5 ms a frame, and on an iPhone 15 Pro the graphics were taken away
  after half a minute. So there the player's frame itself lies on the TV's glass (`screenRect()`), under a CSS layer of scan lines;
  the room is drawn 15 times a second and only takes the colour of its light from the game. Buttons: `src/room/TouchPad.jsx`.
- Resolution drops by itself when frames take longer than 24 ms.
- «Легша графіка» / Lighter graphics (`room.lite()`, remembered in `retrowave:room-lite`): 0.55 of the resolution, no MSAA, thin fur,
  no dust: 4-8 ms a frame instead of 20 on an Iris Plus 645.
- STAR KITE on the arcade machine is our own game (`src/room/starkite.js`).
