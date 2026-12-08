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

## Codex Wiki（2026-12-08）

- 安装方式：Node.js 24+ 下执行 `pnpm install:codex`，安装到本机 `repo-atlas-local` 市场缓存。最终安装版本为 `0.3.1`；共享逻辑、React、Markdown/Mermaid 和 Hook 均随包分发。
- 静态检查：最终代码的 `pnpm check` 通过，仅证明类型、ESLint、Prettier 和构建通过。
- 宿主加载：真实 Codex App Server 发现已安装的 Wiki 工具；重新加载后，当前聊天也实际获得并调用 `wiki_status`、`wiki_settings`、`wiki_source`、`wiki_cleanup`。没有直接启动仓库源码代替插件验收。
- 页面资源：宿主 `mcpServer/resource/read` 成功读取 `ui://repo-atlas/workspaces-v1.html`，MIME 为 `text/html;profile=mcp-app`，HTML 大小 6,572,514 字节，包含根节点和全屏声明。这不等同于页面交互验收。
- 工作区与权限：`list_workspaces` 返回 6 个登记项目并保留全部根目录；`wiki_status` 对 RepoAtlas 根目录返回真实配置，对未登记 `/tmp` 返回错误。
- 模型：`wiki_models` 实际返回 8 个 Codex / OpenAI 模型及思考强度，默认模型为 `gpt-6.2-sol`。未读取或导入其他 Agent 的凭证和配置。
- 生成操作：通过宿主调用已安装插件，对真实 RepoAtlas 根目录暂设最多 1 页、单路生成，保持自动导出和自动更新关闭。已实际经过规划、写作、独立核验、修订、卡片核验并发布一页 Wiki；首轮结果为 `partial`，正文存在材料依据和引用问题，页面未被标记为已核验，也不参与自动引用。
- 恢复操作：在 `0.3.1` 对上述检查点调用恢复、暂停，实际返回 `paused`；再次恢复后进入 `pages`。恢复沿用生成时的源码快照与任务配置。
- 引用读取：当前聊天实际调用 `wiki_source`，成功返回已发布 `README.md:L1-L19` 的 19 行源码快照。
- 清理保护：生成期间调用清理预览，实际返回“生成过程中不能清理版本”，没有执行删除。
- 临时项目配置已恢复为最多 32 页、协作生成；自动更新、自动导出仍关闭。验证没有创建、删除或修改工作区登记，也没有创建项目 `.repo-atlas` 导出目录。
- 待验收：页面按钮、窄屏/主题、Mermaid 实际渲染；Hook 宿主信任及真实消息自动引用；真实新提交的自动更新；导出与人工修改冲突；历史文件清理。没有为验证这些场景制造工作区变更或绕过 Hook 信任。
- 界面步骤：重新加载 Codex → 左侧 RepoAtlas → 根目录旁“打开 Wiki”，检查配置和进度；自动引用需要在 Codex 设置 → Hooks 审阅 RepoAtlas。当前工具无法控制 Codex 原生导航，MCP Apps 可操作页面列表为空，尚未收到新 Wiki 页面的用户确认。

### 0.3.2 界面调整

- 已通过原生 DeepSeek Harness 查看仓库维基的实际阅读页、管理页和高级设置，并对照上游 `src/client/page.tsx` / `styles.css` 调整布局。没有修改 DSH 配置或任务。
- Codex 界面调整为顶部「Wiki / 知识卡片 / 管理」；阅读页有可收起目录、搜索、阅读路线和「文档 / Markdown / 来源」，宽屏下显示文内目录；管理页使用横向设置行、分段选项、开关和折叠高级设置。
- `pnpm check` 通过，`pnpm install:codex` 成功安装 `0.3.2`。真实 Codex App Server 返回更新后的工具及页面资源，HTML 大小为 6,594,565 字节。
- Codex 页面实际点击、布局和主题仍待在重新加载后的宿主中验收。原生 DeepSeek 页面仅用于对照设计，不算 Codex 界面验收；没有创建模拟宿主或浏览器测试夹具。
- 验收过程中的暂停操作误影响了后来启动的 32 页任务；已对同一任务调用恢复，保留原配置、目录和已保存页面。后续不为界面验收再次暂停它。任务尚在执行时，重新加载宿主可能中断生成，应待任务结束再重新加载界面。

### 0.3.3 管理弹窗

- 管理入口改为打开公共 `Modal`，组件位于 `packages/ui/src/modal/modal.tsx`，从包主入口导出。阅读页与卡片页的管理入口复用同一弹窗。
- 使用原生 `dialog.showModal()` 提供模态焦点管理，支持关闭按钮和 Esc；关闭保持编辑状态，不调用暂停或取消任务。弹窗内显示操作反馈，长配置独立滚动。
- `pnpm check` 通过；`pnpm install:codex` 成功安装 `0.3.3`。真实 Codex App Server 返回服务版本 `0.3.3`、`toolsError: null`，读取页面资源成功，HTML 大小为 6,596,649 字节。
- 未重新加载正在使用的 Codex 页面，也未操作生成任务。当前环境不能控制 Codex 原生页面，实际弹窗点击、Esc、焦点返回、窄屏滚动和设置保存交互仍待安装后的宿主验收；静态检查与资源读取不替代此项验收。
- 操作步骤：生成任务结束后重新加载 Codex → RepoAtlas → 打开 Wiki → 点击管理；修改一个非即时保存字段，关闭后重新打开确认草稿保留，再恢复原值；用 Tab 和 Esc 检查焦点限制与返回，缩窄窗口检查滚动。

### 0.3.4 弹窗归属调整

- 弹窗组件和样式迁至 `plugins/codex/src/ui/components/modal/`，供 Codex 插件内部复用；公共 UI 不再导出或直接依赖 Modal，通过 `renderManagement` 将管理内容交给插件承载。DSH 当前没有 UI，无需添加空弹窗实现。
- `pnpm check` 通过；`pnpm install:codex` 安装 `0.3.4`。真实 Codex App Server 加载服务版本 `0.3.4`，`toolsError: null`；页面资源读取成功，HTML 大小为 6,596,805 字节。
- 此次只调整组件归属，仍使用插件页面内的原生 dialog；宿主级全局弹窗能力尚未验证，未声称支持。Codex 页面点击、关闭与焦点交互仍待实际操作验收。未重启用户宿主或控制生成任务。

### 0.3.5 参考 personal-reply 的界面优化

- 参考用户指定的本地 `dsh-dws-personal-reply` 中 `App.tsx`、`styles.css`、`SettingsDialog.tsx` 和表单组件，采用柔和背景、圆角面板、紧凑胶囊导航、左侧设置分类和固定底部操作区。仅参考设计，未修改参考仓库，也未引入其宿主依赖。
- 实际打开 DSH 查看已安装插件，当前列表没有 personal-reply，随后返回原仓库维基页面；本次视觉依据来自参考源码，未声称已查看该插件运行界面。
- 工作区页改为项目卡片，保留全部根目录和明确读取状态。Wiki 页统一导航与字号，顶部任务状态来自真实任务；管理内容拆出为 `WikiManagement`，分为生成任务、生成设置、高级设置，底部统一保存和反馈。弹窗继续归 Codex 插件所有。
- `pnpm check` 通过；`pnpm install:codex` 安装 `0.3.5`。真实 Codex App Server 返回版本 `0.3.5`、`toolsError: null`；成功读取已安装页面资源，HTML 为 6,603,550 字节。
- 尚未完成 Codex 页面实际点击与视觉验收：当前不能控制其原生界面，当前聊天的 MCP Apps 无可操作页面。未创建模拟宿主或测试代码，未控制用户生成任务。
- 安装后操作：重新加载 RepoAtlas，查看项目多根目录；进入 Wiki，检查胶囊导航、状态和卡片；打开管理，切换三类设置、关闭后重新打开确认草稿保留，检查固定保存区、Esc、键盘焦点和窄屏滚动。已有生成任务应结束后再重新加载宿主。

### 0.3.6 规划目录即时展示

- 通过已安装插件实际调用 `wiki_status`，确认当前任务已规划 27 页、已保存 4 页，而旧已发布版本只有 1 页。问题是阅读器只使用 `manifest.pages` 构建目录，没有消费 `job.outline`。
- 阅读器改为按完整 outline 构建目录；有更新的未发布任务时默认展示本轮规划，标明待生成、生成中、已保存待发布。点击目录项可查看规划摘要和章节，搜索与阅读路线同样适用于规划目录。
- 有旧版本时可以切换到已发布版本阅读正文；本轮发布前不混用旧正文及旧引用快照。此次未扩展草稿正文阅读或引用接口。
- `pnpm check` 通过；`pnpm install:codex` 安装 `0.3.6`。真实 Codex App Server 返回服务版本 `0.3.6`、`toolsError: null`；读取页面资源成功，HTML 为 6,606,507 字节。
- 尚待 Codex 页面实际验收：规划期间显示全部目录、点击规划项、搜索、路线过滤、切换已发布版本，以及发布后的正文切换。未为验收暂停、取消或重新启动现有任务，未新增测试代码或模拟宿主。

### 0.3.7 页面资源版本化

- 用户反馈重载后仍显示旧的 1 页目录。实际运行的 MCP 进程为 `0.3.6`，`wiki_status` 返回 27 个规划目录项、9 页已保存，任务为 `interrupted`；目录层级及时间字段正常。
- 已核对安装包与构建 HTML 完全一致，并确认打包脚本中包含本轮规划、规划预览和 `job.outline` 读取逻辑。页面文本由 esbuild 转义，不能仅按中文原文检索判断缺失。
- 各版本原来共用 `ui://repo-atlas/workspaces-v1.html`，存在旧页面资源被复用的可能。改为 `ui://repo-atlas/workspaces-${pluginVersion}.html`；服务、UI 和页面地址共用版本常量。缓存原因属于排查推断，尚未从运行页面直接确认。
- `pnpm check` 通过，安装 `0.3.7`。真实 Codex App Server 返回 `0.3.7`、`toolsError: null`；入口声明指向新版 URI，宿主成功读取 `ui://repo-atlas/workspaces-0.3.7.html`，HTML 为 6,606,519 字节。
- 仍需用户重新加载插件后，从左侧入口重新打开 RepoAtlas，确认左侧出现“本轮规划 / 已发布版本”及完整目录。本次未更改生成任务状态，尚未确认页面实际显示已恢复。

### 0.3.8 背景与目录入口简化

- 移除工作区和 Wiki 外层的彩色渐变，统一使用页面背景色：浅色主题为白色，暗色主题继续跟随宿主。删除目录栏“任务与设置”按钮及其专用样式，保留顶部管理入口。
- `pnpm check` 通过，`pnpm install:codex` 安装 `0.3.8`。真实 Codex App Server 成功读取版本化资源 `ui://repo-atlas/workspaces-0.3.8.html`，HTML 为 6,605,947 字节。
- 页面实际视觉仍待重新加载后确认，未调整任务或项目配置。

## DeepSeek Harness

- 尝试命令：`dsh plugin --profile desktop add 'link:<本仓库>/plugins/deepseek/dist' --offline`。
- 包链接已写入 desktop profile，但 CLI 随后的 bundle reconcile 失败。
- 阻塞：该 profile 已有的 `dsh-dws-reply` 指向不存在的目录。
- 尚未确认 RepoAtlas 被 DSH 加载；尚未实际调用 `repo_atlas_list_workspaces`。
- 未删除或修复不属于本项目的旧插件配置，当前不能认定安装或功能验收通过。
