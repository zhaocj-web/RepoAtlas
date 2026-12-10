# RepoAtlas · DeepSeek Harness

DeepSeek Harness（DSH）版 RepoAtlas 提供左侧入口、工作区列表和 Wiki 阅读页。目录规划、逐页写作与核验、Markdown、Mermaid、知识卡片和管理弹窗与 Codex 版共用。工作区、模型、存储与自动引用分别接入 DSH。

## 构建与安装

在 RepoAtlas 仓库根目录使用 Node.js 24+：

```sh
pnpm install
pnpm check
dsh plugin --profile web add "link:$PWD/plugins/deepseek/dist" --offline
dsh --profile web
```

`dist/` 是独立 Host 与 Client 包，安装时使用此目录。支持 bundle 自动启用的 profile 在下一次启动时加载包内的 `cordis.patch.yml`。桌面端使用实际的 `desktop` profile，在 DSH 的插件管理中核对启用状态。每次重新安装后退出并重新打开 DSH，然后从左侧打开 RepoAtlas。

在工作区卡片或列表中点击「打开 Wiki」，再打开「管理」选择语言、颗粒度、生成模型和高级选项。DSH 使用自己的模型目录，模型为默认时跟随宿主设置。切换到「生成任务」可以开始生成、查看日志或恢复任务。Wiki 内容默认写入 `DSH_HOME/plugin-data/repo-atlas`，可在 DSH 启动环境设置 `REPO_ATLAS_DSH_WIKI_DATA_DIR` 指定绝对路径。

源码勘察、目录规划、取证、正文写作、内容核验和知识卡片由独立模型请求完成，各阶段自动加载对应的 Skill。支持工具调用的模型可以列文件、搜索字面关键词并读取指定行段。工具只访问本轮允许读取的源码快照，任务日志记录实际 Agent、Skill 和源码工具调用。

## 工具与数据范围

工具包括 `repo_atlas_list_workspaces`、`repo_atlas_wiki_models`、`repo_atlas_wiki_status`、`repo_atlas_wiki_settings`、`repo_atlas_wiki_generate` 等。Wiki 操作每次核对当前 DSH 登记的真实根目录。

工作区列表遵循以下规则。

- 直接调用 `workspaceRegistry.list()`，按宿主注册顺序返回，不读取私有存储文件。
- 每项包含 `id`、`name`、`paths`、`platform: deepseek`、`isCurrent`。
- 当前 DSH 原生工作区实体提供单个根目录，转换为公共结构中的单元素 `paths`。
- 可选参数 `currentWorkspacePath` 必须是明确的根目录绝对路径，仅做规范化后的精确匹配。
- 不传当前根目录时 `isCurrent` 为 `null`，不使用插件进程 cwd，也不从聊天记录推断。
- 范围 `registered-local` 只代表当前 DSH 宿主服务登记的工作区，不合并其他进程、远程主机或 Agent。
- 不调用创建、删除、重命名、会话属性或目录检查接口。
- 每次重新读取，纯转换不修改宿主实体。

返回 `success`、`empty`、`unsupported` 或 `error`。服务缺失不等于空列表；
读取异常、重复 ID、非法路径等情况均返回明确的错误状态，不返回部分成功数据。
DSH 工具返回的规范化数据保留这些状态；参数非法与取消调用通过宿主执行错误处理。

## 宿主接口

实现依据本机 DSH CLI `0.2.2-rc.5` 搭载的服务契约：
`@deepseek-ai/cordis 4.0.5`、`@deepseek-ai/dsh-tools 0.2.1-rc.2`、
`@deepseek-ai/dsh-workspace 0.2.1-rc.2`。
Wiki 调用使用 DSH 的 `llm` 和 `agentDefaultModel` 服务，侧栏和页面使用宿主客户端槽位。自动引用只处理当前对话本步直接提交的消息，取用当前工作区的已核验卡片。开发依赖提供宿主类型，客户端使用宿主提供的 React。
DSH 仍在快速迭代，升级后应重新验证原生接口。

参考：[官方项目](https://github.com/deepseek-ai/deepseek-harness)、
[工作区服务](https://github.com/deepseek-ai/deepseek-harness/tree/master/packages/workspace/workspace)、
[CLI 插件管理](https://github.com/deepseek-ai/deepseek-harness/blob/master/apps/cli/reference/README.md)。
