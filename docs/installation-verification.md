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

### 0.3.9 紧凑尺寸与左右背景

- 整体字号、控件和间距缩小一档：正文 14 → 13 px，常规按钮 13 → 12 px、高度 34 → 30 px；同步收紧卡片、导航及管理弹窗，保留最小状态文字尺寸。
- Wiki 左侧目录与管理弹窗左侧导航使用宿主的浅灰背景，右侧内容使用白色页面背景；选中目录项使用白色突出。暗色主题仍使用对应宿主色值。
- `pnpm check` 通过，`pnpm install:codex` 安装 `0.3.9`。真实 Codex App Server 成功读取 `ui://repo-atlas/workspaces-0.3.9.html`，HTML 为 6,606,055 字节。
- 实际页面字号、灰白分区、窄屏和键盘焦点仍待宿主视觉验收；未修改生成任务或项目数据。

### 0.3.10 按宿主截图调整灰白分栏

- 用户提供的已安装界面截图已显示 27 个规划目录项，确认规划目录在该页面展示；同时截图显示原布局仍是带留白和圆角边框的白色卡片。
- 移除 Wiki 外围卡片的边框、圆角和外边距。项目标题与目录共用栏宽，形成连续浅灰左栏，正文保持白色；侧栏使用独立浅灰色值，避免宿主 secondary 背景为白色时失去分区。管理左栏同步配色，保留紧凑尺寸及窄屏上下布局。
- `pnpm check` 通过；`pnpm install:codex` 安装 `0.3.10` 到本机 Codex 插件缓存。真实 Codex App Server 成功读取 `ui://repo-atlas/workspaces-0.3.10.html`，HTML 为 6,606,310 字节，包含页面根节点。
- 当前无法控制 Codex 原生界面，未声称新版页面视觉验收通过；待重新打开插件确认灰白背景、标题与目录对齐、目录收起及窄屏布局。未操作生成任务或项目配置。

### 0.3.11 再缩小一档

- 基础字号 13 → 12 px、常规按钮高度 30 → 28 px；收紧工作区、目录、阅读器、卡片和设置的间距，弹窗上限调整为 780 × 600 px。保留已有 10/11 px 状态和辅助文字尺寸。
- `pnpm check` 通过。首次安装被中断，随后重新执行 `pnpm install:codex` 安装成功；真实 Codex App Server 成功读取 `ui://repo-atlas/workspaces-0.3.11.html`，HTML 为 6,606,271 字节。实际尺寸和窄屏交互尚未进行宿主视觉验收。

### 0.3.12 取消双栏背景色

- 按用户最新要求取消浅灰侧栏：项目标题、目录与管理导航统一使用页面背景，浅色主题为白色；保留 0.3.11 的紧凑尺寸及现有布局。
- `pnpm check` 通过；通过 `pnpm install:codex` 安装 `0.3.12`。真实 Codex App Server 成功读取 `ui://repo-atlas/workspaces-0.3.12.html`，HTML 为 6,606,216 字节，包含页面根节点。
- 新版页面实际显示仍待宿主重新打开后确认。未修改生成任务或项目数据。

### 0.3.13 隐藏滚动条

- 插件文档统一隐藏滚动条，覆盖工作区、Wiki 目录、正文、代码块、来源及管理弹窗；保留原生 overflow 和滚动行为，移除管理内容的滚动条预留宽度。
- `pnpm check` 通过；`pnpm install:codex` 安装 `0.3.13`。真实 Codex App Server 成功读取 `ui://repo-atlas/workspaces-0.3.13.html`，HTML 为 6,606,247 字节。
- 未进行宿主视觉与交互验收；重新打开插件后需确认滚动条隐藏，以及滚轮、触控板、键盘和代码块横向滚动可用。未修改生成任务或项目数据。

### 0.3.14 目录标题单行显示

- 左侧目录标题禁止换行，超出可用宽度时显示省略号；悬停标题显示完整文本，原始文本保留在 DOM 中。按钮允许收缩，图标与状态标签保留宽度。
- `pnpm check` 通过；`pnpm install:codex` 安装 `0.3.14`。真实 Codex App Server 成功读取 `ui://repo-atlas/workspaces-0.3.14.html`，HTML 为 6,606,332 字节。
- 新版页面实际视觉仍待重新打开插件后确认，重点检查长标题、多级目录及悬停提示；未操作生成任务或项目数据。

### 0.3.15 移除目录整体折叠按钮

- 删除文档工具栏左侧的“收起目录 / 展开目录”按钮和对应状态，目录常驻显示；目录树内的层级展开与折叠仍可使用。
- `pnpm check` 通过；`pnpm install:codex` 安装 `0.3.15`。真实 Codex App Server 成功读取 `ui://repo-atlas/workspaces-0.3.15.html`，HTML 为 6,606,112 字节。
- 新版页面实际视觉仍待重新打开插件后确认；未操作生成任务或项目数据。

### 0.3.16 工作区卡片与列表切换

- 工作区标题旁新增“卡片 / 列表”按钮，默认卡片模式。卡片按可用宽度排列，列表逐行展示项目与全部根目录；两种模式复用同一项目组件和 Wiki 入口，切换不重新读取数据。窄窗口自动堆叠，按钮提供按下状态和键盘焦点。
- `pnpm check` 通过；`pnpm install:codex` 安装 `0.3.16`。真实 Codex App Server 成功读取 `ui://repo-atlas/workspaces-0.3.16.html`，HTML 为 6,607,601 字节。
- 尚未完成宿主界面交互验收：重新打开 RepoAtlas 后确认默认卡片，切换列表并核对多根目录、长路径、刷新及各根目录 Wiki 入口；检查窄屏布局和键盘切换。未创建模拟宿主或测试代码，未修改用户工作区和生成任务。

### 0.3.17 固定展示全部文档

- 左侧阅读路线下拉框改为固定“全部文档”文字，删除路线选择状态及过滤逻辑；目录默认展示当前版本的全部文档，保留搜索、层级折叠和版本切换。
- `pnpm check` 通过；`pnpm install:codex` 安装 `0.3.17`。真实 Codex App Server 成功读取 `ui://repo-atlas/workspaces-0.3.17.html`，HTML 为 6,607,062 字节。
- 实际页面仍待重新打开插件后确认：检查无路线下拉框、完整目录及搜索结果。未修改生成任务或项目数据。

### 0.3.18 移除本轮规划选择框

- 删除左侧“本轮规划 / 已发布版本”下拉框及其选择状态、专用样式，固定使用最新目录：存在更新的未发布规划时显示规划目录，发布后按原逻辑显示正文。搜索及完整目录保留。
- `pnpm check` 通过；`pnpm install:codex` 安装 `0.3.18`。真实 Codex App Server 成功读取 `ui://repo-atlas/workspaces-0.3.18.html`，HTML 为 6,606,525 字节。
- 实际页面仍待重新打开插件后确认选择框已移除、目录正常展示；未操作生成任务或项目数据。

### 0.3.19 搜索旁图标切换

- 删除“全部文档”文字和顶部 Wiki / 知识卡片标签，在左侧搜索框右侧提供书本、卡片图标按钮，包含名称、悬停提示和按下状态。
- 两种视图共用常驻侧栏与搜索条件，知识卡片不再单独展示搜索框；选择目录或卡片的关联页面时返回 Wiki。切换不卸载阅读区，保留文档/Markdown/来源状态。
- `pnpm check` 通过；`pnpm install:codex` 安装 `0.3.19`。真实 Codex App Server 成功读取 `ui://repo-atlas/workspaces-0.3.19.html`，HTML 为 6,606,577 字节。
- 尚待宿主界面验收：重新打开插件，检查两个图标的悬停、选中和键盘操作，往返切换、共用搜索、关联文档跳转及窄屏布局。未操作生成任务或项目数据。

### 0.3.20 未选中文档时显示空态

- 阅读器不再回退到第一篇文档；未选择有效目录项时，右侧显示“请选择左侧文档”，隐藏阅读方式工具栏。目录为空时仍显示生成引导，选择已有目录项后展示正文或规划。
- `pnpm check` 通过；`pnpm install:codex` 安装 `0.3.20`。真实 Codex App Server 成功读取 `ui://repo-atlas/workspaces-0.3.20.html`，HTML 为 6,606,768 字节。
- 实际交互仍待宿主验收：重新进入 Wiki，确认初始无目录选中、右侧为空态，点击目录后显示对应内容。未操作生成任务或项目数据。

### 0.3.21 重新生成后直接展示最新内容

- 最新生成任务的规划覆盖旧目录，已保存页面立即作为正文展示，知识卡片同步使用本轮页面；尚未完成的页面继续展示规划。阅读器沿用现有 3 秒轮询，已选页面保存后更新内容，无须等待整轮发布。未选中文档仍显示空态。
- UI 为本轮正文和卡片的来源请求携带任务 ID；`wiki_source` 从该任务快照读取，任务不匹配时明确报错，不回退到旧发布快照。自动引用仍以正式发布且通过核验的页面为准。
- `pnpm check` 通过；`pnpm install:codex` 安装 `0.3.21`。真实 Codex App Server 成功读取 `ui://repo-atlas/workspaces-0.3.21.html`，HTML 为 6,607,042 字节。
- 在 Codex 中实际调用已安装插件 `wiki_status`，确认当前任务为 `pages`，规划 27 篇、已保存 9 篇，旧发布版本 1 篇；“使用指南”正文已保存 2,156 字符。随后调用新版 `wiki_source`，携带该任务 ID 成功读取其卡片证据 `README.md:44`；传入不匹配的任务 ID 时返回明确错误，未读取旧版本。
- 尚未完成宿主页面的正文替换、卡片展示及轮询视觉验收。未为验收发起重新生成、暂停或恢复任务，未修改工作区、自动引用设置或发布策略。

### 0.3.22 阅读工具栏图标样式

- 参考用户截图，将文档和 Markdown 改为右侧浅灰分段控件，分别使用眼睛、代码图标；来源使用旁边的独立列表图标按钮。三个按钮保留悬停名称、可访问名称、按下状态和键盘焦点，左侧保留真实来源数量。
- `pnpm check` 通过；`pnpm install:codex` 安装 `0.3.22`。真实 Codex App Server 成功读取 `ui://repo-atlas/workspaces-0.3.22.html`，HTML 为 6,607,933 字节。
- 新版工具栏实际视觉、悬停与三种阅读方式切换仍待宿主验收；未操作生成任务或项目数据。

### 0.3.23 目录仅保留折叠图标

- 移除普通目录项和父目录项前的文档图标及专用样式，仅在有子项的目录保留展开、折叠箭头；标题、进度及选择行为保持原有逻辑。
- `pnpm check` 通过；`pnpm install:codex` 安装 `0.3.23`。真实 Codex App Server 成功读取 `ui://repo-atlas/workspaces-0.3.23.html`，HTML 为 6,607,851 字节。
- 实际目录视觉和折叠操作仍待宿主验收；未操作生成任务或项目数据。

### 0.3.24 加宽目录侧栏

- 左侧目录宽度由 200 → 240 px，700 px 以下窗口由 188 → 220 px；顶部项目标题共用栏宽，560 px 以下仍使用上下布局。
- `pnpm check` 通过；`pnpm install:codex` 安装 `0.3.24`。真实 Codex App Server 成功读取 `ui://repo-atlas/workspaces-0.3.24.html`，HTML 为 6,607,851 字节。
- 实际侧栏宽度和窄屏布局仍待重新打开插件后确认；未操作生成任务或项目数据。

### 0.3.25 输入框聚焦边框

- 搜索、表单输入框、下拉框和文本域聚焦时不再显示黑色外轮廓，改为灰色边框，无外扩阴影；按钮、链接、折叠项和开关保留键盘焦点提示。
- `pnpm check` 通过；`pnpm install:codex` 安装 `0.3.25`。真实 Codex App Server 成功读取 `ui://repo-atlas/workspaces-0.3.25.html`，HTML 为 6,607,970 字节。
- 实际鼠标聚焦、Tab 聚焦及明暗主题效果仍待宿主验收；未操作生成任务或项目数据。

### 0.3.26 未生成目录置灰禁用

- 尚未保存正文的目录项使用原生 disabled 并置灰，父目录仍可通过箭头展开和折叠；正文保存后随轮询自动恢复可点击。已生成但待核验的正文仍可阅读。
- 相邻页面入口同步禁用未生成页面，选择处理再次校验正文是否存在。重新规划导致原选择暂无正文时显示空态，移除未生成页面的规划预览及其专用样式。
- `pnpm check` 通过；`pnpm install:codex` 安装 `0.3.26`。真实 Codex App Server 成功读取 `ui://repo-atlas/workspaces-0.3.26.html`，HTML 为 6,606,827 字节。
- 尚待宿主界面验收：未生成项无法点击或通过键盘选中、父目录可折叠、已生成项可阅读，以及保存正文后自动启用。未为验收改变生成任务或用户项目数据。

### 0.3.27 精简正文顶部信息

- 移除正文上方的 Wiki 路径、核验状态、日期及本轮生成/自动引用提示，阅读区直接从 Markdown 正文开始；清理对应专用样式和仅用于展示日期的返回字段。
- `pnpm check` 通过；`pnpm install:codex` 安装 `0.3.27`。真实 Codex App Server 成功读取 `ui://repo-atlas/workspaces-0.3.27.html`，HTML 为 6,605,834 字节。
- 实际正文顶部视觉仍待重新打开插件后确认；未改变核验、引用及生成任务逻辑。

### 0.3.28 修复设置开关变形

- 用户确认异常是外观变形、圆点偏移。原因是通用输入框的 28 px 最小高度覆盖了开关的 20 px 高度。
- 普通表单样式排除开关，开关独立固定为 34 × 20 px，移除默认外边距并将 16 px 圆点垂直居中；保留原有 14 px 水平位移、状态绑定和保存逻辑。
- `pnpm check` 通过；`pnpm install:codex` 安装 `0.3.28`。真实 Codex App Server 成功读取 `ui://repo-atlas/workspaces-0.3.28.html`，HTML 为 6,605,926 字节。
- 尚待宿主视觉验收：重新打开管理弹窗检查四个开关的轨道及圆点对齐。未为验收切换自动更新、导出、引用等设置，也未改变生成任务。

### 0.3.29 重新生成前清空本地 Wiki

- 用户将一次性清空请求明确为“重新生成时就清空本地的”。全量生成抢占项目租约成功后，删除当前根目录对应的插件历史目录，再在事务中替换任务并清空旧 manifest、失败提交标记及自动更新提示；旧正文、目录、卡片和快照不再显示或用于自动引用。配置保留，任务失败后不恢复旧 Wiki。
- 继续生成和增量更新保留原有逻辑；其他项目、源码、项目中的导出文件不参与清空。管理页说明重新生成的清空行为，有旧任务但未发布时也显示“重新生成 Wiki”。README 同步维护。
- `pnpm check` 通过；`pnpm install:codex` 安装 `0.3.29`。真实 Codex App Server 成功读取 `ui://repo-atlas/workspaces-0.3.29.html`，HTML 为 6,606,174 字节。
- 尚未在宿主触发清空和重新生成，未中断已有任务或删除现有项目数据。实际验收应在用户下次点击重新生成时确认旧目录立即清空、历史删除、配置保留，以及新内容逐页出现；静态检查与资源读取不代表该删除流程已完成运行验收。

### 0.3.30 Wiki 与知识卡片分段切换样式

- 按用户截图，将搜索框右侧的 Wiki / 知识卡片图标按钮放入浅灰圆角底座，选中项使用白底、深色图标和轻微阴影；保留悬停提示、按下状态及原有切换行为。
- `pnpm check` 通过；`pnpm install:codex` 安装 `0.3.30`。真实 Codex App Server 成功读取 `ui://repo-atlas/workspaces-0.3.30.html`，HTML 为 6,606,374 字节。
- 实际选中态、明暗主题和切换效果仍待宿主验收；未操作生成任务或项目数据。

### 0.3.31 缩小 Wiki 与知识卡片图标

- 搜索框右侧两个切换图标由 16 px 缩小为 14 px，按钮点击区域和切换行为保持原样。
- `pnpm check` 通过；`pnpm install:codex` 安装 `0.3.31`。真实 Codex App Server 成功读取 `ui://repo-atlas/workspaces-0.3.31.html`，HTML 为 6,606,390 字节。
- 实际图标视觉仍待重新打开插件后确认；未操作生成任务或项目数据。

### 0.3.32 Wiki 与知识卡片独立分段控件

- 两个切换按钮移除通用 icon-button 类，使用独立的尺寸、背景和悬停样式；保留 14 px 图标，共享浅灰圆角底座，选中项使用白底深色图标和轻微阴影，并提供深色主题对应配色。
- `pnpm check` 通过；`pnpm install:codex` 安装 `0.3.32`。真实 Codex App Server 成功读取 `ui://repo-atlas/workspaces-0.3.32.html`，HTML 为 6,606,567 字节。
- 实际分段切换视觉仍待重新打开插件后确认；未操作生成任务或项目数据。

### 0.3.33 缩小分段切换控件

- Wiki 与知识卡片按钮由 30 × 28 px 缩小到 24 × 24 px，图标由 14 px 缩小为 12 px；整体底座由 66 × 32 px 缩小到 54 × 28 px，同步缩小圆角。显式覆盖通用按钮最小高度，保留原有分段配色和切换逻辑。
- `pnpm check` 通过；`pnpm install:codex` 安装 `0.3.33`。真实 Codex App Server 成功读取 `ui://repo-atlas/workspaces-0.3.33.html`，HTML 为 6,606,583 字节。
- 实际尺寸与点击效果仍待重新打开插件后确认；未操作生成任务或项目数据。

### 0.3.34 对齐目录折叠箭头

- 目录行使用固定宽度放置折叠箭头，同层父子结构中的分组标题和普通文档标题按同一列对齐。展开和折叠共用一个垂直居中的箭头，通过旋转区分状态。
- `pnpm check` 通过。通过 `pnpm install:codex` 安装 `0.3.34`，真实 Codex App Server 成功读取 `ui://repo-atlas/workspaces-0.3.34.html`，HTML 为 6,606,953 字节。
- 宿主界面中的对齐效果和折叠交互尚待视觉验收。

### 0.3.35 统一阅读工具栏的图标尺寸

- 文档、Markdown 和来源图标统一为 12 px，与左侧 Wiki 和知识卡片的切换图标同尺寸。
- `pnpm check` 通过。通过 `pnpm install:codex` 安装 `0.3.35`，真实 Codex App Server 成功读取 `ui://repo-atlas/workspaces-0.3.35.html`，HTML 为 6,606,977 字节。
- 宿主工具栏的实际显示效果尚待视觉验收。

### 0.3.36 首页卡片和列表图标切换

- 首页使用 12 px 四宫格和列表图标切换展示方式，与 Wiki 目录共用浅灰圆角分段样式。按钮提供悬停名称与可访问名称，首页默认显示卡片。
- `pnpm check` 通过。通过 `pnpm install:codex` 安装 `0.3.36`，真实 Codex App Server 成功读取 `ui://repo-atlas/workspaces-0.3.36.html`，HTML 为 6,606,771 字节。
- 宿主首页的实际显示与点击切换尚待确认。

### 0.3.37 缩小右侧阅读工具栏按钮

- 文档和 Markdown 改用与左侧一致的分段控件，右侧三个按钮均为 24 × 24 px，内部图标为 12 px。来源继续使用独立按钮。
- `pnpm check` 通过。通过 `pnpm install:codex` 安装 `0.3.37`，真实 Codex App Server 成功读取 `ui://repo-atlas/workspaces-0.3.37.html`，HTML 为 6,606,410 字节。
- 宿主界面实际渲染尺寸尚待确认。

### 0.3.38 移除阅读工具栏的来源按钮

- 阅读工具栏只提供文档和 Markdown 两种格式。可点击正文行号引用和知识卡片证据查看源码快照。
- `pnpm check` 通过。通过 `pnpm install:codex` 安装 `0.3.38`，真实 Codex App Server 成功读取 `ui://repo-atlas/workspaces-0.3.38.html`，HTML 为 6,604,692 字节。
- 宿主界面的工具栏显示和正文引用点击尚待确认。

### 0.3.39 更换 Codex 侧栏 RepoAtlas 图标

- RepoAtlas 在 MCP 服务信息中声明浅色与深色两种罗盘图标，供 Codex 全局侧栏入口使用。
- `pnpm check` 通过。通过 `pnpm install:codex` 安装 `0.3.39`。实际调用 Codex App Server 的 `mcpServerStatus/list`，确认已安装服务返回两个可解析的 SVG 图标，`open_workspaces` 仍注册为全局入口。
- 侧栏实际渲染及主题切换尚待确认。

### 0.3.40 移除 Wiki 页数与正文篇幅上限

- 目录按项目内容规划页数，正文按主题展开。设置界面、生成提示词与校验移除页数、正文字符数和字节数的上限。页面 ID 重复仍会报错，正文引用继续核对源码快照。
- `pnpm check` 通过。通过 `pnpm install:codex` 安装 `0.3.40`。实际调用 Codex App Server 的 `mcpServerStatus/list`，确认加载新版服务，`wiki_settings` 的参数定义已移除两项限制。
- 尚未在宿主执行生成并验证超出旧上限的产物。

### 0.3.41 优化 Markdown 预览

- 调整正文标题、段落、代码块及源码引用的样式。宽表格在表格区域内横向滚动，Mermaid 图使用独立容器，Markdown 源文视图支持长行换行。
- `pnpm check` 通过。通过 `pnpm install:codex` 安装 `0.3.41`。Codex App Server 成功读取 `ui://repo-atlas/workspaces-0.3.41.html`，HTML 为 6,605,656 字节。
- 宿主界面的明暗主题、窄窗滚动和图表渲染尚待视觉验收。

## DeepSeek Harness

- 尝试命令：`dsh plugin --profile desktop add 'link:<本仓库>/plugins/deepseek/dist' --offline`。
- 包链接已写入 desktop profile，但 CLI 随后的 bundle reconcile 失败。
- 阻塞：该 profile 已有的 `dsh-dws-reply` 指向不存在的目录。
- 尚未确认 RepoAtlas 被 DSH 加载；尚未实际调用 `repo_atlas_list_workspaces`。
- 未删除或修复不属于本项目的旧插件配置，当前不能认定安装或功能验收通过。
