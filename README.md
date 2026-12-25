# Snowday — The Monster Freeze Club

A cheerful first-person snowball game built with React, TypeScript, Vite, and a custom Canvas renderer. Scenery, characters, and sound effects are generated in code.

## Run locally

```sh
npm install
npm run dev -- --host localhost --port 5174
```

Open http://localhost:5174 and click **Let’s play**.

## Controls

- **WASD / arrows:** move and dodge.
- **Mouse / IJKL:** look around.
- **Auto-fire:** enabled by default, triggers only when a visible monster is within three degrees of the crosshair. **F** toggles it. **Click / Space** also fires manually.
- **Scroll wheel / two-finger scroll:** switch between the two weapons. **Middle-click** swaps to the previous one. **Q / Shift+Q** cycles forward/back; number keys select directly. Large previous/next buttons also work on touchscreens.
- **Esc:** leave the action for the level map. Resume the paused run, choose an available level, or leave the run and go home. **P** opens a cocoa-break pause menu.
- **E / hold right mouse:** raise the trash-can-lid shield. It blocks frontal snowballs, drains stamina on impact, and recharges while lowered. Heavy snowballs drain more. Rear hits bypass it, and firing is disabled while it is raised. Touch the shield button to toggle it.
- **Touch:** direction buttons to move, drag to aim, and tap gear to equip it. Auto-fire handles the trigger; the snowball button can fire manually.

## Campaign and monsters

There are **eight levels** across Frosty Forest, Peppermint Village, Aurora Lake, and Crystal Caverns. The second trip through these settings is harder. Every level increases monster toughness, movement speed, projectile speed, and attack frequency.

**Puffs** are light opponents. **Hoppers** are small and quick. **Yetis** take 2.5 times the frost of a Puff and throw heavy snowballs worth two hearts. **Snow Wizards** take 1.5 times the frost and fire three-way spreads. Monster frost meters show their strength and freezing progress.

**Baron Brr** guards level 4. **Queen Flurry** is the final boss on level 8. Both have substantial frost armor, which reduces damage during the first phase. At half frozen, they launch wider spreads more frequently. Clear the final arena for the campaign victory screen.

The player has five hearts and a 1.2-second recovery window after taking damage. Clearing a level restores all hearts, cools both weapons, and upgrades both to the next Mk tier. Retrying keeps the current level and unlocked gear, while resetting that level’s score gains.

The level map displays all eight arenas. Cleared levels are colored and replayable. Unbeaten levels are gray; the next available one is marked, and later levels stay locked. Completion saves in browser local storage and survives reloads. Leaving a partially completed run does not mark it cleared.

## Two weapons, two roles

Both weapons are available from the first level. There are no extra guns to collect or long weapon menus. Tap either HUD button, use **1 / 2**, press **Q**, scroll, or middle-click to swap.

| Weapon | Role |
| --- | --- |
| **Frost Rifle** | Powerful, fast, accurate single shots. No spread or gravity drop. Up to 85-metre range. |
| **Snow Grenade Launcher** | High-arcing snow grenades with splash damage. Lob over cover at up to 32 metres; a dotted trajectory and landing marker show the throw. Aim higher for a longer manual throw and lower for a shorter one. |

Each cleared level upgrades the same two weapons instead of adding more. Their damage increases through eight Mk tiers while heat cost stays constant. Enemy toughness, shield behavior, bosses, and saved completion progress stay in place.

### Independent cooling

Each barrel has its own heat meter, visible on its weapon button. The rifle supports sustained bursts rather than overheating after a few shots. The launcher reloads between throws. Switching lets one barrel cool while the other fires; it does not erase that barrel’s heat or bypass its firing cooldown.

Both weapons cool at 22 heat per second after a short pause. An overheated barrel recovers at 30% heat. Heat gain keeps the earlier 15% reduction. The shield and retreat cover provide time to recover if both barrels are hot.

## Cover

Snow forts and ice blocks are solid cover. They block enemy projectiles, player shots, streams, rays, and blast damage through their surfaces. Impact bursts show where snowballs hit. They also block player movement. Strafe around the edge to peek out and shoot. Lobbed snowballs can travel over cover if their actual trajectory clears the top.

The expanded clearing extends 46 metres behind the starting position, with 34 metres of extra retreat space and a wider 56-metre arena. Hold **S** to fall back. A broken igloo sits behind-left and a downed **Snow Mail** plane sits behind-right, with intermediate barricades along the retreat routes.

The igloo has an open entrance, solid block walls, and a partial roof that blocks overhead shots. The plane’s fuselage, engines, wings, and tail provide solid cover. Shelters are marked when looking toward them. Monster shots remain capable of reaching the larger battlefield, so use the cover while your gear and shield recover.

## Checks

```sh
npm run build
npm run lint
npm test
```

With the Vite server running and Google Chrome installed:

```sh
npm run test:browser
```

Browser regressions exercise actual rifle accuracy, high grenade arcs over solid cover, independent heat and recovery, precise auto-fire, shields, retreat shelters, boss phases, and campaign completion. Desktop and touch controls are also checked.

To run both browser suites without leaving local servers running:

```sh
npm run build
npm run test:local-browser
```

This command starts temporary development and preview servers and shuts them down on success or failure.

## Hosting

Public game: **https://stephenzee.github.io/snowball-fight/**

Pushing to `main` runs `.github/workflows/pages.yml`: dependency installation, lint, unit tests, browser regressions, a production build, and desktop/mobile checks of the built site. GitHub Pages publishes only after the checks pass. The workflow also supports manual runs from the Actions tab.

Production builds use the `/snowball-fight/` base path. Local development stays at `http://localhost:5174/`. To preview and check the production build locally:

```sh
npm run build
npm run preview -- --host localhost --port 4173
# In another terminal:
npm run test:site
```

The preview URL is `http://localhost:4173/snowball-fight/`. Set `SNOWDAY_SITE_URL` to check another deployed URL. Browser checks use installed Google Chrome locally; CI installs Chromium and sets `PLAYWRIGHT_CHANNEL=chromium`.

This is a static application; no backend or running laptop is required. Progress is saved separately in each browser and origin.
