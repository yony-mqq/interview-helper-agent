# 版本与发布规则

修改版本号、Changesets、包入口、发布配置或执行发布前阅读本文件。

## Changesets

- 共享包发生修复、兼容功能或不兼容变更时，分别使用 patch、minor、major。
- 仅内部重构、测试或文档修改是否添加 Changeset，遵循现有发布策略，不机械生成版本。
- Changeset 描述面向使用者和变更记录，说明实际影响，而不是复制内部实现细节。
- 私有应用和不发布的工具包保持 `private: true`，不因运行发布命令而意外公开。

## 发布前检查

- 检查包名、npm scope、版本、仓库、许可证和访问权限。
- 检查 `main`、`module`、`types`、`exports`、`files` 和实际构建产物，确保发布包可用。
- 执行完整 lint、拼写、类型、测试和构建，并检查 `npm pack --dry-run` 或等价结果。
- 确认 `.changeset/config.json` 的 `baseBranch` 与仓库主分支一致。
- 不提交密钥，不在日志中输出 npm Token。

## 发布边界

- 未经用户明确要求，不执行版本提交、Git tag、远程推送或 npm 发布。
- 发布命令使用项目现有流程：`pnpm changeset`、`pnpm version-packages`、`pnpm release`。
- 同一包名和版本不能覆盖发布；失败后先确认 registry 实际状态，再决定下一步。
- 发布后验证安装和导入结果，并报告版本、包名、验证方式及任何未完成步骤。
