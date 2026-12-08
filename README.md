# RepoAtlas

当前实现 Codex 与 DeepSeek Harness（DSH）的本机工作区读取。各端独立打包，不包含 Web 界面。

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
已安装插件不会搜索或加载本仓库的 `.env`：Codex 使用宿主进程传入的环境变量，
DSH 直接使用宿主工作区服务，目前没有需要配置的环境变量。

## 使用插件

1. 运行 `pnpm build`，生成 `plugins/codex/dist/index.js`。
2. 本仓库的 `.agents/plugins/marketplace.json` 提供本地插件目录。
3. 在支持仓库插件目录的 Codex 客户端中启用 `repo-atlas-codex`。
4. 在新会话中调用 `list_workspaces`。这是唯一的工具，没有写入能力。

不同版本的插件安装入口可能不同；可参照 [Codex 本地插件说明](https://developers.openai.com/plugins/build/plugins)。
如果使用 MCP 配置接入，将 stdio 命令设为 Node.js 24+ 的实际路径，参数为构建产物的绝对路径。
不要让宿主调用到 PATH 中较旧的 Node.js。

构建产物包含共享核心与 MCP 依赖。复制插件进行本地分发时只需保留
`plugin.json`、`mcp.json`、`.codex-plugin/`、`.mcp.json` 和 `dist/`；
运行时不需要本仓库、pnpm 或 node_modules。兼容声明用于旧版 Codex，不代表支持 Claude。

## 数据与范围

- 默认只读 `$CODEX_HOME/state_5.sqlite`；未设置 CODEX_HOME 时使用 `~/.codex`。
- 可以通过启动环境变量 `REPO_ATLAS_CODEX_STATE_DB` 显式指定数据库的绝对路径。
- 仅读取 `projects` 和 `project_roots` 的项目标识、名称、根目录与排序字段。
- 一个项目返回一条工作区记录，`paths` 保留全部关联根目录和原有顺序。
- 每次调用重新查询，不缓存。不扫描项目文件，也不从聊天记录推导项目列表。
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
- `plugins/codex/src/workspaces`：Codex 数据校验与只读 I/O。
- `plugins/codex/src/server`：MCP 工具注册。
- `plugins/codex/src/index.ts`：唯一运行入口，读取环境配置并启动 MCP 服务。
- `plugins/deepseek/src`：DSH 原生工具与宿主工作区服务适配。
- `scripts/build.ts`：分别生成 Codex 与 DeepSeek 的独立插件产物。

开发规则见 [AGENTS.md](./AGENTS.md)。
