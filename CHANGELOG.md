# Changelog

版本号使用 `vX.Y.Z` 标签发布，见 [发布流程](docs/PUBLISH.md)。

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
