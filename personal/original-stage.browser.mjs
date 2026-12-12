// Real static browser + local worker. Use the production entry points, never
// force the result. startStagePreview blocks all external art in this suite.
import assert from 'node:assert/strict';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {startStagePreview} from './custom-stage-preview.mjs';
import {challengePlans} from './original-stage-fixture.mjs';
import {ORIGINAL_STAGE_IDS} from './custom-stage.mjs';
import {validateReplay} from './replays.mjs';
import {analyzeBattle} from './tactics.mjs';

const app = await startStagePreview();
const report = {automated:true, externalAssets:'blocked', stages:[], errors:[]};
let browser;
try {
  browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome', headless:true});
  const page = await browser.newPage({viewport:{width:1440,height:860}, serviceWorkers:'block'});
  page.setDefaultTimeout(30000);
  page.on('pageerror', e => report.errors.push(e.message));
  const button = name => page.getByRole('button',{name, exact:true});
  const request = (t, payload={}) => page.evaluate(async ({t,payload}) => {
    return (await window.qa.net.request(t,payload)).t;
  },{t,payload});
  const waitPrep = round => page.waitForFunction(round => {
    const pub = window.qa.store.get().match.public;
    return pub?.round===round && pub.phase==='PREP' && window.__SP_VIEW__?.raw?.mode==='prep';
  },round,{timeout:110000});
  const setVisuals = (quality, motion=true) => page.evaluate(async ({quality,motion}) => {
    (await import('/js/ui/settingsStore.js')).settingsStore.set({quality});
    (await import('/personal/visual-state.mjs')).setMenuMotion(motion);
  },{quality,motion});
  const waitMeshes = count => page.waitForFunction(count =>
    window.__SP_VIEW__.raw.stats().environment?.meshes===count, count);
  const exit = async () => {
    await page.locator('.gtop__exit').click();
    await button('放弃模拟').click();
    await page.locator('.lobby-screen').waitFor();
  };
  await page.goto(app.url);
  await page.evaluate(async () => {
    const {store}=await import('/js/store.js'), {net}=await import('/js/net.js'), {data}=await import('/js/data.js');
    window.qa={store,net,data};
  });
  await page.getByPlaceholder(/输入你的代号/).fill('MapQA');
  await button('开始').click();
  await page.locator('.lobby-screen').waitFor();
  const play = async (id, missing=false) => {
    const stage = JSON.parse(await readFile('dist/personal/stages/'+id+'.json','utf8'));
    await page.waitForFunction(()=>window.qa.store.get().connection.status==='online');
    await page.locator('.tactics-open').click();
    await page.getByRole('tab',{name:'自定义挑战',exact:true}).click();
    await page.locator('[data-stage-id]').first().waitFor();
    assert.deepEqual(await page.locator('[data-stage-id]').evaluateAll(items=>items.map(b=>b.dataset.stageId)),ORIGINAL_STAGE_IDS);
    if(id==='frostport' && !missing) {
      // The first actionable card must fit even on a short landscape screen.
      for (const [width,height] of [[390,844],[844,390],[1440,860]]) {
        await page.setViewportSize({width,height});
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
        const ui=await page.evaluate(()=>{
          const dialog=document.querySelector('.tactics');
          const cards=[...document.querySelectorAll('.stage-tile')];
          const bounds=dialog.getBoundingClientRect();
          const rect=(card,selector)=>card.querySelector(selector).getBoundingClientRect();
          return {
            firstRowInside:cards[0].getBoundingClientRect().bottom<=bounds.bottom,
            firstNewInside:cards[1].getBoundingClientRect().bottom<=bounds.bottom,
            overflow:dialog.scrollWidth>dialog.clientWidth+1 || cards.some(card=>card.scrollWidth>card.clientWidth+1),
            overlap:cards.some(card=>{
              const d=rect(card,'.stage-diagram'), t=rect(card,'.stage-objective');
              return d.left<t.right && d.bottom>t.top && d.top<t.bottom;
            }),
          };
        });
        assert.deepEqual(ui,{firstRowInside:true,firstNewInside:true,overflow:false,overlap:false},width+' × '+height);
      }
    }
    const card = button('进入'+stage.name.zh);
    assert.equal(await card.locator('.stage-diagram i').count(),36);
    await card.click();
    await page.waitForFunction(mode=>{
      const room=window.qa.store.get().room;
      return room?.content?.modeId===mode && room.seats[0]?.content==='ready';
    },stage.modeId);
    await button('开始模拟').click();
    await page.locator('.personal-stage-brief').filter({hasText:stage.name.zh}).waitFor();
    await button('准备就绪').click();
    await page.waitForFunction(()=>window.qa.store.get().match.public?.phase==='BAND_DRAFT');
    await request('g.band',{bandId:'band_sarkazb'});
    await waitPrep(1);
    await page.locator('.shopbar:not(.is-locked)').waitFor();
    await page.locator('.gtop__meta').filter({hasText:stage.name.zh}).waitFor();
    if(!missing) await page.waitForFunction(id=>window.__SP_VIEW__.raw.stats().landscape===id,id);

    await setVisuals('high');
    await page.waitForFunction(()=>window.__SP_VIEW__.raw.stats().environment?.meshes>8);
    const stats = await page.evaluate(()=>{
      const {landscape, boardArt, board3d, environment} = window.__SP_VIEW__.raw.stats();
      return {landscape,boardArt,scene3d:board3d.on,profile:environment.profile,meshes:environment.meshes};
    });
    assert.equal(stats.landscape,missing ? null : id);
    assert.equal(stats.boardArt,!missing);
    assert.equal(stats.scene3d,false);
    assert.equal(stats.profile,stage.environment.kind);
    assert.ok(stats.meshes<=stage.environment.maxParticles);
    await page.emulateMedia({reducedMotion:'reduce'});
    await waitMeshes(0);
    await page.emulateMedia({reducedMotion:'no-preference'});
    await waitMeshes(stats.meshes);
    await setVisuals('low'); await waitMeshes(0);
    await setVisuals('medium',false); await waitMeshes(0);
    if(!missing) { await setVisuals('medium'); await waitMeshes(8); }

    const crew=await page.evaluate(async plan=>{
      const {store,net,data}=window.qa;
      const state=()=>store.get().match.private;
      for(const [slot,item] of state().shop.slots.entries()) {
        if(item?.kind==='chess'&&!item.sold && item.price<=state().funds)
          await net.request('g.buy',{slot});
      }
      for(const card of state().hand.filter(c=>c?.kind==='chess')) {
        const spots=data.get('chess')[card.id].position==='RANGED' ? plan.ranged : plan.melee;
        const free=spots.find(([r,c])=>!state().board.some(p=>p.row===r&&p.col===c));
        if(!free) throw Error('No available spot for '+card.id);
        const [row,col]=free;
        await net.request('g.move',{uid:card.uid,to:{area:'board',row,col},dir:'RIGHT'});
      }
      return state().board.length;
    },challengePlans[id]);
    assert.ok(crew>0);
    await request('g.ready',{ready:true});
    await page.waitForFunction(()=>window.qa.store.get().match.battle?.authoritative===true &&
      window.__SP_VIEW__.raw.mode==='battle' && window.__SP_VIEW__.raw.stats().renderT>1);
    await waitMeshes(missing ? 0 : 8);
    await waitPrep(2);
    assert.equal(await page.evaluate(()=>window.__SP_VIEW__.raw.stats().landscape),missing ? null : id);
    report.stages.push({id,missing,stats,crew,nextRound:2});
    await exit();
  };

  // Reuse one document to expose stale state across consecutive challenges.
  for(const id of Object.keys(challengePlans)) await play(id);
  let blocked=0;
  await page.route('**/personal/landscapes/frostport.webp',route=>{blocked++;return route.abort();});
  await play('frostport',true);
  assert.ok(blocked>0);
  await setVisuals('medium');
  await request('room.create',{mode:'solo',difficulty:'FUNNY'});
  assert.equal(await page.evaluate(()=>window.qa.store.get().room.content.vanilla),true);
  await page.locator('.solo-brief').filter({hasText:'共 9 回合'}).waitFor();

  const recordings=await page.evaluate(()=>new Promise((resolve,reject)=>{
    const open=indexedDB.open('stronghold.personal.tactics',1);
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result, read=db.transaction('replays').objectStore('replays').getAll();
      read.onerror=()=>{db.close();reject(read.error);};
      read.onsuccess=()=>{db.close();resolve(read.result);};
    };
  }));
  for(const id of Object.keys(challengePlans)) {
    const replays=recordings.filter(r=>r.provenance?.scenario?.originalStage===id);
    assert.equal(replays.length,id==='frostport'?2:1);
    for(const replay of replays) {
      validateReplay(replay);
      assert.ok(replay.quality.resultReceived && !replay.quality.truncated);
      assert.ok(analyzeBattle(replay).totals.damage>0);
    }
  }
  assert.deepEqual(report.errors,[]);
  await mkdir('.cache/verification',{recursive:true});
  await writeFile('.cache/verification/original-maps.json',JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report));
} finally {
  await browser?.close();
  await app.close();
}
