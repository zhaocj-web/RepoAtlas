# 安装验证记录

日期：2026-12-08。功能验收仅以已安装插件在对应宿主内的实际操作为准。
`pnpm check` 只负责类型、格式、静态检查和构建。

## Codex

- 安装命令：在 Node.js 24+ 环境执行 `pnpm install:codex`。
- 安装来源：本仓库的 `repo-atlas-local` marketplace。
- 插件：`repo-atlas-codex@repo-atlas-local`，当前安装版本 `0.2.0`。
- 安装命令成功返回版本及缓存目录。安装包使用 `command: node`，仅将插件进程的
  `PATH` 设置为安装时的 Node 24 所在目录，不修改宿主环境。
- 原失败：桌面端使用 Node.js 18.20.8 启动 `0.1.0`，日志报
  `ERR_UNKNOWN_BUILTIN_MODULE: No such built-in module: node:sqlite`，导致 MCP 握手失败。
- `0.1.1` 将绝对路径直接写入 `command`，被新版插件格式校验拒绝；`0.1.2` 已修正。
- `0.1.2` 重启后的宿主加载：Codex 聊天实际提供 `mcp__repo_atlas_codex__list_workspaces`。
- 实际调用 `{}`：返回 `status: success`、`isError: false`，6 条登记记录，所有 `isCurrent` 为 `null`。
- 实际传入本仓库绝对路径：仍返回 6 条记录，仅 RepoAtlas 的 `isCurrent` 为 `true`，其余为 `false`。
- 多根目录：deco_assistant 返回 4 个根目录，rn_worker_new_upgrade 返回 9 个，rn_worker_new 返回 4 个。
- 与宿主 `list_projects` 对照：5 个可见本地项目的名称及主根目录一致。
  数据库还登记一条名为“1”的记录，根目录位于 `.codex/.chatgpt-projects/`，宿主项目列表未返回它。
  该记录的项目 metadata 为空，现有字段不能确认其归属；当前实现返回数据库登记记录，
  尚不能认定结果与宿主可见本地项目列表完全一致。未按路径猜测过滤，也未删除该记录。
- 读取工具结论：`0.1.2` 的安装、宿主加载、实际读取和当前路径匹配已验证；上述额外登记记录的归属仍待确认。

### 0.2.0 左侧导航入口

- `pnpm check` 通过；`pnpm install:codex` 成功安装 `0.2.0`。
- 通过 Codex App Server 的 `mcpServerStatus/list` 查询已安装插件，返回服务版本 `0.2.0`，`toolsError: null`。
- 宿主发现 `open_workspaces`，标题为 RepoAtlas，入口元数据为 `openai/ui.entrypoints: [{ type: "global" }]`。
- 通过宿主 `mcpServer/resource/read` 成功读取 `ui://repo-atlas/workspaces-v1.html`，
  MIME 为 `text/html;profile=mcp-app`，资源包含打包后的 React 页面及全屏展示声明。
- 用户已在重启后的 Codex 中确认：左侧 RepoAtlas 入口已出现。
- 待操作确认：点击后的列表渲染、刷新按钮、主题与窄窗口布局。
- 以上接口检查证明宿主能发现入口并读取界面资源，不等同于界面操作验收。

界面实际操作步骤：

1. 重启 Codex，点击左侧导航的 RepoAtlas。
2. 检查工作区名称与全部根目录是否显示，加载结束后点击“刷新列表”。
3. 确认刷新完成且无异常；全局入口不推断当前聊天，因此不显示猜测的当前工作区标记。
4. 切换宿主主题、缩窄窗口，检查文字与长路径是否可读。

实际操作步骤：

1. 安装完成后重新加载插件或退出并重新打开 Codex。
2. 确认插件已启用，且宿主提供 `repo-atlas-codex` 的 `list_workspaces` 工具。
3. 调用 `list_workspaces`，参数为 `{}`，检查状态和工作区列表；`isCurrent` 应为 `null`。
4. 传入已知工作区的绝对根目录作为 `currentWorkspacePath`，确认精确匹配项。
5. 对照宿主已登记项目检查名称和多根目录，无需新增或修改工作区。

空数据、数据源不支持和错误场景尚未通过安装后的真实宿主操作验收。
不为制造这些场景修改用户数据库或工作区。

## DeepSeek Harness

- 尝试命令：`dsh plugin --profile desktop add 'link:<本仓库>/plugins/deepseek/dist' --offline`。
- 包链接已写入 desktop profile，但 CLI 随后的 bundle reconcile 失败。
- 阻塞：该 profile 已有的 `dsh-dws-reply` 指向不存在的目录。
- 尚未确认 RepoAtlas 被 DSH 加载；尚未实际调用 `repo_atlas_list_workspaces`。
- 未删除或修复不属于本项目的旧插件配置，当前不能认定安装或功能验收通过。
