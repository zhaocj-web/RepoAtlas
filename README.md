# RepoAtlas

当前实现 Codex 与 DeepSeek Harness（DSH）的本机工作区读取。各端独立打包。
Codex 和 DSH 均提供左侧 RepoAtlas 入口、只读工作区列表及项目 Wiki 配置、生成、阅读和自动引用。两端共用 Wiki 流程和 React 界面，各自接入宿主的模型、工作区和插件存储。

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
DSH 直接使用宿主工作区和模型服务。默认将 Wiki 写入 `DSH_HOME/plugin-data/repo-atlas`，可由 DSH 启动环境中的 `REPO_ATLAS_DSH_WIKI_DATA_DIR` 指定独立绝对路径。两端均使用各自宿主的登录信息。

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
`plugin.json`、`mcp.json`、`.codex-plugin/`、`.mcp.json`、`hooks/`、`THIRD_PARTY_NOTICES.md` 和 `dist/`；
运行时不需要本仓库、pnpm 或 node_modules。兼容声明用于旧版 Codex，不代表支持 Claude。

## 数据与范围

- 默认只读 `$CODEX_HOME/state_5.sqlite`；未设置 CODEX_HOME 时使用 `~/.codex`。
- 可以通过启动环境变量 `REPO_ATLAS_CODEX_STATE_DB` 显式指定数据库的绝对路径。
- 仅读取 `projects` 和 `project_roots` 的项目标识、名称、根目录与排序字段。
- 一个项目返回一条工作区记录，`paths` 保留全部关联根目录和原有顺序。
- 每次调用重新查询，不缓存。工作区列表不扫描项目文件，也不从聊天记录推导项目列表；Wiki 生成另行读取用户选中的根目录。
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
- `packages/wiki-runtime/src`：两端共用的 Wiki 生成任务、源码快照、存储及操作。
- `plugins/deepseek/src`：DSH 原生工具、侧栏界面和宿主模型适配。
- `scripts/build.ts`：分别生成 Codex 与 DeepSeek 的独立插件产物。

开发规则见 [AGENTS.md](./AGENTS.md)。

## Codex Wiki

在 RepoAtlas 工作区列表中点击一个根目录的 **打开 Wiki**。配置保存后，点击 **生成 Wiki** 或 **增量更新**。同一项目的多个根目录分别配置、生成；不改动工作区登记信息。

Wiki 内容规范、读者路线、生成阶段和配置语义参考 [dsh-repowiki v0.7.21](https://github.com/Yocaihua8/dsh-repowiki/tree/2ad2864f97e771e99af1be9ee5bcc883a680ccf9)，保留 [MIT 声明](./THIRD_PARTY_NOTICES.md)。Codex 宿主适配独立实现，没有引入 DSH 插件架构。

- 基础配置：简体中文 / English、标准 / 深度目录（新配置默认深度）、项目模型和思考强度。已有配置保留原选择。
- 自动化：Git 提交自动更新（默认关闭）、导出到 `.repo-atlas/wiki/zh` 或 `en`（默认关闭）、已核验知识卡片自动引用（新项目默认开启，仍需宿主信任 Hook）。
- 高级配置：单路 / 协作、并发 1–3 页、规划 / 写作 / 核验角色模型、排除规则，以及规划 / 单页 / 全局超时和停滞阈值。目录页数和单篇正文篇幅由项目内容决定。
- 流程：源码快照 → 完整目录与三条读者路线 → 逐页写作 → 独立事实 / 表达核验 → 按核验结果修订 → 卡片证据核验 → 保存版本 → 可选导出。深度页经首次修订后若只剩图表内部的问题，会再修订一次图表并核验，保留正文和引用。
- 模型依据源码决定目录层级、篇数和各篇的章节数量。首次操作归入快速上手，主要功能、架构、接口、配置、构建和排障按项目实际内容单独成篇。
- 深度模式先生成目录，再补读源码入口并按目录树分组复查。复查可增补专题、调整已有页面范围或合并重复问题，同时校验父子关系、职责委托和三条阅读路线。分组进度随检查点保存。拆分按独立读者问题决定，同一操作的步骤和契约字段保留为章节。
- 写作和核验同时参考父页、子页及关联页的职责。取证发现有源码依据的错误前提、职责重叠或独立遗漏时，先保存规划问题；本批并发页面结束后统一校准目录，只重写本页或邻页职责变化的正文和卡片。每个任务最多自动校准两轮，未解决的问题明确保留并停止发布。恢复继续使用冻结材料，不能把未读到实现当作功能不存在。
- 深度生成优先为缺页保存初稿，再用写作时同一批冻结行段核验，补齐整套正文后仍会继续事实核验、修订和知识卡片。
- 深度模式为技术页规划开发问题。写作前从冻结快照选取相应行段，也能按调用关系补读本页关联文件之外的实现。每节安排要解释的行为及适合的示例、表格或图。规划、写作和核验共用具体页面的职责与问题，逐项检查正文是否作答、引用是否可打开。核验可以按路径和行号补读，也可以在快照内用已有符号定位后续实现。缺少依据的细节会列为材料限制或待核验事项。
- 新生成的 Markdown 把「小节来源」「图表来源」和「示例来源」放在独立引用块中，每条路径和行号单独一行。
- 深度技术页在取证后先制定逐章详细写作任务：逐项明确需要解释的机制、条件、结果、示例和边界，并绑定实际读过的源码行段；材料不足先在冻结快照中补读，不能把缺证要求交给写作者。写作任务随检查点保存，正文和独立核验共用逐项要求。职责委托保留单页理解所需的最小调用上下文，不用跳转替代解释。
- 页面类型模板提供候选问题和章节，不直接成为强制验收清单；深度页按实际 readerQuestion、scope、sections 和 evidenceQuestions 验收，并检查职责委托。旧核验规则下的正文重新核验，不沿用旧的补图或超范围修订意见。
- Mermaid 图按本页实际关系、流程和状态选择使用，不因页面类型强制补图。阅读器按宿主主题绘制，宽图可使用「放大图表」查看。
- Codex 的原生 Markdown 预览用于已打开的文件。目前插件侧栏通过 RepoAtlas 渲染 Wiki 正文、表格及 Mermaid 图。Markdown 标签显示原文，行号引用打开冻结源码快照。
- 管理页的任务日志显示最近的阶段变化、逐页处理结果与失败原因。日志随任务检查点保存，恢复任务时可继续查看。
- 单页写作或核验遇到模型超时或进程异常退出，会排到本轮队列末尾重试一次，并复用该页已保存的正文和核验结果。
- 支持暂停、取消、恢复和未完成页面重试。初稿通过结构和引用检查后即保存，正文核验结果也会在生成知识卡片前保存。恢复沿用原模型、生成配置和源码快照，采用当前已保存的超时设置。深度模式先补齐缺页，再核验初稿和修订已有核验结果的页面。标准模式先核验初稿。新的生成任务采用完整的新配置。重新生成会先清空当前根目录的本地 Wiki 正文、目录、卡片、源码快照和生成历史，保留配置，不删除项目中的导出文件；失败后不恢复旧内容。增量更新失败仍保留上次发布版本，并明确显示当前任务错误。
- 增量更新按页面规划与来源哈希复用未变化页面。自动更新仅在 MCP 服务运行期间每分钟检查一次，切换分支时等待手动更新；失败提交不会循环重试。
- 本地版本清理先预览后确认，默认至少保留 20 个历史任务及 3 个版本，仅清理超过 30 天的数据；保留数和天数可在高级配置调整，不删除源码或导出文件。

模型目录来自已安装 Codex 的 `model/list`，当前适配 Codex / OpenAI 内置模型和现有登录；没有导入 DSH 提供商或 API Key。生成通过临时 Codex `exec --ephemeral --sandbox read-only` 会话进行，禁用其他插件、Hooks 和 Shell 工具，不创建持久聊天。读取快照会发送给所选模型，消耗当前账号额度。

自动引用使用插件自带 `UserPromptSubmit` Hook。安装后到 **Codex 设置 → Hooks** 审阅 RepoAtlas（CLI 可用 `/hooks`）。未信任时宿主不会执行；页面会显示是否收到过 Hook。引用只使用当前根目录匹配、已核验且来源未变化的卡片，最多 4 张、6000 字符，不读取聊天记录，不调用模型。更换插件脚本后需重新审阅。

新增环境变量：

| 变量                          | 默认值与用途                                                                         |
| ----------------------------- | ------------------------------------------------------------------------------------ |
| `REPO_ATLAS_WIKI_DATA_DIR`    | `$CODEX_HOME/repo-atlas`；存储配置、任务检查点、源码快照和 Wiki 版本，必须为绝对路径 |
| `REPO_ATLAS_CODEX_EXECUTABLE` | 安装时从 PATH 查找 Codex 并固定到本机安装副本；可显式指定绝对路径                    |

`pnpm install:codex` 在启动时加载根目录 `.env`（系统环境优先），把必要的运行路径写入本机安装副本 `dist/runtime-config.json`；不复制 `.env` 或凭证。运行时环境变量优先于安装副本配置。插件运行期间不搜索开发仓库 `.env`。

共享纯逻辑位于 `packages/wiki`，共享界面位于 `packages/ui/src/wiki`，Codex I/O、模型调用、任务和 Hook 位于 `plugins/codex/src/wiki`。

界面参考 dsh-repowiki 的阅读布局：顶部「Wiki / 知识卡片 / 管理」，Wiki 内提供可收起目录、搜索、阅读路线以及「文档 / Markdown」切换；正文中的行号引用可打开源码快照。管理页集中展示任务状态和横向生成设置。Codex 适配层与 DSH 保持独立。
