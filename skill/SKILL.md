---
name: make-game-look-real
description: Turns a flat, cheap-looking 3D game into a realistic-looking one, layer by layer, with before and after proof. Use when someone says their 3D game looks bad, flat, fake, plastic or unfinished, or asks for better or more realistic graphics, lighting, materials, shadows, reflections or camera effects in three.js, Unity, Unreal or Godot.
license: MIT
metadata:
  author: Kamoliddin Shokirov
---

# Make a game look real

A game looks cheap when light, surfaces and camera are wrong, not when it has too few polygons. Fix those three first. New models come last.

This order comes from a real project: Late Brake Racer, a phone racing game written in JavaScript and three.js. It went from flat colours to realistic without buying a single asset. We rendered one frame with every on/off combination of the five layers and measured how much each changed the picture (average difference per pixel, on a scale of 0 to 255):

| Layer | Average change |
|---|---|
| Real materials and sky reflections | 21 |
| Camera effects (glow, speed blur, contact shade) | 13 |
| Textures with bumps | 8 |
| Sky and haze | 5 |
| Shadows | 2 |

It is one frame of one game, so use it as a guide to order. Shadows score low because they cover few pixels, but without them objects look like they float. Never skip them.

## How to work

1. **Take the "before" picture.** Pick one camera spot that shows the main object, the ground, something far away and the sky. Save it. Use the same spot and the same moment for every later picture.
2. **Say what is wrong.** Look at the picture and name the problems with the checklist below. Tell the person the top three in plain words.
3. **Check the target.** Ask or find out the engine, the slowest device it must run on, and the frame rate now. Work out the time budget: 60 fps is 16.6 ms a frame, 30 fps is 33 ms.
4. **Add one layer at a time, in the order below.** After each layer take the picture again, look at it, and measure the frame time. Keep a switch for each layer.
5. **Build quality levels.** Low, Medium and High, chosen by device, and lower it by itself if the game runs slowly.
6. **Show the proof.** Finish with before and after side by side, the frame time for both, and what you changed.

Look at the pictures yourself. Never say it looks better without comparing them.

## What is wrong? Checklist

- Every surface is equally dull: no reflections, so no real materials.
- Shiny things look grey or black: nothing to reflect, so the sky was never baked into a reflection map.
- Things float: no shadows, or no contact shade under them.
- Washed out and shadowless: ambient light too strong, sun too weak.
- Bright areas clip to flat white: no tone mapping.
- Far mountains as crisp as the car: no haze.
- Ground looks like plastic or wallpaper: no bump map, or an obvious repeat.
- Textures swim or blur at a distance: no anisotropic filtering or mipmaps.
- Fast but feels slow: no speed blur, field of view too narrow.
- Colours look like toys: saturation too high. Real surfaces are duller than you think.

## The layers, in order

### 1. Colour and light
- ACES (or AgX) tone mapping, exposure about 1.1, sRGB output. Mark colour textures as sRGB, but never bump, roughness or metal maps.
- One warm sun, strong: `#ffe4c0` at intensity 4.4. One weak cool fill from the sky: `#bcd8ea` over `#8a7a58` at 0.5. Remove plain ambient light.
- Put the sun low and to the side, about 35 to 45 degrees up. Light from straight above looks flat.

### 2. Real materials and reflections (the biggest step)
- Replace every flat material (Lambert, Phong, Unlit) with a physically based one.
- Bake the sky into a reflection map (PMREM in three.js, a reflection probe elsewhere) and let everything use it.
- Starting values:

| Surface | Roughness | Metal | Notes |
|---|---|---|---|
| Car paint | 0.32 | 0.25 | clear coat 1, coat roughness 0.06 |
| Tyre, rubber | 0.8 | 0 | nearly black, never pure black |
| Asphalt | 0.93 | 0 | reflections at half strength |
| Bare metal | 0.3 | 0.9 | |
| Carbon fibre | 0.42 | 0.3 | clear coat 0.6 |
| Glass, visor | 0.06 | 0 | |
| Painted kerb | 0.62 | 0 | |

- Base colours stay between about 5% and 85% brightness.

### 3. Textures with bumps
- Each large surface needs three matching maps: colour, normal (bumps) and roughness. A normal map without a roughness map still looks like plastic.
- Break up the repeat: add a second, very large and soft light-and-dark texture on top.
- Add wear where it would really happen: rubber on the racing line, cracks, patches, stains, worn paint on kerbs.
- Anisotropic filtering 4 to 8 on the ground.
- Textures can be painted in code, so there is nothing to license. `asphalt()` in `scripts/realism.js` shows how.

### 4. Shadows
- One soft shadow map from the sun, packed tightly around the player: 45 m each way at 2048 is much sharper than 500 m at 4096.
- Move the shadow box in whole shadow pixels, or the edges shimmer.
- Bias about -0.0006 and normal bias 0.035, to avoid stripes and gaps.
- Under far objects, use a soft dark blob picture instead of a real shadow.

### 5. Sky and haze
- A gradient sky, brighter near the horizon and warmer near the sun, with soft clouds.
- Fog in exactly the horizon's colour. If the two differ, the edge of the world shows.
- Layer the distance: trees, hills, then mountains, each paler than the last.

### 6. Camera
- Draw to an HDR target first, then add: glow only on things brighter than white, soft contact shade, a light vignette (dark corners), and 5 to 10% more saturation at most.
- Speed blur grows with speed, points away from where the car is heading, and leaves the player's car sharp.
- Let the camera breathe: a little lag, slight shake at speed, field of view a few degrees wider when fast.
- If a player notices an effect, it is too strong. Halve it.

### 7. Life and detail (only now)
- Small moving things: spinning wheels, waving flags, a crowd, dust, sparks, tyre smoke.
- Dirt and imperfection. Nothing real is perfectly clean or straight.
- Then improve the models, starting with whatever is closest to the camera.

## In three.js

`scripts/realism.js` does layers 1 to 6 for an existing scene. It needs three.js r160 or later (tested on r180) and nothing else.

```js
import { makeRealistic } from './realism.js';
const look = makeRealistic(THREE, { renderer, scene, camera, sun });
// each frame, instead of renderer.render(scene, camera):
look.render({ focus: car.position, speed: carSpeed / topSpeed });
// on resize:
look.resize(width, height, Math.min(devicePixelRatio, 2));
```

- It picks materials by name, so name meshes or materials first: body, tyre, glass, metal, carbon, road, grass. Set `material.userData.keep = true` to leave one alone.
- `layers: { materials, shadows, air, camera }` turns parts off for comparison.
- `quality: 0, 1 or 2` for weak, middle and strong devices.
- Road UVs should repeat about once every 3 metres.
- It is a starting point. Read it, then adjust it to the game, and check custom shaders by hand, because it skips them.

## In Unity, Unreal or Godot

The same layers and numbers apply. Read `references/engines.md` for where each setting is.

## Speed

- Measure on the real phone, not on the computer.
- First to cut, in this order: resolution scale (0.8 is hard to notice), glow size, contact shade samples, shadow size, multisampling.
- Draw repeated things (trees, crowd, barriers) in one call with instancing, and merge objects that never move.
- Medium for phones: 1024 shadows, 5 blur steps, no contact shade. Low: flat materials with stronger fill light, no shadows, no effects.

## Rules

- Only use assets the person made or has a licence for, and keep a credits list. No real team names, logos or car designs.
- Don't change how the game plays while improving how it looks.
- Say honestly what is still weak in the final picture.

## Author and license

Made by Kamoliddin Shokirov, who builds Late Brake Racer Pro (@kamolcreates on Instagram). MIT license, see `LICENSE`.
