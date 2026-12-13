// Original environments for the three local solo maps only. The upstream
// TileField still owns projection, row occlusion, picking, units and gate FX.
export const LANDSCAPES = Object.freeze({
  stage_x_frostport_bridges: Object.freeze({id:'frostport', sheetRow:0, tint:0xc3d4e5}),
  stage_x_copper_turn_kiln: Object.freeze({id:'copper-turn', sheetRow:1, tint:0xd8c3b5}),
  stage_x_lumen_court_island: Object.freeze({id:'lumen-court', sheetRow:2, tint:0xc2d6ce}),
});

// Only these eight original images belong in a release. Never copy a cache
// or an entire working directory into the game.
export const LANDSCAPE_FILES = Object.freeze([
  'materials.webp','details.webp',
  ...Object.values(LANDSCAPES).flatMap(({id})=>[id+'.webp',id+'-preview.webp']),
]);

export function landscapeFor(stage) {
  const spec = LANDSCAPES[stage?.id];
  return spec?.id && stage.options?.originalStage?.id === spec.id ? spec : null;
}

async function imageAsset(name) {
  const image = new Image();
  image.decoding = 'async';
  image.src = '/personal/landscapes/' + name + '.webp';
  await image.decode();
  if (!image.naturalWidth || !image.naturalHeight) throw new Error('Empty landscape');
  return image;
}

// One shared original 4 × 3 sheet. Sample inside the bevel to avoid neighbours
// bleeding into the mipmaps. Use the engine's atlas slots and existing shader.
export function landscapeMaterials({sheetRow}, details = false) {
  const layer = (column, bright = 1, rot = 0) => [{
    src:'sheet', rect:[column * 256 + 2, sheetRow * 256 + 2, 252, 252], bright, rot,
  }];
  const materials = {
    road:layer(0,1.08), road2:layer(1,1.06), road3:layer(1,1.08,180),
    wallSide:layer(3,1.12), cliff:layer(3,1.08), benchSide:layer(3),
    // Unused device materials serve as small architectural details only in
    // these fixed maps. No new textures, display lists or render passes.
    fence:layer(2), fenceSide:layer(3), sep:layer(0), sepSide:layer(3),
  };
  for (const name of ['wall','wallL','wallM','wallR','wallT','wallVM','wallB']) {
    materials[name] = layer(2, sheetRow===0 ? .88 : .98, name==='wallR' || name==='wallT' ? 180 : 0);
  }
  // No blocked tile is painted on these three boards. Its two atlas slots
  // can hold the isolated props without taking over any gameplay texture.
  if (details) {
    materials.forbid = [{src:'details', rect:[0, sheetRow * 256, 256, 256]}];
    materials.forbid2 = [{src:'details', rect:[256, sheetRow * 256, 256, 256]}];
  }
  return materials;
}

export async function loadLandscape(spec, read = imageAsset) {
  try {
    const [panorama, sheet, props] = await Promise.all([
      read(spec.id), read('materials'), read('details').catch(() => null),
    ]);
    const details = props?.naturalWidth === 512 && props?.naturalHeight === 768 ? props : null;
    if (sheet.naturalWidth !== 1024 || sheet.naturalHeight !== 768) return null;
    // TileField caches the baked atlas by key. Do not reuse placeholder
    // sprites when the optional details recover on a later visit.
    const key = 'local-landscape-1/' + spec.id + (details ? '/full' : '/base');
    return {key, landscape:spec, images:{sheet, panorama, details},
      tiles:{materials:landscapeMaterials(spec, !!details)}};
  } catch {
    // Missing or unsupported WebP leaves the ordinary procedural board intact.
    return null;
  }
}

// A single owned background texture in the existing Pixi backdrop layer.
// A camera flight moves the foreground while the much deeper scenery stays put.
export function mountLandscape(P, backdrop, art, size) {
  const img = art.images.panorama;
  const sprite = new P.Sprite(new P.Texture(new P.BaseTexture(img)));
  sprite.eventMode = 'none';
  sprite.anchor.set(.5);
  sprite.tint = art.landscape.tint;
  function resize({width, height}) {
    sprite.position.set(width * .5, height * .5);
    sprite.scale.set(Math.max(width / img.naturalWidth, height / img.naturalHeight));
  }
  resize(size);
  backdrop.addChild(sprite);
  return {resize, destroy:() => sprite.destroy({texture:true, baseTexture:true})};
}

// Called immediately after parsing a fresh renderer grid. Cut away forbidden
// padding and the unused mirrored half in these solo stages. All usable cells,
// the bench, the enemy preview and the engine's actual stage data stay intact.
export function dressGrid(grid, spec) {
  for (const row of grid) for (const tile of row) {
    if (tile.glyph === '#' || tile.glyph === 'X' || (tile.r <= 12 && tile.c > 10)) tile.drawn = false;
    if (spec.id === 'copper-turn' && tile.glyph === 'r') {
      // The tracks follow the long horizontal sections of the switchback.
      const bend = (tile.c===4 && (tile.r===12 || tile.r===10)) || (tile.c===8 && (tile.r===10 || tile.r===9));
      tile.top = bend ? 'road' : 'road2';
    }
  }
}

// Shadows underneath the piers use the same ground mesh, camera and shader.
// Only occupied cells need a soft foot, rather than the full repeating plane.
export function pierShadows(grid) {
  const quads = [];
  for (const row of grid) for (const t of row) {
    if (!t.drawn) continue;
    const x=t.c+.08, y=t.r-.14, z=-.74, a=1.19;
    quads.push({
      kind:'plane', row:t.r, col:t.c, order:0, faceDir:0, alpha:.62, shade:0,
      pts:[[x-a,y+a,z],[x+a,y+a,z],[x+a,y-a,z],[x-a,y-a,z]], u:[0,0,1,1],
    });
  }
  return quads;
}

export function dressQuads(quads, grid, art, uv, boxQuads) {
  const spec=art.landscape;
  // Bake a small contact shadow onto road corners adjacent to each ledge.
  // The original camera can fly, zoom, and highlight without repainting art.
  const raised = (r,c) => {
    const t=grid[r]?.[c];
    return t?.drawn && t.h > 0;
  };
  for (const q of quads) {
    if (q.kind !== 'low' || q.faceDir || grid[q.row][q.col].glyph !== 'r') continue;
    if (spec.id === 'copper-turn' && q.row === 11) q.rot=1;
    q.ao = [[1,-1],[1,1],[-1,1],[-1,-1]].map(([dy,dx]) =>
      1.16 - (raised(q.row+dy,q.col) ? .19 : 0) - (raised(q.row,q.col+dx) ? .15 : 0));
  }

  // Thin structural caps on open edges and mooring posts occupy no playable
  // area. These are true projected faces in the board's existing row batches.
  const garden = spec.id === 'lumen-court';
  const part = (t,x,y,w,d,h,mat,order,kind='block') => {
    const first=quads.length;
    boxQuads(quads,uv,x,y,t.h,1,h,mat,'fenceSide',{row:t.r,col:t.c,kind});
    for(let i=first;i<quads.length;i++) {
      const q=quads[i];
      for(const p of q.pts) {p[0]=x+(p[0]-x)*w; p[1]=y+(p[1]-y)*d;}
      if(q.fx !== undefined) q.fx=x+(q.fx-x)*w;
      q.order-=order; // draw over the slab, posts over caps
    }
  };
  for (const row of grid) for (const t of row) {
    if (!t.drawn || t.r<9 || t.r>12 || !['h','r'].includes(t.glyph)) continue;
    if (t.r===9 && t.c%2===1) {
      // Piles in the water or pillars extending into the mine shaft.
      const foot = spec.id==='copper-turn' ? -2.9 : -1.25;
      const pier = {r:t.r, c:t.c, h:foot};
      part(pier,t.c,8.84,garden ? .48 : .31,.39,-foot-.48,'sep',-6,'cliff');
      part({...pier,h:-.81},t.c,8.84,.62,.5,.34,'fence',-4,'cliff');
      if (foot>-2) part(pier,t.c,8.84,.53,.47,.18,'sep',-5,'cliff');
    }
    for (const dir of [1,-1]) {
      if (grid[t.r+dir]?.[t.c]?.drawn) continue;
      const y=t.r+dir*.47;
      part(t,t.c,y,1,.067,garden ? .055 : .064,'sep',2);
      if (t.c%2===0 || !grid[t.r][t.c-1]?.drawn) {
        part(t,t.c-.44,y,.105,.115,garden ? .17 : .14,'fence',4);
      }
    }
  }
  if (!art.images.details) return;
  // Upright details ride the projected outer ledge. Draw behind actors, gate
  // outlines and deploy highlights. Nothing in this list is a simulation tile.
  const detail = (mat,x,y,z,w,flat=false) => {
    const left=x-w/2, right=x+w/2, back=y+w*(flat ? .92 : .42), top=z+w*(flat ? .06 : .93);
    quads.push({kind:'cliff', row:y, col:x, order:0, faceDir:0, alpha:1, shade:1.1, u:uv[mat],
      pts:[[left,back,top],[right,back,top],[right,y,z],[left,y,z]]});
  };
  if (spec.id==='frostport') {
    for(const c of [3.3, 8.82]) detail('forbid',c,12.45,.03,.64);
    detail('forbid2',7.58,9.75,-.46,.97,true);
    detail('forbid2',2.06,10.88,-.44,.73,true);
  } else if (spec.id==='copper-turn') {
    // A service siding beyond the road, with its own sleepers and two rails.
    const siding={r:13,c:6,h:-.4};
    part(siding,6.25,12.88,6.8,.85,.35,'sep',2,'cliff');
    for(const y of [12.6,13.11]) part({...siding,h:-.05},6.25,y,6.8,.047,.08,'fence',4,'cliff');
    detail('forbid',4.7,12.53,.01,1.03);
    detail('forbid2',8.75,12.52,.01,.83);
  } else if (garden) {
    for(const c of [3.2,8.84]) detail('forbid2',c,12.45,.37,.66);
    detail('forbid',6.03,10.48,-.52,.73,true);
    detail('forbid',5.83,10.15,-.51,.45,true);
    detail('forbid',2.16,9.05,-.53,.67,true);
  }
}
