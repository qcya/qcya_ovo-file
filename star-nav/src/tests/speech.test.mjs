import assert from 'node:assert/strict';
import { NavigatorVoice } from '../speech.js';
import { VOICE_PREFERENCE_KEY, VOICE_PREVIEW_TEXT, voiceIdentity } from '../voice-catalog.js';

const realTimeout = globalThis.setTimeout;
const realClearTimeout = globalThis.clearTimeout;
const realSynth = globalThis.speechSynthesis;
const realUtterance = globalThis.SpeechSynthesisUtterance;
const realStorageDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
const localFemale = { name: 'Microsoft Yaoyao - Chinese (Simplified, PRC)', lang: 'zh-CN', localService: true };
const remoteFemale = { name: 'Microsoft Xiaoxiao Online (Natural)', lang: 'zh-CN', localService: false };
let passed = 0;

function fixture(voices = [localFemale], { storage = new Map(), storageThrows = false } = {}) {
  let time = 0, serial = 0;
  const timers = new Map(), listeners = new Map(), captions = [], previewCaptions = [], states = [], busy = [], availability = [], voiceLists = [];
  globalThis.setTimeout = (fn, delay) => { const id = ++serial; timers.set(id, { fn, at: time + delay }); return id; };
  globalThis.clearTimeout = id => timers.delete(id);
  const clock = {
    get now() { return time; },
    advance(ms) {
      const end = time + ms;
      for (;;) {
        const next = [...timers.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        time = next[1].at; timers.delete(next[0]); next[1].fn();
      }
      time = end;
    },
  };
  class Utterance { constructor(text) { this.text = text; } }
  const synth = {
    voices, sent: [], cancels: 0, pending: false, speaking: false, paused: false,
    getVoices() { return this.voices; },
    addEventListener(event, fn) { listeners.set(event, fn); },
    speak(utterance) { this.pending = true; this.sent.push(utterance); },
    cancel() { this.cancels++; this.pending = false; this.speaking = false; },
    resume() { this.paused = false; },
    start(utterance = this.sent.at(-1)) { this.pending = false; this.speaking = true; utterance.onstart?.(); },
    end(utterance = this.sent.at(-1)) { this.speaking = false; utterance.onend?.(); },
    voicesChanged() { listeners.get('voiceschanged')?.(); },
  };
  globalThis.speechSynthesis = synth;
  globalThis.SpeechSynthesisUtterance = Utterance;
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem(key) { if (storageThrows) throw Error('storage blocked'); return storage.get(key) ?? null; },
    setItem(key, value) { if (storageThrows) throw Error('storage blocked'); storage.set(key, String(value)); },
  } });
  const voice = new NavigatorVoice({
    onCaption: (text, detail) => captions.push({ text, ...detail, time }),
    onPreviewCaption: (text, detail) => previewCaptions.push({ text, ...detail, time }),
    onAvailability: detail => availability.push(detail),
    onVoicesChanged: list => voiceLists.push(list),
    onSpeechState: detail => states.push(detail),
    onBusy: value => busy.push(value),
  });
  return { voice, synth, captions, previewCaptions, states, busy, clock, availability, voiceLists, storage };
}

async function check(name, test) {
  await test(); passed++; console.log('PASS ' + name);
}

try {
  await check('only the requested Yaoyao voice is offered, even with stored older preferences', async () => {
    const storage = new Map([[VOICE_PREFERENCE_KEY, JSON.stringify({voiceId:voiceIdentity(remoteFemale),rate:1.2})]]);
    const {voice} = fixture([remoteFemale, localFemale], {storage});
    assert.equal(voice.voiceName, localFemale.name);
    assert.deepEqual(voice.listVoices().map(v=>v.name), [localFemale.name]);
    assert.equal(voice.selectVoice(voiceIdentity(remoteFemale)).ok, false);
    assert.equal(voice.rate,1.2);
  });
  await check('local Mandarin female selection, faster rate and caption at onstart', async () => {
    const { voice, synth, captions, busy, clock } = fixture([remoteFemale, localFemale]);
    assert.equal(voice.voiceName, localFemale.name);
    const done = voice.speak('垂直起飞，随后转入爬升航迹。', { interrupt: true });
    assert.equal(synth.sent[0].rate, 1.16);
    assert.deepEqual(captions, []);
    assert.deepEqual(busy, []);
    clock.advance(1199);
    assert.deepEqual(captions, []);
    synth.start();
    assert.equal(captions[0].time, 1199);
    assert.equal(captions[0].mode, 'speech');
    assert.deepEqual(busy, [true]);
    synth.end();
    const result = await done;
    assert.equal(result.status, 'completed');
    assert.equal(result.spoken, true);
    assert.equal(result.fallback, false);
    assert.deepEqual(busy, [true, false]);
  });

  await check('blocked start falls back promptly and ignores a late start', async () => {
    const { voice, synth, captions, clock } = fixture();
    const done = voice.speak('准备出发。');
    const lateStart = synth.sent[0].onstart;
    clock.advance(1200);
    const result = await done;
    assert.equal(result.status, 'start-timeout');
    assert.equal(result.started, false);
    assert.equal(result.fallback, true);
    assert.equal(captions[0].mode, 'fallback');
    assert.equal(captions[0].reason, 'start-timeout');
    assert.equal(synth.cancels, 1);
    lateStart();
    assert.equal(captions.length, 1);
    const next = voice.speak('沿轨道切线加速。', { interrupt: true });
    synth.start(); lateStart(); synth.end();
    assert.equal((await next).status, 'completed');
    assert.equal(captions.at(-1).text, '沿轨道切线加速。');
  });

  await check('cancel and restart cannot revive an expired caption or resolve the new run', async () => {
    const { voice, synth, captions } = fixture();
    const old = voice.speak('旧航线。');
    const oldStart = synth.sent[0].onstart, oldEnd = synth.sent[0].onend;
    voice.cancel();
    assert.equal((await old).status, 'cancelled');
    assert.equal(captions.length, 0);
    const current = voice.speak('新航线。', { interrupt: true });
    oldStart(); oldEnd();
    assert.equal(captions.length, 0);
    synth.start(); synth.end();
    assert.equal((await current).status, 'completed');
    assert.deepEqual(captions.map(c => c.text), ['新航线。']);
  });

  await check('muting a pending intro supplies a caption and resolves the caller', async () => {
    const { voice, synth, captions } = fixture();
    const done = voice.speak('准备出发，前往月球。');
    const late = synth.sent[0].onstart;
    voice.setEnabled(false);
    const result = await done;
    assert.equal(result.status, 'cancelled');
    assert.equal(result.captioned, true);
    assert.equal(result.fallback, true);
    assert.equal(captions[0].reason, 'disabled');
    late(); assert.equal(captions.length, 1);
    const muted = await voice.speak('正在升空。');
    assert.equal(muted.status, 'disabled');
    assert.equal(synth.sent.length, 1);
    voice.setEnabled(true);
    const resumed = voice.speak('进入轨道。'); synth.start(); synth.end();
    assert.equal((await resumed).status, 'completed');
  });

  await check('initial unavailable voices show captions, later voiceschanged enables speech', async () => {
    const { voice, synth, captions } = fixture([]);
    const ready = voice.ready();
    const noVoice = await voice.speak('准备出发。');
    assert.equal(noVoice.status, 'unavailable');
    assert.equal(captions[0].mode, 'fallback');
    assert.equal(synth.sent.length, 0);
    synth.voices = [localFemale]; synth.voicesChanged();
    assert.equal((await ready).available, true);
    const spoken = voice.speak('正在升空。'); synth.start(); synth.end();
    assert.equal((await spoken).status, 'completed');
  });

  await check('busy calls do not replace the active spoken caption', async () => {
    const { voice, synth, captions } = fixture();
    const first = voice.speak('当前指令。'); synth.start();
    assert.equal((await voice.speak('过期指令。')).status, 'busy');
    assert.deepEqual(captions.map(c => c.text), ['当前指令。']);
    assert.equal(synth.sent.length, 1);
    synth.end(); await first;
  });

  await check('engine exception and missing start events always resolve with a caption', async () => {
    const { voice, synth, captions } = fixture();
    synth.speak = () => { throw Error('native speech refused'); };
    const failed = await voice.speak('准备出发。');
    assert.equal(failed.status, 'error');
    assert.equal(failed.fallback, true);
    assert.equal(captions[0].mode, 'fallback');
    const other = fixture();
    const noStart = other.voice.speak('测试指令。'); other.synth.end();
    assert.equal((await noStart).status, 'unavailable');
    assert.equal(other.captions[0].mode, 'fallback');
  });

  await check('a stuck speaking engine cannot hold the departure promise forever', async () => {
    const { voice, synth, clock, captions } = fixture();
    const done = voice.speak('测试指令。'); synth.start(); clock.advance(6000);
    const result = await done;
    assert.equal(result.status, 'timeout');
    assert.equal(result.started, true);
    assert.equal(result.spoken, false);
    assert.equal(captions.length, 1);
    assert.equal(synth.cancels, 1);
  });

  await check('intro and phase copy use navigation units and short flight instructions', async () => {
    const { voice } = fixture();
    const intro = voice.intro({ b: { name: '比邻星 b' }, distance: 4.25 * 9460730472580.8, duration: 342 * 86400 });
    assert.match(intro, /^准备出发，前往比邻星 b，全程约4.25光年，预计航行342天，/);
    assert.match(voice.stage({ s: { kind: 'near', phaseIndex: 0, body: { style: 'earth' } } }), /离地悬停.*低空前移.*爬升/);
    assert.match(voice.arrival({ b: { name: '木星', style: 'jupiter' } }), /观测轨道/);
    assert.doesNotMatch(voice.stage({s:{kind:'near',arr:true,phaseIndex:2,body:{name:'木星',style:'jupiter'}}}), /下降/);
    assert.match(voice.intro({ b: { name: 'DX3906（架空演绎）' }, distance: 1, duration: 1 }), /前往DX3906，/);
  });

  await check('voice panel exposes only actual Yaoyao voices without invented alternatives', async () => {
    const cantonese = { name: 'Sinji', lang: 'zh-HK', localService: true };
    const unknown = { name: 'Device Chinese', lang: 'zh-CN', localService: true };
    const english = { name: 'English Alice', lang: 'en-US', localService: true };
    const { voice, availability } = fixture([remoteFemale, localFemale, localFemale, cantonese, unknown, english]);
    const list = voice.listVoices();
    assert.equal(list.length, 1);
    assert.equal(list.filter(v => v.recommended).length, 1);
    assert.equal(list.find(v => v.recommended).name, localFemale.name);
    assert.equal(list[0].languageLabel, '普通话');
    assert.equal(availability.at(-1).chineseCount, 1);
    assert.equal(availability.at(-1).mandarinCount, 1);
  });

  await check('rate survives reconstruction and other voice choices cannot replace Yaoyao', async () => {
    const first = fixture([localFemale, remoteFemale]);
    const remoteId = voiceIdentity(remoteFemale);
    assert.equal(first.voice.selectVoice(remoteId).ok, false);
    assert.equal(first.voice.voiceName, localFemale.name);
    assert.equal(first.voice.setRate(1.25), 1.25);
    const saved = first.storage.get(VOICE_PREFERENCE_KEY);
    assert.deepEqual(first.voice.selectVoice('invented Azure voice'), { ok: false, reason: 'unavailable' });
    assert.equal(first.storage.get(VOICE_PREFERENCE_KEY), saved);
    const next = fixture([localFemale, remoteFemale], { storage: first.storage });
    assert.equal(next.voice.voiceId, voiceIdentity(localFemale));
    assert.equal(next.voice.rate, 1.25);
    assert.equal(next.voice.listVoices().find(v => v.selected).name, localFemale.name);
    assert.equal(next.voice.selectVoice('auto').ok, true);
    assert.equal(next.voice.voiceName, localFemale.name);
    assert.equal(next.voice.preferredVoiceId, 'auto');
    assert.equal(next.voice.rate, 1.25);
  });

  await check('temporary Yaoyao disappearance keeps captions and restores only the requested voice', async () => {
    const { voice, synth, availability, voiceLists } = fixture([localFemale, remoteFemale]);
    synth.voices = [remoteFemale]; synth.voicesChanged();
    assert.equal(voice.available, false);
    assert.equal(voice.voiceName, '');
    assert.match(availability.at(-1).message, /未提供 Microsoft Yaoyao/);
    synth.voices = [remoteFemale, localFemale]; synth.voicesChanged();
    assert.equal(voice.voiceId, voiceIdentity(localFemale));
    assert.equal(availability.at(-1).preferredMissing, false);
    assert.equal(voiceLists.at(-1).find(v => v.selected).id, voiceIdentity(localFemale));
  });

  await check('audition uses the selected real voice while muted and never replaces navigation captions or preferences', async () => {
    const { voice, synth, captions, previewCaptions, states } = fixture([localFemale, remoteFemale]);
    voice.setEnabled(false);
    const selected = voice.voiceId;
    const done = voice.preview(voiceIdentity(localFemale), { rate: 1.3 });
    assert.equal(synth.sent.at(-1).voice, localFemale);
    assert.equal(synth.sent.at(-1).rate, 1.3);
    assert.equal(synth.sent.at(-1).text, VOICE_PREVIEW_TEXT);
    assert.equal(voice.enabled, false);
    assert.equal(voice.voiceId, selected);
    assert.deepEqual(captions, []);
    assert.deepEqual(previewCaptions, []);
    synth.start();
    assert.equal(previewCaptions[0].mode, 'speech');
    assert.equal(states.at(-1).purpose, 'preview');
    synth.end();
    assert.equal((await done).spoken, true);
    assert.deepEqual(captions, []);
    assert.equal(voice.enabled, false);
    assert.equal(voice.rate, 1.16);
  });

  await check('audition timeout, repeat and navigation restart cannot leak late audio or captions', async () => {
    const { voice, synth, clock, captions, previewCaptions } = fixture();
    const old = voice.preview();
    const lateStart = synth.sent.at(-1).onstart;
    clock.advance(1200);
    assert.equal((await old).status, 'start-timeout');
    assert.equal(synth.cancels, 1);
    assert.equal(previewCaptions.length, 1);
    assert.equal(previewCaptions[0].reason, 'start-timeout');
    const second = voice.preview(undefined, { text: '第二个样音。' });
    lateStart();
    assert.equal(previewCaptions.length, 1);
    const cancelledStart = synth.sent.at(-1).onstart;
    const navigation = voice.speak('沿轨道切线加速。', { interrupt: true });
    assert.equal((await second).status, 'cancelled');
    cancelledStart(); lateStart();
    assert.equal(previewCaptions.length, 1);
    synth.start(); synth.end();
    assert.equal((await navigation).status, 'completed');
    assert.equal(captions.at(-1).text, '沿轨道切线加速。');
    assert.equal(voice.busy, false);
  });

  await check('devices without Yaoyao retain subtitles and never substitute a different language or voice', async () => {
    const cantonese = { name: 'Sinji', lang: 'zh-HK', localService: true };
    const { voice, synth, availability } = fixture([cantonese]);
    assert.equal(voice.available, false);
    assert.equal(availability.at(-1).chineseCount, 0);
    assert.equal(availability.at(-1).mandarinCount, 0);
    assert.match(availability.at(-1).message, /未提供 Microsoft Yaoyao/);
    assert.equal(voice.selectVoice(voiceIdentity(cantonese)).ok, false);
    assert.equal((await voice.preview()).spoken, false);
    assert.equal(synth.sent.length, 0);
    const noChinese = fixture([{ name: 'English', lang: 'en-US', localService: true }]);
    const missing = await noChinese.voice.preview();
    assert.equal(missing.status, 'unavailable');
    assert.equal(noChinese.synth.sent.length, 0);
    assert.match(noChinese.availability.at(-1).message, /未提供 Microsoft Yaoyao/);
    assert.equal(noChinese.previewCaptions[0].mode, 'fallback');
    assert.deepEqual(noChinese.captions, []);
  });

  await check('voice and rate changes cancel active playback and restricted storage is harmless', async () => {
    const { voice, synth, previewCaptions } = fixture([localFemale, remoteFemale], { storageThrows: true });
    const first = voice.preview();
    const staleStart = synth.sent.at(-1).onstart;
    assert.equal(voice.setRate(5), 1.5);
    assert.equal((await first).status, 'cancelled');
    staleStart(); assert.deepEqual(previewCaptions, []);
    assert.equal(voice.setRate('not a rate'), 1.5);
    assert.equal(voice.setRate(0.1), 0.8);
    const second = voice.preview();
    assert.equal(voice.selectVoice(voiceIdentity(remoteFemale)).ok, false);
    synth.start(); synth.end();
    assert.equal((await second).status, 'completed');
    assert.equal(voice.voiceName, localFemale.name);
    const third = voice.preview(); synth.start(); synth.end();
    assert.equal((await third).status, 'completed');
    assert.equal(synth.sent.at(-1).rate, 0.8);
  });
  console.log(JSON.stringify({ passed: true, scenarios: passed, captionTiming: 'onstart or explicit fallback', rate: 1.16, startDeadlineMs: 1200 }));
} finally {
  globalThis.setTimeout = realTimeout;
  globalThis.clearTimeout = realClearTimeout;
  globalThis.speechSynthesis = realSynth;
  globalThis.SpeechSynthesisUtterance = realUtterance;
  if (realStorageDescriptor) Object.defineProperty(globalThis, 'localStorage', realStorageDescriptor);
  else delete globalThis.localStorage;
}
