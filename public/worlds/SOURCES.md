# Earth surface

NASA Blue Marble land surface and shallow-water topography, 2048×1024.

Source: https://portal.nccs.nasa.gov/datashare/astg/training/python/cartopy/background_images/land_shallow_topo_2048.jpg

Credit: NASA Earth Observatory; Reto Stöckli (land surface, shallow water, clouds).
Usage guidance: https://www.nasa.gov/nasa-brand-center/images-and-media/

No political boundaries or labels. Runtime assets are served locally.
SHA-256: 5b54cc586c6cbf2b28762ef4d4011f6cf4227a8b93a637b818a0c54090ce6c2c

## Vector coastlines, landmasses & rivers (`earth-50m.json`)

Natural Earth 1:50m physical landmass, coastline, lake, and river vector topology (`earth-50m.json`), served locally at `/worlds/earth-50m.json`.

Source: https://www.naturalearthdata.com/downloads/50m-physical-vectors/
License: Public Domain (Natural Earth Terms of Use).
No political boundaries or labels.
SHA-256: dfdd27c23c30d8a983a1f200ec0ae73f7ad1cc3b7bb88ae02f0a8a0c06faaa73

## Captured Live 3D Scene Previews (`previews/*.jpg`)

The home and four seasonal previews are 1440 × 900 frames from the project's procedural Three.js scenes. They show only the local WebGL canvas. The living room was rendered with an empty Everme profile.
- `previews/home.jpg`
- `previews/prairie.jpg`
- `previews/valley.jpg`
- `previews/alpine.jpg`
- `previews/coast.jpg`

## 低功耗后备画面

`low-power/` 的横屏与竖屏图像取自本项目实时场景。通过 `node scripts/everme-scene-posters.mjs <新目录>` 在本机公共页面只采集 WebGL 画布。采集时不登录，强制选编和连接为空。核对画面后再放入后备目录。它们供没有硬件加速的 WebGL 2 或临时丢失绘图上下文的设备使用。正常设备由实时渲染器绘制。

双星、星图、星环、港城、四季及其支线均由场景代码实时绘制。空景允许保留没有阅读入口的环境物件，例如[云海](../../src/scenes/daybreak/)里的一只海鸥。[三趾鸥](https://www.rspb.org.uk/birds-and-wildlife/kittiwake)与[普通燕鸥](https://www.rspb.org.uk/birds-and-wildlife/common-tern)用于观察体形和羽色。云海的海鸟结合了两种轮廓。[海鸥](../../src/scenes/daybreak/gull.ts)的网格、羽毛、翼拍及材质由代码生成，未使用外部图像、模型或录音。抵达港城使用 `arrival-port`。船上的 `launch-bow`、`launch-bay` 和 `launch-pier` 分别取自登船、途中和栈桥前的游客空景。无 WebGL 或要求减少动态效果时，乘船界面按划动进度直接使用这三组图。拱门后的浅湾与右舷下的斑点鳐使用 `lagoon`、`bow-ray`。越过水线，跟鳐游出礁洞，进入珊瑚花园，再到鲸和水母。对应的横竖屏后备画面依次使用 `look-night-drift`、`reef-light`、`star-whale`、`sea-depth`。[列车与车站](../../src/scenes/rail/)和[水下生物](../../src/scenes/ocean/)没有外部模型或录音依赖。

[回声湾](../../src/lib/evermeEnvironments/landscapes/echoBay.ts)的海蚀拱门与水底礁洞都用本地几何体和着色器绘制。浅湾的[鱼群和浮标](../../src/lib/evermeEnvironments/landscapes/diveFloat.ts)由代码绘制，浮标灯与水母沿用[同一套颜色](../../src/scenes/ocean/echoColors.ts)。船身和斑点鳐连续越过水线。[远处灯塔](../../src/lib/evermeEnvironments/echoIsland.ts)仅作归航背景。海下峡谷、座头鲸母子、水母群和游鱼由[水下场景代码](../../src/scenes/ocean/)生成。参照[美国国家海洋和大气管理局的物种说明](https://www.fisheries.noaa.gov/species/humpback-whale)和[夏威夷保护区母子鲸照片](https://commons.wikimedia.org/wiki/File%3AHIHWNMS_-_humpback_whale_and_calf_%2830550424163%29.jpg)观察长胸鳍、斑纹及水下光线。模型、皮肤、光束与动作均为程序生成，未嵌入参考照片。浅湾、右舷、礁洞出口、鲸群和水母群的横竖屏画面来自同一趟跟随斑点鳐的路线。保留鳐背的斑点和两翼，取景位置见[静帧脚本](../../scripts/everme-scene-posters.mjs)。横竖屏后备画面只取匿名空景。峡谷和深水的背景不含鲸或水母。独立透明姿态 `echo-whale`、`echo-calf` 和 `echo-bell` 来自同一套程序模型，按可读数量叠在对应按钮上。其底图 `tidal-inlet` 独立于秋岸 `mirror-bay`。普通列车和返程夜车分别取 `look-sea-rail` 与 `last-train`。无加速时，站台仍用同一张日景图。

[海风分镜](../../src/scenes/crosswind/)的线稿、网点和人物由项目代码绘制，海鸥和过云海时使用同一副骨架，分镜选择窄屏或宽屏布局后再绘制。空景 `look-crosswind` 不含票根或记录。

黑洞的远景沿用 `archive-orbit`。`photon-rim` 与 `tidal-core` 取自在画布上行进到 40% 和 72% 时的视角。它们供没有硬件加速的设备分段查看。正常设备使用[立体光带与星尘](../../src/lib/evermeEnvironments/landscapes/tidalLight.ts)。深处的两点光落在真实的站灯与屋灯上，出口是家园站台。

要单独更新一处画风，可以把登记名写在命令末尾，例如 `node scripts/everme-scene-posters.mjs <新目录> look-ink-flight`。安装时将成对的 WebP 放入本目录的 `low-power/`，一般画风将名称登记到 `src/components/backdrop/CSSStarfield.tsx` 的海报名单。没有独立后备图的新画风沿用该地点原景。

客厅与书房均使用空白的 Everme 作者资料。可以在空白起步站或提供同样空白响应的本机预览站上采集。作者名为 Everme，自述、纪事、技能和经历均需为空。在该站运行时使用 `EVERME_POSTER_ORIGIN=http://127.0.0.1:14998 node scripts/everme-scene-posters.mjs <新目录> hearth-ridge home-book home-passage home-sunset home-outlook`。脚本只在采集浏览器里临时打开空白旅程，不写入配置。庭院沿用 `home-passage` 这个旧地址。门外的秋千、夕阳、夜空分别采集。森林与群星使用 `look-forest`、`look-stars` 两组独立后备。书页的标题与年份在浏览时按公开纪事填入。这些后备图不会在正常游历时替代 WebGL 画面。六个下车站的车票使用同一套空景做缩略图。墙上的画由水墨场景单独绘制，靠近时再接入画内的实时镜头。书中剪纸、冰花和水母的光点都在运行时绘制。
