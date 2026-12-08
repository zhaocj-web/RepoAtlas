# RepoAtlas · DeepSeek Harness

这是 DeepSeek Harness（DSH）原生 Cordis 插件，功能仅为读取当前宿主登记的工作区。
不适用于 DeepSeek 网页聊天，也不通过 DeepSeek 模型 API 获取本地项目。

## 构建与安装

在 RepoAtlas 仓库根目录使用 Node.js 24+：

```sh
pnpm install
pnpm check
```

产物位于 `plugins/deepseek/dist/`，目录自带独立 `package.json`，包含共享核心和校验代码。
安装时指向此目录，不能指向开发用的 `plugins/deepseek/package.json`：后者包含 workspace 依赖。

以下是手动安装示例，把路径替换为本机产物的绝对路径，并选择实际使用的 DSH profile：

```sh
dsh plugin --profile web add 'link:/absolute/path/to/RepoAtlas/plugins/deepseek/dist'
```

随后在同一 profile 的 `cordis.patch.yml` 中追加一个独立插件行，保留已有配置：

```yaml
- insert:
    - id: repo-atlas
      name: dsh-repo-atlas
```

按宿主提示重新加载配置或重启对应 profile。`web` 只是示例，桌面端应选实际运行的 profile。
构建命令不修改用户的 DSH 配置。功能验收须完成安装和启用，再在 DSH 中实际调用工具。
原生插件通过导出的 `name`、`inject` 和 `apply` 加载，不使用 Codex 的插件声明文件。

## 工具与数据范围

工具名称：`repo_atlas_list_workspaces`。DSH 原生工具采用此前缀避免与其他插件重名。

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
开发依赖仅用于接口编译，不打包另一套宿主服务。
DSH 仍在快速迭代，升级后应重新验证原生接口。

参考：[官方项目](https://github.com/deepseek-ai/deepseek-harness)、
[工作区服务](https://github.com/deepseek-ai/deepseek-harness/tree/master/packages/workspace/workspace)、
[CLI 插件管理](https://github.com/deepseek-ai/deepseek-harness/blob/master/apps/cli/reference/README.md)。
