# 创作与镜头

执行目录以 `scripts/everme-scenes.mjs` 所在工程为准。先用 `inspect` 读取当前工程的登记表、模块位置和入口。它只查看源码，不代表这些模块已在服务端启用。只改已有画面就定位原模块。需要并存的新画面才用 `create` 登记新标识。下列大写参数换成从本次需求得到的值，不把提示词原文当参数。

```sh
node scripts/everme-scenes.mjs inspect
node scripts/everme-scenes.mjs create SLUG --place PLACE --title "TITLE" --carrier "CARRIER" --action "ACTION" --walk "WALK" --back "BACK"
node scripts/everme-scenes.mjs inspect LOOK_ID
node scripts/everme-scenes.mjs check
node scripts/everme-scenes.mjs preview
```

1. `SLUG` 用小写短名，`PLACE` 从 `places` 中选能沿用的选编，`LOOK_ID` 使用返回的完整 `id`。名称冲突时保留原文件。`source` 为 `scaffold` 时初始几何体尚未替换，`missing` 表示缺少模块，`present` 仅说明源码存在。先完成画面与动作，再试走。
2. 独立包用 Node.js 26，初次安装执行 `npm ci --ignore-scripts`。完整站点沿用已有依赖，缺少时按项目说明安装。检查和预览会执行模块代码，只运行本人信任的源码。把返回的 `preview` 查询串加到预览进程输出的本机地址，再附 `&n=0` 看空景，按需改为 1、3、12 或 100。端口占用时可用 `preview --port PORT`。改代码后重启试映。独立包另可 `npm run build` 更新离线文件。
3. 完整站点在更新本机服务后用 `trial` 试空景。需要登录。只有获得真实资料授权时才使用 `ownerView` 看原地点的私人选编。独立命名的场景用保存回执的 `preview_path`，不要省略 `studio`。同一地点换画风时核对阅读项。访问失效后不能沿用旧的可见条目。

创建时可以加 `--motion ink`，让画面从注视点沿纸纹展开。海岸还可以用 `--motion dive`，让水线穿过画面。草原可以用 `--motion rise`。蝴蝶留在草坡，海鸥先在远处出现。草原与云海沿同一条视线呈现同一只海鸥，反向时沿原路落回草坡。见 `look-daybreak.ts` 和 `src/scenes/daybreak/`。省略该参数时从景物之间交接光线。转场在完整站点的共享画布里观察。参考 `look-ink-flight.ts` 和 `src/scenes/ink/`。近处的乌篷船载着文字，远处的梅瓣随剩余条目变化。保留旧的 `place=alpine` 选编和地址，主站在客厅画框上进出这幅画。画风归属和镜头入口可以不同。

主站从家园站台出发。望星看创造与时间，乘车看四季，乘船到回声湾和深海。三段旅程分别回到站台中央。每个独立物件都要写清来自哪里，向前和向后离开时回到哪里。画册、墙画、书架和唱片分别回到原物件。先在独立包观察画面与选中效果，回到主站后还要核对来路、相机和真实阅读入口。

- 先从后台当前视角允许读取的条目确定场景构成。区分一件物体对应一条、一个主体对应一组、纯环境与带路主体。分组依据要能在后台核对。零项不画内容物件，不用重复的远景物件凑数。
- 近处条目走 `targets`。其他位置的独立条目或分组可以由 `markers` 给出锚点，`press` 可返回 `{kind:'entry'|'group', index}`。条目索引相对整份可见列表，分组索引相对该场景约定的分组。主站阅读层负责按引用开原文。增加分组时要像深海一样同步实现阅读目录、后台顺序提示与试映。看 `src/scenes/reading.ts` 及 `src/scenes/looks/look-night-drift.ts`。分组不随屏幕宽度变化，翻组、调序和撤回时验证同一帧的可读物件没有重复或越界。
- 模块默认导出一个工厂。每个实例有自己的场景、透视相机、选择目标、更新和释放函数。参考 `src/scenes/scene.ts` 和 `src/scenes/ensemble.ts`。主站提供画布、渲染循环、画面比例、交接、正文和权限。避免另起 WebGL 上下文或永久注册帧循环。
- `frame.time` 和 `dt` 按秒计，`walk` 表示用户行进位置，`pan` 与 `tilt` 表示视线方向，`enter` 表示距离稳定构图还有多远。减少动态效果时静置环境，保留用户主动的选择。升空转场时 `frame.crossing` 为 `rise`。草原以 `enter` 衡量升空进度，云海以 `1 - enter` 得到同一位置。降到秋岸时为 `descent`，此时云海用 `enter`，秋岸用 `1 - enter`。悬停、轻触和按住物体拖动分别验证，尤其留意手指离开物体后是否误开内容。传给渲染器的只有序号和视觉提示。
- `createEnsemble` 根据 `cue` 复用当前和离开的两组模型。`slot` 是近处的相对序号，`ordinal` 是完整顺序中的序号。把 `anchor` 放在实物上，回调返回以世界单位表示的点选半径。`beacon` 可以指定传递光线的部位。按层次给远处留空间，不让多条内容都堆在一个标点下。
- 改变数量时，给留在画面里的主体算出新位置。每帧调用一次 `m.layout(x, y, z, size)`，用返回的四个分量摆放主体，再叠加水流、风和悬停。相机随数量调整时，在工厂中先建 `const spread = groupFraming(2)`，用 `spread(frame)` 在单项与多项的镜头之间过渡。开启减少动态效果后直接使用目标布局。
- `check` 会以模拟 60 Hz 切换数量并跟踪第一件物体。`firstStepPx` 记录每次切换第一帧的最大中心位移，`largestStepPx` 和 `largestRadiusStepPx` 记录过渡中单帧中心和点选半径的最大变化。检查突出的数值，结合实际轨迹判断。每秒能绘制多少帧还要在浏览器里量。
- 先摆好基础相机再让 `frame` 处理近看。`goal.eye` 和 `goal.aim` 是世界坐标。桌面需要给左边的正文留白，竖屏给下方留白。`disposeScene` 释放共享几何体和材质，另行释放自有纹理、监听器和音频资源。
- 如果两个场景都提供 `ring: {frame, radius}`，主站会用两边真实的三维摄影机投影圆面，沿圆面交接。圆在局部 XZ 平面。`frame.crossing === 'ring'` 时，配合 `enter` 调整俯仰角，留出原来的进入和离开逻辑。同一个封套在换画风时保留焦点。参考 `look-side-b.ts`。进场与退场时都检查选中和未选中的画面。
- 看漫画分镜时，参考 `look-crosswind.ts` 和 `src/scenes/crosswind/`。线稿在实例创建时绘制一次，风、围巾、火车、海鸥和翻页由每一帧的姿态与行进位置驱动。书桌上的装订和镜头由主站承担。海岸的列车和画册虽都出现红车，各自拥有不同的入口、选材和回程。
- 列车的 `frame.season` 反映要去的季节。返程车的 `frame.homebound` 为真时，从秋岸晚霞走到站灯亮起的夜晚。四季只表达环境，记录日期沿用原文。
- 数量至少试 0、1、3、12、100。点中每个可见物体，连续换组，找回末项。用页面实际帧间隔验证，录屏和读像素会额外消耗时间。主仓还要检查从星图进入、跨景打开和浏览器后退，检查资源撤回后访客端不再显示。
