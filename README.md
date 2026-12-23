# Transistor Backing Studio · 电吉他 Solo 伴奏工作站

零构建、纯原生 HTML / CSS / JS 运行的 GarageBand 风格电吉他 Solo 练习伴奏与箱头模拟工作站。支持桌面端与 **iPad / iPhone 触屏直连声卡**（iPadOS + Focusrite Scarlett 4th Gen 实测约 **5ms** 低延迟），支持 GitHub Pages 静态托管与本地 HTTP 预览（无需后端服务）。

## 五大减法隔离工作区（`Alt+1..5` 无缝不断音切换）+ 全局精准调音器

全局顶部常驻**大号触屏盲按播放/循环栏**、**导航栏伴奏总音量 + 可展开四轨调音台**以及全模式可用的**全局精准调音器（`调音器 ▾`）**：

- **全局乐器模式切换器（`吉他 (6弦)` / `4弦贝斯` / `5弦贝斯`）**：顶部一键切换并持久化，同步联动调音器定弦（含 6 套 4/5 弦贝斯预设与低音 2 次谐波参考音）、4/5/6 弦动态指板（贝斯自动隐藏 CAGED）、低频 `4×` 降采样 YIN 基频追踪（低至 `B0 = 30.87 Hz` 误差 `< 0.06¢`）、效果台 EQ 与 `Ampeg 8x10 Bass Cab` IR、4/5 线谱 TAB 与 GM Program `33`（`Electric Bass`）MIDI 导出，以及进入贝斯模式时**自动静音伴奏贝斯轨**（切回吉他自动恢复）。
- **全局调音器 (`Tuner`) & 双收音场景预设 (`电吉他 DI` / `木吉他 Mic`)**：内置 5 套吉他预设 + 6 套 4/5 弦贝斯预设（Standard / Drop D / Eb / Open G / DADGAD / BEADG / Drop A）、半音阶模式、A4 基准（432 / 440 / 442 Hz）、交互式弦位参考音与锁定；调音期间可一键静音箱头监听，切至「Mic」场景时自动启用硬件直通防啸叫。
1. **创作编曲 (`Create`)**：GarageBand 风格多轨时间轴（最高 16 小节）、**A / B / C 多段落曲式链**（`AABA`、`ABABCB` 等与独立复杂度）、和弦进行 DSL 转译器、**点选即填入 + 自动跳格和弦库**（按拍步进 / 整小节模式 + 拖拽 + **智能推荐** 选项卡）、`4/4` / `3/4` / `6/8`（慢速布鲁斯）拍号、**7 种风格 × 5 档复杂度**、**Swing % 摇摆度**、**5 档轻重音动态（含 2/4 反拍重音与 `&` 切分反拍）**、可选 Intro / Outro（默认纯鼓）、多轨 `.mid`（SMF Type 1）导出、**极简和弦谱 / 白底打印（Lead Sheet）** 与免后端 URL `#share=` 一键分享。
2. **Solo 即兴 (`Solo & Rig`)**：1 米外清晰可读的大字号和弦流横条（显示多段落徽标 `A·Lv.2` / `B·Lv.4` 与 `!`/`^`/`>`/`~` 标记）、**A–B 小节局部循环**（下拉或 `Shift+单击/拖拽` 框选）、四轨快速静音胶囊（随键盘音色动态显示 `钢琴`/`电钢琴`/`风琴`）、常驻展开的 **0–15 品交互式指板（自适应 6 弦吉他 / 4 弦贝斯 / 5 弦贝斯）**（把位区间 / 吉他 **CAGED 五指型锁定** + **实时弹奏音符脉冲高亮与等价同音位虚线环** + **Live Pitch HUD 状态面板与推弦幅度/8 音轨迹**），以及内置 **`tone-3000/nam-wasm`** 声卡直连效果链（8 联带刻度触屏旋钮 + `Ampeg 8x10` 贝斯箱体 IR + 实时延迟读数）与同步干声 DI 跟录 Re-amp 台（含 4/5/6 线谱干声转谱与 Solo/Bass MIDI）。
3. **弹速训练 (`Speed Drill`)**：独立大号 BPM 仪表盘，支持起始 / 目标 BPM、每循环 `1/2/4` 遍平滑递增 `+1~+10` BPM、进度可视化、暂停递增 / 一键重置、A–B 局部循环与 4 档节拍细分引导音（4 分 / 8 分 / 三连音 / 16 分）。
4. **盲听练耳 (`Ear Training`)**：内置三类子题型切换——**和弦进行闯关**（4/8 小节顺阶三/七和弦与副属离调，含单小节循环与罗马数字级数解析）、**单和弦色彩辨析**（`maj7 / 7 / m7 / m7b5 / dim7 / 7#9 / sus4 / aug7 / add9 / m9` 先分解再柱式播放）、**音程与调式色彩盲听**（12 种核心音程与 7 种电吉他调式音阶 + 主音持续低音）。
5. **节奏扫弦 / 贝斯律动 (`Rhythm Coach` / `Bass Groove Coach`)**：吉他模式内置 **12 种跨曲风扫弦预设**（`· / ↓ / ↓> / ↑ / ↑> / ✕`），贝斯模式自动变形为 **「贝斯律动」** 并切换至 **10 套经典贝斯律动预设**（`· / R / 5 / 8 / 3 / 7 / ✕`，覆盖 Rock/Pop/Funk/Disco/Blues/Neo-Soul/Reggae/Metal/Waltz/6-8）；支持 **A+B 双小节组合**、一键示范与防串音静音，通过 `AudioWorklet`（`115ms` 扫弦 / `165ms` 贝斯窗口）分别评估**节奏时机、扫弦方向/切音、低音误扫**或**Kick-Bass 口袋时机、Ghost 闷音与目标音高准确率**，并提供无需接琴的「模拟扫弦演示 / 模拟贝斯律动演示」。

## 核心功能详解

1. **GarageBand 风格多轨时间轴、7 大曲风与乐手级轻重音动态**
   - 包含 **和弦轨（Chords）** 与 **四轨乐器配器**：键盘轨（支持轨道头内嵌切换 **Grand Piano / Rhodes EP / Hammond Organ**，同步适配 Web Audio 与 MIDI GM Program 0/4/16）、民谣吉他（Acoustic Guitar，含金属 Palm-Mute 闷音）、贝斯（Bass）、架子鼓（Drums），支持独立静音（M）、独奏（S）、音量推子与实时触发信号灯。
   - 导航栏内置**全局伴奏总音量滑块（`0%–125%`，双击复位）**与一键展开的**四轨独立调音台**，跨四个工作区与编曲轨道头双向实时同步。
   - 支持 **`4/4`、`3/4` 与 `6/8`（Slow Blues）** 三种拍号，内置卡农（Canon in D）、**6/8 慢速布鲁斯（`slow-blues-68`）**、**Hard Rock / Metal（`metal-em`）**、**Neo-Soul / R&B（`neosoul-fm`）** 等 10 首精选预设。
   - 7 种弹奏风格（`Pop / Rock`、`Blues Shuffle`、`Funk Groove`、`Jazz Swing`、`Bossa / Ballad`、`Hard Rock / Metal`、`Neo-Soul / R&B`）× 5 档复杂度（Lv.1 极简 → Lv.5 复杂），支持 **Swing 摇摆度微调（随风格 / 0%–80%）**。
   - **乐手级轻重音与「轻弹不弹满和弦」引擎**：提供 **5 档动态模式**——`柔和`、`自然（默认）`、`强律动`、**`反拍重音 (2/4拍)`** 与 **`切分反拍 (&拍)`**。弱拍/轻弹会自动缩减发音弦数与音数（吉他仅轻拂高音 2~3 弦、钢琴仅轻点顶部 2 个引导音、鼓组踩镲拉开呼吸感），并在音频引擎中联动**力度→音色低通滤波（Velocity-to-Timbre）**与吉他扫弦松紧度。

2. **多段落曲式编排（Song Form A/B/C）、DSL 转译与一键变调**
   - 时间轴顶部内嵌轻量曲式栏，支持启用/编辑 `A 主歌`、`B 副歌`、`C 桥段` 的独立和弦与复杂度档位，自由串联播放链（如 `A → A → B → A`、`ABABCB`），实时播放、Solo 大谱徽标、WAV、MIDI `sectionMarkers` 与 URL 分享全链路自动展开。
   - 和弦 DSL 支持小节线顺序写法（`| Am | F | C G | Dm7:3 G7:1 |`、重复块 `[Am | F] x2`、同前 `| % |`、延音 `.`、休止 `NC`）、坐标写法（`1: Am7`、`2.3: G7`）、**齐奏停顿 `E7!`（Stop-Time）、抢拍切分 `^Fmaj7`（Anticipation）、单拍重音满弦 `>Am` 与轻弹减音 `~Am`**、`form:`/`A (Lv.2):` 分段定义、`intro:`/`outro:` 与罗马数字级数写法。
   - `6/8` 拍号支持 `3+3`（`| Am7 Dm7 |`）与 `2+2+2`（`| Am7 Dm7 E7 |`）快捷分配。
   - 切换调性时可勾选「跟随转调」或通过确认条按级数同步转换全部段落和弦（自动保留 `!`/`^`/`>`/`~` 标记）。

3. **触屏优先交互、智能和声推荐与极简和弦谱打印（Lead Sheet）**
   - 「创作编曲」和弦库支持**触屏点选即填入 + 自动跳到下一格**（可切换「按拍步进 / 整小节」与一键循环切换当前格 `常规 / > 重音 / ~ 轻弹`），同时完整保留桌面端拖拽。
   - 和弦库内置 **「智能推荐」** 选项卡，针对当前选中小节推荐 **自然走向 / 副属离调（`V7/x`）/ 三全音替代（`bII7`）/ 调式借用（`iv / bVI / bVII`）**。
   - 点击 **「和弦谱 / 打印」** 打开标准 Lead Sheet 视图（曲名、调性、拍号、BPM、段落标记与小节线），支持暗色谱架预览与白底打印 / 另存 PDF。

4. **TONE3000 `nam-wasm` 声卡直连箱头模拟、触屏旋钮与跟录 Re-amp（`Solo 即兴`）**
   - 内置开源 **`tone-3000/nam-wasm`** WebAssembly `AudioWorkletNode`（无需 `SharedArrayBuffer` 或 `COOP/COEP` 响应头），完整效果链：`Input Gain -> Noise Gate -> NAM Amp (.nam) -> ConvolverNode Cab IR (.wav) -> 3-Band EQ -> Delay / Reverb`。
   - 全部 8 个音色/效果参数升级为**带 11 格刻度的触屏 SVG 旋钮**（按住上下/左右拖拽加减、`touch-action: none` 防误滚动、双击复位、手机端自动切 4×2 网格）。
   - 内置 7 款真实 TONE3000 NAM A2 模型（Fender Deluxe Reverb / Dumble ODS / Marshall JCM800 / EVH 5153 / **Vox AC10** / **Roland JC-120** / **Ampeg V-2 贝斯电子管**）与 4 款 48kHz 箱体 IR（Celestion / Eminence / Mesa 4x12 / **Ampeg Bass Cab**），支持拖拽加载自定义 `.nam` 与 `.wav` IR 文件；无硬件环境可一键试听/注入内置示例 DI（吉他或贝斯）。
   - 针对 **iPadOS / iOS CoreAudio** 深度优化低延迟音频会话与权限手势（USB-C 声卡实测约 **5ms** 延迟，面板实时显示输入/输出延迟与采样率），支持通道选择、输入防削波表与 **「软件实时监听 / 硬件直通监听（仅录干声）」** 切换。
   - 录音模块采用**持久化单节点 2048 帧零拷贝批量传输 `AudioWorklet` + `takeId` 隔离**，支持停止播放自动收尾、**「重置跟录」** 一键清空、随时切换箱头实时 Re-amp，以及带本地录制时间戳的混音 `.wav` 导出（`solo-take-mix-YYYYMMDD-HHmmss-Xs.wav`）。

5. **双音色引擎、本地持久化、多轨 MIDI 导出与 URL 分享**
   - `samples/` 内置开源 **FluidR3_GM（MIT 协议）** 48 个真实乐器 MP3 采样（约 0.9 MB），支持与轻量 Web Audio 合成器无缝切换 / 回退。
   - 顶部 **「保存 / 我的库」** 基于 `localStorage` 提供增删改查及 `.json` 备份导入 / 导出。
   - `创作编曲` 支持一键导出 16-bit PCM Stereo **`.wav`**、标准多轨 **`.mid`（SMF Type 1，含键盘 GM Program 0/4/16、吉他 Ch2、贝斯 Ch3、GM 鼓轨 Ch10、和弦与曲式段落 Marker）**，以及免后端 **URL `#share=` 链接一键分享**（完整编码多段落曲式、键盘音色、Swing、轻重音动态与 `!`/`^`/`>`/`~` 标记）。

## 演进路线图 (Roadmap)

Phase 1 – Phase 11B（含触屏、iPad 低延迟声卡、全局调音台、轻重音动态、全局精准调音器、指板实时音符追踪、节奏扫弦指导工作区、全局 4/5 弦贝斯模式与贝斯律动教练）已全部落地，完整架构规范与阶段勾选记录详见 [`ROADMAP.md`](ROADMAP.md)。

## 本地运行与测试

```bash
# 运行全部 38 项自动化单元测试（涵盖和弦转译、曲式链、智能和声、双引擎采样、A-B 循环、CAGED、变速器、NAM Rig/Re-amp、Solo/Bass 转谱、MIDI 导出、盲听练耳、Phase 8–10 调音器/实时指板/扫弦检测以及 Phase 11A–11B 4/5弦贝斯模式与贝斯律动教练）
node --test tests/run-tests.mjs

# 本地启动静态服务预览（推荐通过 HTTP 服务加载 samples/、vendor/nam-wasm/ 与 models/）
python3 -m http.server 8765
```

## 开源许可说明

- `samples/` 目录内的乐器采样由开源 **FluidR3_GM SoundFont**（Frank Wen，MIT License）渲染压缩生成，详见 [`samples/LICENSE.txt`](samples/LICENSE.txt)。
- `vendor/nam-wasm/` 为 TONE3000 开源 **`neural-amp-modeler-wasm`**（MIT License）运行时，详见 [`vendor/nam-wasm/LICENSE.txt`](vendor/nam-wasm/LICENSE.txt)。
- `models/` 内置轻量 NAM 箱头模型与箱体 IR 许可说明详见 [`models/LICENSE.txt`](models/LICENSE.txt)。
