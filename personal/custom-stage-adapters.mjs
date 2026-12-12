// Strict presentation-only seams in generated output; upstream remains pinned.
export const CUSTOM_STAGE_ADAPTERS=[
 ['js/ui/fieldHost.js','',[
   ['const opts = { data, assets:',"const opts = { stageId:store.get().match?.public?.stageId, data, assets:"],
 ]],
 ['js/render/app.js',
  "import { landscapeFor, loadLandscape, mountLandscape } from '/personal/landscape.mjs';\n",[
   ["const want3d = boardPref !== '2d'",`const landscape = landscapeFor(opts.data?.get?.('stages')?.[opts.stageId]);
  const want3d = !landscape && boardPref !== '2d'`],
   ['const artPromise = loadBoardArt(assets).then((art) => {',`let scenery = null;
  setupCleanup.push(() => scenery?.destroy());
  const artPromise = (landscape ? loadLandscape(landscape) : loadBoardArt(assets)).then((art) => {
    if (art?.landscape && !destroyed) scenery = mountLandscape(P, backdrop, art, size());`],
   ['bgGrad.width = width; bgGrad.height = height;', 'scenery?.resize({width, height});\n    bgGrad.width = width; bgGrad.height = height;'],
   ['try { tiles.destroy(); } catch','try { scenery?.destroy(); } catch { /* optional art */ }\n      try { tiles.destroy(); } catch'],
   ['boardArt: !!tiles.atlas.art,', 'boardArt: !!tiles.atlas.art, landscape: tiles.art?.landscape?.id || null,'],
 ]],
 ['js/render/tiles.js',
  "import { dressGrid, dressQuads, pierShadows } from '/personal/landscape.mjs';\nimport { shadowTexture } from './textures.js';\n",[
   ['this.grid = parseStage(stage, this.band, this.field);',`this.grid = parseStage(stage, this.band, this.field);
    if (this.art?.landscape) dressGrid(this.grid, this.art.landscape);`],
   ['const quads = buildTileQuads(this.grid, uv);',`const quads = buildTileQuads(this.grid, uv);
    if (this.art?.landscape) dressQuads(quads, this.grid, this.art, uv, boxQuads);`],
   ['const plane = buildPlaneQuads(this.grid,', 'if (this.art?.landscape) this.planeShader.uniforms.uSampler = shadowTexture();\n    const plane = this.art?.landscape ? pierShadows(this.grid) : buildPlaneQuads(this.grid,'],
 ]],
 ['js/ui/components.js','',[
   ["function DifficultyTag({ difficulty, size = 'md', class: cls, code })", "function DifficultyTag({ difficulty, size = 'md', class: cls, code, label })"],
   ['<span class="dtag__name">${name}</span>', '<span class="dtag__name">${label || name}</span>'],
 ]],
 ['js/ui/hud.js',
  "import { originalStageLabel } from '/personal/custom-stage-ui.mjs';\n",[
   ['<${DifficultyTag} difficulty=${pub.difficulty} size="sm"', '<${DifficultyTag} difficulty=${pub.difficulty} label=${originalStageLabel(pub.modeId, true)} size="sm"'],
 ]],
 ['js/screens/settle.js',
  "import { originalStageLabel } from '/personal/custom-stage-ui.mjs';\n",[
   ['<b class="smode__name">${DIFFICULTY_NAMES[d] ? t(DIFFICULTY_NAMES[d]) : d}</b>',
    '<b class="smode__name">${originalStageLabel(r.modeId) || (DIFFICULTY_NAMES[d] ? t(DIFFICULTY_NAMES[d]) : d)}</b>'],
 ]],
 ['js/screens/room.js',
  "import { originalStageFor, originalStageInfo } from '/personal/custom-stage-ui.mjs';\n",[
   ["useData('chess', 'assets', 'config');","useData('chess', 'assets', 'config', 'stages');"],
   ['const myReady = !!facts.mine?.ready;\n  const info = difficultyInfo(room.mode, room.difficulty);','const myReady = !!facts.mine?.ready;\n  const originalStage = originalStageFor(room.content?.modeId);\n  const info = originalStage ? originalStageInfo(originalStage) : difficultyInfo(room.mode, room.difficulty);'],
   ["<h2>${DIFFICULTY_NAMES[room.difficulty] ? t(DIFFICULTY_NAMES[room.difficulty]) : ''}","<h2>${originalStage ? info.name : DIFFICULTY_NAMES[room.difficulty] ? t(DIFFICULTY_NAMES[room.difficulty]) : ''}"],
   ['disabled=${facts.isHost && !!busy} onClick=${openProto}','disabled=${!!originalStage || (facts.isHost && !!busy)} onClick=${openProto}'],
  ]],
 ['js/ui/matchEnemies.js',
  "import { OriginalStageBriefing } from '/personal/custom-stage-ui.mjs';\n",[
   ['const stage = pub.stageId ? gd.stage(pub.stageId) : null;','const stage = pub.stageId ? gd.stage(pub.stageId) : null;\n  if (stage?.options?.originalStage) return html`<${OriginalStageBriefing} stage=${stage.options.originalStage} />`;'],
  ]],
 ['js/ui/setupReroll.js',
  "import { originalStageFor } from '/personal/custom-stage-ui.mjs';\n",[
   ['if (!vote && !me) return null;','if (originalStageFor(pub.modeId) || (!vote && !me)) return null;'],
  ]],
];
