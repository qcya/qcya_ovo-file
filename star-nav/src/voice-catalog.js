// These helpers describe only voices actually returned by Web Speech. Cloud
// product names below are research references, never fabricated device choices.
export const DEFAULT_VOICE_RATE = 1.16;
export const VOICE_PREFERENCE_KEY = 'xinghai-voice-preferences-v1';
export const VOICE_PREVIEW_TEXT = '准备出发，前往月球，全程约三十八万公里，离地悬停后沿航迹平稳爬升。';
export const VOICE_PANEL_EXPLANATION = '导航固定使用 Microsoft Yaoyao 普通话，设备未提供该音色时保留字幕。';
export const OFFICIAL_VOICE_GALLERY = 'https://speech.microsoft.com/portal?projecttype=voicegallery';
export const OFFICIAL_VOICE_SAMPLE_PAGE = 'https://techcommunity.microsoft.com/blog/azure-ai-foundry-blog/azure-text-to-speech-updates-at-build-2021/2382981';

export const normalizeLanguage = lang => String(lang || '').replaceAll('_', '-').toLowerCase();
export const isChineseVoice = voice => /^(?:zh|cmn|yue|wuu|nan|hak|gan|hsn)(?:-|$)/.test(normalizeLanguage(voice.lang));
export const isMandarinVoice = voice => {
  const lang = normalizeLanguage(voice.lang);
  if (/^zh-.*(?:hk|mo)(?:-|$)/.test(lang)) return false;
  return /^(?:cmn(?:-|$)|zh(?:$|-(?:cn|tw|sg|hans|hant)(?:-|$)))/.test(lang);
};

export const isNavigationVoice = voice => isMandarinVoice(voice) && /yaoyao|瑶瑶/i.test(String(voice.name || ''));

// Keep each navigation cue in one utterance, with short phrase joins instead
// of the long full-sentence pauses introduced by the previous announcement copy.
export function smoothSpeechText(text) {
  return String(text || '').trim().replace(/[。！？!?；;]\s*(?=.)/g, '，').replace(/，\s*，/g, '，');
}

export function voiceIdentity(voice) {
  if (!voice) return '';
  return [voice.voiceURI || voice.name || '', voice.name || '', normalizeLanguage(voice.lang), voice.localService === true ? 'local' : 'remote']
    .map(part => encodeURIComponent(part)).join('|');
}

export function voiceGenderHint(voice) {
  const name = String(voice.name || '');
  // SpeechSynthesisVoice has no gender property. These are name hints only;
  // unfamiliar voices stay unknown instead of being labelled female by default.
  if (/晓晓|晓艺|晓墨|晓睿|晓涵|晓萱|晓梦|晓秋|晓悠|婷婷|慧慧|瑶瑶|美佳|善怡|曉佳|曉曼|曉臻|雅婷|涵涵|xiaoxiao|xiaoyi|xiaomo|xiaorui|xiaohan|xiaoxuan|xiaomeng|xiaoqiu|xiaoyou|tingting|huihui|yaoyao|meijia|sinji|hiugaai|hiumaan|hsiaochen|hsiaoyu|yating|hanhan|tracy/i.test(name)) return 'female';
  if (/云扬|云希|云健|云枫|云皓|云泽|云夏|云野|康康|志伟|李牧|yunyang|yunxi|yunjian|yunfeng|yunhao|yunze|yunxia|yunye|kangkang|zhiwei|li[ -]?mu|danny|wanlung/i.test(name)) return 'male';
  return 'unknown';
}

export function voiceLanguageLabel(voice) {
  const lang = normalizeLanguage(voice.lang);
  if (/^(yue(?:-|$)|zh-.*(?:hk|mo)(?:-|$))/.test(lang)) return '粤语';
  for (const [code, label] of [['wuu', '吴语'], ['nan', '闽南语'], ['hak', '客家话'], ['gan', '赣语'], ['hsn', '湘语']]) {
    if (lang === code || lang.startsWith(code + '-')) return label;
  }
  if (/^(zh|cmn)-(tw|hant)(?:-|$)/.test(lang)) return '国语 · 台湾';
  if (/^(zh|cmn)-sg(?:-|$)/.test(lang)) return '华语 · 新加坡';
  if (isMandarinVoice(voice)) return lang === 'zh' ? '中文' : '普通话';
  return '中文';
}

export function voiceScore(voice) {
  if (!isMandarinVoice(voice)) return -1;
  const lang = normalizeLanguage(voice.lang), name = String(voice.name || '');
  let score = /^(zh-cn|zh-hans|cmn-cn|zh-sg)/.test(lang) ? 100 : 50;
  const gender = voiceGenderHint(voice);
  if (gender === 'female') score += 1000;
  if (gender === 'male') score -= 400;
  if (/晓晓|xiaoxiao/i.test(name)) score += 160;
  else if (/晓艺|xiaoyi/i.test(name)) score += 150;
  else if (/婷婷|tingting/i.test(name)) score += 140;
  else if (/慧慧|huihui/i.test(name)) score += 130;
  if (/natural|neural|自然/i.test(name)) score += 20;
  // Within the preferred female voices, local services avoid per-message
  // network latency. The exact sound still depends on the user's installation.
  if (voice.localService === true) score += 220;
  if (voice.default) score += 1;
  return score;
}

export function normalizeVoiceRate(value, fallback = DEFAULT_VOICE_RATE) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.round(Math.max(0.8, Math.min(1.5, parsed)) * 100) / 100 : fallback;
}
