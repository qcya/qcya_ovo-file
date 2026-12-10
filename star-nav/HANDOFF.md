# 星际导航当前工程入口

仓库为 `qcya/qcya_ovo-file`，工程位于 `star-nav/`，在线地址为 https://qcya.github.io/qcya_ovo-file/star-nav/ 。源码在 `star-nav/src/`，发布文件在 `star-nav/`。

继续开发先读取 GitHub `main`、`build-info.json`、`README.md` 和 `validation-v11.json`。当前真实内容优先于旧对话、V0.6 压缩包或尚未提交的版本描述。

V1.1 从 V1.0 提交 `00f7facb4a75b9b4c4debec8e5d8913fb544b804` 接续；主功能提交 `bd32f3942fb82f8b73db1bc2620b2d2edad6173f`，土星材质修正提交 `1b4caeca1b28ead774da9f332db0e9074c0b135e`；后续验收与截图保存在其后的提交。

## 已落实的产品约定

1. `landing-policy.js` 统一决定地表与轨道访问，贴图或导入标志不能授予着陆权限。
2. 右键第三人称旋转，上拖使相机下绕、下拖上绕；中键平移中心；左键选择。缩放保留已平移的中心。
3. 基地位置固定，地表是闭合球面或小行星椭球。WebGL、Canvas、基地锚点与港点使用一致形状。
4. 开场播报不阻塞出发，只使用 Microsoft Yaoyao；没有该音色时保留字幕。
5. 实际目录为846天体、25系统、699地表目标、147轨道目标；修改后按实际CAT重算，不以旧对话数字为验收目标。

## 重建和检查

在 `star-nav/src/` 执行：

```sh
npm ci --ignore-scripts
npm test
node atlas-validate.mjs
node ship-review.mjs
npm run build
```

在仓库根目录运行 `python scripts/rebuild-catalog-v11.py --check`，可离线核对事实快照。资料说明和排除项见 `data/catalog-v11/README.md`。

全量测试检查地球与其余845天体之间的1690条往返路线；冻结目录上37项通过、0失败。最后18个小卫星补证同时改变半径和模拟质量，因此最终结果不是沿用原60天体目录的检查。

将 `src/dist/` 内容同步到 `star-nav/` 后，同时提交源码与发布文件。页面标题、带内容指纹的JS和 `build-info.json` 应对应同一版。`node_modules`、`src/dist`、`ship-v10-review` 原始RGBA属于可再生中间内容。

## 覆盖边界

本目录没有宣称收齐猎户座臂或银河系内所有中文名天体。105个已命名卫星仍待物理资料核对，暂只开放轨道；系外条目同样只到轨道。地形、基地、未来轨道相位和舰船性能是模拟。

纹理来源见 `src/assets/planet-sources.md`，浏览器实看和自动测试范围分别记录于 `validation-v11.json`。没有实际检查的帧率、音质或设备不写成已验证。补充资料应保留来源、单位、估计标记和别名，并运行对应回归。
