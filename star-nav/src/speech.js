// Device speech only. Voice identity is reported honestly; Web Speech does not
// expose a reliable gender field or promise the same voices on every device.
const AU_KM = 149597870.7;
const LY_KM = 9460730472580.8;
const DAY_S = 86400;
const YEAR_S = 31557600;
const GAS_STYLES = new Set(['jupiter', 'saturn', 'icegas', 'neptune', 'gas']);
const SPEECH_RATE = 1.16;
const START_DEADLINE_MS = 1200;
const number = (value, digits = 1) => Number(value).toLocaleString('zh-CN', {
  useGrouping: false, maximumFractionDigits: digits,
});
const bodyName = body => String(body?.name || '目的地');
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

function voiceScore(voice) {
  const lang = String(voice.lang || '').replaceAll('_', '-').toLowerCase();
  const name = String(voice.name || '');
  // zh-HK/zh-MO and yue voices are not silently selected as Mandarin.
  if (!/^cmn(?:-|$)/.test(lang) && !/^zh(?:$|-(?:cn|tw|sg|hans|hant)(?:-|$))/.test(lang)) return -1;
  let score = /^(zh-cn|zh-hans|cmn-cn|zh-sg)/.test(lang) ? 100 : 50;
  if (/晓晓|xiaoxiao/i.test(name)) score += 160;
  else if (/晓艺|xiaoyi/i.test(name)) score += 150;
  else if (/婷婷|tingting/i.test(name)) score += 140;
  else if (/慧慧|huihui/i.test(name)) score += 130;
  else if (/google.*(?:普通话|mandarin|putonghua|中国大陆)/i.test(name)) score += 120;
  if (/natural|neural|自然/i.test(name)) score += 20;
  // Installed voices avoid a network round trip on every instruction. In
  // particular, local Huihui/Tingting outrank a remote "Natural" voice.
  if (voice.localService === true) score += 220;
  if (/云扬|yunyang|云希|yunxi|康康|kangkang|zhiwei|志伟/i.test(name)) score -= 80;
  if (voice.default) score += 1;
  return score;
}

export class NavigatorVoice {
  /**
   * onCaption(text, { mode: 'speech'|'fallback', reason? }), onBusy(boolean),
   * onAvailability({ supported, available, voiceName, language, local, rate }),
   * optional onSpeechState({ state, reason?, voiceName? }).
   * speak() resolves at speech end/cancellation or immediately on caption-only
   * fallback: { status, spoken, started, captioned, fallback, error? }.
   * A caller awaiting an intro should retain its own playback run token, then
   * depart immediately after completion; it must not add a fixed 10-second wait.
   */
  constructor({ onCaption, onAvailability, onBusy, onSpeechState } = {}) {
    this._callbacks = { onCaption, onAvailability, onBusy, onSpeechState };
    this._enabled = true;
    this._sequence = 0;
    this._active = null;
    this._voice = null;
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
  get rate() { return SPEECH_RATE; }

  _emit(name, ...values) {
    try { this._callbacks[name]?.(...values); } catch { /* A UI callback cannot strand the speech promise. */ }
  }

  _info() {
    return { supported: this._supported, available: this.available,
      voiceName: this.voiceName, language: this._voice?.lang || '',
      local: this._voice?.localService === true, rate: SPEECH_RATE };
  }

  _refresh() {
    let voices = [];
    if (this._supported) {
      try { voices = Array.from(this._synth.getVoices() || []); } catch { /* Device voices may not be ready. */ }
    }
    this._voice = voices.map(voice => ({ voice, score: voiceScore(voice) }))
      .filter(item => item.score >= 0).sort((a, b) => b.score - a.score)[0]?.voice || null;
    const info = this._info();
    const key = JSON.stringify(info);
    if (key !== this._availabilityKey) {
      this._availabilityKey = key;
      this._emit('onAvailability', info);
    }
    if (this.available && this._readyResolve) this._resolveReady();
    return info;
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
        this._emit('onCaption', record.utterance.text, { mode: 'fallback', reason: 'disabled' });
      }
      this.cancel();
      this._emit('onSpeechState', { state: 'caption-only', reason: 'disabled' });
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
      reason: status, voiceName: record.utterance.voice?.name || '' });
    record.resolve({ status, spoken: status === 'completed' && record.started,
      started: record.started, captioned: record.captioned, fallback: record.fallback,
      ...(error ? { error } : {}) });
  }

  cancel() {
    this._sequence += 1;
    const active = this._active;
    this._finish(active, 'cancelled');
    try {
      if (active || this._synth?.speaking || this._synth?.pending) this._synth?.cancel();
    } catch { /* Cancellation is best effort on unsupported engines. */ }
  }

  speak(text, { interrupt = false } = {}) {
    const caption = String(text || '').trim();
    if (interrupt) this.cancel();
    const immediate = (status, showCaption = true, error) => {
      if (showCaption) {
        this._emit('onCaption', caption, { mode: 'fallback', reason: status });
        this._emit('onSpeechState', { state: 'caption-only', reason: status });
      }
      return Promise.resolve({ status, spoken: false, started: false,
        captioned: showCaption, fallback: showCaption, ...(error ? { error } : {}) });
    };
    if (!caption) return immediate('empty', false);
    if (!this._enabled) return immediate('disabled');
    this._refresh();
    if (!this.available) return immediate('unavailable');
    // Navigation announcements expire. Do not accumulate an engine queue when
    // stages change faster than the device can speak them.
    if (this._active) return immediate('busy', false);

    const token = ++this._sequence;
    let utterance;
    try { utterance = new this._Utterance(caption); }
    catch (error) { return immediate('error', true, String(error)); }
    utterance.voice = this._voice;
    utterance.lang = this._voice.lang || 'zh-CN';
    utterance.rate = SPEECH_RATE;
    utterance.pitch = 1;
    utterance.volume = 1;
    return new Promise(resolve => {
      const record = { utterance, token, resolve, settled: false, timer: null, startTimer: null,
        started: false, captioned: false, fallback: false };
      this._active = record;
      const current = () => !record.settled && this._active === record && this._sequence === token;
      const publishCaption = (mode, reason) => {
        if (record.captioned) return;
        record.captioned = true;
        record.fallback = mode === 'fallback';
        this._emit('onCaption', caption, { mode, ...(reason ? { reason } : {}) });
      };
      const fallback = (status, error) => {
        if (!current()) return;
        publishCaption('fallback', status);
        this._finish(record, status, error);
        // Cancel after detaching callbacks: engines may deliver a late onstart
        // even when cancel() has already returned. That event cannot overwrite
        // a new caption or make a cancelled departure run again.
        try { this._synth.cancel(); } catch { /* Already settled. */ }
      };
      utterance.onstart = () => {
        if (!current()) return;
        record.started = true;
        clearTimeout(record.startTimer);
        publishCaption('speech');
        this._emit('onBusy', true);
        this._emit('onSpeechState', { state: 'speaking', voiceName: utterance.voice?.name || '' });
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
      this._emit('onSpeechState', { state: 'waiting', voiceName: utterance.voice?.name || '' });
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
    return `准备出发，前往${destination}。${distance}预计航行${durationText(m?.duration)}。全员就位。`;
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
        '已进入停泊轨道。准备下降。',
        isGas(s.body) ? '开始下降。正在接近浮空港。' : '开始下降。正在接近着陆区。',
      ][phase] || '';
      return [
        isGas(s.body) ? '离开浮空港，平稳前移。随后转入爬升航迹。' : '离地悬停，低空前移。随后转入爬升航迹。',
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
    return `已抵达${bodyName(m?.b)}。星海号已停靠${isGas(m?.b) ? '浮空港' : '地表港'}。本次导航结束。`;
  }
}
