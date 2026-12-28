# 场景归属与跨单唯一性核验（Uniqueness & Scope Check）

## 1. 场景与难度严格对齐

- **订单编号**：`#10134`（子项编号 `#01207`）
- **所属品类**：`B1 Visual Coding 网页游戏`
- **指定场景**：`节奏音游`
- **难度等级**：`困难（Hard）`
- **真实工程复杂度体现**（不靠堆砌无关页面或代码长度凑数）：
  1. 基于 `AudioContext.currentTime` 与无头挂起兜底的双时钟同步模型及 `-100ms..+100ms` 音频偏移校准；
  2. 零 DOM 毫秒级判定引擎（`±35ms` Perfect / `±80ms` Good / `±130ms` Bad / `>130ms` Miss），涵盖 Tap、Hold（按下/持续加分/提前松手断连）与 Chord（双轨同步不吞键）完整状态机；
  3. 零外部音频文件的 WebAudio 鼓组/贝斯/旋律实时前瞻合成器；
  4. 高 DPI Canvas 2D 透视 4 轨舞台、Early/Late 实时偏移分布条与 3 首不同 BPM（105 / 128 / 152 BPM）原创谱面。

## 2. 跨单零复用核验

- 本仓库为 `#10134` 节奏音游专项任务从零独立开发，**未复用**任何其他过往或并行订单（包括但不限于 3D 产品展示、物理仿真、UI 组件库、信息图等其他场景）的业务源码、谱面数据、SVG 设计稿、CSS 样式表或媒体资产。
- `metadata.json` 明确锁定 `"problem_id": 10134` 与 `"zero_cross_order_reuse": true`。
- 全仓库内容通过根目录 `manifest.sha256` 进行 SHA-256 指纹锁定，并由 `node 04_rubric/check_scope_and_manifest.mjs` 自动核验 `mismatched === 0`。
