import { menuPolicy } from './visual-policy.mjs';

// Presentation profiles, not weather/game rules. IDs and tile keys come from the
// pinned upstream stages. Other stages keep their existing presentation.
export const BATTLEFIELD_PROFILES = Object.freeze({
  act2autochess_m03: Object.freeze({ kind: 'vent', tile: 'tile_smog' }),
  act2autochess_m04: Object.freeze({ kind: 'water', tile: 'tile_deepsea' }),
  stage_x_frostport_bridges: Object.freeze({ kind:'snow', tile:'tile_road' }),
  stage_x_copper_turn_kiln: Object.freeze({ kind:'ember', tile:'tile_road' }),
  stage_x_lumen_court_island: Object.freeze({ kind:'firefly', tile:'tile_road' }),
  stage_x_rainfall_defense_yard: Object.freeze({ kind: 'rain', tile: 'tile_road' }),
});
export const ENVIRONMENT_LIMITS = Object.freeze({ low: 0, medium: 8, high: 24 });

export function battlefieldPolicy(preferences, quality, { ended = false, available = true, official = false } = {}) {
  const p = menuPolicy(preferences, quality);
  const active = p.ambient && !ended && available;
  return { tier: p.tier, active, extras: active && !official ? ENVIRONMENT_LIMITS[p.tier] : 0 };
}

// Use the renderer's parsed, visible field. Never alter rows, heights, devices,
// deployment legality, paths, or a cosmetic plugin's unfamiliar tile definition.
export function environmentTiles(stage, grid) {
  const profile = BATTLEFIELD_PROFILES[stage?.id];
  if (!profile || !Array.isArray(grid) || (stage.id.startsWith('stage_x_') && stage.options?.originalStage?.environment?.kind !== profile.kind)) return [];
  const points = [];
  for (const row of grid) for (const t of row) {
    if (!t.drawn || t.scenery || !t.focus || t.r >= 13 || t.r < 0) continue;
    if (stage.options?.originalStage && (t.c > 10 || t.r < 9)) continue;
    if (stage.tiles?.[stage.rows?.[t.r]?.[t.c]]?.tileKey !== profile.tile) continue;
    points.push({ row: t.r, col: t.c, z: t.h + 0.025, kind: profile.kind });
  }
  if (profile.kind === 'rain') {
    // The existing focus/grid clips this to the actual yard. Two low-intensity
    // service lights and a ground haze share the same bounded geometry budget.
    const rain = points.map((p, i) => ({...p, kind:i % 7 === 0 ? 'water' : 'rain'}));
    return [...points.slice(0, 2).map(p => ({...p, kind:'lamp'})),
      ...points.slice(-1).map(p => ({...p, kind:'mist'})), ...rain];
  }
  if (points.length && ['snow','ember','firefly'].includes(profile.kind)) {
    // Distribute a small budget over both approaches, not just the front row.
    const spread = [];
    for (let i=0; i<points.length/2; i++) {
      spread.push(points[i]);
      if (i !== points.length-1-i) spread.push(points[points.length-1-i]);
    }
    if (profile.kind === 'firefly') spread.unshift({kind:'water',row:10.48,col:6,z:-.47},
      {kind:'firefly',row:10.8,col:6,z:0});
    if (profile.kind === 'snow') spread.unshift({kind:'water',row:10.08,col:7.48,z:-.44});
    return spread;
  }
  return points;
}
