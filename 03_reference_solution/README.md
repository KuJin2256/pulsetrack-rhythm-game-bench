# 脉律光轨 PulseTrack — 参考成品（`03_reference_solution`）

基于原生 ES 模块 + Canvas 2D + WebAudio API 打造的 4 轨透视下落式节奏音游，运行时**零第三方依赖**，构建阶段仅锁定 `vite@^6.0.0`（MIT）。

## 目录结构

- `src/core/judge_engine.js`：零 DOM 判定与计分核心（`±35ms` Perfect / `±80ms` Good / `±130ms` Bad / `>130ms` Miss、Hold 双判定、Chord 双押、AutoPlay 确定性触发、谱面合法性验证）。
- `src/audio/synth.js`：WebAudio API 实时鼓组、合成贝斯、旋律主音与打击反馈合成器，锚定 `AudioContext.currentTime` 并内置无头/挂起时钟平滑回退。
- `src/game/renderer.js`：高 DPI Canvas 2D 透视 4 轨舞台渲染器（Tap / Hold 光柱 / Chord 金色连接桥、轨道光束、粒子爆裂、Early/Late 实时偏移分布条）。
- `src/ui/hud.js`：1280×720 零溢出三栏控制台、按钮高亮激活态联动、结算复盘浮层与只读探针 `window.__RHYTHM_STATE__`。
- `src/charts/*.json`：3 首原创多 BPM 谱面（105 / 128 / 152 BPM），与 `02_inputs/charts/*.json` 保持逐字节一致。

## 本地运行与构建

需要 Node.js 20+ 与 npm 10+：

```bash
npm ci
npm run build
npm run preview
```

默认监听 `http://127.0.0.1:4173`。

## 操作方式

- 键盘 `D` / `F` / `J` / `K` 对应 4 条轨道（亦支持鼠标点击或触控按压底部发光琴键）。
- `Space` 快捷暂停/继续，`R` 快速重开当前谱面。
- 左侧面板支持切换 3 首谱面、调节 `1.0x–2.5x` 下落流速与 `-100ms..+100ms` 音频偏移校准；右侧支持开启 AutoPlay 自动演示模式。
