// Device speech only. Voice identity is reported honestly; Web Speech does not
// expose a reliable gender field or promise the same voices on every device.
import { displayBodyName } from './catalog-display.js';
import { canLand } from './landing-policy.js';
import { DEFAULT_VOICE_RATE, VOICE_PREFERENCE_KEY, VOICE_PREVIEW_TEXT,
  isChineseVoice, isMandarinVoice, voiceIdentity, voiceGenderHint,
  voiceLanguageLabel, voiceScore, normalizeVoiceRate, isNavigationVoice, smoothSpeechText } from './voice-catalog.js';

const AU_KM = 149597870.7;
const LY_KM = 9460730472580.8;
const DAY_S = 86400;
const YEAR_S = 31557600;
const GAS_STYLES = new Set(['jupiter', 'saturn', 'icegas', 'neptune', 'gas']);
const START_DEADLINE_MS = 1200;
const number = (value, digits = 1) => Number(value).toLocaleString('zh-CN', {
  useGrouping: false, maximumFractionDigits: digits,
});
const bodyName = body => displayBodyName(body) || '目的地';
const isGas = body => GAS_STYLES.has(body?.style);

function distanceText(km, sameSystem = false) {
  if (!Number.isFinite(km) || km < 0) return '待计算';
  if (!sameSystem && km >= LY_KM * 0.01) return `${number(km / LY_KM, km / LY_KM < 10 ? 2 : 1)}光年`;
  if (km >= AU_KM) return `${number(km / AU_KM, 2)}天文单位`;
  if (km >= 10000) return `${number(km / 10000, 1)}万公里`;
  if (km >= 1) return `${number(km, 0)}公里`;
  return '不足1公里';
}

function durationText(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '待计算';
  if (seconds >= YEAR_S) {
    if (seconds >= YEAR_S * 1000) return `${number(seconds / YEAR_S, 1)}年`;
    let years = Math.floor(seconds / YEAR_S);
    let months = Math.round((seconds / YEAR_S - years) * 12);
    if (months === 12) { years += 1; months = 0; }
    return `${years}年${months ? `${months}个月` : ''}`;
  }
  if (seconds >= DAY_S) return `${Math.round(seconds / DAY_S)}天`;
  if (seconds >= 3600) {
    let hours = Math.floor(seconds / 3600);
    let minutes = Math.round((seconds % 3600) / 60);
    if (minutes === 60) { hours += 1; minutes = 0; }
    return `${hours}小时${minutes ? `${minutes}分钟` : ''}`;
  }
  if (seconds >= 60) return `${Math.round(seconds / 60)}分钟`;
  return `${Math.max(1, Math.round(seconds))}秒`;
}

export class NavigatorVoice {
  /**
   * onCaption(text, { mode: 'speech'|'fallback', reason? }), onBusy(boolean),
   * onAvailability({ supported, available, voiceName, voiceId, language, local,
   *   rate, message, chineseCount, mandarinCount, preferredMissing }),
   * optional onSpeechState({ state, reason?, voiceName?, purpose }),
   * onVoicesChanged(list), onPreviewCaption(text, metadata).
   * speak() resolves at speech end/cancellation or immediately on caption-only
   * fallback: { status, spoken, started, captioned, fallback, error? }.
   * preview(id?, { text?, rate? }) uses actual device speech even when navigation
   * is muted. It has its own caption callback and never changes the preference.
   * A caller awaiting a speech result should retain its own playback run token, then
   * depart immediately after completion; it must not add a fixed 10-second wait.
   */
  constructor({ onCaption, onAvailability, onBusy, onSpeechState, onVoicesChanged, onPreviewCaption } = {}) {
    this._callbacks = { onCaption, onAvailability, onBusy, onSpeechState, onVoicesChanged, onPreviewCaption };
    this._enabled = true;
    this._sequence = 0;
    this._active = null;
    this._voice = null;
    this._voices = [];
    this._recommendedVoice = null;
    this._preferredVoiceId = '';
    this._rate = DEFAULT_VOICE_RATE;
    try {
      const preferences = JSON.parse(globalThis.localStorage?.getItem(VOICE_PREFERENCE_KEY) || 'null');
      if (preferences && typeof preferences === 'object') {
        // Older releases let the device select another Chinese voice. The
        // requested voice is now fixed; retain speed, not a stale voice choice.
        if (typeof preferences.rate === 'number') this._rate = normalizeVoiceRate(preferences.rate);
      }
    } catch { /* Voice use does not depend on permission to store preferences. */ }
    this._readyPromise = null;
    this._readyResolve = null;
    this._readyTimer = null;
    try { this._synth = globalThis.speechSynthesis; } catch { this._synth = null; }
    this._Utterance = globalThis.SpeechSynthesisUtterance;
    this._supported = Boolean(this._synth && typeof this._synth.speak === 'function' && typeof this._Utterance === 'function');
    this._voiceListener = () => this._refresh();
    if (this._supported) {
      if (typeof this._synth.addEventListener === 'function') {
        this._synth.addEventListener('voiceschanged', this._voiceListener);
      } else {
        const previous = this._synth.onvoiceschanged;
        this._synth.onvoiceschanged = event => {
          if (typeof previous === 'function') previous.call(this._synth, event);
          this._refresh();
        };
      }
    }
    this._refresh();
    // Begin voice discovery while the map loads. Do not "warm up" by playing
    // an invisible/inaudible utterance, which can consume the first user gesture
    // and leave a stale utterance in the browser's queue.
    this.ready();
  }

  get enabled() { return this._enabled; }
  get available() { return Boolean(this._supported && this._voice); }
  get voiceName() { return this._voice?.name || ''; }
  get voiceId() { return voiceIdentity(this._voice); }
  get preferredVoiceId() { return this._preferredVoiceId || 'auto'; }
  get rate() { return this._rate; }
  get busy() { return Boolean(this._active); }

  _emit(name, ...values) {
    try { this._callbacks[name]?.(...values); } catch { /* A UI callback cannot strand the speech promise. */ }
  }

  _info() {
    const chineseCount = this._voices.length;
    const mandarinCount = this._voices.filter(isMandarinVoice).length;
    const preferredMissing = Boolean(this._preferredVoiceId && !this._voices.some(v => voiceIdentity(v) === this._preferredVoiceId));
    let message;
    if (!this._supported) message = '当前浏览器不支持语音播报；字幕仍可用。';
    else if (!chineseCount || !this.available) message = '当前设备未提供 Microsoft Yaoyao 普通话，导航保留字幕。';
    else if (preferredMissing) message = `已选音色暂不可用，当前使用${this.voiceName}。`;
    else message = `当前使用${this.voiceName}。`;
    return { supported: this._supported, available: this.available,
      voiceName: this.voiceName, voiceId: this.voiceId, language: this._voice?.lang || '',
      local: this._voice?.localService === true, rate: this.rate,
      message, chineseCount, mandarinCount, preferredMissing };
  }

  _refresh() {
    let voices = [];
    if (this._supported) {
      try { voices = Array.from(this._synth.getVoices() || []); } catch { /* Device voices may not be ready. */ }
    }
    this._voices = [...new Map(voices.filter(isNavigationVoice).map(v => [voiceIdentity(v), v])).values()]
      .sort((a, b) => Number(isMandarinVoice(b)) - Number(isMandarinVoice(a)) || voiceScore(b) - voiceScore(a) || String(a.name).localeCompare(String(b.name)));
    this._recommendedVoice = this._voices.find(isMandarinVoice) || null;
    this._voice = this._voices.find(v => voiceIdentity(v) === this._preferredVoiceId) || this._recommendedVoice;
    const info = this._info();
    const key = JSON.stringify(info);
    if (key !== this._availabilityKey) {
      this._availabilityKey = key;
      this._emit('onAvailability', info);
    }
    const list = this.listVoices(), listKey = JSON.stringify(list);
    if (listKey !== this._voicesKey) {
      this._voicesKey = listKey;
      this._emit('onVoicesChanged', list);
    }
    if (this.available && this._readyResolve) this._resolveReady();
    return info;
  }

  listVoices() {
    return this._voices.map(v => ({ id: voiceIdentity(v), name: v.name || '', lang: v.lang || '',
      languageLabel: voiceLanguageLabel(v), local: v.localService === true,
      genderHint: voiceGenderHint(v), recommended: v === this._recommendedVoice,
      selected: v === this._voice }));
  }

  refreshVoices() { return this._refresh(); }

  _savePreferences() {
    try { globalThis.localStorage?.setItem(VOICE_PREFERENCE_KEY, JSON.stringify({ voiceId: this._preferredVoiceId, rate: this._rate })); }
    catch { /* Ephemeral preferences still work in private/restricted browsers. */ }
  }

  selectVoice(id = 'auto') {
    this._refresh();
    const target = id === 'auto' ? '' : String(id);
    if (target && !this._voices.some(v => voiceIdentity(v) === target)) return { ok: false, reason: 'unavailable' };
    if (target !== this._preferredVoiceId) this.cancel();
    this._preferredVoiceId = target;
    this._savePreferences();
    this._refresh();
    return { ok: true, voiceId: this.voiceId };
  }

  setRate(rate) {
    const next = normalizeVoiceRate(rate, this._rate);
    if (next !== this._rate) this.cancel();
    this._rate = next;
    this._savePreferences();
    this._refresh();
    return this._rate;
  }

  _resolveReady() {
    clearTimeout(this._readyTimer);
    const resolve = this._readyResolve;
    this._readyResolve = null;
    this._readyPromise = null;
    if (resolve) resolve(this._info());
  }

  async ready() {
    this._refresh();
    if (!this._supported || this.available) return this._info();
    if (!this._readyPromise) {
      this._readyPromise = new Promise(resolve => {
        this._readyResolve = resolve;
        this._readyTimer = setTimeout(() => { this._refresh(); this._resolveReady(); }, 1800);
      });
    }
    return this._readyPromise;
  }

  setEnabled(enabled) {
    this._enabled = Boolean(enabled);
    if (!this._enabled) {
      const record = this._active;
      if (record && !record.captioned) {
        record.captioned = true;
        record.fallback = true;
        this._emit(record.purpose === 'preview' ? 'onPreviewCaption' : 'onCaption', record.utterance.text,
          { mode: 'fallback', reason: 'disabled', purpose: record.purpose });
      }
      this.cancel();
      this._emit('onSpeechState', { state: 'caption-only', reason: 'disabled', purpose: 'navigation' });
    }
    else this._refresh();
  }

  _finish(record, status, error) {
    if (!record || record.settled) return;
    record.settled = true;
    clearTimeout(record.timer);
    clearTimeout(record.startTimer);
    record.utterance.onstart = null;
    record.utterance.onend = null;
    record.utterance.onerror = null;
    if (this._active === record) {
      this._active = null;
      this._emit('onBusy', false);
    }
    this._emit('onSpeechState', { state: status === 'completed' ? 'completed' : status === 'cancelled' ? 'cancelled' : 'caption-only',
      reason: status, voiceName: record.utterance.voice?.name || '', purpose: record.purpose });
    record.resolve({ status, spoken: status === 'completed' && record.started,
      started: record.started, captioned: record.captioned, fallback: record.fallback,
      purpose: record.purpose, ...(error ? { error } : {}) });
  }

  cancel() {
    this._sequence += 1;
    const active = this._active;
    try {
      if (active || this._synth?.speaking || this._synth?.pending) this._synth?.cancel();
    } catch { /* Cancellation is best effort on unsupported engines. */ }
    // Invalidate first, then cancel the engine before invoking UI callbacks.
    // A callback may legitimately start the next utterance synchronously.
    this._finish(active, 'cancelled');
  }

  speak(text, { interrupt = false } = {}) {
    return this._speak(text, { interrupt, purpose: 'navigation' });
  }

  preview(id, { text = VOICE_PREVIEW_TEXT, rate = this.rate } = {}) {
    return this._speak(text, { interrupt: true, purpose: 'preview', voiceId: id, rate });
  }

  _speak(text, { interrupt = false, purpose = 'navigation', voiceId, rate = this.rate } = {}) {
    const caption = smoothSpeechText(text);
    const captionCallback = purpose === 'preview' ? 'onPreviewCaption' : 'onCaption';
    if (interrupt) this.cancel();
    const immediate = (status, showCaption = true, error) => {
      if (showCaption) {
        this._emit(captionCallback, caption, { mode: 'fallback', reason: status, purpose });
        this._emit('onSpeechState', { state: 'caption-only', reason: status, purpose });
      }
      return Promise.resolve({ status, spoken: false, started: false,
        captioned: showCaption, fallback: showCaption, purpose, ...(error ? { error } : {}) });
    };
    if (!caption) return immediate('empty', false);
    if (!this._enabled && purpose === 'navigation') return immediate('disabled');
    this._refresh();
    const selectedVoice = voiceId === 'auto' ? this._recommendedVoice
      : voiceId !== undefined ? this._voices.find(v => voiceIdentity(v) === voiceId) : this._voice;
    if (!this._supported || !selectedVoice) return immediate('unavailable');
    // Navigation announcements expire. Do not accumulate an engine queue when
    // stages change faster than the device can speak them.
    if (this._active) return immediate('busy', false);

    const token = ++this._sequence;
    let utterance;
    try { utterance = new this._Utterance(caption); }
    catch (error) { return immediate('error', true, String(error)); }
    utterance.voice = selectedVoice;
    utterance.lang = selectedVoice.lang || 'zh-CN';
    utterance.rate = normalizeVoiceRate(rate, this.rate);
    utterance.pitch = 1;
    utterance.volume = 1;
    return new Promise(resolve => {
      const record = { utterance, token, resolve, purpose, settled: false, timer: null, startTimer: null,
        started: false, captioned: false, fallback: false };
      this._active = record;
      const current = () => !record.settled && this._active === record && this._sequence === token;
      const publishCaption = (mode, reason) => {
        if (record.captioned) return;
        record.captioned = true;
        record.fallback = mode === 'fallback';
        this._emit(captionCallback, caption, { mode, purpose, ...(reason ? { reason } : {}) });
      };
      const fallback = (status, error) => {
        if (!current()) return;
        this._sequence += 1;
        // Invalidate callbacks before cancel(), which can itself emit onerror.
        // Stop the old audio before UI callbacks are allowed to start a new one.
        try { this._synth.cancel(); } catch { /* Still settle the promise. */ }
        publishCaption('fallback', status);
        this._finish(record, status, error);
      };
      utterance.onstart = () => {
        if (!current()) return;
        record.started = true;
        clearTimeout(record.startTimer);
        publishCaption('speech');
        if (!current()) return;
        this._emit('onBusy', true);
        if (!current()) return;
        this._emit('onSpeechState', { state: 'speaking', voiceName: utterance.voice?.name || '', purpose });
      };
      utterance.onend = () => {
        if (!current()) return;
        if (!record.started) fallback('unavailable');
        else this._finish(record, 'completed');
      };
      utterance.onerror = event => fallback('error', event?.error || 'speech-error');
      // Bound start latency. The caption becomes visible at actual speech start,
      // or as an explicit caption-only fallback after this deadline.
      record.startTimer = setTimeout(() => fallback('start-timeout'), START_DEADLINE_MS);
      record.timer = setTimeout(() => fallback('timeout'), Math.min(24000, Math.max(6000, caption.length * 240 + 3500)));
      this._emit('onSpeechState', { state: 'waiting', voiceName: utterance.voice?.name || '', purpose });
      if (!current()) return;
      try {
        if (this._synth.paused && typeof this._synth.resume === 'function') this._synth.resume();
        this._synth.speak(utterance);
      } catch (error) {
        fallback('error', String(error));
      }
    });
  }

  intro(m) {
    const destination = bodyName(m?.b);
    const distance = m?.jumps > 0
      ? `全程跨度约${distanceText(m.span)}，实际飞行约${distanceText(m.distance)}。`
      : `全程约${distanceText(m?.distance, Boolean(m?.same))}。`;
    return smoothSpeechText(`准备出发，前往${destination}。${distance}预计航行${durationText(m?.duration)}。全员就位。`);
  }

  stage(n) {
    if (n?.atEnd && n.m) return this.arrival(n.m);
    const s = n?.s || n;
    if (!s) return '';
    if (s.kind === 'near') {
      const phase = s.phaseIndex ?? 0;
      if (s.arr) return [
        `已接近${bodyName(s.body)}。准备进行轨道捕获。`,
        '正在制动，进入目标轨道。',
        canLand(s.body) ? '已进入停泊轨道，准备下降。' : '已进入观测轨道，保持环绕观察。',
        canLand(s.body) ? '开始下降，正在接近着陆基地。' : '保持观测轨道。',
      ][phase] || '';
      return [
        '离地悬停，低空前移，随后转入爬升航迹。',
        '已进入停泊轨道，保持环绕飞行。',
        '沿轨道切线加速，进入逃逸航迹。',
        n?.m?.same ? `离轨完成。沿转移航道前往${bodyName(n.m.b)}。` : '离轨完成。继续前往恒星系出口。',
      ][phase] || '';
    }
    if (s.kind === 'jump') return '正在穿越虫洞。出口航向已锁定。';
    if (s.kind === 'warp') {
      const target = String(s.target || '目的地').replace(/P-(\d+)\s*入口/g, 'P $1 虫洞入口');
      return `已接入曲率航道。前往${target}。`;
    }
    if (s.kind === 'system') {
      if (/进港/.test(s.title || '')) return '已进入目标恒星系。曲率航行结束，切换反物质推进。';
      if (/出港/.test(s.title || '')) return '沿出港航道飞行。曲率引擎保持锁止。';
      return `沿恒星系内航道前往${bodyName(n?.m?.b || s.body1)}。保持反物质推进。`;
    }
    return '';
  }

  arrival(m) {
    return canLand(m?.b)
      ? `已抵达${bodyName(m?.b)}，星海号已停靠地表基地，本次导航结束。`
      : `已抵达${bodyName(m?.b)}观测轨道，保持环绕观察，本次导航结束。`;
  }
}
