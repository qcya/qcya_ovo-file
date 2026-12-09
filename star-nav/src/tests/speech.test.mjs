import assert from 'node:assert/strict';
import { NavigatorVoice } from '../speech.js';

const realTimeout = globalThis.setTimeout;
const realClearTimeout = globalThis.clearTimeout;
const realSynth = globalThis.speechSynthesis;
const realUtterance = globalThis.SpeechSynthesisUtterance;
const localFemale = { name: 'Microsoft Huihui - Chinese (Simplified)', lang: 'zh-CN', localService: true };
const remoteFemale = { name: 'Microsoft Xiaoxiao Online (Natural)', lang: 'zh-CN', localService: false };
let passed = 0;

function fixture(voices = [localFemale]) {
  let time = 0, serial = 0;
  const timers = new Map(), listeners = new Map(), captions = [], states = [], busy = [];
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
  const voice = new NavigatorVoice({
    onCaption: (text, detail) => captions.push({ text, ...detail, time }),
    onSpeechState: detail => states.push(detail),
    onBusy: value => busy.push(value),
  });
  return { voice, synth, captions, states, busy, clock };
}

async function check(name, test) {
  await test(); passed++; console.log('PASS ' + name);
}

try {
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
    assert.match(intro, /^准备出发，前往比邻星 b。全程约4.25光年。预计航行342天。/);
    assert.equal(voice.stage({ s: { kind: 'near', phaseIndex: 0, body: { style: 'earth' } } }), '垂直起飞，随后转入爬升航迹。');
    assert.match(voice.arrival({ b: { name: '木星', style: 'jupiter' } }), /浮空港/);
  });
  console.log(JSON.stringify({ passed: true, scenarios: passed, captionTiming: 'onstart or explicit fallback', rate: 1.16, startDeadlineMs: 1200 }));
} finally {
  globalThis.setTimeout = realTimeout;
  globalThis.clearTimeout = realClearTimeout;
  globalThis.speechSynthesis = realSynth;
  globalThis.SpeechSynthesisUtterance = realUtterance;
}
