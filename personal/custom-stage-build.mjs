import {readFile, mkdir, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {readPluginFolder} from '../upstream/server/plugins/registry.js';
import {buildContentSet, contentSetFiles} from '../upstream/server/plugins/contentSet.js';
import {Grid} from '../upstream/server/sim/grid.js';
import {ORIGINAL_STAGE_IDS, validateStageDescriptor} from './custom-stage.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const contentDirs = {dataDir: path.join(root, 'upstream/data'), simDir: path.join(root, 'upstream/server/sim'), sharedDir: path.join(root, 'upstream/shared')};

export async function buildCustomStages(dist = path.join(root, 'dist')) {
  const base = buildContentSet({registry: {plugin: () => null, contentDirs}, ids: []});
  if (base.problems.length) throw new Error('Invalid vanilla content identity');
  await mkdir(path.join(dist, 'personal/stages'), {recursive: true});
  await writeFile(path.join(dist, 'personal/content-identity.json'), JSON.stringify({cs:base.cs}));
  const catalog = [];
  // Keep each challenge a separate content set and hold only one during compilation.
  for (const id of ORIGINAL_STAGE_IDS) catalog.push(await compileStage(dist, id));
  return catalog;
}

async function compileStage(dist, id) {
  const dir = path.join(root, 'personal/stages', id);
  const records = JSON.parse(await readFile(path.join(dir, 'content.json'), 'utf8'));
  const stage = validateStageDescriptor(records.entries.find(e => e.file === 'stages')?.value?.options?.originalStage);
  const loaded = readPluginFolder(dir);
  if (!loaded.plugin || loaded.problems.length) throw new Error(JSON.stringify(loaded.problems));
  if (stage.id !== id) throw new Error('Mismatched stage directory: ' + id);
  const registry = {plugin: key => key === id ? loaded.plugin : null, contentDirs};
  const set = buildContentSet({registry, ids: [stage.id]});
  if (set.problems.length) throw new Error('Original-stage plugin: ' + JSON.stringify(set.problems));
  const terrain = set.data.stages[stage.stageId];
  const grid = new Grid({...terrain, legend: terrain.tiles}, {r0: 9, r1: 12, c0: 2, c1: 10});
  for (let n = 1; n <= stage.rounds; n++) {
    const wave = set.data.waves[set.data.config.modes[stage.modeId].rounds[n].template];
    for (const route of wave.routes) {
      const glyph = ([r,c]) => terrain.rows[r]?.[c];
      if (glyph(route.start) !== 'S' || glyph(route.end) !== 'E') throw new Error(`Wrong gate in ${id} assault ${n}`);
      const points = [route.start, ...route.checkpoints, route.end];
      for (let i = 1; i < points.length; i++) if (!grid.findPath(...points[i - 1], ...points[i])) throw new Error(`Unreachable route in assault ${n}`);
    }
  }
  const files = contentSetFiles(set), prefix = `/cs/${set.cs.slice(0, 16)}/`;
  // Only changed records and checked bounds need their own static files. The
  // upstream manifest pins unchanged files to the existing /data/ bytes.
  for (const [name, file] of files) {
    if (name !== 'index.json' && !JSON.stringify(set.index).includes(prefix + name)) continue;
    const target = path.join(dist, prefix, name);
    await mkdir(path.dirname(target), {recursive: true});
    await writeFile(target, file.body);
  }
  const descriptor = {...stage, cs: set.cs, plugin: {id: stage.id, version: stage.release, class: 'content', hash: loaded.plugin.content.hash, unofficial: true}};
  await writeFile(path.join(dist, 'personal/stages', id + '.json'), JSON.stringify(descriptor));
  const {name, description, seed, maxLeaks, rounds, release} = stage;
  // Present the actual solo field in the selector, with north at the top.
  const layout = terrain.rows.slice(9, 13).reverse().map(row => row.slice(2, 11));
  return {id, name, description, seed, maxLeaks, rounds, release, layout, code:set.data.config.modes[stage.modeId].code};
}
