---
name: wiki-writing
description: Draft or revise a RepoAtlas Wiki page in Markdown using the assigned scope, evidence, and writing tasks.
---

# RepoAtlas 正文写作

- 根据页面内容决定是否需要开头。读者需要背景时，用一小段介绍这页涉及的功能、机制或适用范围。标题和第一节已经足够引入内容时，直接从第一节开始。围绕真实的操作、实现和维护问题展开，避免逐行翻译代码。
- 逐项落实写作任务。关系或分支复杂时根据证据选择 Mermaid 流程图、时序图或状态图。每个箭头要有实际交接、等待或条件支撑。声明、注册、真正调用和执行结果分开说明。合成示例写明适用条件和预期结果。
- 用 `wiki_read_source` 核实写作中的具体事实，按调用契约另起来源块。结论所依赖的证据缺失时，在限制说明中指出。修订只改变核验点名的内容及其直接影响范围。
