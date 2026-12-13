// Personal, single-player transport for Stronghold Protocol (GPL-3.0).
// The upstream Lobby, Network, Match, economy and battle rules run unchanged.
// Transport: postMessage(C2S object) -> postMessage(original S2C object).
// Additional lifecycle frames: local.ready, local.error, local.closed.
import { Lobby } from '../upstream/server/lobby.js';
import { Network, SessionRegistry } from '../upstream/server/net.js';
import { setSimData } from '../upstream/server/sim/simdata.js';
import { setData } from './shims/data.mjs';
import { Match } from '../upstream/server/match/Match.js';
import { captureCheckpoint, restoreCheckpoint, validateCheckpoint, checkpointCompatibility } from './checkpoint.mjs';
import {validateChallenge,challengeViolation} from './challenges.mjs';
import {checkpointRunId, newRunId} from './run-identity.mjs';
import {ORIGINAL_STAGE_IDS, installStageObjective, stageResult} from './custom-stage.mjs';
import {loadOriginalStage} from './custom-stage-loader.mjs';
export {loadOriginalStage};

const DATA_FILES = [
  'config', 'chess', 'bonds', 'garrisons', 'items', 'bands', 'effects', 'choices',
  'enemies', 'factions', 'waves', 'stages', 'bosses', 'tokens', 'backups', 'tuning',
];
const MULTIPLAYER_ONLY = new Set([
  'room.join', 'room.spectate', 'room.addBot', 'room.removeBot', 'room.kick',
  'room.takeover', 'room.matchmake', 'room.matchmaking',
]);

export async function createLocalServer({ emit, fetchData, data: suppliedData, now = Date.now, loadStage = loadOriginalStage, content: suppliedContent = null, fetchIdentity } = {}) {
  if (typeof emit !== 'function') throw new TypeError('createLocalServer requires emit(message).');
  const data = suppliedData || Object.fromEntries(await Promise.all(DATA_FILES.map(async file => {
    const value = await fetchData(file);
    if (!value || typeof value !== 'object') throw new Error(`数据文件不可用：${file}.json`);
    return [file, value];
  })));
  const content = suppliedContent || await fetchIdentity?.() || null;
  if (content && !/^[a-f0-9]{64}$/.test(content.cs || '')) throw new Error('Invalid base content identity');
  setData(data);
  setSimData(data);
  const registry = new SessionRegistry({ now });
  let preferredIdentity = null, restoring = null, saveQueued = false, lastSaved = '', stopped = false;
  let restoreFrames = null;
  let challenge = null;
  let originalStage = null, stageLoading = false, stageRequest = null, stageCreating = false, stageAbort = null;
  const createSession = registry.create.bind(registry);
  registry.create = name => {
    const session = createSession(name);
    if (session && preferredIdentity && registry.size === 1) {
      registry.byPlayerId.delete(session.playerId);
      session.playerId = preferredIdentity;
      registry.byPlayerId.set(session.playerId, session);
    }
    return session;
  };
  const log = { info() {}, debug() {}, warn: (...args) => console.warn(...args), error: (...args) => console.error(...args) };
  class LocalMatch {
    constructor(options) {
      if (!restoring) {
        const selected = originalStage?.descriptor;
        setSimData(options.data);
        const match=new Match({...options,...(selected ? {seed:selected.seed} : challenge?{seed:challenge.seed,difficulty:challenge.difficulty}:{})});
        match.personalChallenge=selected ? null : challenge;
        match.personalRunId=newRunId();
        if (selected) {
          installStageObjective(match, selected, progress => emit({t:'local.stage-progress', ...progress}));
          emit({t:'local.stage-run', stage:selected, runId:match.personalRunId});
        }
        return match;
      }
      const snapshot = { ...restoring, runId:checkpointRunId(restoring), options: { ...restoring.options, roomCode: options.roomCode } };
      const match = restoreCheckpoint(snapshot, {
        data, now, log, send: options.send, broadcast: options.broadcast, onEnd: options.onEnd,
      });
      // Fresh transport IDs reject reports from the abandoned combat attempt.
      // Gameplay seed/RNG and the logical runId remain unchanged.
      match.battlePrefix='r'+newRunId().slice(4);
      match.start = () => { match.onReconnect(options.seats[0].playerId); match.flush(true); };
      return match;
    }
  }
  const lobby = new Lobby({ registry, MatchClass: LocalMatch, getData: () => data, now, log, content,
    plugins: {dataOf: cs => cs === originalStage?.descriptor.cs ? originalStage.data : null}, options: { maxRooms: 2 } });
  function saveSoon() {
    if (saveQueued || stopped) return;
    saveQueued = true;
    queueMicrotask(() => {
      saveQueued = false;
      if (stopped) return;
      const match = [...lobby.rooms.values()].find(room => room.match)?.match;
      if (!match || match.phase !== 'PREP' || match.order[0]?.ready || match._prepEndQueued) return;
      if (match.personalStage) return; // Never overwrite the existing standard checkpoint.
      try {
        const snapshot = captureCheckpoint(match);
        const signature = JSON.stringify([snapshot.runId,snapshot.state]);
        if (signature === lastSaved) return;
        lastSaved = signature;
        emit({ t: 'local.checkpoint', snapshot,restoreRequestId:match.personalRestoreRequestId });
      } catch (error) { emit({ t: 'local.save-unavailable', message: error.message }); }
    });
  }
  function restore(snapshot,requestId) {
    let session,createdRoom;
    try {
      validateCheckpoint(snapshot, data);
      session = [...registry.byPlayerId.values()][0];
      if (!session || session.playerId !== snapshot.options.seats[0].playerId) throw new Error('存档身份不匹配，请重新打开页面。');
      if (lobby.roomOf(session)?.match) throw new Error('请先离开当前模拟。');
      originalStage = null; setSimData(data); emit({t:'local.stage-cleared'});
      // The lobby broadcasts even when construction fails. Buffer the
      // synchronous attempt so the UI never sees a discarded room.
      restoreFrames = [];
      const created = lobby.create(session, { mode: 'solo', difficulty: snapshot.options.difficulty });
      if (!created.ok) throw new Error(created.detail || created.error);
      createdRoom=lobby.roomOf(session);
      restoring = snapshot;
      const started = lobby.startMatch(lobby.roomOf(session));
      if (!started.ok) throw new Error(started.detail || started.error);
      const match=createdRoom.match;
      match.personalRestoreRequestId=requestId;
      const confirmed=captureCheckpoint(match);
      challenge = snapshot.challenge || null;
      const frames = restoreFrames;
      restoreFrames = null;
      for (const frame of frames) emit(frame);
      emit({ t: 'local.restored', round: snapshot.round,requestId,snapshot:confirmed });
      saveSoon();
    } catch (error) {if(createdRoom&&lobby.roomOf(session)===createdRoom)lobby.leave(session);emit({ t: 'local.restore-error',requestId,message: error.message }); }
    finally { restoring = null; restoreFrames = null; }
  }
  function finishStageDeparture(result) {
    if (result?.ok && originalStage) {
      originalStage = null; setSimData(data);
      emit({t:'local.stage-cleared'});
    }
    return result;
  }
  const handler = {
    onHello: (...args) => lobby.onHello(...args),
    onDisconnect: (...args) => lobby.onDisconnect(...args),
    onExpire: (...args) => lobby.onExpire(...args),
    welcomeInfo: () => lobby.welcomeInfo(),
    routeGame(session,message) {
      const match=lobby.roomOf(session)?.match;
      const error=challengeViolation(match?.personalChallenge,message,match?.order.find(p=>p.playerId===session.playerId));
      if(error)return {error:'BAD_MSG',detail:error};
      return lobby.routeGame(session,message);
    },
    onMessage(session, message) {
      if (stageLoading && message.t === 'room.create') return {error:'BAD_MSG',detail:'原创关卡仍在加载，请稍候'};
      if (originalStage && ['room.setDifficulty','room.setMode','room.proposeVersion','room.setPlugins','room.rerollSetup'].includes(message.t)) return {error:'BAD_MSG',detail:'原创关卡使用独立固定配置；离开房间后可返回标准模式'};
      if (originalStage && message.t === 'room.create') {
        if (message.mode !== 'solo') return {error:'BAD_MSG',detail:'原创关卡仅支持本地单人'};
        let result;
        stageCreating = true;
        try {result = lobby.onMessage(session, {...message, difficulty:'FUNNY', version:'act2autochess'});}
        finally {stageCreating = false;}
        const room = lobby.roomOf(session), d = originalStage.descriptor;
        if (result?.ok && room && !room.match) {
          room.content = Object.freeze({cs:d.cs, vanilla:false, plugins:[d.plugin], modeId:d.modeId,
            modes:[{id:d.modeId,type:'SINGLE',difficulty:'FUNNY',name:d.name.zh}]});
          room.personalStage = d;
          lobby.broadcastState(room);
        }
        return result;
      }
      if(challenge&&message.t==='room.create')message={...message,difficulty:challenge.difficulty};
      if(challenge&&message.t==='room.setDifficulty')return {error:'BAD_MSG',detail:'请在挑战工坊中设置挑战难度'};
      const match=lobby.roomOf(session)?.match;
      const violation=challengeViolation(match?.personalChallenge,message,match?.order.find(p=>p.playerId===session.playerId));
      if(violation)return {error:'BAD_MSG',detail:violation};
      if (MULTIPLAYER_ONLY.has(message.t) || (message.t === 'room.create' && message.mode !== 'solo') || (message.t === 'room.setMode' && message.mode !== 'solo')) {
        return { error: 'BAD_MSG', detail: '个人站点仅支持独立模拟，不提供联机房间。' };
      }
      const result = lobby.onMessage(session, message);
      // The abandon button sends g.leave first; the next room.leave is already
      // NOT_IN_ROOM. Custom-content queues can also return an async answer.
      return ['g.leave','room.leave'].includes(message.t) ? Promise.resolve(result).then(finishStageDeparture) : result;
    },
  };
  const network = new Network({ registry, handler, now, log, options: { maxConnections: 1, maxOnline: 1, helloTimeoutMs: 120000 } });
  function connectTransport() {
    const listeners = new Map();
    const socket = {
      readyState: 1, bufferedAmount: 0,
      on(type, listener) { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(listener); },
      send(raw) {
        let message = JSON.parse(raw);
        if (stageCreating && message.t === 'room.state') return;
        const activeMatch=[...lobby.rooms.values()].find(room=>room.match)?.match;
        const activeStage = activeMatch?.personalStage || [...lobby.rooms.values()].find(room=>room.personalStage)?.personalStage;
        if (activeStage) message = stageResult(message, activeStage);
        const activeChallenge=activeMatch?.personalChallenge;
        if(message.t==='m.result' && activeChallenge){message.test=true;message.personalChallenge=activeChallenge;}
        if (restoreFrames) restoreFrames.push(message);
        else emit(message);
        if (message.t === 'm.result' && !activeStage) { lastSaved = ''; emit({ t: 'local.clear-checkpoint',runId:activeMatch?.personalRunId,restoreRequestId:activeMatch?.personalRestoreRequestId }); }
        saveSoon();
      },
      ping() { for (const fn of listeners.get('pong') || []) fn(); },
      close(code = 1000, reason = '') {
        if (this.readyState !== 1) return;
        this.readyState = 3;
        for (const fn of listeners.get('close') || []) fn();
        emit({ t: 'local.closed', code, reason });
      },
      terminate() { this.close(1001, 'Local transport closed.'); },
    };
    network.handleConnection(socket, { socket: { remoteAddress: '127.0.0.1' }, headers: {} });
    return { socket, listeners };
  }
  let transport = connectTransport();
  return {
    receive(message) {
      if (stopped) return;
      if (!message || typeof message !== 'object' || Array.isArray(message)) return;
      if (message.t === 'local.identity') {
        if (!registry.size && /^p_[a-zA-Z0-9_]{1,60}$/.test(message.playerId)) preferredIdentity = message.playerId;
        return;
      }
      if (message.t === 'local.restore') { restore(message.snapshot,message.requestId); return; }
      if (message.t === 'local.stage-cancel') {
        if (message.requestId === stageRequest && !lobby.rooms.size) {
          stageRequest = null; originalStage = null; stageLoading = false;
          stageAbort?.abort(); stageAbort = null;
          emit({t:'local.stage-cleared'});
        }
        return;
      }
      if (message.t === 'local.stage') {
        if (stageLoading || [...lobby.rooms.values()].some(r => r.seats.some(Boolean))) {
          emit({t:'local.stage-error',message:'请先离开当前房间',requestId:message.requestId}); return;
        }
        if (!ORIGINAL_STAGE_IDS.includes(message.id)) { emit({t:'local.stage-error',message:'未知原创关卡',requestId:message.requestId}); return; }
        stageLoading = true;
        stageRequest = message.requestId;
        const loading = stageAbort = new AbortController();
        Promise.resolve().then(() => loadStage(undefined,{id:message.id,signal:loading.signal})).then(value => {
          if (stopped || stageRequest !== message.requestId) return;
          if (value?.descriptor?.id !== message.id) throw new Error('原创关卡与选择不符');
          originalStage = value;
          emit({t:'local.stage-set',stage:value.descriptor,requestId:message.requestId});
        }).catch(error => {if(stageRequest === message.requestId) emit({t:'local.stage-error',message:error.message,requestId:message.requestId});})
          .finally(() => {if(stageRequest === message.requestId) {stageLoading = false;stageAbort = null;}});
        return;
      }
      if (message.t === 'local.challenge') {
        try {
          if (stageLoading || originalStage) throw new Error('请先离开原创关卡房间');
          if([...lobby.rooms.values()].some(r=>r.match))throw new Error('请先离开当前对局再切换挑战');
          challenge=message.challenge ? validateChallenge(message.challenge,data.chess) : null;
          emit({t:'local.challenge-set',challenge});
        }catch(error){emit({t:'local.challenge-error',message:error.message});}
        return;
      }
      // The original host closes idle pre-hello connections. A later browser
      // reconnect needs a fresh Connection, while keeping this lobby and its
      // sessions/match intact. Before Start, the client probes with ping rather
      // than hello; both must recover a closed transport.
      if ((message.t === 'hello' || message.t === 'ping') && transport.socket.readyState !== 1) transport = connectTransport();
      for (const fn of transport.listeners.get('message') || []) fn(JSON.stringify(message), false);
      saveSoon();
    },
    dispose() {
      if (stopped) return;
      stopped = true;
      stageRequest = null; stageAbort?.abort(); stageAbort = null;
      for (const room of lobby.rooms.values()) room.match?.dispose();
      network.close();
      for (const timer of lobby.graceTimers.values()) clearTimeout(timer);
      for (const timer of lobby.resyncTimers.values()) clearTimeout(timer);
    },
    // Introspection is kept inside the worker / tests, never attached to window.
    lobby, registry, compatibility:checkpointCompatibility(data),
  };
}

// In browsers this module is the worker entry; importing in a test is inert.
if (typeof self !== 'undefined' && typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  for (const level of ['warn', 'error']) {
    const original = console[level].bind(console);
    console[level] = (...args) => {
      original(...args);
      self.postMessage({ t: 'local.log', level, message: args.map(value => value?.stack || (typeof value === 'string' ? value : JSON.stringify(value))).join(' ').slice(0, 2000) });
    };
  }
  const queued = [];
  let server = null;
  let failed = null;
  self.onmessage = ({ data }) => {
    if (data?.t === 'local.dispose') { server?.dispose(); self.close(); return; }
    if (failed) { self.postMessage({ t: 'local.error', message: failed }); return; }
    if (server) server.receive(data);
    else queued.push(data);
  };
  createLocalServer({
    emit: message => self.postMessage(message),
    fetchIdentity: async () => {
      const response = await fetch('/personal/content-identity.json');
      if (!response.ok) throw new Error('Base content identity unavailable');
      return response.json();
    },
    fetchData: async file => {
      const response = await fetch(`/data/${file}.json`);
      if (!response.ok) throw new Error(`读取 ${file}.json 失败（${response.status}）`);
      return response.json();
    },
  }).then(value => {
    server = value;
    self.postMessage({ t: 'local.ready',compatibility:value.compatibility });
    queued.splice(0).forEach(message => server.receive(message));
  }).catch(error => {
    failed = error?.message || String(error);
    self.postMessage({ t: 'local.error', message: failed });
  });
}
