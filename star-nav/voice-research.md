# 声音实现与试听说明

## 当前项目实际使用什么

本项目使用浏览器的 `speechSynthesis`，只把 `getVoices()` 实际返回的中文声线列为可选项。名称中带 Microsoft 并不表示网页已接入 Azure Speech 云服务，更不表示获得了某款导航应用的专属配音。不同设备的可用音色可以不同。

声音面板短句：

> 当前使用浏览器提供的中文语音；可用音色因设备而异，尚未接入微软云端配音。

自动选择优先考虑已知女性普通话声线中的本地服务，以减小启动延迟。`genderHint` 是根据已知名称作出的提示；Web Speech 没有提供可靠的性别字段，陌生声线显示为 `unknown`。本地/远程信息来自浏览器返回的 `localService`，并非本项目自行判断。API 依据：[SpeechSynthesisVoice](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesisVoice)、[localService](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesisVoice/localService)。

## 官方云端候选

这些是未来接入正式 Azure 服务时可比较的候选，依据官方性别与风格列表筛选，尚未用当前导航文案生成，也未声称与高德声线相同。

| 候选 | Azure 标识 | 可用于比较的风格 |
| --- | --- | --- |
| 晓晓 | `zh-CN-XiaoxiaoNeural` | 默认读法、`assistant`、`calm` |
| 晓墨 | `zh-CN-XiaomoNeural` | 默认读法、`calm` |
| 晓睿 | `zh-CN-XiaoruiNeural` | 默认读法、`calm` |

“默认读法”指不指定表达风格，不假设所有音色都接受名为 `neutral` 的风格参数。这些 Azure 风格不能直接当成浏览器 `SpeechSynthesisUtterance` 参数使用。官方出处：[Azure Speech 语言与声线支持](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/language-support)。

[官方 Voice Gallery](https://speech.microsoft.com/portal?projecttype=voicegallery) 可作为云端选音入口；当前门户可能转到 Microsoft Foundry 或要求登录，不保证匿名可用。

## 已发现的官方历史样音

[微软 Build 2021 官方文章](https://techcommunity.microsoft.com/blog/azure-ai-foundry-blog/azure-text-to-speech-updates-at-build-2021/2382981) 的 “Five more Chinese voices are generally available” 表格含晓墨、晓萱、晓睿等实际音频播放器。已通过页面 DOM 核对播放器公开来源为 `tts.blob.core.windows.net/blog/2021Build/` 下的 `Xiaomo.wav`、`Xiaoxuan.wav`、`Xiaorui.wav`；文章目前提供 HTTP 媒体源。

这只是 2021 年发布的声线示例，不能代表今日模型或本项目的导航文案。当前环境已核对播放器存在和来源，未成功完成播放验证，因此不报告主观听感。未发现清晰的样音再分发许可，本项目保留官方试听页面入口，没有下载、缓存或热链这些音频作为产品配音。

[微软研究院 2021 年文章](https://www.microsoft.com/en-us/research/blog/azure-ai-milestone-new-neural-text-to-speech-models-more-closely-mirror-natural-speech/?lang=zh-cn) 另外包含晓晓的实验样音比较。它同样是历史研究演示，不是本项目已经接入的服务。

## 正式云端合成的前提

Azure 官方 REST 接口要求 Azure 账户、Speech 资源及授权凭据。本项目没有配置这些凭据或服务器，静态页面不能声称已经提供同一套云端音色。正式接入应由服务器保管密钥，为导航短句预生成并缓存自己的音频，客户端在音频实际开始播放时显示字幕。官方依据：[Text to speech REST API](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/rest-text-to-speech)。

没有调用非官方 Edge 免费接口，没有借用门户的内部鉴权，没有伪造三段试听文件。当前可实际合成的试听来自用户浏览器已经提供的音色。

## 集成接口

```js
const voice = new NavigatorVoice({
  onCaption(text, meta) { /* 导航字幕 */ },
  onPreviewCaption(text, meta) { /* 声音面板试听字幕 */ },
  onAvailability(info) { /* info.message 可直接说明可用性 */ },
  onVoicesChanged(list) { /* 更新实际中文音色列表 */ },
  onSpeechState(state) { /* state.purpose 为 navigation 或 preview */ },
});

await voice.ready();                       // 非发声的音色发现
const list = voice.listVoices();            // 无虚构云端选项
voice.selectVoice(list[0]?.id || 'auto');    // 显式选择并持久化
voice.setRate(1.16);                        // 持久化，范围 0.8–1.5
const result = await voice.preview();       // 正在使用的设备声线
```

列表项含 `id/name/lang/languageLabel/local/genderHint/recommended/selected`。`voiceId` 是当前实际声线标识，`preferredVoiceId` 是用户保存的标识或 `auto`。已选声线暂时消失时保留偏好、使用可用推荐声线并明确提示；声线恢复后自动恢复选择。粤语不会自动冒充普通话，但用户可以显式选择实际存在的粤语声线。

`preview(id?, {text?, rate?})` 返回与 `speak()` 同结构的 Promise 结果：`status/spoken/started/captioned/fallback/purpose`。试听可以在导航静音时使用，不改变导航静音开关，也不覆盖导航字幕；调用试听会取消当前播报以防叠音。试听选定的临时声线和临时速率不会修改保存的偏好，必须调用 `selectVoice` / `setRate` 才会保存。

`onAvailability` 包含 `supported/available/voiceName/voiceId/language/local/rate/message/chineseCount/mandarinCount/preferredMissing`。没有中文声线时清楚显示“当前设备未提供中文语音；字幕仍可用。”，不显示“正在播放”或假冒音频已生成。

## 同步与验证

字幕在 `utterance.onstart` 时显示；若 1.2 秒内没有启动，取消迟到播报并明确回退到字幕。播放完成、失败、取消或超时都会结算 Promise；起航流程等待结果即可，不再叠加固定 10 秒等待。切换航线、拖动、暂停、重试以及试听切换均由 generation token 与当前记录身份阻止旧事件回写。事件依据：[SpeechSynthesisUtterance start](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesisUtterance/start_event)。

验证命令：`node tests/speech.test.mjs`。16 个场景覆盖实际列表过滤、字幕随 onstart、慢启动取消、旧回调隔离、静音与恢复、音色发现、繁忙丢弃、错误与超时、名称清理、选择和速率持久化、声线消失后恢复、独立试听、方言显式选择及存储受限。测试使用模拟语音事件验证行为，并不证明本环境实际具有中文音色或已试听音质。
