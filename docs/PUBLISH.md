# 发布与安装

仓库：<https://github.com/zhangmengweimuscle/dsh-api-meter>

## 首次发布

只有一次性的两个动作（本地已经提交好 `main` 与 `v0.1.1` 标签）：

1. 在 GitHub 上新建一个空仓库 `dsh-api-meter`（不要勾选 README / License / .gitignore，避免与本地提交冲突）。
2. 在本仓库检出里执行：

   ```powershell
   tools\publish.cmd
   ```

   推送 `main` 与 `v*` 标签。标签推送会触发 `.github/workflows/release.yml`：安装依赖 → `pnpm run verify`（类型检查 / 单测 / 构建 / 冒烟）→ 校验标签与 `package.json` 版本一致 → `pnpm pack` → 把 `dsh-api-meter-<version>.tgz` 挂到 GitHub Release。不需要配置任何 secret：工作流用默认的 `GITHUB_TOKEN`，`permissions: contents: write` 已写在文件里。

   （`.cmd` 只是用 `powershell -ExecutionPolicy Bypass` 包了一层；也可以直接 `powershell -ExecutionPolicy Bypass -File tools\publish.ps1`。）

## 发一个新版本

1. 改代码，并在 `CHANGELOG.md` 增加一节 `## [X.Y.Z] - YYYY-MM-DD`。
2. 执行：

   ```powershell
   tools\release.cmd -Version X.Y.Z
   ```

   它先跑 `tools\verify.ps1`（`typecheck` / `test` / `build` / `smoke`），然后把 `package.json` 的版本改成 `X.Y.Z`、提交、打 `vX.Y.Z` 标签，并调用 `tools\publish.ps1` 推送。

等价的手动流程：

```powershell
pnpm run verify
# 修改 package.json 的 version 与 CHANGELOG.md
git add -A
git commit -m "chore(release): vX.Y.Z"
git tag vX.Y.Z
git push origin main --tags
```

## 工作流检查项

- `pnpm run verify`：类型检查、单测、构建、两个冒烟脚本；
- 标签名必须等于 `v` + `package.json` 的 `version`；
- 提交里的 `lib/` 必须与现场构建一致（`git diff --exit-code -- lib`）。因此改了源码后要重新 `pnpm run build` 并把 `lib/` 一起提交；`tools\release.ps1` 会自动先构建再提交。

## 为什么提交 `lib/`

使用者的安装命令是 `dsh plugin add github:...#vX.Y.Z`，pnpm 拿到的是仓库源码。没有 `prepare` 脚本，pnpm 就不会运行任何安装脚本，也就不会出现 pnpm 10+ 的 `allowBuilds` 授权提示。

`lib/index.js`（Host 半）与 `lib/client.js`（浏览器半的模块加载器闭包产物）通过 `files` 字段收进 npm 包；从 Release 的 tgz 安装同样是零构建。

## 关于 npm

插件的分发不依赖 npm registry。若以后要发 npm，在 `release.yml` 里加一步 `pnpm publish --access public`（配 `NPM_TOKEN` secret 或 npm Trusted Publishing）即可——`files`、`exports`、`engines`、`prepack` 都已配好。
