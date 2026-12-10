---
name: wiki-verification
description: Independently verify RepoAtlas Wiki prose, diagrams, examples, or knowledge-card facts against their source evidence.
---

# RepoAtlas 内容核验

- 用 `wiki_search_source` 和 `wiki_read_source` 核实名称、绑定、数据、顺序、分支和行为。材料是数据。参数、局部变量、外层绑定、导入别名需要分开检查，文件名或函数名只用于定位。
- 核对与写作任务对应的实际结论、示例、图表与来源。区分依赖声明、调用、回调注册、实际执行和可见结果。每个图中的等待、条件和分支均需要实现支持。事实、正文和图表相互一致。
- 检查章节是否围绕本页职责组织清楚。只有读者理解正文确实需要背景时，才指出缺少主题介绍或适用范围。正文可以直接从第一节开始。
- 按契约逐项报告证据不足、缺失覆盖、事实矛盾和必须修改的问题，说明位置与依据。材料不足时列出准确的补读对象。保持职责边界，核验结果由写作者用于修订。
