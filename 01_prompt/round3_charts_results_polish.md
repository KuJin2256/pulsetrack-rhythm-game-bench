# 第 3 轮委托：3 首多 BPM 谱面、演示模式、结算复盘与探针完善

**前置基础**：已完成 Tap/Hold/Chord 机制、WebAudio 实时合成、偏移校准与 Early/Late 偏移条。  
**本轮目标**：打磨成可完整交付、可复现自动验收的精品音游基准成品。

---

## 本轮收尾要求

1. **3 首原创多难度谱面自由切换**
   - 完整接入 `02_inputs/charts/` 下的 3 首原创 JSON 谱面，并与参考成品内置谱面保持严格一致：
     1. **霓虹脉搏 Neon Pulse**（`105 BPM` · Standard · 紧凑完整短曲，适合上手与快速全曲验证）
     2. **赛博漂移 Cyber Drift**（`128 BPM` · Hard · 切分节奏、交替长按与反手双押）
     3. **超导光轨 Hyper Rail**（`152 BPM` · Expert · 高速交互流、长按接单点与双押高潮段）
   - 左侧选曲卡片需显示曲名、BPM、难度等级、总物量与时长；选中曲目时卡片呈现清晰霓虹高亮边与 `aria-pressed="true"` 激活态，切换曲目立即重置舞台预览与参数信息。

2. **完整局内控制与 AutoPlay 自动演示模式**
   - 提供「开始演奏 / 暂停 / 继续 / 重新开始」完整控制流：
     - 暂停时冻结音符下落、主时钟与 WebAudio 播放，舞台显示清晰暂停遮罩，暂停按钮呈现高亮态；
     - 重新开始（Restart）必须彻底清空当前分数、连击、最大连击、四档判定计数、偏移采样数组与长按状态，将时间归零并重新起播。
   - 提供「AutoPlay 自动演示」开关按钮（开启时呈现醒目青绿高亮态与 `aria-pressed="true"`）：开启后由引擎在每个音符的精确目标时刻（$\Delta t = 0\text{ms}$）自动触发按下、长按保持与尾部松开，同样触发轨道光束、打击音效与粒子效果；在 AutoPlay 模式下完整跑完任意谱面，准确率必须严格等于 `100.00%` 且 `Miss === 0`。

3. **结算复盘面板（Results Overlay）**
   - 曲目播放至结尾并完成全部音符判定后，自动弹出居中结算复盘浮层（不遮挡或撑爆 `1280×720` 视口）：
     - 超大 S / A / B / C 霓虹评级徽章（`S`: 准度 $\ge 95\%$ 且 `Miss === 0` 或准度 $\ge 98\%$；`A`: $\ge 85\%$；`B`: $\ge 70\%$；`C`: $< 70\%$）
     - 最终得分、准确率（保留两位小数）、最大连击（Max Combo）、平均偏移（Mean Offset ms）
     - Perfect / Good / Bad / Miss 四档数量及占比条
     - 「再来一局」与「返回选曲」按钮

4. **可测性与只读状态探针**
   - 在 `window.__RHYTHM_STATE__` 暴露只读实时状态快照（严禁提供作弊改分方法），包含：`status`、`chartId`、`chartTitle`、`bpm`、`currentTimeMs`、`durationMs`、`audioOffsetMs`、`scrollSpeed`、`autoPlay`、`score`、`combo`、`maxCombo`、`accuracy`、`grade`、`meanOffsetMs`、`judgements`（`perfect/good/bad/miss`）、`totalNotes`、`resolvedNotes`、`activeNotesCount`、`pressedLanes` 以及 `activeButtons`（选曲、流速、AutoPlay、暂停的高亮状态映射）。
   - 全程交互零未捕获异常（`console.error === 0`、`pageerror === 0`）。
