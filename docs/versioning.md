# 版本管理

版本号以 [package.json](../package.json) 的 `version` 为准。以下命令在项目根目录运行。

## 更新版本

按变更范围选择一条命令。

| 命令 | 用途 |
| --- | --- |
| `pnpm version:patch` | 修复版本 |
| `pnpm version:minor` | 功能版本 |
| `pnpm version:major` | 主版本 |
| `pnpm version:set -- 2.2.0` | 指定版本，示例为 2.2.0 |

[更新脚本](../src/scripts/update-version.mjs) 会同步版本号，不会自动创建 Git 标签。若手动修改了 `package.json`，运行 `pnpm sync-version` 并核对 `.env` 和 `public/manifest*.json`。单独运行 `pnpm build:chrome` 不会同步版本。

## 发布前检查

1. 在 [CHANGELOG.md](../CHANGELOG.md) 顶部添加本次版本记录。发布工作流读取第一个二级标题下的内容。
2. 运行 `pnpm test --watchAll=false --runInBand` 和 `pnpm build:chrome`，在 Chrome 加载 `build/chrome` 验证扩展。
3. 核对待发布的提交、目标仓库和版本号。将功能分支合入 `main` 后，再从确认过的提交创建版本标签。

推送以 `v` 开头的标签会触发 [GitHub Actions 发布工作流](../.github/workflows/release.yml)，构建各平台安装包、部署网页并发布 GitHub Release。普通分支推送不触发该流程。
