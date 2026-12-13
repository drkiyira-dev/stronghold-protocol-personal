# Original maps for local solo play

Select **战术终端 → 自定义挑战** in the lobby. Each card shows the playable grid read directly from that stage. The red gates are entrances, the blue gates are exits and outlined cells are elevated positions. The original-stage saves remain disabled. Leave the challenge to resume your standard preparation save.

| Map | Seed | Route length in grid steps | Tactical choice |
| --- | ---: | --- | --- |
| [FP-02 · Frostport Narrows](../personal/stages/frostport/content.json) | 1207 | 10 + 10, separate exits | Cover both bridges. The south lane speeds up from the second assault. |
| [CS-03 · Copper Switchback](../personal/stages/copper-turn/content.json) | 2129 | 19, then 19 or 11 | Guard the long ore route, then move the defense toward the lower bend as the shortcut opens. |
| [LC-04 · Firefly Court](../personal/stages/lumen-court/content.json) | 6203 | 10 or 12, one exit | The south lane starts early. Defend each bank or intercept both groups near the west lock. |

## How the maps fit together

- Each directory in [personal/stages](../personal/stages) has an upstream manifest v2 plugin and data-only additions. The build runs the pinned plugin registry, verifies gates and routes with the upstream Grid, and emits a separate hashed content set. Each stage adds one mode, one map and three ordinary waves. Changing the seed, map or waves changes the content identity.
- Local solo play checks the selected ID, the manifest and record hashes before installation. The self-hosted server can also serve these exact built JSON files alongside live rooms. The new challenges are not installed as multiplayer plugins. Standard modes and the earlier Rainfall Defense retain their own rules and data.
- The original renderer still handles highlights, unit placement, row ordering, camera, input, hit tests, Spine, skills and damage. The [presentation adapter](../personal/landscape.mjs) adds a local backdrop, tile and prop sheets, projected caps and supports. It uses the upstream Pixi field and shared shader. It does not load a second 3D scene or touch a simulation grid.
- The three themes use snow and ice, embers at a foundry, and ripples with fireflies. Visible ambient meshes are capped at 8 on medium and at most 20 on high, subject to available tiles. Reduced motion, static mode and low quality remove the optional motion. Essential image failures keep the procedural field. Missing props are skipped, and retrying can replace a partially baked atlas.
- A run ends on loss of HP or exceeding its leak limit after settlement. Finishing all three assaults within both limits wins. The standard PREP save is retained. Replay provenance includes the chosen stage, release and content hash. No standard progression or ranking rewards are awarded.

## Artwork and rights

The three backgrounds, their card thumbnails and the two shared WebP sheets in [personal/landscapes](../personal/landscapes) were created for these unofficial maps with OpenAI image generation. This change adds no extracted commercial map, model, audio, cached scene pack, new character art or external art host. The project continues to use its existing upstream character loader. Gameplay screenshots with third-party content stay local.

Preserve [sganggs/Stronghold-Protocol](https://github.com/sganggs/Stronghold-Protocol) credits, the [GPL license](../LICENSE), [NOTICE](../NOTICE.md) and [third-party rights](../upstream/THIRD-PARTY-NOTICES.md). The project license does not grant rights to third-party artwork or trademarks.

## Reproducing the checks

Run the commands sequentially with Node and Chrome available.

```sh
npm run build
npm run check:dist
npm test
node personal/original-stage.browser.mjs
```

The [stage tests](../personal/custom-stage.test.mjs) use fixed seeds and normal recruitment and deployment. They assert route lengths, victory without a timeout, undefended defeat and standard map isolation. The [browser test](../personal/original-stage.browser.mjs) runs one browser page with external assets blocked, enters each challenge from the cards, changes visual settings, checks the next round, retries with the Frostport background blocked, and checks recordings and the return to standard rules.

## Local verification

Automated runs on one Mac used an isolated browser profile and normal player requests. The local game ran its own simulation and worker. No test assigned a score or forced a result. The first Chrome pass captured gameplay. A separate pass measured combat, with screenshots taken only after combat. Results were identical across the two passes for each fixed seed.

| Map | Chrome wins | Kills / leaks per run | Chrome mean FPS | Chrome max interval | Safari first-round mean FPS | Safari max interval |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| Frostport Narrows | 2 / 2 | 36 / 0 | 59.99 | 22.4 ms | 59.97 | 28 ms |
| Copper Switchback | 2 / 2 | 42 / 0 | 60.00 | 22.7 ms | 60.00 | 22 ms |
| Firefly Court | 2 / 2 | 43 / 1 | 60.00 | 20.3 ms | 60.01 | 22 ms |

- Headless Chrome 159.0.8154.58, 1560 × 900 at DPR 1, medium quality. The nine measured waves produced 9,014 Pixi post-render intervals over 150.24 seconds. None exceeded 50 ms. The sampled main-page JS heap peaked at about 106 MiB. This excludes the worker, native allocations and GPU memory.
- Native Safari 27.2 via SafariDriver, 1380 × 824 at DPR 2, medium quality. Each map progressed to the second preparation phase. Short first-round samples totaled 14.45 seconds and 867 intervals. The first WebDriver login click timed out. The successful run used DOM activation and normal game commands. It checked real Spine actors on both sides.
- These intervals measure render submissions during combat, excluding the first 1.2 seconds, downloads and transitions. They are not a guarantee of physical screen refresh, input latency or performance on other devices. No physical mobile device or production site was tested. Safari did not complete all three waves.
- A separate static browser run blocked external assets, loaded all three boards, disabled motion via system and in-game controls and verified the procedural fallback with the Frostport panorama blocked. All four attempts reached second preparation. Replay and coach analysis succeeded before returning to the standard nine-round mode.
- An additional 1680 × 960 Chrome run on each map used low quality with motion off for the first round and high quality for rounds two and three. Kills, leaks and outcomes matched the two medium-quality runs. The longest sampled interval was 22.5 ms on low and 22.4 ms on high. Loads differed by round, so this does not isolate the cost of changing quality.
- Desktop Chrome at five window sizes confirmed the card diagrams stayed clear of the text. At 844 × 390 the first two enter actions are visible without scrolling. These are window-size checks only.
- The single-player worker at main `5e91b7b` and the new worker restored each other's second-round PREP snapshots for standard and existing fixed-seed play. Four cross-version checks retained the run ID, deployed unit and RNG state. Original stages remain unsaved.

Before changing a self-hosted server, finish or preserve active rooms with the corresponding server build. The existing server requires matching engine and data hashes for room recovery. This adapter change affects the engine hash. Cross-build multiplayer recovery is outside these checks.

To roll back, restore the preceding build as a unit, including the client, worker, descriptors and content sets. The single-player save schema and server database schema are unchanged. A challenge in progress cannot be resumed across a reload.
