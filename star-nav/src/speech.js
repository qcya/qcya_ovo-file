// Device speech only. Voice identity is reported honestly; Web Speech does not
// expose a reliable gender field or promise the same voices on every device.
const AU_KM = 149597870.7;
const LY_KM = 9460730472580.8;
const DAY_S = 86400;
const YEAR_S = 31557600;
const GAS_STYLES = new Set(['jupiter', 'saturn', 'icegas', 'neptune', 'gas']);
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
  if (voice.default) score += 1;
  return score;
}

export class NavigatorVoice {
  /**
   * onCaption(text), onBusy(boolean),
   * onAvailability({ supported, available, voiceName, language }).
   * speak() resolves { status, spoken, error? }. A cancelled result must never
   * start navigation; the caller should also retain its own playback run token.
   */
  constructor({ onCaption, onAvailability, onBusy } = {}) {
    this._callbacks = { onCaption, onAvailability, onBusy };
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
  }

  get enabled() { return this._enabled; }
  get available() { return Boolean(this._supported && this._voice); }
  get voiceName() { return this._voice?.name || ''; }

  _emit(name, value) {
    try { this._callbacks[name]?.(value); } catch { /* A UI callback cannot strand the speech promise. */ }
  }

  _info() {
    return { supported: this._supported, available: this.available,
      voiceName: this.voiceName, language: this._voice?.lang || '' };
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
    if (!this._enabled) this.cancel();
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
    record.resolve({ status, spoken: status === 'completed', ...(error ? { error } : {}) });
  }

  cancel() {
    this._sequence += 1;
    this._finish(this._active, 'cancelled');
    try { this._synth?.cancel(); } catch { /* Cancellation is best effort on unsupported engines. */ }
  }

  speak(text, { interrupt = false } = {}) {
    const caption = String(text || '').trim();
    if (interrupt) this.cancel();
    if (caption) this._emit('onCaption', caption);
    if (!caption) return Promise.resolve({ status: 'empty', spoken: false });
    if (!this._enabled) return Promise.resolve({ status: 'disabled', spoken: false });
    this._refresh();
    if (!this.available) return Promise.resolve({ status: 'unavailable', spoken: false });
    // Navigation announcements expire. Do not accumulate an engine queue when
    // stages change faster than the device can speak them.
    if (this._active) return Promise.resolve({ status: 'busy', spoken: false });

    const token = ++this._sequence;
    let utterance;
    try { utterance = new this._Utterance(caption); }
    catch (error) { return Promise.resolve({ status: 'error', spoken: false, error: String(error) }); }
    utterance.voice = this._voice;
    utterance.lang = this._voice.lang || 'zh-CN';
    utterance.rate = 0.96;
    utterance.pitch = 1;
    utterance.volume = 1;
    return new Promise(resolve => {
      const record = { utterance, token, resolve, settled: false, timer: null, startTimer: null };
      this._active = record;
      const current = () => !record.settled && this._active === record && this._sequence === token;
      const timeout = status => {
        if (!current()) return;
        this._finish(record, status);
        try { this._synth.cancel(); } catch { /* Already settled. */ }
      };
      utterance.onstart = () => {
        if (current()) clearTimeout(record.startTimer);
      };
      utterance.onend = () => { if (current()) this._finish(record, 'completed'); };
      utterance.onerror = event => { if (current()) this._finish(record, 'error', event?.error || 'speech-error'); };
      // A silent/blocked device must not trap the departure screen indefinitely.
      record.startTimer = setTimeout(() => timeout('unavailable'), 2800);
      record.timer = setTimeout(() => timeout('timeout'), 25000);
      this._emit('onBusy', true);
      try {
        if (this._synth.paused && typeof this._synth.resume === 'function') this._synth.resume();
        this._synth.speak(utterance);
      } catch (error) {
        this._finish(record, 'error', String(error));
      }
    });
  }

  intro(m) {
    const destination = bodyName(m?.b);
    const distance = m?.jumps > 0
      ? `全程跨度约${distanceText(m.span)}，实际飞行约${distanceText(m.distance)}。`
      : `全程约${distanceText(m?.distance, Boolean(m?.same))}。`;
    return `准备出发。目的地，${destination}。${distance}预计航行${durationText(m?.duration)}。请全员就位。`;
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
        isGas(s.body) ? '已离开浮空港，正在爬升。' : '正在升空。即将转入入轨航迹。',
        '已进入停泊轨道。正在检查出港航道。',
        '开始离轨加速。沿轨道切线进入出港航道。',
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
