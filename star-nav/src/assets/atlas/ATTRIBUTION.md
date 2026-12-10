# 星际地图 · 宇宙星表与预制视觉

## 恒星目录

派生数据来自 David Nash / Astronexus 的 **HYG 4.1**：

- https://github.com/astronexus/HYG-Database/blob/main/hyg/README.md
- 原始文件：`hyg/CURRENT/hygdata_v41.csv`，119,626 条记录。
- 目录综合 Hipparcos、Yale Bright Star Catalog 与 Gliese。
- 许可：**Creative Commons Attribution-ShareAlike 4.0 International**（CC BY-SA 4.0）。
- 许可全文：https://creativecommons.org/licenses/by-sa/4.0/

本项目的 `atlas-catalog.js` 中 HYG 派生条目继续按 CC BY-SA 4.0 提供。改动：筛选 20 pc 内近邻、有专名或视星等小于 4 的恒星；排除距离缺失或哨兵值、排除与现有航道目录重复的位置；将 pc 转换为光年并适度舍入；添加少量中文名称；显示半径根据目录光度与光谱温度量级估计，并非直接测量结果。HYG 个别双星复合光谱无法代表单颗成员，近景是类别示意。

## 邻近星系目录

来源：NASA / GSFC HEASARC **Updated Nearby Galaxy Catalog (NEARGALCAT)**。

- https://heasarc.gsfc.nasa.gov/W3Browse/all/neargalcat.html
- Karachentsev, I. D., Makarov, D. I. & Kaisina, E. I. (2013), Astronomical Journal, 145, 101.
- 获取字段：name、J2000 RA/Dec、distance、linear_diameter、morph_type、axial_ratio。
- 处理：取距离小于 3 Mpc 的记录；排除 Milky Way（单独建立银河示意）、Segue 3、Bol520、Willman1 等星团或分类争议条目；按目录形态区分螺旋、椭圆/矮椭球、不规则星系。
- 地图半径由目录 Holmberg 直径换算，不能与其他文献使用不同等亮度边界的尺寸直接比较。
- 距离是目录快照的近似值，不声称当前最佳测量。位置来自三维赤道坐标转换后的银河坐标；V1.0 保留高度，可旋转查看。星系图标的扁率参考目录轴比，图标自身的旋转角是稳定的显示参数，不是观测位置角；形态纹理不代表单个星系的照片。

## 银河系结构参考

- NASA / JPL-Caltech: https://science.nasa.gov/resource/the-milky-way-galaxy/
- NASA: https://science.nasa.gov/asset/webb/milky-way-and-our-location/

银河纹理由 `atlas-build.py` 生成。北银极俯视时太阳位于 +X，银河经度 l=90° 为 −Y；V1.0 摄像机可以绕三维体积旋转。主臂、次臂和本地臂使用一致的对数螺旋与屏幕坐标方向。本地臂位于人马臂、英仙臂之间。银河形状和亮度是示意，未尝试拟合每个实测分子云。

## 预制天体外观

`assets/atlas/*.webp` 由项目脚本一次性生成，网页按需载入与复用，不逐帧重算地表噪声。类型包括岩石、陨坑、冰质、气态云带、模拟海陆与云层、恒星光球、黑洞吸积结构及不同星系形态。

地球全球底纹来自 Three.js r170 的官方示例 `earth_atmos_2048.jpg`，相关 MIT 许可见站点 `THIRD_PARTY_NOTICES.txt`。
https://github.com/mrdoob/three.js/tree/r170/examples/textures/planets

贝努与龙宫采用已知碎石堆、赤道隆起的外观类别，轮廓及碎石不是探测器数字地形模型。

除地球底纹外，整球地貌、云系、星系结构及恒星纹理为程序化视觉示意；不是观测照片，不表示已测绘的系外行星地表。黑洞外观是示意，不能据此判断其真实吸积状态。

## V1.0 三维浏览与中文名称

地图保留目录的 XYZ 三维位置，使用可旋转的正交摄像机。银河星云增加了具有有限盘面厚度与核球高度的固定三维采样，数据由 `atlas-build-volume.py` 预生成；`galaxy-volumes-v1.bin` 包含 66,000 个示意密度点，其中银河系 24,000 个，其余为不同星系类别的复用体积。它们不是额外的已测恒星目录。

太阳系局部轨道平面由黄道坐标经 J2000 黄赤交角旋转到赤道、银河坐标。轨道相位沿用导航演示设定。系外系统的轨道平面采用固定示意朝向，不能据此推断已测的轨道倾角。星系图标采用目录位置，内部取向仍为示意。

常用中文亮星名称参照香港太空馆《亮星中英对照表》：
https://hk.space.museum/sc/web/spm/resources/teachers-corner/constellations-and-myths/glossary-of-bright-stars.html

`atlas-build-names.py` 将事实性的星名对应关系与 HYG 名称、星座及必要的拜耳编号交叉匹配，生成 `atlas-names.js`；没有复制页面解释文字。名称有歧义或无足够匹配依据时保留原目录名称。常用织女星、牛郎星、北极星等别名优先，原名称仍可检索。

太阳系分类依照 NASA / IAU 的八大行星、五个已确认矮行星口径；健神星保留在小行星类。
https://science.nasa.gov/solar-system/planets/
https://science.nasa.gov/dwarf-planets/
