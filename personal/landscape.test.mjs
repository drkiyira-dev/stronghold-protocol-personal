import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parseStage, buildTileQuads, boxQuads} from '../upstream/public/js/render/tiles.js';
import {MATERIALS} from '../upstream/public/js/render/textures.js';
import {LANDSCAPES, landscapeFor, landscapeMaterials, loadLandscape, mountLandscape, dressGrid, dressQuads, pierShadows} from './landscape.mjs';

const read = async name => ({
  naturalWidth: name==='details' ? 512 : name==='materials' ? 1024 : 1672,
  naturalHeight: name==='details'||name==='materials' ? 768 : 941,
});
test('only the named original plugins can select local art and missing files have safe fallbacks',async()=>{
  assert.equal(landscapeFor(null),null);
  assert.equal(landscapeFor({id:'act2autochess_m03'}),null);
  assert.equal(landscapeFor({id:'stage_x_frostport_bridges',options:{originalStage:{id:'other'}}}),null);
  const spec=LANDSCAPES.stage_x_frostport_bridges;
  for(const missing of [spec.id,'materials','details']){
    const art=await loadLandscape(spec,async name=>{
      if(name===missing)throw Error('decode failure');
      return read(name);
    });
    if(missing==='details') {
      assert.equal(art.images.details,null);
      assert.equal(art.tiles.materials.forbid,undefined);
      const recovered=await loadLandscape(spec,read);
      assert.ok(recovered.tiles.materials.forbid);
      assert.notEqual(recovered.key,art.key);
    } else assert.equal(art,null);
  }
  assert.equal(await loadLandscape(spec,async()=>({naturalWidth:1,naturalHeight:1})),null);
});

for(const [stageId,spec] of Object.entries(LANDSCAPES))test(spec.id+' protects the battle geometry and uses a bounded atlas',async()=>{
  const plugin=JSON.parse(await readFile(new URL('./stages/'+spec.id+'/content.json',import.meta.url)));
  const record=plugin.entries.find(e=>e.file==='stages'), stage={...record.value,id:record.id};
  assert.equal(stageId,stage.id);assert.equal(landscapeFor(stage),spec);
  const before=JSON.stringify(stage), grid=parseStage(stage,[6,18],[6,13]);
  const usable=()=>grid.flat().filter(t=>t.drawn&&(t.c<=10||t.r>=14)&&!['#','X'].includes(t.glyph))
    .map(t=>[t.r,t.c,t.glyph,t.h,t.playable]);
  const cells=usable();
  dressGrid(grid,spec);
  assert.deepEqual(usable(),cells);
  const art=await loadLandscape(spec,read), mats=landscapeMaterials(spec,true);
  for(const [name,layers] of Object.entries(mats)) {
    assert.ok(MATERIALS.includes(name));
    for(const {rect:[x,y,w,h],src} of layers) {
      assert.ok(x>=0&&y>=0&&w>0&&h>0&&x+w<=art.images[src].naturalWidth&&y+h<=art.images[src].naturalHeight);
    }
  }
  const uv=Object.fromEntries(MATERIALS.map(name=>[name,[0,0,1,1]]));
  const q=buildTileQuads(grid,uv), base=q.length;
  dressQuads(q,grid,art,uv,boxQuads);
  assert.ok(q.length>base && q.length-base<300);
  assert.ok(q.every(face=>face.u.length===4&&face.pts.flat().every(Number.isFinite)));
  assert.ok(pierShadows(grid).length<100);
  assert.equal(JSON.stringify(stage),before);
  const meshCount=q.length;
  const without=buildTileQuads(grid,uv);
  dressQuads(without,grid,{...art,images:{...art.images,details:null}},uv,boxQuads);
  assert.ok(without.length<meshCount);
});

test('the scenery layer fills portrait and desktop, ignores input and frees only its own texture',async()=>{
  const spec=LANDSCAPES.stage_x_frostport_bridges;
  let released, sprite;
  class Sprite {
    anchor={set(){}};
    position={set(){}};
    scale={set:v=>this.factor=v};
    destroy(opts){released=opts;}
  }
  const art=await loadLandscape(spec,read);
  const mounted=mountLandscape({Sprite,Texture:class{},BaseTexture:class{}},{addChild:v=>{sprite=v;}},art,{width:1500,height:900});
  assert.equal(sprite.eventMode,'none');
  for(const [width,height] of [[1920,1080],[780,390],[390,780]]){
    mounted.resize({width,height});
    assert.ok(sprite.factor*1672>=width-.01 && sprite.factor*941>=height-.01);
  }
  mounted.destroy();
  assert.deepEqual(released,{texture:true,baseTexture:true});
});
