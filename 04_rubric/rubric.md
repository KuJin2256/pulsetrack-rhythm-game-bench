# 《脉律光轨 PulseTrack》三维二元验收标准（Rubric）

本验收标准对应 ClawHunt **Order `#10134`**（`B1 Visual Coding 网页游戏·节奏音游·困难`），覆盖**视觉（VIS）**、**功能（FUNC）**、**定量（QUANT）**三大维度共 14 项严格二元（是 / 否）达标条件。全部 14 项均为「是」且三条复现命令返回 `exit code === 0` 方可视为验收通过。

## 一、视觉维度（Visual）

| 编号 | 验收项 | 是 / 否 达标条件 | 校验方式 |
| :--- | :--- | :--- | :--- |
| `VIS-01` | 1280×720 视口零溢出 | `scrollWidth <= innerWidth` 且 `scrollHeight <= innerHeight`，左中右三栏无遮挡与裁剪。 | `verify_ui.mjs` + `01_title_chart_select.png` |
| `VIS-02` | 4 轨透视舞台与三类音符清晰度 | Canvas 非空渲染，4 轨透视高速路、发光判定线、外青内粉 Tap、发光 Hold 光柱与金色 Chord 连接桥清晰可辨。 | `verify_ui.mjs` + `02/03` 实拍图 |
| `VIS-03` | 控件激活态高亮切换可见 | 切换选曲卡片、1.0x–2.5x 流速、AutoPlay 与暂停按钮时，`aria-pressed` 与计算背景/边框色均发生清晰对比切换。 | `verify_ui.mjs` `getComputedStyle` 断言 |
| `VIS-04` | 光效、偏移条与结算复盘面板完整 | 命中粒子/Combo、底部 Early/Late 偏移刻度与曲终居中 S/A/B/C 结算浮层清晰完整无溢出。 | `verify_ui.mjs` + `02/04` 实拍图 |

## 二、功能维度（Functional）

| 编号 | 验收项 | 是 / 否 达标条件 | 校验方式 |
| :--- | :--- | :--- | :--- |
| `FUNC-01` | 3 首原创多 BPM 谱面切换 | 可在 `105 / 128 / 152 BPM` 间切换并同步更新 BPM/物量，且参考成品谱面与 `02_inputs/charts/*.json` 逐字节一致。 | `verify_rubric.mjs` + `verify_ui.mjs` |
| `FUNC-02` | D/F/J/K 键位实时响应 | 演奏中按下 D/F/J/K 实时触发轨光束、判定、加分、连击与 Early/Late 偏移刻度。 | `verify_ui.mjs` 真实键盘触发 |
| `FUNC-03` | Hold 双判定与 Chord 双押 | Hold 按住持续加分至尾收尾、提前超 100ms 松手判 Bad 断连；同时间戳 Chord 双轨同时命中不吞键。 | `verify_rubric.mjs` + `verify_ui.mjs` |
| `FUNC-04` | 暂停冻结与重开完全归零 | 暂停时 `status === 'paused'` 且时间冻结；重开后分数、连击与判定计数全部归零。 | `verify_ui.mjs` 状态断言 |
| `FUNC-05` | 偏移校准、流速与 AutoPlay 生效 | `-100ms..+100ms` 偏移滑块与归零按钮、1.0x–2.5x 流速按钮及 AutoPlay 全程自动演奏均生效。 | `verify_ui.mjs` 全控件实测 |

## 三、定量维度（Quantitative）

| 编号 | 验收项 | 是 / 否 达标条件 | 校验方式 |
| :--- | :--- | :--- | :--- |
| `QUANT-01` | 毫秒判定窗口精确边界 | `Δt = 0 / ±35ms` 判 `perfect`、`±36 / ±80ms` 判 `good`、`±81 / ±130ms` 判 `bad`、`±135ms` 判 `miss`。 | `verify_rubric.mjs` 单元测试 |
| `QUANT-02` | 3 首谱面结构与零重叠校验 | 3 份 JSON 均通过 `validateChart()`，无同轨重叠，均包含 Tap、Hold、Chord。 | `verify_rubric.mjs` 谱面校验 |
| `QUANT-03` | AutoPlay 短曲 100% 精准零失误 | Playwright 实跑完 `01_neon_pulse_105bpm`，`accuracy === 100`、`miss === 0`、`grade === 'S'`、`maxCombo === 46`。 | `verify_ui.mjs` 全曲结算断言 |
| `QUANT-04` | 零报错与探针完整冻结 | 全流程 `console.error === 0`、`pageerror === 0`，`window.__RHYTHM_STATE__` 冻结且含完整字段。 | `verify_ui.mjs` 运行时监听 |
| `QUANT-05` | 四件套合规与 SHA-256 指纹 | `metadata.json` 锁定 `problem_id === 10134`，`manifest.sha256` 校验 `mismatched === 0`。 | `check_scope_and_manifest.mjs` |

## 四、审阅一键复现命令

```bash
# 1. 结构、合规与 SHA-256 指纹校验
node 04_rubric/check_scope_and_manifest.mjs

# 2. 参考成品干净构建 + 核心判定引擎边界单元测试
cd 03_reference_solution && npm ci && npm run build && node ../04_rubric/verify_rubric.mjs

# 3. Playwright 无头真实浏览器端到端交互与 4 张实拍截图验收
cd ../04_rubric && npm ci && npm run verify:ui
```
