# Transistor Backing Studio · 产品架构与演进路线图 (Roadmap)

> 本文档是 **Transistor Backing Studio** 的架构基准与分阶段演进清单。每完成一个阶段（Phase）必须同步更新本文档勾选状态与 Commit Hash，并通过自动化测试、浏览器验收后推送至 `origin/main`。

---

## 核心设计与工程红线（Guardrails）

1. **单一界面复杂度封顶（减法 UI 原则）**
   - `v1.2` 的单屏信息密度已是绝对上限，**严禁在同一界面继续堆叠控件**。
   - 所有新增功能方向必须拆分进顶层四大工作区模式：`创作编曲 (Create)` | `Solo 即兴 (Solo & Rig)` | `弹速训练 (Speed Drill)` | `盲听练耳 (Ear Training)`。
   - 四大模式共享底层音频引擎与当前和弦进行状态，切换模式时彻底隐藏无关面板，确保任意单屏比 `v1.2` 更聚焦、更清爽。

2. **零构建双模模块规范（Zero-Build Dual-Mode JS）**
   - 保持纯原生 HTML / CSS / JS，无打包构建步骤，可直接通过静态服务或 **GitHub Pages** 部署。
   - 所有 `js/*.js` 模块必须同时挂载到 `globalThis.BackingTrack.*` 并兼容 CommonJS（`if (typeof module !== 'undefined' && module.exports)`），确保 `node --test tests/run-tests.mjs` 可直接在 Node.js 中完成单元测试。

3. **视觉美学规范**
   - 沿用暖暗录音棚配色：`#141517` 炭黑底、`#E59A3B` 复古琥珀橙、`#E05246` 珊瑚红、`#3EA89C` 青绿。
   - 严禁引入 Tailwind、紫色暗黑风、霓虹发光边框、网格背景或过度嵌套卡片。

4. **研发协作与 Git 铁律（Carbon / Neon 统筹 + Helium 执行）**
   - **统筹规划（Planner）**：路线图规划、阶段设计与跨阶段审查由 **Gemini Neon / Gemini Carbon** 承担。
   - **高速执行（Executor）**：代码实现、测试验证、浏览器 QA 与 Git 操作由 **Gemini Helium** 执行。
   - **每阶段完成必做闭环**：
     1. 更新本文件对应任务的勾选状态（`[x]`）与提交记录；
     2. 运行 `node --test tests/run-tests.mjs` 确保全部单元测试通过；
     3. 启动本地静态服务并通过内置浏览器实测 UI 交互（零 Console Error）；
     4. 执行 `git commit` 与 `git push origin main` 推送至远端 GitHub 仓库。

---

## 已完成基线版本（Baseline Milestones）

- [x] **v1.0 (`ac4a4da`)**：GarageBand 风格多轨时间轴（≤16 小节）、自定义和弦进行 DSL 转译器、调性级数自动跟随 / 询问变调、5 风格 × 5 档复杂度、可选 Intro / Outro（默认仅架子鼓）、卡农（Canon in D）等 7 首预设、0–15 品动态指板提示与 16-bit WAV 导出。
- [x] **v1.1 (`485930c`)**：内置开源 **FluidR3_GM（MIT 协议）** 48 个真实乐器 MP3 采样包（约 0.9 MB，含钢琴、钢弦民谣吉他、指弹电贝斯、12 件原声鼓）与双音色引擎（真实采样 + Web Audio 合成器无缝回退）。
- [x] **v1.2 (`9c9b189`)**：用户自定义和弦进行本地持久化保存（`localStorage` 增删改查）与 `.json` 备份导出 / 导入。

---

## 四大顶层工作区模式矩阵（4-Mode Subtractive UI Matrix）

顶部保留精简的**全局走带栏 + 模式切换选项卡**（播放 / 停止 / BPM / 预设 / 音色引擎 / 调性），下方工作区按模式完全隔离：

| 工作区模式 | 保留显示的核心组件 | 隐藏移除的干扰组件 |
| :--- | :--- | :--- |
| **创作编曲 (Create)** | 编曲参数（小节长度 / 拍号 / 风格 / 复杂度 / Intro & Outro）、GarageBand 多轨时间轴、和弦拖拽库、DSL 转译器、保存库（后续：MIDI 导出 / 分享链接） | 大号 Solo 舞台、指板抽屉、NAM 箱头效果链、变速仪表盘、盲听答题卡 |
| **Solo 即兴 (Solo & Rig)** | 1 米外可读的大字号和弦流横条（当前 / 下一和弦、A–B 局部循环）、推荐音阶 / 目标和弦内音、常驻展开的 0–15 品电吉他指板（把位 / CAGED 锁定）、`nam-wasm` 声卡直连箱头/IR/FX 与跟录 Re-amp 控制条 | DSL 编辑器、和弦拖拽库、多轨混音器细节、编曲参数面板、变速仪表盘、盲听答题卡 |
| **弹速训练 (Speed Drill)** | 精简和弦流横条（支持 A–B 小节局部循环）、大号变速训练仪表盘（起始 / 目标 BPM、递增步长与循环轮数、进度条）、节拍细分引导音控制 | DSL 编辑器、和弦拖拽库、多轨时间轴、指板抽屉、NAM 箱头效果链、盲听答题卡 |
| **盲听练耳 (Ear Training)** | 遮挡和弦卡片（`?`）、难度与调性选择、循环试听与单小节重听、顺阶候选答题按钮、揭晓与罗马数字级数解析、连胜统计 | DSL 编辑器、和弦拖拽库、多轨时间轴、指板抽屉、NAM 箱头效果链、变速仪表盘 |

---

## 分阶段实施路线图（Phase 1 – Phase 4 Checklist）

### [x] Phase 1：四大工作区模式骨架重构（UI 减法拆分）
- **涉及文件**：`index.html`、`css/style.css`、`js/workspace-modes.js`（新增）、`js/app.js`、`tests/run-tests.mjs`
- **任务清单**：
  - [x] 在顶部走带栏下方 / 内侧新增醒目清爽的四大模式切换选项卡（`创作编曲` / `Solo 即兴` / `弹速训练` / `盲听练耳`），支持状态持久化与播放不断音无缝切换。
  - [x] 重构 `创作编曲` 视图：仅保留编曲参数、多轨时间轴、和弦拖拽库与 DSL 转译器，移除占屏的大号 Solo 舞台与指板抽屉。
  - [x] 重构 `Solo 即兴` 视图：打造 1 米外清晰可读的大字号和弦流横条（高亮当前小节 / 节拍与下一和弦预告）、推荐音阶 / 和弦内音提示、默认常驻展开的电吉他指板，隐藏底部和弦库、DSL 编辑器与复杂多轨区域。
  - [x] 建立 `弹速训练` 与 `盲听练耳` 的独立视图骨架与干净切换逻辑，确保任意模式下单屏复杂度均低于 v1.2 基线。
  - [x] 通过自动化测试与浏览器四模式切换验收，更新 `ROADMAP.md` 并推送至 `origin/main`。
- **提交记录**：已完成并推送至 `origin/main`（Phase 1 四模式工作区减法重构）

---

### [x] Phase 2：核心练琴利器（A–B 局部循环、把位 / CAGED 锁定、自动递增变速器）
- **涉及文件**：`js/audio-engine.js`、`js/fretboard.js`、`js/speed-trainer.js`（新增）、`js/workspace-modes.js`、`js/app.js`、`index.html`、`css/style.css`、`tests/run-tests.mjs`
- **任务清单**：
  - [x] **A–B 小节局部循环**：支持在 `Solo 即兴` 与 `弹速训练` 的和弦横条 / 标尺上点选或拖拽选定任意连续小节区间（如仅循环第 3–4 小节攻克难句），一键清除恢复全段循环。
  - [x] **指板把位范围与 CAGED 手型锁定**：在 `Solo 即兴` 指板上方增加把位区间过滤（全指板 `0–15` / 开放把位 `0–4` / 第 5 把位 `5–9` / 第 9 把位 `9–13` / 高把位 `12–15`）及 CAGED 五种指型高亮过滤，训练固定把位内的和弦连接（Voice Leading）。
  - [x] **`弹速训练` 模式完整实现（`js/speed-trainer.js`）**：大号变速训练仪表盘（起始 BPM、目标 BPM、每循环 `1/2/4` 遍自动 `+1~+10` BPM、当前轮次进度可视化、一键暂停递增 / 重置回起始速度），在循环交界处平滑切换速度不断拍，并支持节拍细分引导音（4 分 / 8 分 / 三连音 / 16 分）。
  - [x] 补充单元测试与浏览器实测，更新 `ROADMAP.md` 并推送至 `origin/main`。
- **提交记录**：已完成并推送至 `origin/main`（Phase 2 A–B 循环、指板把位/CAGED 锁定与自动变速训练器）

---

### [x] Phase 3：声卡直连、TONE3000 开源 NAM 箱头 / IR 模拟与同步跟录 Re-amp
- **涉及文件**：`vendor/nam-wasm/`（内置开源 WASM Worklet 运行时）、`models/`（轻量开源 `.nam` 与 `.wav` IR 预设）、`js/guitar-rig.js`（新增）、`js/recorder.js`（新增）、`js/audio-engine.js`、`js/app.js`、`index.html`、`css/style.css`、`tests/run-tests.mjs`
- **技术架构要点**：
  - 基于 TONE3000 官方开源的 **`tone-3000/nam-wasm`**（`neural-amp-modeler-wasm`，MIT License），使用 WebAssembly `AudioWorkletNode` 直接在音频线程推理 `.nam` 模型，**无需 `SharedArrayBuffer` 或 `COOP/COEP` 响应头**，100% 兼容 GitHub Pages 静态部署。
  - 声卡输入层强制关闭浏览器 `echoCancellation` / `noiseSuppression` / `autoGainControl`，支持选择音频接口与单声道通道（Channel 1 / Channel 2）及输入电平表防削波指示。
- **任务清单**：
  - [x] 集成 `nam-wasm` AudioWorklet 与完整吉他效果链：`Input Gain -> Noise Gate -> NAM Amp (.nam) -> ConvolverNode Cab IR (.wav) -> 3-Band EQ -> Delay / Reverb`。
  - [x] 内置 3–4 款精选轻量开源 `.nam` 箱头音色（Clean / Crunch / Blues Overdrive / High-Gain Lead）与匹配箱体 `.wav` IR，同时支持用户直接拖拽从 TONE3000 下载的任意 `.nam` 与 `.wav` IR 文件加载。
  - [x] 提供 **「软件实时监听 / 声卡硬件直通监听（仅录干声）」** 切换开关，兼顾超低延迟声卡与普通设备。
  - [x] 实现一键同步「跟录 Take」与 **干声 DI Re-amp**：伴奏播放时同步录制吉他干声 DI 与混合轨道，录完后可随时切换不同 `.nam` 箱头与 IR 实时回放对比自己的 Solo，并支持导出 `.wav`。
  - [x] 补充效果链 / 录音模块测试与浏览器实测，更新 `ROADMAP.md` 并推送至 `origin/main`。
- **提交记录**：已完成并推送至 `origin/main`（Phase 3 TONE3000 nam-wasm 声卡直连箱头/IR 效果链与同步干声 DI 跟录 Re-amp）

---

### [x] Phase 4：`盲听练耳` 闯关模式与 `创作编曲` 进阶能力（MIDI 导出 / URL 分享 / 6/8 慢布鲁斯）
- **涉及文件**：`js/ear-trainer.js`（新增）、`js/midi-export.js`（新增）、`js/patterns.js`、`js/chords.js`、`js/storage.js`、`js/app.js`、`index.html`、`css/style.css`、`tests/run-tests.mjs`
- **任务清单**：
  - [x] **`盲听练耳` 模式完整实现（`js/ear-trainer.js`）**：按选定调性与难度（顺阶三和弦 / 顺阶七和弦 / 含副属离调和弦）生成 4 或 8 小节盲听题，隐藏和弦名为 `?`；提供顺阶候选答题面板、单小节循环试听、即时判题与连胜统计，揭晓答案后展示完整罗马数字级数解析。
  - [x] **多轨标准 `.mid`（MIDI SMF Type 1）导出（`js/midi-export.js`）**：在 `创作编曲` 模式一键导出包含钢琴、木吉他、贝斯、鼓（GM Channel 10）与速度 / 拍号元数据的标准 `.mid` 文件，无缝衔接宿主 DAW。
  - [x] **免后端 URL `#hash` 一键分享**：将当前和弦进行与风格配置压缩编码至 URL Hash，复制链接即可分享给他人打开即用。
  - [x] **新增 `6/8` 慢速布鲁斯（Slow Blues）节拍与律动支持**。
  - [x] 完成全套单元测试与四模式全量浏览器回归验收，更新 `ROADMAP.md` 与 `README.md` 并推送至 `origin/main`。
- **提交记录**：已完成并推送至 `origin/main`（Phase 4 盲听练耳闯关、多轨 MIDI 导出、免后端 URL 分享与 6/8 慢速布鲁斯）

---

### [x] Phase 5：伴奏音乐性与电吉他曲风扩展（Metal & Neo-Soul / 键盘音色 / 齐奏停顿 & 抢拍 / Swing 摇摆度）
- **涉及文件**：`js/chords.js`、`js/patterns.js`、`js/audio-engine.js`、`js/midi-export.js`、`js/storage.js`、`js/workspace-modes.js`、`js/app.js`、`index.html`、`css/style.css`、`tests/run-tests.mjs`
- **任务清单**：
  - [x] **新增电吉他核心曲风**：扩展 `Hard Rock / Metal`（强力和弦闷音 Palm-Mute 推进、双踩鼓组与过门）与 `Neo-Soul / R&B`（灵动七九和弦切分、律动口袋贝斯与军鼓边击），并配套精选预设。
  - [x] **键盘轨音色切换（Grand Piano / Rhodes EP / Hammond Organ）**：在不增加顶栏复杂度的前提下，于钢琴轨道头内嵌紧凑音色切换器，支持原声钢琴、复古 Rhodes 电钢琴与 Hammond 风琴铺底（同步适配 Web Audio 双引擎与 MIDI GM Program 导出）。
  - [x] **乐队齐奏停顿（Stop-Time `!`）与八分抢拍（Anticipation `^`）**：DSL 与节拍编辑支持 `E7!`（首拍全乐队齐奏重音后留白，供吉他无伴奏 Solo 加花）与 `^Fmaj7`（提前半拍切分抢拍），并在转调、分享与大谱视图中完整保留。
  - [x] **摇摆度（Swing %）微调控制**：在 `创作编曲` 风格区提供 `随风格 / 直拍 0% / 轻摇摆 25% / 中度 Swing 50% / Shuffle 67% / 重度 Shuffle 80%` 律动控制。
  - [x] 完成单元测试与浏览器实测验收，更新 `ROADMAP.md` 并推送至 `origin/main`。
- **提交记录**：已完成并推送至 `origin/main`（Phase 5 Metal & Neo-Soul 曲风、Rhodes/Organ 键盘音色、齐奏停顿/抢拍与 Swing 摇摆度控制）

---

### [x] Phase 6：多段落曲式编排系统（Song Form A / B / C 段落链与动态编排）
- **涉及文件**：`js/song-form.js`（新增）、`js/patterns.js`、`js/audio-engine.js`、`js/midi-export.js`、`js/storage.js`、`js/workspace-modes.js`、`js/app.js`、`index.html`、`css/style.css`、`tests/run-tests.mjs`
- **任务清单**：
  - [x] **A / B / C 多段落独立编排**：在 `创作编曲` 时间轴头部内嵌轻量曲式栏，支持创建并编辑 `A 段（主歌）`、`B 段（副歌）`、`C 段（桥段）` 的独立和弦进行与独立复杂度档位（模拟主歌克制、副歌推高动态的真实伴奏）。
  - [x] **曲式串联链（Form Chain）**：支持自由组合段落播放顺序（如 `A → A → B → A`），单段落默认退化为经典 `Main` 模式，零学习成本。
  - [x] **全链路无缝兼容**：曲式展开自动适配实时播放、`Solo 即兴` 大谱段落徽标、`.wav` 离线渲染、`.mid` 段落 Marker 导出以及本地存储与 URL `#share=` 分享。
  - [x] 完成单元测试与浏览器实测验收，更新 `ROADMAP.md` 并推送至 `origin/main`。
- **提交记录**：已完成并推送至 `origin/main`（Phase 6 A/B/C 多段落曲式链与段落独立动态编排）

---

### [x] Phase 7：智能和声推荐助手、极简和弦谱打印与进阶练耳题型
- **涉及文件**：`js/harmony-advisor.js`（新增）、`js/lead-sheet.js`（新增）、`js/ear-trainer.js`、`js/audio-engine.js`、`js/app.js`、`index.html`、`css/style.css`、`tests/run-tests.mjs`、`README.md`
- **任务清单**：
  - [x] **智能和声走向与替代推荐（`js/harmony-advisor.js`）**：复用 `创作编曲` 现有和弦库面板新增「智能推荐」选项卡（零额外占屏），针对当前选中小节智能推荐常见下一和弦、副属离调（`V7/x`）、爵士三全音替代（`bII7`）与同主音大小调借用（`iv / bVI / bVII`），支持一键试听、拖拽与双击填入。
  - [x] **极简和弦谱导出与打印（`js/lead-sheet.js`）**：在 `创作编曲` 一键打开干净标准的 Lead Sheet 和弦谱视图（含曲名、调性、拍号、BPM、段落标记与小节线，支持暗色谱架预览与白底打印 / 存为 PDF）。
  - [x] **`盲听练耳` 进阶子题型扩展**：在 `盲听练耳` 面板内新增题型切换（`和弦进行闯关` / `单和弦色彩辨析` / `音程与调式色彩盲听`），覆盖 `maj7 / 7 / m7 / m7b5 / dim7 / 7#9 / sus4` 等核心电吉他色彩听辨。
  - [x] 完成全套单元测试与四大工作区全量浏览器回归验收，更新 `ROADMAP.md` 与 `README.md` 并推送至 `origin/main`。
- **提交记录**：已完成并推送至 `origin/main`（Phase 7 智能和声推荐助手、可打印和弦谱 Lead Sheet 与三模式盲听练耳）

---

### [x] Phase 8：共享实时音高分析底座、DI / Mic 双收音预设与全局精准调音器
- **涉及文件**：`js/pitch-analyzer.js`（新增）、`js/tuner.js`（新增）、`js/guitar-rig.js`、`js/app.js`、`index.html`、`css/style.css`、`tests/run-tests.mjs`
- **任务清单**：
  - [x] **共享实时音高分析模块（`js/pitch-analyzer.js`）**：提供 `电吉他 DI` / `木吉他 Mic` 双收音场景预设、4096-pt 高精度 YIN 基频检测（低至 Drop D2 实测误差 `< 0.01¢`）、3 帧中值 + EMA 平滑与 Goertzel 12 维音级能量分布（Chromagram，供 Phase 10 和弦覆盖复用）。
  - [x] **全局半音阶 & 吉他定弦调音器（`js/tuner.js` + `#global-tuner-drawer`）**：内置 Standard / Drop D / Eb Standard / Open G / DADGAD 五种定弦预设、A4 基准（432 / 440 / 442 Hz）、交互式弦位参考音试听与锁定、以及全模式可用的顶栏抽屉入口。
  - [x] **防啸叫与调音静音保护（`js/guitar-rig.js`）**：支持 `setTunerMute` 调音期间自动静音箱头软件监听；切换至 `木吉他 Mic` 收音场景时自动切为 `diOnly` 硬件直通，杜绝扬声器啸叫反馈。
  - [x] 完成单元测试（32/32 通过）与浏览器全流程验收（零 Console Error），推送至 `origin/main`。
- **提交记录**：已完成并推送至 `origin/main`（Phase 8 共享音高分析器、DI/Mic 收音预设与全局调音器，`517c0a5`）

---

### [x] Phase 9：指板实时音符高亮覆盖层与 Live Pitch HUD 追踪面板
- **涉及文件**：`js/fretboard.js`、`js/recorder.js`、`js/app.js`、`index.html`、`css/style.css`、`tests/run-tests.mjs`
- **任务清单**：
  - [x] **主推把位与等价同音位解算（`js/fretboard.js`）**：新增 `resolveLiveNotePositions`（优先遵守当前把位/CAGED 锁定窗口与上一音符就近连续性）与 `classifyLiveNoteHarmony`（映射根音/三音/五音/七音/经过音/外音及配色）。
  - [x] **零重建 SVG 覆盖层更新（`.fretboard-live-layer`）**：`updateLivePitchOverlay` 仅轻量刷新独立 `<g class="fretboard-live-layer">` 节点（脉冲实心主推环 + 可选虚线等价同音环），确保 30–60fps 流畅追踪。
  - [x] **Live Pitch HUD 状态面板（`#live-pitch-panel`）**：在 `Solo 即兴` 指板抽屉内显示当前音名/频率、主推弦品与同音位置、和弦色彩徽标、音准/推弦偏移条（`Bend +X.X`）以及最近 8 音迷你轨迹条；`试听示例 DI` 亦可直连 `dryTapNode` 实时驱动指板追踪。
  - [x] 完成单元测试（33/33 通过）与浏览器实时追踪实测（零 Console Error），推送至 `origin/main`。
- **提交记录**：已完成并推送至 `origin/main`（Phase 9 指板实时音符覆盖层与 Live Pitch HUD 面板，`3e7c9c2`）

---

### [x] Phase 10：第五大工作区「节奏扫弦指导 (Rhythm Coach)」· v2.0 收官里程碑
- **涉及文件**：`js/workspace-modes.js`、`js/audio-engine.js`、`js/rhythm-patterns.js`（新增）、`js/rhythm-detector.js`（新增）、`js/rhythm-coach.js`（新增）、`js/app.js`、`index.html`、`css/style.css`、`tests/run-tests.mjs`、`README.md`
- **任务清单**：
  - [x] **扩展五大顶层工作区（`js/workspace-modes.js`）**：新增 `节奏扫弦 (Alt+5)` 独立模式，共享当前和弦进行、BPM、拍号、A–B 局部循环与 DI/Mic 收音预设，内置一键「静音伴奏吉他」防串音。
  - [x] **内置 12 种经典扫弦库与 A+B 自由组合（`js/rhythm-patterns.js`）**：覆盖 `4/4`、`3/4`、`6/8` 拍号（Pop/Folk、Rock、Funk、Blues Shuffle、Reggae、Bossa、Waltz、Slow Blues），支持单格点击定制（`· / ↓ / ↓> / ↑ / ↑> / ✕`）、A+B 双小节交替组合与一键「示范听扫弦」。
  - [x] **实时分层声音检测引擎（`js/rhythm-detector.js`）**：基于 `AudioWorklet`（含 `AnalyserNode` 自动回退）做采样级起音检测并截取 115ms 音频片段；纯 JS DSP 支持：`4 拍延迟校准`、高频/低频能量比轨迹区分下扫 `↓`/上扫 `↑`（带置信度门限防误判，8 组经典和弦实测分离度 16/16）、衰减斜率识别切音 `✕`、以及 Goertzel 12 维音级/低音能量检测和弦覆盖与 `6弦 E` 低音误扫。
  - [x] **教练评分与可执行中文建议（`js/rhythm-coach.js`）**：支持「全维检测（节奏+方向+和弦）」与「仅节奏时机（麦/嘈杂环境推荐）」双模式，提供实时 `Early ← 0 → Late` 偏移散点条、精准到拍位（如 `2&` 偏慢、`3&` 方向错、`D` 和弦误扫 6 弦 E）的中文改进建议，以及无需接琴的「模拟扫弦演示」。
  - [x] 完成全部 36 项单元测试与五大工作区 + 全局调音器全量浏览器验收（零 Console Error，1280px/1024px 布局整洁），更新 `ROADMAP.md` 与 `README.md` 并推送至 `origin/main`。
- **提交记录**：已完成并推送至 `origin/main`（Phase 10 节奏扫弦工作区与 v2.0 练习工具形态收官，`ebcd8ed`）

---

### [x] Phase 11A：全局 4弦 / 5弦贝斯模式（低频 B0 DSP、贝斯调音器、指板、效果台与 TAB/MIDI）
- **涉及文件**：`js/pitch-analyzer.js`、`js/tuner.js`、`js/fretboard.js`、`js/guitar-rig.js`、`js/recorder.js`、`js/solo-transcriber.js`、`js/midi-export.js`、`js/app.js`、`index.html`、`css/style.css`、`tests/run-tests.mjs`
- **任务清单**：
  - [x] **全局乐器模式切换器（`#instrument-mode-select`）**：顶栏支持 `吉他 (6弦)` / `4弦贝斯 (EADG)` / `5弦贝斯 (BEADG)` 一键切换并持久化，进入贝斯模式自动静音伴奏贝斯轨、切回吉他自动恢复。
  - [x] **4× 降采样低频 YIN 基频检测（`js/pitch-analyzer.js`）**：`createLiveAnalyzer` 升级 `fftSize = 8192`，对贝斯模式实施 2-pass 低通 + 4× 降采样，`B0 (30.87 Hz)` – `G2 (98.0 Hz)` 实测误差 `< 0.06¢`。
  - [x] **贝斯调音器（`js/tuner.js`）**：新增 6 套 4/5 弦贝斯定弦预设（Standard / Drop D / Eb / D Standard / 5弦 BEADG / 5弦 Drop A）；低音 `midi <= 38` 参考音自动叠加 2 次谐波确保笔记本/iPad 外放清晰可听。
  - [x] **4/5 弦指板与 Live Pitch 追踪（`js/fretboard.js`）**：自适应 4/5/6 弦 SVG 渲染与粗细弦径，贝斯模式自动隐藏 CAGED 锁定；`试听示例 DI` 可生成并实时回放 Bass DI 驱动指板追踪。
  - [x] **贝斯效果台 / 转谱 / MIDI**：新增 `Ampeg 8x10 Bass Cab` IR（默认 `bypass + bass810` 与 `60/400/2500 Hz` EQ）、4/5 线谱 ASCII/HTML TAB 转谱，以及 GM Program `33`（`Electric Bass (Finger)` / `'Electric Bass Solo'`）MIDI 导出。
  - [x] 完成全部 37 项单元测试并推送至 `origin/main`。
- **提交记录**：已完成并推送至 `origin/main`（Phase 11A 全局 4/5 弦贝斯模式与低频 DSP，`f35464d`）

---

### [x] Phase 11B：第五工作区变形「贝斯律动教练 (Bass Groove Coach)」
- **涉及文件**：`js/bass-grooves.js`（新增）、`js/audio-engine.js`、`js/rhythm-detector.js`、`js/rhythm-coach.js`、`js/app.js`、`index.html`、`css/style.css`、`tests/run-tests.mjs`、`README.md`、`ROADMAP.md`
- **任务清单**：
  - [x] **10 套经典贝斯律动库（`js/bass-grooves.js`）**：覆盖 `4/4`、`3/4`、`6/8`（Rock 8th、Pop Root-5th、Funk Pocket、Disco Octave、Blues Walking、Neo-Soul、Reggae One-Drop、Metal Gallop、Waltz 3/4、Slow Blues 6/8），支持 `· / R / 5 / 8 / 3 / 7 / ✕` 音级定制与 A+B 组合，自动按当前和弦大小调与 4/5 弦音域解算目标音符（如 `B0`、`E1`、`Am` 小三 `C2` vs `A` 大三 `C#2`）。
  - [x] **贝斯示范与低频律动检测 DSP（`js/audio-engine.js` + `js/rhythm-detector.js`）**：新增 `auditionBassPattern` 试听示范；`AudioWorklet` 支持动态 `165ms` 贝斯采样窗口（回退 `fftSize = 8192`）；`analyzeBassGrooveSnippet` 融合衰减闷音检测与降采样 YIN 音高判别（`B0` / `E1` / `A1` / 错音 / Ghost 闷音全维度精准识别）。
  - [x] **贝斯口袋与音高教练报告（`js/rhythm-coach.js`）**：支持 `coachKind: 'bass'`，输出综合 / 节奏 / 闷音 / 音高四项得分、实时偏移散点条以及 Kick-Bass 口袋拖抢拍、错音提示（如 `D` 和弦检测到 `D#1`，应为 `D1`）与 Ghost 闷音紧致度建议。
  - [x] **第五工作区无感变形与全量验收**：切至贝斯模式时 `节奏扫弦` 自动变为 `贝斯律动`，提供 `模拟贝斯律动演示` 与 `静音伴奏贝斯`；38/38 单元测试全部通过，浏览器 QA 覆盖 6 弦吉他 / 4 弦贝斯 / 5 弦贝斯及 1280px/1024px 响应式布局（零 Console Error）。
- **提交记录**：已完成并推送至 `origin/main`（Phase 11B 贝斯律动教练工作区与文档更新）



