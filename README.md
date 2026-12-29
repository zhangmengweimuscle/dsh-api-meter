# dsh-api-meter

![DSH](https://img.shields.io/badge/dsh-0.4.x-4b5563)
![Node](https://img.shields.io/badge/node-24%2B-339933)
![License](https://img.shields.io/badge/license-MIT-2f6f4e)
[![Release](https://img.shields.io/github/v/release/zhangmengweimuscle/dsh-api-meter?sort=semver)](https://github.com/zhangmengweimuscle/dsh-api-meter/releases)

DeepSeek Harness 的 Web UI 插件：在侧边栏里随时看到 **API 用了多少 token**、**账户余额还剩多少**。

它读本机的会话日志做 token 统计（不猜、不估算），再用你配置的 API Key 读 DeepSeek 的 `/user/balance` 余额。不做任何模型调用，不上传任何数据。

<p align="center">
  <img src="docs/preview.svg" alt="API 用量面板示意" width="800">
</p>

## 能做什么

- **侧边栏面板**：左侧边栏底部（设置按钮旁）多一个「API 用量」按钮，点开是一张面板——
  请求数、最近一分钟速率、输入 / 缓存命中 / 缓存写入 / 输出 / 合计、预估费用、按模型明细、账户余额（总额 / 赠送 / 充值）。
  面板每 5 秒读一次本地状态；右上角刷新按钮才会让 Host 去重读提供方余额。
- **`/usage` 命令**：在任意会话输入框里直接输出一份文本报告。
- **`api_meter` 工具**：让 agent 自己查用量与余额（`refresh: true` 会先重读余额）。
- **周期日志**：配置 `logIntervalMs > 0` 后，终端按间隔打印一行摘要。
- **低余额告警**：配置 `lowBalanceThreshold` 后，余额低于阈值时终端会告警（同一数值 30 分钟内不重复）。

## 安装

要求：DSH **0.4.0-rc.1 或更新的 0.4.x**（在 0.4.0-rc.1 上验证），Node.js 24+。

### 方式一：从 GitHub 安装（推荐）

```powershell
dsh plugin --profile web add github:zhangmengweimuscle/dsh-api-meter#v0.2.0
```

然后重启 `dsh web`。Desktop 将 `--profile web` 换成 `--profile desktop`，安装后重启应用。插件仓库提交了构建产物 `lib/` 且没有安装脚本，所以**不会**出现 pnpm 的构建授权提示。

### 方式二：从 Release 安装 tarball

在 [Releases](../../releases/latest) 下载 `dsh-api-meter-0.2.0.tgz`，然后：

```powershell
dsh plugin --profile web add ./dsh-api-meter-0.2.0.tgz
```

重启 `dsh web`。

### 安装后应当看到

1. 终端出现 `[api-meter] monitoring: route=/api/api-meter.status counters=... credential=DEEPSEEK_API_KEY ...`；
2. 左侧边栏底部出现「API 用量」按钮；点开面板能看到请求数与余额行（`CNY: 总额 …`）；
3. `dsh plugin --profile web ls`（或 Plugins 页）能看到 `dsh-api-meter` 这个 bundle；Desktop 使用 `--profile desktop`。

> 首次启动后余额行的数字来自一次向 `api.deepseek.com/user/balance` 的请求；凭据按 `apiKeyEnv`（默认 `DEEPSEEK_API_KEY`）经 harness 的凭据服务解析，不写进配置文件。

## 使用

| 出口 | 位置 | 说明 |
|---|---|---|
| 侧边栏面板 | 左侧边栏底部「API 用量」 | 见上；打开面板只重读本地状态，右上角刷新按钮才会重读提供方余额 |
| `/usage` | 任意会话的输入框 | 输出一份文本报告（语言由 `reportLocale` 决定） |
| `api_meter` | 模型工具 | 让 agent 自己查用量与余额 |
| 周期日志 | 终端 | `logIntervalMs > 0` 时按间隔打印一行摘要 |

## 配置

默认值可直接用。要改就写进 `%DSH_HOME%\profiles\<profile>\cordis.patch.yml`（`web` 或 `desktop`，即 `dsh plugin add` 装好后的 profile patch 层）：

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
| `apiKeyEnv` | `DEEPSEEK_API_KEY` | 凭据引用（环境变量名），经 `ctx.credentials` 每次读取时解析，轮换密钥无需重启 |
| `baseURL` | `https://api.deepseek.com` | 提供方 API 根；可带部署前缀（如网关） |
| `balancePath` | `/user/balance` | 余额端点路径，与上面的根拼接 |
| `balancePollMs` | `60000` | 余额轮询间隔（1000–86400000） |
| `balanceTimeoutMs` | `10000` | 单次余额读取超时 |
| `persistPath` | `%DSH_HOME%\api-meter\usage.json` | 滚动计数器文件 |
| `persistDebounceMs` | `2000` | 计数器落盘防抖；`0` 立即写 |
| `reportLocale` | `zh` | 文本报告语言（`zh` / `en`） |
| `lowBalanceThreshold` | `0` | 低于该余额时告警；`0` 关闭 |
| `logIntervalMs` | `0` | 周期日志间隔；`0` 关闭 |
| `currency` | `CNY` | 预估费用的显示货币 |
| `byModelLimit` | `8` | 面板 / 报告里最多列出多少个模型 |
| `prices` | `[]` | 每百万 token 的单价表；不配置就不显示费用 |

状态路由的路径是跨 Host/Client 两半的契约（浏览器半把它写死在共享模块里），不是配置项。

## 数据口径与准确性

- **流量是本地口径，不是提供方账单。** DeepSeek 没有公开的用量查询接口（只有余额），所以 token 数字来自本机对会话日志的折叠：每次 `assistant/message`（已完成的尝试，取 `usage`，缺失时回退到流里的 usage 块）计一笔，每次 `assistant/attempt`（失败/重试/取消但仍可能计费的尝试）也计一笔。两者互斥，不会重复计数。
- 计数对畸形的缓存字段是安全的：无法通过校验的 usage 会被忽略而不是抛错。
- 只统计安装之后的运行；重启不清空（计数器落盘），删除 `persistPath` 即可归零。
- 同一台机器上并行跑多个 `dsh` 进程时，它们共用同一个计数器文件，后写覆盖先写。
- 面板里的「合计」优先采用提供方上报的 total，其余为桶求和；费用按 `prices` 精确匹配模型 id 计算，没匹配到的模型会在面板与报告里点名。
- 余额读取失败（凭据未配置、401、超时、网络错误）只显示原因，不隐藏上一次成功的数字，也不让插件退出。

## 排障

状态路由跑在连接层 `/api` 受信任通道上，Host/Origin 栅栏与浏览器会话鉴权由载体先完成：

| 现象 | 含义 |
|---|---|
| 面板显示「读取失败：HTTP 401」 | 浏览器会话 Cookie 没带上（正常同源请求不会发生；重新打开 `dsh web` 打印的链接） |
| 面板显示「读取失败：HTTP 400」 | 处理器抛了异常（旧版本曾因读取未声明的 `connection` 服务而抛错）；现在处理器内的异常是带原因的 500 |
| 面板显示「读取失败：HTTP 500」 | 处理器内部失败，原因写在响应体与终端 `[api-meter] status request failed: …` |
| 终端没有 `[api-meter] monitoring:` | 行没进组合或包解析失败；检查 profile 的 `cordis.patch.yml` 与 `dsh plugin --profile <profile> ls` |
| 余额显示「凭据未配置」 | `apiKeyEnv` 指向的凭据没配；在 Settings 或 `$DSH_HOME/.credentials.yaml` 配上 API Key |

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
| `src/balance.ts` | DeepSeek `/user/balance` 读取与防御性解析 |
| `src/config.ts` | 配置 schema（schemastery）与显式校验 |
| `src/report.ts` | 面板 / 命令 / 工具共用的格式化 |
| `src/client/` | 浏览器半：`ApiMeterPanel.tsx`、轮询 feed、词典、样式、自带图标与弹层关闭逻辑、入口 |
| `scripts/smoke-*.mjs` | 不依赖浏览器 / 真实宿主，分别回放浏览器半与 Host 半 |
| `tests/` | 单测（折叠、余额、报告、配置、feed、面板渲染） |

改完代码后：`pnpm run build` 重新生成 `lib/`（构建是确定性的；`lib/` 要一起提交，CI 会核对）。Host 半重新构建后需要重启对应 DSH 进程（Desktop 重启应用）；浏览器半在支持 Client HMR 的运行环境会重载 `lib/client.js`。

发布流程见 [docs/PUBLISH.md](docs/PUBLISH.md)。

## 与 DSH 版本的对应

| DSH 版本 | 适配条目 |
|---|---|
| 0.4.0-rc.1 | 依赖与 `engines.dsh = ^0.4.0-rc.1` 对齐到 0.4；Host 的事件、凭据、路由、命令与工具接口保持兼容；浏览器半不再把 `@deepseek-ai/dsh-client-ui-primitives/client` 当作模块加载，自备图标和弹层关闭逻辑，仅外置 React；弹层改用不透明 `--dsw-alias-bg-overlay` 背景，支持外部点击与 Esc 关闭，按 Tab 可进入刷新按钮，Esc 后焦点回到触发器 |
| 0.3.0-rc.2 | 浏览器半改用 `<package>/client` 导入与 React 19，图标改用新命名；`data-plugin` 归还模块系统，自注入样式改用自有属性；`engines.dsh = ^0.3.0-rc.2` |
| 0.1.6-alpha.1 | 初版 |

升级 DSH 后如果插件不加载，优先看 `dsh` 启动日志里 `disabling profile plugin` / `skipping profile bundle` 的原因。

## License

[MIT](LICENSE)
