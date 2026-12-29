# Changelog

版本号使用 `vX.Y.Z` 标签发布，见 [发布流程](docs/PUBLISH.md)。

## [0.2.0] - 2026-12-29

适配 DSH `0.4.0-rc.1`。

### 适配

- `engines.dsh` 改为 `^0.4.0-rc.1`，开发依赖同步到 DSH `0.4.0-rc.1`、Cordis 4.3、Schemastery 3.21。
- 核对 0.4 运行时接口：`session/event`、`connection.fetch`、`credentials.resolve`、`tools.register`、`commands.register`、`sidebar.footer.action` 与 `wide` 属性均保持兼容，原有 Host 逻辑无需改写。
- 浏览器半去掉对 `@deepseek-ai/dsh-client-ui-primitives/client` 的运行时依赖，改为插件自带图标和弹层交互；构建产物只请求 React 基线模块。
- 弹层改用不透明的 `--dsw-alias-bg-overlay` 背景，避免半透明菜单 token 在没有模糊层时透出侧边栏底层文字。
- 弹层补充 Esc 关闭并归还焦点；调整 DOM 顺序，使 Tab 可从触发器进入「立即刷新」，同时保留点击外部关闭与点击面板内部不关闭的行为。

### 验证

- 类型检查、82 个单元测试、确定性构建与 Host / Client 冒烟测试全部通过。
- 在本机 DSH Desktop `0.4.0-rc.1` 实际安装并验证：侧边栏入口渲染、面板数据读取、右上角余额刷新、Tab 进入刷新按钮、Esc 关闭并归还焦点与 `api_meter` 工具；Host / Client 冒烟测试另覆盖 `/usage` 的注册与输出。
- 配置字段与 `usage.json` 存储格式未变，已有配置和计数文件可继续使用。

### 文档

- 重写 README，补充快速开始、隐私与数据边界、统计口径、排障和版本兼容说明。
- 新增由实际面板组件与固定测试数据生成的界面预览图，不包含真实账户、凭据或会话数据。

## [0.1.1] - 2026-12-16

首次公开发布。

### 新增

- 左侧边栏底部「API 用量」按钮与面板：请求数、最近一分钟速率、输入 / 缓存命中 / 缓存写入 / 输出 / 合计、预估费用、按模型明细、账户余额（总额 / 赠送 / 充值），右上角按钮可强制重读提供方余额。
- `/usage` 斜杠命令与 `api_meter` 模型工具（`refresh: true` 先重读余额再报告）。
- 可选的周期终端日志（`logIntervalMs`）与低余额告警（`lowBalanceThreshold`）。
- 滚动计数器落盘（`persistPath`），重启不丢；`prices` 单价表用于费用估算。
- 适配 DSH `0.3.0-rc.2`：Node 半 ESM + 浏览器半 CJS 闭包产物、React 19、`<package>/client` 模块表、`engines.dsh`。

### 设计取舍

- 状态路由注册在连接层 `/api` 受信任通道上（`ctx.connection.fetch.register`），Host/Origin 与浏览器会话鉴权全部由载体完成。
- 浏览器半不打包任何样式文件，自注入一份带插件自有属性的 `<style>`。

## [0.1.0]

内部首版（针对 DSH `0.1.6-alpha.1`）：会话事件折叠、DeepSeek `/user/balance` 轮询、状态路由、侧边栏面板。
