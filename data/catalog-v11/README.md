# V1.1 可核对的天体目录与着陆规则

本目录在原工程的 60 个导航天体上扩充，保留原来的天体 ID、存档关联和名称。这里保存的是从官方资料提取的名称、标识符和数值字段，不是把网页全文复制进项目。运行时不需要访问数据服务。

这次按现有来源重建目录，**没有把旧对话声称的 842 / 682 当作必须凑齐的验收数字**。生成结果、去重、遗漏和排除都可以从这些快照核对。

## 来源与范围

| 来源 | 本项目使用的内容 | 快照 / 实现 |
|---|---|---|
| [国家天文科学数据中心：小行星中英对照资源](https://nadc.china-vo.org/res/r80032/?lang=zh_CN) | 中文名、英文名、每个术语的来源 ID；作者为中国天文学会天文学名词审定委员会 | `nadc-asteroid-names.json` |
| [国家天文科学数据中心：天文学名词](https://nadc.china-vo.org/astrodict/dictbrowse) | 木卫、土卫、天卫、海卫、冥卫分类中的已匹配卫星中文名 | `nadc-moon-names.json` |
| [JPL：Planetary Satellite Mean Elements](https://ssd.jpl.nasa.gov/sats/elem/) | 正式命名卫星的编号、母体、半长轴、参考系、历元和轨道周期 | `jpl-moons.json` |
| [JPL：Planetary Satellite Physical Parameters](https://ssd.jpl.nasa.gov/sats/phys_par/) | 46 个卫星的平均半径、GM、原有误差和参考文献编号 | 合并在 `jpl-moons.json` 的 `physical` 字段 |
| [NASA：天王星卫星](https://science.nasa.gov/uranus/moons/facts/) / [NASA NSSDC 物理表](https://nssdc.gsfc.nasa.gov/planetary/factsheet/uraniansatfact.html) / [NASA：土星卫星](https://science.nasa.gov/saturn/moons/) | 额外 18 个已有旅行者或卡西尼观测、固态物理描述的卫星；逐体记录出处，补足 JPL 物理表的覆盖缺口 | `nasa-moon-surface-reviews.json` |
| [NASA/JPL SBDB Query API](https://ssd-api.jpl.nasa.gov/doc/sbdb_query.html) | 已命名小行星的永久编号、半长轴、偏心率、倾角、有效直径、绝对星等 H、GM、反照率、分类 | `jpl-asteroids.json`，仅保留与中文名词表匹配的 629 个对象 |
| [NASA：Asteroid Facts](https://science.nasa.gov/solar-system/asteroids/facts/) | 小行星属于岩石／金属／冰等固态小天体的物理类别依据，不表示表面已测绘或可安全建站 | 生成条目的 `surfaceEvidence` |
| [JPL CNEOS：Asteroid Size Estimator](https://cneos.jpl.nasa.gov/tools/ast_size_est.html) | 缺失直径时由 H 和反照率估算等效球直径的方法与限制 | `radiusMethod` / `sizeSourceUrl` |
| [NASA Exoplanet Archive：pscomppars](https://exoplanetarchive.ipac.caltech.edu/docs/API_PS_columns.html) | 16 个中文宿主在快照时的全部 18 个已确认目录行星、ICRS 坐标、距离和物理参数；逐参数参考链接保留 | `nasa-chinese-hosts-planets.json` |
| [NASA Exoplanet Archive：别名查询](https://exoplanetarchive.ipac.caltech.edu/docs/sysaliases.html) | 正式宿主名、HD / HIP 与星名的同一性 | `nasa-chinese-hosts-aliaslookup.json` / `nasa-chinese-hosts-mapping-provenance.json` |
| [HYG 4.1 数据库](https://github.com/astronexus/HYG-Database/blob/main/hyg/README.md) | 原星图的 HYG ID 与 HD / HIP 交叉标识符，按 CC BY-SA 4.0 保留标注 | `nasa-chinese-hosts-hyg-crosswalk.json`，仅保留本轮 16 个宿主与 4 个排除候选 |

源数据抓取日期为 **2026-12-11（新加坡时间）**，JSON 时间戳使用 UTC。`source-manifest.json` 记录太阳系数据的实际请求 URL、原始响应的 SHA-256、大小、排除项和匹配规则；系外数据的 SQL、URL 和 SHA-256 在 `nasa-chinese-hosts-queries.json`。仅保存筛选后的事实快照；3 MB 的完整已命名小行星 API 响应不进入仓库。

中文名词数据按该资源标明的 **CC BY 4.0** 使用。出处保留为国家天文科学数据中心／中国科学院国家天文台以及中国天文学会天文学名词审定委员会，并保留每个术语的原始链接。本项目拆分了同一个词条以分号列出的中文别名，没有为缺少正式译名的对象编造中文名。JPL / NASA 数据保留各自出处；它们不为本演示的虚构基地、纹理或导航精度背书。

## 太阳系目录的实数

以下是去重后的太阳系部分，不包括后续补入的系外行星：

| 类别 | 导航条目 | 本轮开放模拟地表着陆 |
|---|---:|---:|
| 八大行星 | 8 | 4 |
| 五个原有矮行星 | 5 | 5 |
| 正式命名天然卫星 | 169 | 64 |
| 其他小行星／小天体 | 626 | 626 |
| **太阳系合计** | **808** | **699** |

原始内置目录另外保留 19 个系外行星和 1 个架空蓝星。本轮新增 16 个有中文名的近邻宿主及其 18 个已确认目录行星，因此总数为 **846 个天体、25 个导航系统**。新增与原有系外条目都采用轨道访问。生成模块的 `CATALOG_EXTENSION_INFO` 保存派生计数，界面从实际 `CAT` 统计。

169 个卫星来自 170 行 JPL 平均轨道根数记录。Puck（天卫十五，编号 715）有 2000 年与 2025 年两个历元的轨道解；以卫星编号去重，选择较新的历元，不把两个轨道解当作两个卫星。

地表访问包含 JPL 物理表的 46 个卫星，加上 18 个经过 NASA 单体资料补证的卫星：旅行者观测的 Cordelia、Ophelia、Bianca、Cressida、Desdemona、Juliet、Portia、Rosalind、Belinda、Puck，以及卡西尼观测的 Telesto、Calypso、Methone、Pallene、Daphnis、Anthe、Aegaeon、Polydeuces。补证依据是已有观测和冰／岩石、坑洼／表面物质等物理描述，而不是某个半径阈值。它们的近似尺寸全部继续标记为估算；质量缺失时也不伪装为测量。

中文小行星词表有 637 行。以 Unicode NFKD 标准化后的英文名称与 JPL 唯一名称精确匹配，得到 629 个独立对象。重复译名合并为别名，没有做模糊匹配。其中 `ʻOumuamua / 2017 U1` 的双曲轨道不适合当前有界轨道模型，保留在来源快照但不生成导航目的地，因此实际收录 628 个匹配对象；这里包括已经存在的谷神星、鸟神星等，不能再加一遍。

### 中文宿主的行星如何接入

补入的宿主是飞马座 51、东次相、北河三、奎宿九、娄宿三、毕宿五、柳宿增十、帝、天苑四、毕宿一、少卫增八、氐宿三、轩辕十二、左枢、轩辕十、内阶一。氐宿三与左枢各有两条已确认目录行星，其余各一条。每个宿主的纳入行数均与当前快照的 `sy_pnum` 相符，距离都在 300 光年内。

匹配使用原星图 HYG 的 **HD / HIP 精确标识符**，再核对 NASA 官方别名查询。新增系统携带原 HYG ID，因此星图上的中文主星能够进入同一份行星目录；不会因“同名显示”生成第二套星体。没有把只有中文名的亮星自动当作拥有行星。

本轮按 HIP / HD 查询轩辕十四、北落师门、织女与 Keid，NASA 已确认行星表没有返回记录，因此保留浏览而没有编造行星。这只是该次档案查询结果，不宣称这些恒星永远不会被发现伴星。

18 个新增行星的 `pl_rade` 都是 NASA 档案的 **Calculated Value**，不是直接量得的半径；已写入 `estimates`。`Msini` 表示最低质量，字段保留原值及来源说明。部分大型伴星在档案中仍列为已确认行星条目，本工程不凭单个质量阈值擅自重分类。所有这些条目都是轨道访问，不用质量或半径推断出可着陆表面。

### 明确排除与未完成部分

- **`ʻOumuamua`**：JPL 给出负半长轴、偏心率大于 1。当前引擎使用有界轨道演示模板，不能把它改成正半长轴后伪装为圆轨道。
- **`Jia-Xiang Zhang` / 张家祥**：[NADC 原词条](https://nadc.china-vo.org/astrodict/termdetails?id=2162) 明确备注“中文倒译，名称不存在”。不把它偷偷匹配到名称相似的另一颗小行星。
- **`Xiangliu` / 共卫**：这是共工星的卫星，不是本次 SBDB 小行星查询中的独立对象；当前快照没有同时收齐它可用的轨道与物理参数，未生成目的地。
- **没有正式名称的暂编号卫星**：仍在 JPL 全表中，但本轮正式命名目录不纳入，不编造中文名字。
- **105 个已命名卫星的物理核对未完成**：它们的轨道身份已收录，但本轮引用的 JPL 物理参数表和逐体 NASA 补证尚未覆盖。它们可以轨道访问，暂不开放地表基地。这表示本目录的资料覆盖有限，**不表示这些卫星是气态或不存在固体表面**。
- **Aegaeon 的尺寸资料冲突**：NASA 单体页有不一致的英里／公里换算，不能照抄为精确实测值。本轮采用 NASA/NSSDC 表的 0.5 km 近似半径，明确标记为估算并保留争议说明。其固态访问依据来自天体身份、卡西尼影像和表面碎屑描述，与这个尺寸数值无关。
- **其他已知天体**：本目录不是全部太阳系、全部中文名天体或全部银河系的完整星表。补充条目应继续提供来源并去重，不以数量目标代替核对。

## 着陆不是由贴图、尺寸或名称决定

`landing-policy.js` 是 `canLand(body)`、`arrivalPolicy(body)` 和 `surfaceAssessment(body)` 的唯一规则入口。

1. 太阳系四个类地行星、五个原有矮行星、已核对的 64 个卫星、SBDB 确认类别的小行星可以到达模拟地表基地。
2. 木星、土星、天王星、海王星只到轨道。它们的云层或参考半径不是地面，视觉上显示岩石、冰或云层都不会改变策略。
3. 系外行星只到轨道。确认行星存在、测得质量／半径、推断可能是岩石，并不能在本项目中自动认证它的可着陆地表。
4. 架空蓝星没有实测表面依据，采用轨道观赏。
5. 在线导入条目默认 `unconfirmed` / `orbit`，持久化时重新计算该策略；输入自带的 `arrivalMode: 'surface'` 或 `surfaceEvidence` 不会越过核对。
6. 尺寸不是固态判定阈值。小行星的固态类别依据是官方身份和物理类别，不是“小于某半径所以可着陆”。

这里的“可着陆”是产品的**模拟地表访问权限**。地形、基地、停机坪、植被、灯光和可安全建站条件仍属演示构造，不是实际着陆场调查结论。

## 哪些数值是资料，哪些是模拟

- **已公布的有效直径**：直接使用 SBDB `diameter / 2` 作为等效半径。628 个匹配小天体中有 460 个提供该字段；有效球直径不等于精确形状模型。
- **缺失直径的小天体**：采用 CNEOS 方程 `D = 10^(3.1236 − 0.5 log10(pV) − 0.2H)`，单位为 km。优先使用目录反照率；缺失时采用明确标记的假设 `pV = 0.14`。这些条目包含 `estimates: ['radius', ...]` 与计算方法。估计误差可能很大。
- **缺失半径的卫星**：渲染器使用 1 km 的占位半径以便浏览，字段明确写明 `rendering proxy; not a physical estimate`，并标记 `estimates`。不会将该值作为实测大小介绍，也不会据此开放地表基地。
- **质量**：有有效正 GM 时换算为地球质量；没有 GM 时，仅为了导航演示使用固定密度估算，并标记 `mass`。卫星使用 1500 kg/m³、小天体使用 2000 kg/m³，这两项是模拟设定。`<0.0002` 等上限、零值和缺失值不当作精确 GM。
- **轨道**：目录记录半长轴、部分轨道根数和来源历元。但现有引擎的轨道方位、相位和航线是演示模型，不是 Horizons 实时星历。JPL 平均根数本身也不能代替高精度星历计算。
- **原有 60 条记录**：保持既有导航数值与 ID，补充可匹配的别名和出处，没有悄悄改动所有历史存档的几何尺度。旧数值仍按工程原来的近似值使用。

## 离线重建与验证

在仓库根目录执行：

```sh
python scripts/rebuild-catalog-v11.py
python scripts/rebuild-catalog-v11.py --check
node star-nav/src/tests/catalog-landing-v11.test.mjs
```

重建只需要 Python 标准库。`--check` 不写文件，并且没有网络请求；它会核对生成模块是否逐字匹配当前快照和规则。测试还覆盖目录身份唯一、父体存在、有限且为正的渲染数值、中文／英文／编号搜索、轨道策略、来源覆盖、上限值处理和在线导入的保守行为。

如需更新数据，应先按 `source-manifest.json` 中的请求获取新的官方响应，再审核匹配、冲突、去重和排除项，更新事实快照后重建。不能只改变 `CATALOG_EXTENSION_INFO` 中的数字。生成器是可读的确定性转换，不会在构建中偷偷拉取未审核的在线数据。
