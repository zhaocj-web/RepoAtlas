# RepoAtlas · DeepSeek Harness

DeepSeek Harness（DSH）版 RepoAtlas 提供左侧入口、工作区列表和已保存 Wiki 的阅读、导出与工具查阅。

## 构建与安装

在 RepoAtlas 仓库根目录使用 Node.js 24+：

```sh
pnpm install
pnpm check
dsh plugin --profile web add "link:$PWD/plugins/deepseek/dist" --offline
dsh --profile web
```

`dist/` 是独立 Host 与 Client 包，安装时使用此目录。支持 bundle 自动启用的 profile 在下一次启动时加载包内的 `cordis.patch.yml`。桌面端使用实际的 `desktop` profile，在 DSH 的插件管理中核对启用状态。每次重新安装后退出并重新打开 DSH，然后从左侧打开 RepoAtlas。

点击「打开 Wiki」查看已保存的目录、正文和知识卡片。默认读取 `DSH_HOME/plugin-data/repo-atlas`，可由 DSH 启动环境中的 `REPO_ATLAS_DSH_WIKI_DATA_DIR` 指定绝对路径。

## 工具与数据范围

工具包括 `repo_atlas_list_workspaces`、`repo_atlas_wiki_list`、`repo_atlas_wiki_read`、`repo_atlas_wiki_status`、`repo_atlas_wiki_source`、`repo_atlas_wiki_settings`、`repo_atlas_wiki_export` 和 `repo_atlas_wiki_cleanup`。Wiki 操作每次核对当前 DSH 登记的真实根目录。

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
侧栏和页面使用宿主客户端槽位。AI 先调用 `repo_atlas_wiki_list` 查看目录，再自行选择页面调用 `repo_atlas_wiki_read`，必要时调用 `repo_atlas_wiki_source` 读取源码快照。后续读取沿用目录返回的 `source` 和 `recordId`，避免混用记录。工具返回完整页面、知识卡片和保存时的核验状态，不会匹配用户消息关键词或自动注入资料，也不会把历史核验结果当作当前源码已确认。开发依赖提供宿主类型，客户端使用宿主提供的 React。
DSH 仍在快速迭代，升级后应重新验证原生接口。

参考：[官方项目](https://github.com/deepseek-ai/deepseek-harness)、
[工作区服务](https://github.com/deepseek-ai/deepseek-harness/tree/master/packages/workspace/workspace)、
[CLI 插件管理](https://github.com/deepseek-ai/deepseek-harness/blob/master/apps/cli/reference/README.md)。
