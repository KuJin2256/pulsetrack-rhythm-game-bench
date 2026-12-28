# 脉律光轨 PulseTrack — B1 Visual Coding 节奏音游基准题（Order `#10134`）

本仓库为 **B1 Visual Coding · 网页游戏 · 节奏音游 · 困难（`#01207` / Order `#10134`）** 的完整四件套原创交付物，离线可独立构建与运行，零外部音频/字体 CDN 依赖，零第三方游戏引擎或商用版权曲库。

## 仓库结构（四件套 + 合规清单）

| 目录 / 文件 | 用途说明 |
| :--- | :--- |
| `01_prompt/` | 3 轮真实演进委托需求（核心 4 轨下落与 WebAudio 主时钟 → Hold/Chord/音频偏移校准与 Early-Late 分布条 → 3 首多 BPM 谱面、AutoPlay、结算复盘与只读探针） |
| `02_inputs/` | 手绘原创 `rhythm_spec.svg`（1280×720 视觉与交互布局规范）+ 3 首原创 JSON 谱面（`105 / 128 / 152 BPM`） |
| `03_reference_solution/` | 可运行参考成品（原生 Canvas 2D + WebAudio API 实时鼓组/贝斯/旋律合成，运行时零依赖，仅开发期锁定 `vite@^6.0.0`） |
| `04_rubric/` | 三维二元验收标准（`rubric.json` / `rubric.md`）、核心判定边界单测（`verify_rubric.mjs`）、Playwright E2E 交互与截图脚本（`verify_ui.mjs`）、指纹核验脚本（`check_scope_and_manifest.mjs`）及实测证据 `evidence/` |
| `metadata.json` | 题目元数据、场景锁定（`problem_id: 10134`）与零复用标识 |
| `ATTRIBUTION_AND_RIGHTS.md` | 100% 原创来源声明与 AI 训练/评测/改写授权 |
| `THIRD_PARTY_NOTICES.md` | 第三方开源开发工具清单及许可证说明（仅 MIT / Apache-2.0） |
| `UNIQUENESS_AND_SCOPE_CHECK.md` | 场景归属、唯一性与跨单零复用核验说明 |
| `manifest.sha256` | 全仓库源码与证据文件 SHA-256 指纹清单 |
| `LICENSE` | MIT License |

## 干净环境一键复现与验收

环境前提：Node.js 20+、npm 10+（无需 GPU、无需联网音源）。每条命令预期返回 `exit code === 0`：

```bash
# 1. 四件套结构、元数据与全仓 SHA-256 指纹校验（输出 04_rubric/evidence/scope_report.json）
node 04_rubric/check_scope_and_manifest.mjs

# 2. 参考成品干净安装、构建 + 核心判定引擎与谱面单元测试（输出 04_rubric/evidence/judge_report.json）
cd 03_reference_solution && npm ci && npm run build && node ../04_rubric/verify_rubric.mjs

# 3. Playwright 无头真实浏览器全流程交互验收与 4 张实拍截图（输出 04_rubric/evidence/ui_report.json）
cd ../04_rubric && npm ci && npm run verify:ui
```

如需交互式试玩，在 `03_reference_solution/` 下执行 `npm run preview`，浏览器打开 `http://127.0.0.1:4173`。
