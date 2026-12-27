# Vesper Bay

An open-world gangster game for phones, written in TypeScript with Three.js: a hilly city core, an elevated freeway ring with ramps and two big bridges, a suburb, an airfield, a mountain and an island town. Models, textures and sounds are all generated in code; the only bundled assets are two fonts.

Two leads, Theo and Ines, a nineteen-job story in five chapters with a choice near the end, and at least two things to do in each of the ten zones: races, fishing, boxing, basketball, a shooting range, a demolition derby, burglaries, a casino, a Ferris wheel, bounties, courier and taxi work, boats, a plane, skydiving, hold-ups, places to buy, stunt jumps and thirty hidden tapes. The phone in the corner lists them all and sets a route.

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
| Swap character | Letter button beside the radar, once Ines is with you | T |
| Phone | Phone button beside the radar | |
| Timing bar, skip a line | Tap anywhere | Space or E |
| Fly | Gas to roll, then stick up to climb. Jump gets you out | Hold W to roll and climb, S to descend |
| Parachute | Open button, then steer with the stick | E, then WASD |
| Map and pause | Tap the radar. Drag, pinch or use +/− on the map | M |

## Where things are

| File | What it holds |
|---|---|
| `src/config.ts` | Street grid, districts, gangs, weapons, cars, prices, ranks, hidden guns. Start here to rebalance |
| `src/terrain.ts` | The shape of the land, and how roads are cut into it |
| `src/roads.ts` | Road network: every street, country road, bridge, freeway and ramp, plus route finding. Add a road here and traffic, police and GPS use it |
| `src/world.ts` | Buildings, props, bridges, zones, traffic lights and the map |
| `src/collide.ts` | Solid objects with a top and a bottom, so things can pass over and under |
| `src/jobs.ts` | The job runner and its vocabulary: go here, clear this, scene, choice, timing bar. Each job is a generator that reads top to bottom |
| `src/story.ts` | Cast, chapters, story jobs and their opening scenes |
| `src/activities.ts` | Everything to do in each zone, tapes, businesses and random encounters |
| `src/rooms.ts` | The insides of buildings: layouts, furniture, doors, police coming in after you |
| `src/window.ts` | The live view of the street through shop windows |
| `src/indoors.ts` | What you do inside: hold-ups, gym, casino, burglary, the bank |
| `src/sky.ts` | June's jump plane, the radio mast, and landing |
| `src/shops.ts`, `src/phone.ts` | Shops and wardrobe; the feed, contacts, guide and progress |
| `src/game.ts` | Player, combat, police, turf, traffic and pedestrian behaviour, camera, saving |
| `src/cars.ts` | Vehicle models and handling |
| `src/body.ts` | Character sculptor: faces, hair, hats, builds and clothes, all shaped in code |
| `src/people.ts` | Who people are, their poses and movement, and gun models |
| `src/gfx.ts` | Renderer, day and night, effects, automatic quality scaling |
| `src/input.ts`, `src/ui.ts`, `src/audio.ts` | Touch controls, HUD and menus, synthesised sound |

Open the page with `#test` on the address to get a `game` object in the browser console.
