# Vesper Bay

An open-world gangster game for phones, written in TypeScript with Three.js: a hilly city core, an elevated freeway ring with ramps and two big bridges, a suburb, an airfield, a mountain and an island town. Models, textures and sounds are all generated in code; the only bundled assets are two fonts.

## Run it

```
npm install
npm run dev       # prints a network address: open it on a phone on the same Wi-Fi
npm run build     # type-checks, then writes one self-contained dist/index.html
```

## Controls

| | Touch | Keyboard |
|---|---|---|
| Move / steer | Left thumb, anywhere on the left side (push fully to run) | WASD |
| Look | Drag on the right side, or drag while holding the attack button | Drag the mouse |
| Attack | Attack button, aims by itself | Space or J (J in a car) |
| Drive | Gas, Brake, Drift | W, S, Space |
| Get in / out | Teal button near a car | F |
| Use a marker | Yellow button | E |
| Choose weapon | Weapon button (time slows while you pick) | Q cycles |
| Scoped rifle | Hold attack to aim, let go to fire | Hold and release Space |
| Map and pause | Tap the radar. Drag, pinch or use +/− on the map | M |

## Where things are

| File | What it holds |
|---|---|
| `src/config.ts` | Street grid, districts, gangs, weapons, cars, prices, ranks, hidden guns. Start here to rebalance |
| `src/terrain.ts` | The shape of the land, and how roads are cut into it |
| `src/roads.ts` | Road network: every street, country road, bridge, freeway and ramp, plus route finding. Add a road here and traffic, police and GPS use it |
| `src/world.ts` | Buildings, props, bridges, zones, traffic lights and the map |
| `src/collide.ts` | Solid objects with a top and a bottom, so things can pass over and under |
| `src/missions.ts` | Story jobs, side jobs and shops. Each job is a generator that reads top to bottom |
| `src/game.ts` | Player, combat, police, turf, traffic and pedestrian behaviour, camera, saving |
| `src/cars.ts` | Vehicle models and handling |
| `src/body.ts` | Character sculptor: faces, hair, hats, builds and clothes, all shaped in code |
| `src/people.ts` | Who people are, their poses and movement, and gun models |
| `src/gfx.ts` | Renderer, day and night, effects, automatic quality scaling |
| `src/input.ts`, `src/ui.ts`, `src/audio.ts` | Touch controls, HUD and menus, synthesised sound |

Open the page with `#test` on the address to get a `game` object in the browser console.
