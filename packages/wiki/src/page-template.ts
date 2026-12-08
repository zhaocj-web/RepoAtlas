import type { PagePlan } from './schema.ts';
type PageTemplateParams = { readonly type: PagePlan['type'] };
/** dsh-repowiki 各类页面的写作提纲，遵循 MIT 授权。 */
export function pageTemplate(params: PageTemplateParams): readonly string[] {
  const templates: Record<PagePlan['type'], readonly string[]> = {
    overview: ['这是什么与解决什么问题', '核心能力与工作方式', '从哪里开始'],
    quickstart: ['前提条件', '安装与启用', '跑通第一步', '下一步'],
    guide: ['核心使用场景', '操作步骤与效果', '常用选项与边界', '常见失败处理'],
    developer: ['环境准备', '本地运行与调试', '目录结构与修改入口', '常用检查命令'],
    architecture: ['整体结构与分工', '核心协作关系', '关键数据流', '失败路径与恢复'],
    module: [
      '职责与边界',
      '对外能力与接口',
      '关键流程',
      '状态与持久化',
      '错误与限制',
      '扩展点',
    ],
    api: [
      '用途与调用方式',
      '参数与返回值',
      '错误语义与失败处理',
      '权限与配置',
      '真实调用示例',
    ],
    data: ['核心数据模型', '生命周期', '一致性与并发', '迁移与兼容'],
    workflow: ['触发条件', '核心阶段与流转', '异常与重试', '恢复与取消'],
    config: ['常用配置与默认值', '校验与优先级', '持久化与迁移', '常见配置错误'],
    security: ['权限与身份边界', '数据流向与隐私保护', '风险防护与限制'],
    testing: ['测试布局', '运行命令', '覆盖范围', '未覆盖风险'],
    ops: ['构建与产物', '发布与部署', '回滚策略', '监控与故障处理'],
    troubleshooting: ['高频问题与症状', '排查顺序', '修复与恢复方式'],
    extension: ['扩展点与适用场景', '接入步骤', '约束与兼容性'],
  };
  return templates[params.type];
}
