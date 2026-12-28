# 第三方开源组件声明（Third-Party Notices）

《脉律光轨 PulseTrack》参考成品在**浏览器运行时零第三方库依赖**（全部使用浏览器原生 Canvas 2D、WebAudio API 与标准 ES2022 模块）。仅在本地构建打包与无头自动化验收阶段引入以下两个主流宽松开源开发工具：

| 组件名称 | 锁定版本 | 所在模块 | 用途 | 许可证 | 项目主页 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `vite` | `^6.0.0` | `03_reference_solution`（`devDependencies`） | 前端开发服务、静态资源打包与预览服务 | MIT | https://vite.dev |
| `playwright` | `^1.50.0` | `04_rubric`（`devDependencies`） | 无头 Chromium 端到端交互验证与实拍截图采集 | Apache-2.0 | https://playwright.dev |

## 说明

- 两个模块均附带完整的 `package-lock.json`，便于在干净环境下通过 `npm ci` 确定性还原依赖树。
- 本项目不引用任何外部 CDN 字体、商业音效库、付费图标集或 Copyleft（GPL/AGPL）协议依赖。
