# dsh-api-meter

<p align="center">
  <img src="https://img.shields.io/badge/DSH-0.4.x-4b5563" alt="DSH 0.4.x">
  <img src="https://img.shields.io/badge/Node-24%2B-339933" alt="Node.js 24+">
  <img src="https://img.shields.io/badge/License-MIT-2f6f4e" alt="License MIT">
  <a href="https://github.com/zhangmengweimuscle/dsh-api-meter/releases/latest"><img src="https://img.shields.io/github/v/release/zhangmengweimuscle/dsh-api-meter?sort=semver" alt="Latest release"></a>
</p>

<p align="center">
  <img src="docs/preview.png" alt="dsh-api-meter 侧边栏面板界面预览，全部使用固定测试数据" width="900">
</p>
<p align="center"><sub>界面预览：由插件实际组件配合固定测试数据生成，不包含真实账户、凭据或会话数据。</sub></p>

DeepSeek Harness（DSH）的侧边栏 **API 用量与余额监控插件**。

它从本机会话的计量事件统计 token，通过 DSH 的凭据服务读取你配置的 API Key，再请求提供方的账户余额。插件不做额外的模型调用，也不上传你的会话数据。

## 亮点

- **真实计量，不猜用量**：直接读取会话事件里的 usage，而不是按字数估算。
- **一眼看清开销**：侧边栏面板展示请求数、最近一分钟速率、输入 / 缓存命中 / 缓存写入 / 输出 / 推理 / 合计、预估费用、按模型明细和账户余额。
- **一个插件，四种出口**：侧边栏面板、`/usage` 命令、`api_meter` 工具和可选周期日志。
- **重启不丢数据**：滚动计数器落盘；余额低于配置阈值时会触发低余额告警。
- **面向 DSH 0.4 适配**：使用当前插件接口；浏览器半不加载 DSH 内部 UI 包，只依赖 React 基线模块。

## 隐私与数据边界

- **用量统计只在本机进行。** 插件监听 `session/event` 中的 `assistant/message` 与 `assistant/attempt`，只提取 token usage、provider 和 model，不保存提示词、回复或工具输出。
- **落盘的是聚合计数。** `persistPath` 保存请求数、token 桶和按模型汇总，不保存会话正文。
- **余额请求只访问你配置的端点。** 默认请求 `GET https://api.deepseek.com/user/balance`；`baseURL` 和 `balancePath` 可以改成你自己的网关。
- **API Key 不写进插件数据。** 凭据由 `apiKeyEnv`（默认 `DEEPSEEK_API_KEY`）指定，经 DSH 凭据服务读取；配置文件和计数器里都没有明文密钥。
- **README 图片使用测试数据。** 图中的账户、用量、会话和提供方名称均为固定示例，不代表任何真实账户。

## 安装

### 环境要求

- DSH **0.4.0-rc.1 或更新的 0.4.x**（在 0.4.0-rc.1 上验证）。
- Node.js 24+。
- 余额显示需要可用的 DeepSeek API Key（或与你 `baseURL` 匹配的兼容端点）。只看 token 统计时无需配置 Key。

### 从 GitHub 安装

Web profile：

```powershell
dsh plugin --profile web add github:zhangmengweimuscle/dsh-api-meter#v0.2.0
```

Desktop 应用使用 `desktop` profile：

```powershell
dsh plugin --profile desktop add github:zhangmengweimuscle/dsh-api-meter#v0.2.0
```

也可以从 [Releases](https://github.com/zhangmengweimuscle/dsh-api-meter/releases/latest) 下载 `dsh-api-meter-0.2.0.tgz` 后安装本地文件：

```powershell
dsh plugin --profile web add .\dsh-api-meter-0.2.0.tgz
```

安装后重启对应的 DSH 进程（Desktop 重启应用）。仓库已经包含 `lib/` 构建产物且没有安装脚本，因此**不会**出现 pnpm 的构建授权提示。

### 配置余额凭据

在 DSH 的 Settings / 凭据设置里配置 `DEEPSEEK_API_KEY`，或者把 `apiKeyEnv` 改成你已有凭据的引用名，再重启 DSH。凭据不可用时，面板会显示「凭据未配置」，其余用量统计仍可正常使用。

### 确认安装成功

1. 左侧边栏底部（设置按钮上方）出现 **「API 用量」** 按钮；点开后能看到请求数和余额行。
2. 终端出现类似 `[api-meter] monitoring: route=/api/api-meter.status ...` 的启动日志。
3. Plugins 页或 `dsh plugin --profile <profile> ls` 中能看到 `dsh-api-meter`。

## 使用

| 入口 | 怎么用 | 作用 |
|---|---|---|
| 侧边栏面板 | 点击左下角「API 用量」 | 查看实时用量、费用估算与余额；面板每 5 秒读取一次本地状态 |
| 余额刷新 | 点击面板右上角的刷新按钮 | 让 Host 真正向提供方重新读取一次余额 |
| `/usage` | 在任意会话输入框发送 `/usage` | 输出文本报告，语言由 `reportLocale` 决定 |
| `api_meter` | 让 agent 调用该工具 | agent 查询用量与余额；参数 `refresh: true` 会先重读余额 |
| 周期日志 | 配置 `logIntervalMs > 0` | 终端按间隔打印一行用量摘要 |

面板支持键盘操作：按 Tab 可从「API 用量」进入「立即刷新」，按 Esc 或点击面板外部即可关闭。

## 配置

默认值可以直接使用。要修改配置，把下面内容写进 `%DSH_HOME%\profiles\<profile>\cordis.patch.yml`（`web` 或 `desktop`，即 `dsh plugin add` 装好后的 profile patch 层）：

```yaml
- id: api-meter
  config:
    balancePollMs: 60000
    lowBalanceThreshold: 10
    reportLocale: zh
    prices:
      - model: deepseek-flash
        input: 2
        cacheRead: 0.5
        output: 8
```

| 字段 | 默认值 | 说明 |
|---|---|---|
| `apiKeyEnv` | `DEEPSEEK_API_KEY` | 凭据引用（环境变量名）；经 `ctx.credentials` 每次读取时解析，轮换密钥无需重启 |
| `baseURL` | `https://api.deepseek.com` | 提供方 API 根；可带部署前缀（如网关） |
| `balancePath` | `/user/balance` | 余额端点路径，与 `baseURL` 拼接 |
| `balancePollMs` | `60000` | 余额轮询间隔（1000–86400000 毫秒） |
| `balanceTimeoutMs` | `10000` | 单次余额读取超时 |
| `persistPath` | `%DSH_HOME%\api-meter\usage.json` | 滚动计数器文件 |
| `persistDebounceMs` | `2000` | 计数器落盘防抖；`0` 立即写 |
| `reportLocale` | `zh` | 文本报告语言（`zh` / `en`） |
| `lowBalanceThreshold` | `0` | 低于该余额时告警；`0` 关闭 |
| `logIntervalMs` | `0` | 周期日志间隔；`0` 关闭 |
| `currency` | `CNY` | 预估费用的显示货币 |
| `byModelLimit` | `8` | 面板 / 报告里最多列出多少个模型 |
| `prices` | `[]` | 每百万 token 的单价表；不配置就不显示费用 |

`prices` 按模型 id 精确匹配，当前包含 `input`、`cacheRead`、`output` 三个计费桶，不单独给缓存写入定价，也不会自动更新官方价格。

状态路由 `/api/api-meter.status` 是 Host / Client 的跨端契约，不通过配置修改。面板读取的是本机聚合状态；只有点击刷新按钮或调用 `api_meter({ refresh: true })` 才会额外请求提供方余额。

## 统计口径与限制

- **流量是本地口径，不是提供方账单。** DeepSeek 没有公开的用量查询接口（只有余额），所以 token 数字来自本机对会话日志的折叠：每次 `assistant/message`（已完成尝试，取其 `usage`，缺失时回退到流里的 usage 块）计一笔，每次 `assistant/attempt`（失败 / 重试 / 取消但仍可能计费的尝试）也计一笔，两者互斥。
- **只统计插件启用后收到的会话事件**；安装前的历史不会自动回填。重启不清空，删除 `persistPath` 即可归零。
- **对畸形数据容错。** 无法通过校验的 usage 会被忽略，而不是让统计逻辑抛错。
- **合并规则有限。** 同一台机器上并行运行多个 DSH 进程时共用同一个计数器文件，后写会覆盖先写。
- **合计优先采用提供方上报的值**，其余情况对 token 桶求和；费用只对配置了单价的模型计算，未匹配的模型会在面板和报告里点名。
- **单次余额读取失败不会让插件退出。** 面板会显示失败原因，并继续按配置间隔重试。

## 排障

| 现象 | 排查方向 |
|---|---|
| 侧边栏没有「API 用量」 | 确认 DSH 为 0.4.x、插件已在 Plugins 页启用；查看启动日志是否有 `disabling profile plugin` 或 `skipping profile bundle` |
| 面板显示「读取失败：HTTP 401」 | 浏览器会话 Cookie 没带上；正常同源打开 DSH 链接时不会出现 |
| 面板显示「读取失败：HTTP 500」 | 处理器内部失败，原因写在响应体与终端 `[api-meter] status request failed: …` |
| 终端没有 `[api-meter] monitoring:` | 插件行没进组合或包解析失败；检查 profile 的 `cordis.patch.yml` 和 `dsh plugin --profile <profile> ls` |
| 余额显示「凭据未配置」 | 在 DSH Settings 中配置 `apiKeyEnv` 指向的凭据，例如 `DEEPSEEK_API_KEY` |
| 余额显示 HTTP 401 / 超时 / 网络错误 | 检查 Key 是否有效；自建网关时检查 `baseURL` 和 `balancePath` |

升级 DSH 后如果插件不加载，优先检查启动日志里的兼容性提示。当前版本的 `engines.dsh` 为 `^0.4.0-rc.1`。

## 开发

```powershell
git clone https://github.com/zhangmengweimuscle/dsh-api-meter.git
cd dsh-api-meter
pnpm install
pnpm run verify      # 类型检查 + 82 个单测 + 构建 + 两个冒烟脚本
```

| 文件 | 作用 |
|---|---|
| `src/index.ts` | Host 半：会话事件折叠、余额轮询、状态路由、`/usage`、`api_meter` |
| `src/accounting.ts` | 滚动 token 计数器（纯折叠 + 速率窗口 + 成本 + 恢复） |
| `src/balance.ts` | 兼容端点余额读取与防御性解析 |
| `src/config.ts` | 配置 schema（schemastery）与显式校验 |
| `src/report.ts` | 面板 / 命令 / 工具共用的格式化 |
| `src/client/` | 浏览器半：面板、轮询 feed、词典、样式、自带图标与弹层交互 |
| `scripts/smoke-*.mjs` | 不依赖浏览器 / 真实宿主，分别回放浏览器半与 Host 半 |
| `tests/` | 单测（折叠、余额、报告、配置、feed、面板渲染） |

改完代码后：`pnpm run build` 重新生成 `lib/`（构建结果是确定性的，`lib/` 要一起提交，CI 会核对）。Host 半重新构建后需要重启对应 DSH 进程（Desktop 重启应用）；浏览器半在支持 Client HMR 的环境会重载 `lib/client.js`。

发布流程、提交 `lib/` 的原因见 [docs/PUBLISH.md](docs/PUBLISH.md)。

## 版本兼容

| DSH 版本 | 状态 | 适配说明 |
|---|---|---|
| 0.4.0-rc.1 / 0.4.x | 当前版本，推荐 | 依赖与 `engines.dsh = ^0.4.0-rc.1` 对齐；自备图标与弹层交互，仅外置 React；不透明 `--dsw-alias-bg-overlay` 背景与完整键盘操作 |
| 0.3.0-rc.2 / 0.3.x | 旧版 | 使用 `v0.1.1`；0.4 适配后 `engines.dsh` 不再接受 0.3.x |
| 0.1.6-alpha.1 | 初版 | 早期内部版本 |

## 更新记录

见 [CHANGELOG.md](CHANGELOG.md)。

## License

[MIT](LICENSE)
