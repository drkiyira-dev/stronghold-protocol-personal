import {ORIGINAL_STAGE_IDS} from './custom-stage.mjs';
import {html} from '/js/ui/components.js';
import {data} from '/js/data.js';
import {getLang} from '/shared/i18n.js';
const english=()=>/^en/i.test(getLang());
export function originalStageFor(modeId){
  if(!modeId?.startsWith('mode_x_'))return null;
  const stage=Object.values(data.get('stages')||{}).find(s=>s.options?.originalStage?.modeId===modeId)?.options.originalStage;
  return ORIGINAL_STAGE_IDS.includes(stage?.id) ? stage : null;
}
export function originalStageLabel(modeId, compact=false){
  const stage=originalStageFor(modeId);
  if (!stage) return null;
  return english() && compact ? stage.code || 'RD-01' : stage.name[english()?'en':'zh'];
}
export function originalStageInfo(stage){
  const en=english();return {name:stage.name[en?'en':'zh'],code:stage.code || 'RD-01',rounds:stage.rounds,hidden:false,
    desc:stage.description[en?'en':'zh'],effects:en?
      [`Unofficial original stage · seed ${stage.seed}`,`Survive ${stage.rounds} assaults with at most ${stage.maxLeaks} leaks and LP remaining.`, 'Stage saves disabled; your standard save is retained. No official rewards.']:
      [`非官方原创关卡 · 固定种子 ${stage.seed}`,`守过 ${stage.rounds} 轮，累计漏敌不超过 ${stage.maxLeaks} 且生命未耗尽。`,'本关不存档，标准存档保留；不发放原版奖励。']};
}
export function OriginalStageBriefing({stage}){
  const info=originalStageInfo(stage);
  return html`<section class="brief-enemies personal-stage-brief"><h3 class="brief-h">${english()?'ORIGINAL STAGE':'原创关卡'} // ${info.code}</h3>
    <h2>${info.name}</h2><p>${info.desc}</p><ul>${info.effects.map(s=>html`<li key=${s}>${s}</li>`)}</ul>
    <p>${english()?'There is no Boss round.':'本关没有 Boss 回合。'}</p></section>`;
}
