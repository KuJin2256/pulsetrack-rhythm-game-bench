# 第 1 轮委托：核心 4 轨下落音游与 WebAudio 主时钟引擎

**项目代号**：《脉律光轨 PulseTrack》  
**目标形态**：离线可运行的纯前端网页节奏音游（Vite + 原生 Canvas 2D + WebAudio API，运行时零第三方游戏/音频库）  
**参考素材**：`02_inputs/rhythm_spec.svg`、`02_inputs/charts/01_neon_pulse_105bpm.json`

---

## 委托背景

我们需要做一个真正能按节拍打歌、判定经得起毫秒级较真的 4 轨下落式节奏音游，而不是靠 `setInterval` 随便掉方块的玩具 Demo。整个工程必须支持完全离线运行，不依赖任何外部 MP3/OGG 版权曲库或在线 CDN；音乐与打击反馈全部通过 WebAudio API 实时程序化合成，并与音符下落时间轴严格锁相。

## 本轮交付要求

1. **整体布局与 1280×720 视觉舞台**
   - 严格参考 `02_inputs/rhythm_spec.svg` 构建深空霓虹三栏布局：左侧选曲与参数区、中央 4 轨透视下落舞台、右侧实时遥测与控制区，在 `1280×720` 视口下整屏铺满且零横向/纵向溢出。
   - 中央 Canvas 2D 舞台需支持高 DPI（`devicePixelRatio`）清晰渲染，包含 4 条带梯形透视深度的下落轨道、随 BPM 节拍绘制的小节参考线、底部高亮判定线（Receptor Zone）以及外青（`#22d3ee`）内粉（`#f472b6`）的对称霓虹配色体系。

2. **WebAudio 实时合成与确定性主时钟**
   - 实现独立音频模块 `src/audio/synth.js`，基于 `AudioContext.currentTime` 锚定曲目主时间轴，并通过前瞻调度实时合成底鼓（Kick）、军鼓（Snare）、踩镲（Hi-Hat）、合成贝斯与谱面对应音高的旋律主音。
   - 考虑到浏览器自动播放策略及无头浏览器环境，当 `AudioContext` 尚未解锁或处于挂起态时，时钟须具备平滑的 `performance.now()` 单调时间回退，保证页面与自动化验收不会因音频挂起而停摆；一旦收到用户交互立即恢复发声并保持时间连续。
   - 命中音符时依据判定档位触发清脆的 WebAudio 打击反馈音效。

3. **严格判定引擎（零 DOM 纯核心）**
   - 将所有判定、计分、连击与谱面校验逻辑封装在零 DOM 依赖的 `src/core/judge_engine.js` 中，方便脱离浏览器单独运行边界单元测试。
   - 毫秒级判定窗口（以音符目标时刻减去实际按键校正时刻 $\Delta t = t_{\text{hit}} - t_{\text{note}}$ 计算）：
     - $|\Delta t| \le 35\text{ms}$：**Perfect**（100% 准度权重，基础 1000 分，累加 Combo）
     - $35\text{ms} < |\Delta t| \le 80\text{ms}$：**Good**（70% 准度权重，基础 650 分，累加 Combo）
     - $80\text{ms} < |\Delta t| \le 130\text{ms}$：**Bad**（25% 准度权重，基础 200 分，中断 Combo）
     - $|\Delta t| > 130\text{ms}$ 或超过 $+130\text{ms}$ 未击中：**Miss**（0 分，中断 Combo）
   - 交互方式支持键盘 `D` / `F` / `J` / `K`（大小写兼容）及鼠标点击 / 触控按压底部 4 轨琴键，按键按下时需即时触发轨道光束、琴键高亮及命中粒子爆裂。
