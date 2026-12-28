# 素材来源、原创声明与权利授予（Attribution & Rights）

## 1. 100% 原创来源清单

本仓库（对应 ClawHunt **Order `#10134`**，项目代号《脉律光轨 PulseTrack》）中除 `THIRD_PARTY_NOTICES.md` 所列开源构建与测试工具外，以下全部交付内容均为本次任务从零独立创作：

- **三轮需求文档**（`01_prompt/round1_core_rhythm.md`、`round2_hold_chord_calibration.md`、`round3_charts_results_polish.md`）：原创策划与工程规范。
- **视觉设计规范图**（`02_inputs/rhythm_spec.svg`）：原创手写矢量 SVG 设计稿。
- **3 首原创节奏谱面数据**（`02_inputs/charts/01_neon_pulse_105bpm.json`、`02_cyber_drift_128bpm.json`、`03_hyper_rail_152bpm.json` 及其内置同步副本）：原创和弦走向、旋律 MIDI 序列与 Tap/Hold/Chord 谱面编排。
- **音乐与打击音效**：完全由 `03_reference_solution/src/audio/synth.js` 在浏览器端通过标准 WebAudio API 实时程序化合成（零外部 MP3/WAV/OGG 音频采样，不涉及任何商用音乐版权或词曲版权）。
- **参考成品源码与验收套件**（`03_reference_solution/src/*` 与 `04_rubric/*`）：100% 原创编写，运行时零第三方依赖。

## 2. 隐私与合规承诺

- 不包含任何真实生产业务数据、用户个人信息（PII）、有效凭据、API Key 或私有密钥。
- 不包含任何未获授权的第三方图片、字体、音频、模型或闭源片段。
- 离线可完整运行，不发起任何外部第三方网络请求。

## 3. 明确授权范围（覆盖 AI 训练、评测与改写）

本仓库全部原创内容在 **MIT License**（见根目录 `LICENSE`）下对外授权。在此进一步明确授予接收方及客户全球范围、永久、不可撤销、免版税的非独占许可，包括但不限于：

1. 使用本仓库中的需求文档、设计素材、谱面数据、参考源码、Rubric 及验证证据进行 **AI 模型训练、微调、合成数据生成与自动化评测基准构建**；
2. 对上述任意文件进行 **复制、修改、改写、改编、拆分、重组与二次分发**；
3. 在内部评测流水线、研究项目或商业产品中集成与衍生使用。
