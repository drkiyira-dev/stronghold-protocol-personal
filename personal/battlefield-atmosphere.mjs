import { battlefieldPolicy, environmentTiles, BATTLEFIELD_PROFILES } from './battlefield-policy.mjs';

const QUAD = [[-1,1],[1,1],[1,-1],[-1,-1]];
const RAIN = [[-.012,.28],[.012,.28],[.012,0],[-.012,0]];
const GROUND = [[-1,-1],[1,-1],[1,1],[-1,1]];

/** Optional presentation on the EXISTING Pixi layer, camera and ticker.
 * Borrow upstream fxAtlas textures; no requests, render targets, filters,
 * WebGL contexts, timers, RAFs, simulation messages or random-state writes.
 */
export class BattlefieldAtmosphere {
  constructor({ P, tiles, layer, textures, preferences, settings, canvas, available = () => true }) {
    Object.assign(this, { P, tiles, layer, textures, preferences, settings, canvas, available });
    this.clock = 0; this.meshes = []; this.stage = null; this.grid = null;
    this.profile = null; this.smokeTiles = new Set(); this.builtBudget = -1; this.pixel = {}; this.official = false; this.ended = false;
    this.error = null; this.destroyed = false; this.active = false; this.budget = 0;
    this.root = new P.Container();
    this.root.label = 'personal-battlefield-atmosphere';
    this.root.eventMode = 'none'; this.root.interactiveChildren = false;
    layer.addChild(this.root);
    // Hide/release immediately on static/reduced/hidden even if the renderer's
    // ticker has already stopped. No observer or duplicate visibility listener.
    this.unsubscribe = preferences.subscribe(() => this.sync());
    // A lost WebGL context can stop the renderer before another frame. Release
    // our geometry on the event; Pixi retains responsibility for GPU recovery.
    this.contextChanged = () => this.sync();
    canvas?.addEventListener('webglcontextlost', this.contextChanged);
    canvas?.addEventListener('webglcontextrestored', this.contextChanged);
  }
  sync() {
    if (this.destroyed) return;
    const p = battlefieldPolicy(this.preferences.get(), this.settings().quality,
      { ended: this.ended, available: this.available(), official: this.official });
    this.active = p.active; this.budget = this.error ? 0 : p.extras; this.tier = p.tier;
    const cap = this.tiles.stage?.options?.originalStage?.environment?.maxParticles;
    if (Number.isInteger(cap) && cap >= 0) this.budget = Math.min(this.budget, cap);
    if (!this.budget && this.meshes.length) this.clear();
    // Upstream smoke remains the ONLY steam emitter. Low/static does not leave
    // a frozen opaque puff above a deployment tile. Water retains its base tile.
    for (const a of this.tiles.animSprites || []) if (a.kind === 'smog') a.sprite.visible = this.active;
  }
  step(dt, { official = false, ended = false } = {}) {
    if (this.destroyed) return;
    try {
      this.official = official; this.ended = ended;
      if (this.stage !== this.tiles.stage || this.grid !== this.tiles.grid) {
        this.clear(); this.stage = this.tiles.stage; this.grid = this.tiles.grid;
        this.profile = environmentTiles(this.stage, this.grid);
        this.smokeTiles = new Set(this.profile.filter(p => p.kind === 'vent').map(p => `${p.row},${p.col}`));
      }
      this.sync();
      if (this.active) this.clock += Math.min(0.1, Math.max(0, Number(dt) || 0));
      // Grid changes invalidate the selection above. Reuse it for steady frames.
      if (!this.budget || !this.profile?.length) return;
      if (this.budget !== this.builtBudget || this.tier !== this.builtTier) {
        const sources = this.profile.flatMap(p => p.kind === 'water' && this.tier === 'high' ? [p,p] : [p]).slice(0,this.budget);
        this.clear();
        const tex = this.textures();
        for (const [i, point] of sources.entries()) {
          // A projected quad, using Pixi's own mesh: ripples stay on the water
          // tile through camera flights instead of sliding across units or HUD.
          const vertices = new Float32Array(8);
          // SimpleMesh does not supply default UV/index buffers. Explicit
          // triangles are required for these projected vertices to draw pixels.
          const floating = ['snow','ember','firefly'].includes(point.kind);
          const texture = point.kind === 'water' ? tex.ring : floating ? tex.glow || tex.soft : tex.soft;
          const mesh = new this.P.SimpleMesh(texture, vertices,
            new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), new Uint16Array([0, 1, 2, 0, 2, 3]));
          const tint = this.stage.options?.originalStage?.environment?.tint;
          const stageTint = /^#[0-9a-f]{6}$/i.test(tint || '') ? Number.parseInt(tint.slice(1), 16) : 0x9bbdce;
          mesh.eventMode = 'none'; mesh.tint = point.kind === 'lamp' ? 0x5ce5d2 : (point.kind === 'rain' || floating) ? stageTint : point.kind === 'water' ? 0x94e7ed : 0x8bb9bd;
          mesh.blendMode = this.P.BLEND_MODES.ADD;
          this.root.addChild(mesh); this.meshes.push({ mesh, vertices, point, phase: i * 0.61803398875 % 1 });
        }
        this.builtBudget = this.budget; this.builtTier = this.tier;
      }
    } catch (error) { this.fail(error); }
  }
  draw(cam) {
    if (this.destroyed || this.error || !cam) return;
    try {
      for (const { mesh, vertices, point: p, phase } of this.meshes) {
        const k = (this.clock * (p.kind === 'rain' ? 0.85 : p.kind === 'water' ? 0.22 : 0.12) + phase) % 1;
        if (p.kind === 'snow' || p.kind === 'ember' || p.kind === 'firefly') {
          const snow = p.kind === 'snow', fly = p.kind === 'firefly';
          const life = (this.clock * (snow ? .18 : fly ? .11 : .27) + phase) % 1;
          const sway = this.clock * (fly ? 1.62 : .91) + 17 * phase;
          const x = p.col + .28 * Math.sin(sway) + (snow ? life * .58 : 0);
          const y = p.row + .22 * Math.cos(sway * .76);
          const z = p.z + (snow ? (1-life)*2.35 : fly ? .38+.18*Math.sin(sway*1.3) : life*1.56);
          const r = (fly ? .072 : snow ? .038 : .032) * (.78 + .42*phase);
          for (let i=0; i<4; i++) {
            const q=cam.project(x+QUAD[i][0]*r, y+QUAD[i][1]*r, z+QUAD[i][1]*r, this.pixel);
            vertices[2*i]=q.x; vertices[2*i+1]=q.y;
          }
          mesh.alpha = Math.sin(life*Math.PI) * (fly ? .67+.28*Math.sin(2.45*sway) : .83);
          continue;
        }
        if (p.kind === 'rain') {
          const z = p.z + (1 - k) * 1.7;
          const corners = RAIN;
          for (let i = 0; i < 4; i++) {
            const q = cam.project(p.col + k * 0.3 + corners[i][0], p.row + k * 0.15, z + corners[i][1], this.pixel);
            vertices[i * 2] = q.x; vertices[i * 2 + 1] = q.y;
          }
          mesh.alpha = 0.28 * Math.sin(k * Math.PI);
          continue;
        }
        const radius = p.kind === 'mist' ? 1.2 : p.kind === 'lamp' ? 0.12 : p.kind === 'water' ? 0.08 + 0.37 * k : 0.44;
        const corners = GROUND;
        for (let i = 0; i < 4; i++) {
          const q = cam.project(p.col + corners[i][0] * radius, p.row + corners[i][1] * radius, p.z, this.pixel);
          vertices[i * 2] = q.x; vertices[i * 2 + 1] = q.y;
        }
        mesh.alpha = p.kind === 'mist' ? 0.04 + 0.02 * Math.sin(k * Math.PI * 2)
          : p.kind === 'lamp' ? 0.35 + 0.12 * Math.sin(k * Math.PI * 2)
            : p.kind === 'water' ? 0.26 * Math.sin(k * Math.PI) : 0.12 + 0.07 * Math.sin(k * Math.PI * 2);
      }
      // Enhance upstream's existing steam in-place, without a second emitter.
      // No global weather overlay: only actual smog tiles on this mapped stage.
      if (this.active && this.stage?.id === 'act2autochess_m03' && !this.official) {
        let smoke = 0;
        for (const a of this.tiles.animSprites || []) if (a.kind === 'smog') {
          // Budget the current focused field, not the first (possibly hidden)
          // player's tiles in row order. Other terrain never consumes its budget.
          if (!this.smokeTiles.has(`${a.r},${a.c}`)) { a.sprite.visible = false; continue; }
          a.sprite.visible = smoke++ < (this.tier === 'high' ? 16 : 8);
          const k = (this.clock * 0.18 * a.sp + a.phase) % 1, px = a.s || 40;
          a.sprite.position.set(a.x + (k - 0.3) * px * 0.18, a.y - k * px * 0.6);
          a.sprite.scale.set(px / 128 * (0.5 + k * 0.9), px / 128 * (0.45 + k * 0.55));
          a.sprite.alpha = 0.36 * Math.sin(k * Math.PI);
        }
      }
    } catch (error) { this.fail(error); }
  }
  clear() {
    for (const { mesh } of this.meshes) mesh.destroy({ children: true, texture: false, baseTexture: false });
    this.meshes.length = 0; this.builtBudget = -1;
  }
  fail(error) {
    this.error = String(error?.message || error); this.clear();
    // Rendering is optional. A failed effect must not skip the engine's frame.
  }
  stats() {
    return { profile: BATTLEFIELD_PROFILES[this.stage?.id]?.kind || null, active: this.active, tier: this.tier,
      meshes: this.meshes.length, budget: this.budget, clock: this.clock, official: this.official,
      extraTextures: 0, extraContexts: 0, error: this.error };
  }
  destroy() {
    if (this.destroyed) return;
    this.destroyed = true; this.unsubscribe?.(); this.clear();
    this.canvas?.removeEventListener('webglcontextlost', this.contextChanged);
    this.canvas?.removeEventListener('webglcontextrestored', this.contextChanged);
    this.root.destroy({ children: true }); this.profile = null; this.smokeTiles.clear(); this.stage = null; this.grid = null;
  }
}
