# Transistor Backing Studio · 电吉他 Solo 伴奏工作站

零构建、纯原生 HTML / CSS / JS 运行的 GarageBand 风格电吉他 Solo 练习伴奏与箱头模拟工作站。支持 GitHub Pages 静态托管与本地 HTTP 预览（无需后端服务）。

## 四大减法隔离工作区（`Alt+1..4` 无缝不断音切换）

1. **创作编曲 (`Create`)**：GarageBand 风格多轨时间轴（最高 16 小节）、**A / B / C 多段落曲式链**（`AABA`、`ABABCB` 等与独立复杂度）、和弦进行 DSL 转译器、拖拽和弦库（含 **智能推荐** 选项卡）、`4/4` / `3/4` / `6/8`（慢速布鲁斯）拍号、**7 种风格 × 5 档复杂度**、**Swing % 摇摆度**、可选 Intro / Outro（默认纯鼓）、多轨 `.mid`（SMF Type 1）导出、**极简和弦谱 / 白底打印（Lead Sheet）** 与免后端 URL `#share=` 一键分享。
2. **Solo 即兴 (`Solo & Rig`)**：1 米外清晰可读的大字号和弦流横条（显示多段落徽标 `A·Lv.2` / `B·Lv.4` 与 `!`/`^` 标记）、**A–B 小节局部循环**（下拉或 `Shift+单击/拖拽` 框选）、四轨快速静音胶囊（随键盘音色动态显示 `钢琴`/`电钢琴`/`风琴`）、常驻展开的 **0–15 品交互式电吉他指板**（支持把位区间与 **CAGED 五指型锁定**），以及内置 **`tone-3000/nam-wasm`** 声卡直连效果链与同步干声 DI 跟录 Re-amp 台。
3. **弹速训练 (`Speed Drill`)**：独立大号 BPM 仪表盘，支持起始 / 目标 BPM、每循环 `1/2/4` 遍平滑递增 `+1~+10` BPM、进度可视化、暂停递增 / 一键重置、A–B 局部循环与 4 档节拍细分引导音（4 分 / 8 分 / 三连音 / 16 分）。
4. **盲听练耳 (`Ear Training`)**：内置三类子题型切换——**和弦进行闯关**（4/8 小节顺阶三/七和弦与副属离调，含单小节循环与罗马数字级数解析）、**单和弦色彩辨析**（`maj7 / 7 / m7 / m7b5 / dim7 / 7#9 / sus4 / aug7 / add9 / m9` 先分解再柱式播放）、**音程与调式色彩盲听**（12 种核心音程与 7 种电吉他调式音阶 + 主音持续低音）。

## 核心功能详解

1. **GarageBand 风格多轨时间轴、7 大曲风与键盘音色切换**
   - 包含 **和弦轨（Chords）** 与 **四轨乐器配器**：键盘轨（支持轨道头内嵌切换 **Grand Piano / Rhodes EP / Hammond Organ**，同步适配 Web Audio 与 MIDI GM Program 0/4/16）、民谣吉他（Acoustic Guitar，含金属 Palm-Mute 闷音）、贝斯（Bass）、架子鼓（Drums），支持独立静音（M）、独奏（S）、音量推子与实时触发信号灯。
   - 支持 **`4/4`、`3/4` 与 `6/8`（Slow Blues）** 三种拍号，内置卡农（Canon in D）、**6/8 慢速布鲁斯（`slow-blues-68`）**、**Hard Rock / Metal（`metal-em`）**、**Neo-Soul / R&B（`neosoul-fm`）** 等 10 首精选预设。
   - 7 种弹奏风格（`Pop / Rock`、`Blues Shuffle`、`Funk Groove`、`Jazz Swing`、`Bossa / Ballad`、`Hard Rock / Metal`、`Neo-Soul / R&B`）× 5 档复杂度（Lv.1 极简 → Lv.5 复杂），并支持 **Swing 摇摆度微调（随风格 / 0% / 25% / 50% / 67% / 80%）**。

2. **多段落曲式编排（Song Form A/B/C）、DSL 转译与一键变调**
   - 时间轴顶部内嵌轻量曲式栏，支持启用/编辑 `A 主歌`、`B 副歌`、`C 桥段` 的独立和弦与复杂度档位，自由串联播放链（如 `A → A → B → A`、`ABABCB`），实时播放、Solo 大谱徽标、WAV、MIDI `sectionMarkers` 与 URL 分享全链路自动展开。
   - 和弦 DSL 支持小节线顺序写法（`| Am | F | C G | Dm7:3 G7:1 |`、重复块 `[Am | F] x2`、同前 `| % |`、延音 `.`、休止 `NC`）、坐标写法（`1: Am7`、`2.3: G7`）、**齐奏停顿 `E7!`（Stop-Time）与抢拍切分 `^Fmaj7`（Anticipation）**、`form:`/`A (Lv.2):` 分段定义、`intro:`/`outro:` 与罗马数字级数写法。
   - `6/8` 拍号支持 `3+3`（`| Am7 Dm7 |`）与 `2+2+2`（`| Am7 Dm7 E7 |`）快捷分配。
   - 切换调性时可勾选「跟随转调」或通过确认条按级数同步转换全部段落和弦（保留 `!`/`^` 标记）。

3. **智能和声推荐助手与极简和弦谱打印（Lead Sheet）**
   - 复用 `创作编曲` 现有和弦库卡片新增 **「智能推荐」** 选项卡（零额外占屏），针对当前选中小节智能推荐 **自然走向 / 副属离调（`V7/x`）/ 三全音替代（`bII7`）/ 调式借用（`iv / bVI / bVII`）**，支持试听、拖拽与双击填入。
   - 点击 **「和弦谱 / 打印」** 打开标准 Lead Sheet 视图（曲名、调性、拍号、BPM、段落标记与小节线），支持暗色谱架预览与白底打印 / 另存 PDF。

4. **TONE3000 `nam-wasm` 声卡直连箱头模拟与跟录 Re-amp（`Solo 即兴`）**
   - 内置开源 **`tone-3000/nam-wasm`** WebAssembly `AudioWorkletNode`（无需 `SharedArrayBuffer` 或 `COOP/COEP` 响应头），完整效果链：`Input Gain -> Noise Gate -> NAM Amp (.nam) -> ConvolverNode Cab IR (.wav) -> 3-Band EQ -> Delay / Reverb`。
   - 内置 4 款真实 TONE3000 NAM A2 模型（Fender Deluxe Reverb / Dumble ODS / Marshall JCM800 / EVH 5153）与 3 款 48kHz 箱体 IR（Celestion / Eminence / Mesa 4x12），支持拖拽加载任意自定义 `.nam` 与 `.wav` IR 文件；无硬件环境可一键试听/注入内置示例 DI。
   - 声卡输入强制关闭浏览器 `echoCancellation` / `noiseSuppression` / `autoGainControl`，支持通道选择、输入防削波表、**「软件实时监听 / 硬件直通监听（仅录干声）」** 切换，以及同步「跟录 Take」→ 随时切换箱头实时 Re-amp 对比并导出混音 `.wav`。

5. **双音色引擎、本地持久化、多轨 MIDI 导出与 URL 分享**
   - `samples/` 内置开源 **FluidR3_GM（MIT 协议）** 48 个真实乐器 MP3 采样（约 0.9 MB），支持与轻量 Web Audio 合成器无缝切换 / 回退。
   - 顶部 **「保存 / 我的库」** 基于 `localStorage` 提供增删改查及 `.json` 备份导入 / 导出。
   - `创作编曲` 支持一键导出 16-bit PCM Stereo **`.wav`**、标准多轨 **`.mid`（SMF Type 1，含键盘 GM Program 0/4/16、吉他 Ch2、贝斯 Ch3、GM 鼓轨 Ch10、和弦与曲式段落 Marker）**，以及免后端 **URL `#share=` 链接一键分享**（完整编码多段落曲式、键盘音色、Swing 与 `!`/`^` 标记）。

## 演进路线图 (Roadmap)

Phase 1 – Phase 7 已全部完成并验收推送，完整架构规范与阶段勾选记录详见 [`ROADMAP.md`](ROADMAP.md)。

## 本地运行与测试

```bash
# 运行全部 28 项自动化单元测试（和弦转译、6/8 律动、Metal/Neo-Soul/Swing/停顿抢拍、SongForm 曲式链、智能和声、和弦谱、采样、存储/URL分享、四模式、A-B 循环、CAGED、变速器、NAM Rig/录音、MIDI 导出、三模式盲听练耳）
node --test tests/run-tests.mjs

# 本地启动静态服务预览（推荐通过 HTTP 服务加载 samples/、vendor/nam-wasm/ 与 models/）
python3 -m http.server 8765
```

## 开源许可说明

- `samples/` 目录内的乐器采样由开源 **FluidR3_GM SoundFont**（Frank Wen，MIT License）渲染压缩生成，详见 [`samples/LICENSE.txt`](samples/LICENSE.txt)。
- `vendor/nam-wasm/` 为 TONE3000 开源 **`neural-amp-modeler-wasm`**（MIT License）运行时，详见 [`vendor/nam-wasm/LICENSE.txt`](vendor/nam-wasm/LICENSE.txt)。
- `models/` 内置轻量 NAM 箱头模型与箱体 IR 许可说明详见 [`models/LICENSE.txt`](models/LICENSE.txt)。
