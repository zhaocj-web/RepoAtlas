# RepoAtlas

当前实现 Codex 与 DeepSeek Harness（DSH）的本机工作区读取。各端独立打包。
Codex 和 DSH 均提供左侧 RepoAtlas 入口、只读工作区列表及已保存 Wiki 的阅读、管理和工具查阅。两端共用 React 界面，各自接入宿主工作区和插件存储。

DeepSeek 原生插件的安装、接口范围和兼容说明见 [DeepSeek 插件说明](./plugins/deepseek/README.md)。
下文的 MCP 与数据库说明仅适用于 Codex。

## 开发与验证

需要 Node.js >= 24 和 pnpm 10；可以先运行 `nvm use`。

```sh
pnpm install
pnpm check
```

`pnpm check` 仅执行类型检查、格式与静态检查及构建。
仓库不保留测试代码；功能验证必须先安装插件，再在对应 Agent 中实际调用工具。
具体操作及结果见 [安装验证记录](./docs/installation-verification.md)。

## 全局环境变量

项目根目录的 `.env` 用于本地配置，`.env.example` 提供可提交的配置模板。
首次获取代码后可运行 `cp .env.example .env`；已有 `.env` 时直接编辑，避免覆盖本机配置。

| 变量                        | 用途                                       | 留空时的行为                             |
| --------------------------- | ------------------------------------------ | ---------------------------------------- |
| `CODEX_HOME`                | Codex 数据目录，必须为绝对路径             | 使用当前用户主目录下的 `.codex`          |
| `REPO_ATLAS_CODEX_STATE_DB` | Codex 项目数据库的绝对路径，优先于数据目录 | 使用 Codex 数据目录下的 `state_5.sqlite` |

`pnpm build` 使用 Node.js 内置能力加载根目录 `.env`，
已有系统环境变量优先；文件不存在时仍可使用默认配置。路径不支持 `~` 或变量插值，
包含空格时使用引号。构建不会把这些值写入插件产物。

`.env` 及其他本机 `.env.*` 文件已加入 Git 忽略规则，只有 `.env.example` 作为模板保留。
已安装插件使用各自宿主进程传入的环境变量。
DSH 直接读取宿主登记工作区。默认从以下目录读取 Wiki `DSH_HOME/plugin-data/repo-atlas`，可由 DSH 启动环境中的 `REPO_ATLAS_DSH_WIKI_DATA_DIR` 指定独立绝对路径。

## 使用插件

1. 使用 Node.js 24+ 执行 `pnpm install:codex`，构建并通过 Codex CLI 安装插件。
2. 安装命令生成 `plugins/codex/dist/plugin/`，在该本机安装副本中将当前 Node 所在目录放到插件进程 `PATH` 前端。启动命令仍为 `node`，不影响宿主或其他插件的环境。
3. 重新加载 Codex 插件，在左侧导航中打开 **RepoAtlas**，查看工作区及全部根目录，点击“刷新列表”重新读取。
4. 也可以在聊天中调用 `list_workspaces`。`open_workspaces` 是供宿主导航使用的 UI 入口，两个工具都没有写入能力。

左侧入口使用 MCP Extensions 的 `global` 声明，需要宿主支持该扩展。
界面和 React 随插件打包，不启动额外 Web 服务；页面通过 MCP Apps 桥接读取数据，支持宿主浅色和深色主题。
全局入口没有可信的当前工作区上下文，因此默认 `isCurrent: null`，不会将插件目录误认为当前工作区。

本仓库的 `.agents/plugins/marketplace.json` 指向上述安装副本。
该副本被 Git 忽略，包含本机运行时路径，不用于跨机器分发；换机器或移除 Node 安装后需重新执行安装命令。
通用分发仍使用下列源码声明和构建产物，由目标机器配置 Node.js 24+。

不同版本的插件安装入口可能不同；可参照 [Codex 本地插件说明](https://developers.openai.com/plugins/build/plugins)。
如果使用 MCP 配置接入，将 stdio 命令设为 Node.js 24+ 的实际路径，参数为构建产物的绝对路径。
不要让宿主调用到 PATH 中较旧的 Node.js。

构建产物包含共享核心与 MCP 依赖。复制插件进行本地分发时只需保留
`plugin.json`、`mcp.json`、`.codex-plugin/`、`.mcp.json`、`THIRD_PARTY_NOTICES.md` 和 `dist/`；
运行时不需要本仓库、pnpm 或 node_modules。兼容声明用于旧版 Codex，不代表支持 Claude。

## 数据与范围

- 默认只读 `$CODEX_HOME/state_5.sqlite`；未设置 CODEX_HOME 时使用 `~/.codex`。
- 可以通过启动环境变量 `REPO_ATLAS_CODEX_STATE_DB` 显式指定数据库的绝对路径。
- 仅读取 `projects` 和 `project_roots` 的项目标识、名称、根目录与排序字段。
- 一个项目返回一条工作区记录，`paths` 保留全部关联根目录和原有顺序。
- 每次调用重新查询，不缓存。工作区列表不扫描项目文件，也不从聊天记录推导项目列表。
- `scope: registered-local` 仅表示该本机数据库登记的项目，不表示全账号或跨主机完整列表。
- 不检查根目录是否仍存在，已登记但暂时不可访问的根目录也保留。

当前直接适配本机验证过的 Codex 项目表结构。这是宿主内部存储，并非稳定 API；
数据库文件名、表结构或存储位置变更后需要更新适配器。表结构不兼容时明确返回不支持，
不回退到可能已经过期的 `.codex-global-state.json`。
官方有实验性的 [project/list 接口](https://github.com/openai/codex/blob/main/codex-rs/app-server-protocol/src/protocol/common.rs)，
后续可在连接方式及兼容范围验证后替换存储适配层。

工具可选参数 `currentWorkspacePath` 必须是调用方明确知道的根目录绝对路径。
只做规范化后的精确根目录匹配，不推断子目录、符号链接、worktree 或当前选中的聊天。
未传入时，所有记录的 `isCurrent` 为 `null`；不会把 MCP 服务的运行目录当成工作区。
同一路径属于多个项目时可能匹配多项，此标识不代表唯一的宿主项目选择。

```json
{
  "status": "success",
  "scope": "registered-local",
  "source": "codex-state-db",
  "workspaces": [
    {
      "id": "example-project-id",
      "name": "Example",
      "paths": ["/example/project", "/example/shared"],
      "platform": "codex",
      "isCurrent": null
    }
  ]
}
```

| status      | 含义                           |
| ----------- | ------------------------------ |
| success     | 成功读取，列表非空             |
| empty       | 成功读取，数据库没有登记项目   |
| unsupported | 未找到数据源或表结构不兼容     |
| error       | 权限、占用、损坏或记录格式异常 |

`unsupported` 和 `error` 同时包含 `code`、固定诊断 `message`，MCP 设置 `isError: true`。
不输出原始数据库异常，以免泄露不相关的本机信息。

## 代码结构

- `packages/core`：工作区模型和纯数据转换。
- `packages/ui`：共享 React 展示组件，通过 props 接收数据与刷新回调，不直接调用宿主。
- `plugins/codex/src/workspaces`：Codex 数据校验与只读 I/O。
- `plugins/codex/src/server`：MCP 工具注册。
- `plugins/codex/src/ui`：Codex MCP Apps 浏览器适配层与主题样式；构建为插件内的 HTML 资源。
- `plugins/codex/src/index.ts`：唯一运行入口，读取环境配置并启动 MCP 服务。
- `packages/wiki-runtime/src`：两端共用的 Wiki 存储、快照读取、导出和引用。
- `plugins/deepseek/src`：DSH 原生工具、侧栏界面和宿主引用适配。
- `scripts/build.ts`：分别生成 Codex 与 DeepSeek 的独立插件产物。

开发规则见 [AGENTS.md](./AGENTS.md)。

### SVG 图标

共享界面图标放在 `packages/ui/src/assets/`，通过 `*.svg?react` 导入为 React
组件。构建先将资源复制到共享包的 `dist/assets/`，再通过 SVGR 编译到两端的界面包，
保留 `currentColor`、原始路径、描边与尺寸；无需运行时请求图片文件。
Codex 侧栏的浅色、深色图标放在 `plugins/codex/src/assets/`，由 esbuild 的
`dataurl` loader 打包到 MCP 服务。Mermaid 图表仍按文档内容动态生成。

## 阅读项目 Wiki

在工作区列表选择根目录并点击 **打开 Wiki**。可以搜索和阅读已保存的文档、查看 Markdown 和知识卡片，并从行号链接打开对应的源码快照。管理弹窗说明 AI 查阅方式，并提供手动导出和历史保留设置。导出使用已发布版本，先检查项目中的同名文件是否有人工修改。

在 **Wiki 管理 → 生成设置** 可按工作区保存语言、目录粒度、模型和自动化偏好。模型列表由当前宿主提供，也可选择跟随宿主默认。**高级设置** 保留协作、并发、各阶段模型、排除规则、执行限制和历史保留。**生成任务** 保留入口，生成和自动化流程当前停用。

本地版本清理先预览，再按所选范围执行。默认至少保留 20 份历史记录和 3 个版本，且只清理超过 30 天的数据。

AI 通过只读工具自行选择要查阅的 Wiki，不再按用户问题匹配关键词或自动附加资料：

1. 调用 `list_workspaces` 确认已登记的项目根目录。
2. 调用 `wiki_list({ root })` 查看目录、页面 ID、可读状态和核验标记。
3. 自行选择页面，调用 `wiki_read({ root, pageId, source, recordId })` 读取完整正文和知识卡片。
4. 需要追溯来源时，将返回的 `sourceRequest` 与 `path`、`startLine`、`endLine` 一起传给 `wiki_source`，读取同一记录的源码快照。

`source` 可选 `published`（已发布）或 `saved`（已保存文档）；省略时目录和正文工具与阅读界面一样，选择已发布版本或更新的已保存文档。`wiki_list` 的 `availableRecords` 列出可选记录。建议把目录返回的 `source`、`recordId` 带到后续读取，记录变化时会明确报错。目录项的 `readable: false` 表示尚无正文。

工具不按关键词挑选卡片，不限制为 4 张或 6000 字符。页面返回保存时的核验状态、问题和局限；这不代表当前源码仍相同。源码快照单次最多读取 251 行，可分段查阅。未保存 Wiki 时目录返回 `empty`，未登记根目录、无效页面或失效记录返回错误。

Codex 不再安装 `UserPromptSubmit` Hook，DSH 不再监听用户消息注入 Wiki。升级后重新加载 Codex 插件，并完整退出和重新打开 DSH。设置页保留自动引用偏好，AI 主动查阅使用 Wiki 读取工具。

新增环境变量：

| 变量                          | 默认值与用途                                                                           |
| ----------------------------- | -------------------------------------------------------------------------------------- |
| `REPO_ATLAS_WIKI_DATA_DIR`    | `$CODEX_HOME/repo-atlas`；存储阅读设置、历史记录、源码快照和 Wiki 版本，必须为绝对路径 |
| `REPO_ATLAS_CODEX_EXECUTABLE` | 安装和读取 Codex 模型目录使用；留空从 PATH 查找，可指定绝对路径                        |

`pnpm install:codex` 在启动时加载根目录 `.env`（系统环境优先），把必要的运行路径写入本机安装副本 `dist/runtime-config.json`；不复制 `.env` 或凭证。运行时环境变量优先于安装副本配置。插件运行期间不搜索开发仓库 `.env`。

共享纯逻辑位于 `packages/wiki`，共享界面位于 `packages/ui/src/wiki`，Codex 工具注册位于 `plugins/codex/src/wiki`。

界面参考 dsh-repowiki 的阅读布局：顶部「Wiki / 知识卡片 / 管理」，Wiki 内提供可收起目录、搜索以及「文档 / Markdown」切换；正文中的行号引用可打开源码快照。管理页提供查阅说明和历史设置。Codex 适配层与 DSH 保持独立。
