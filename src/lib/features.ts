export const FEATURES = [
  { key: 'dashboard', label: '工作台' },
  { key: 'ad_data', label: '广告数据总表' },
  { key: 'ai_analysis', label: 'AI 广告分析' },
  { key: 'competitor_research', label: '竞品分析' },
  { key: 'pricing_analysis', label: '赛道售价分析' },
  { key: 'bulk_optimization', label: '批量优化中心' },
  { key: 'history', label: '历史记录' },
  { key: 'rules', label: '词库与规则' },
  { key: 'ai_settings', label: 'AI 模型配置' },
  { key: 'member_management', label: '成员管理' },
  { key: 'system_settings', label: '系统设置' },
] as const;

export type FeatureKey = (typeof FEATURES)[number]['key'];
export type MemberRole = 'owner' | 'admin' | 'member';
export type DataScope = 'private' | 'shared';

export type AccessContextValue = {
  workspaceId: string;
  workspaceName: string;
  role: MemberRole;
  dataScope: DataScope;
  permissions: Record<FeatureKey, boolean>;
};

export function canAccess(
  access: AccessContextValue | null,
  feature: FeatureKey,
) {
  return access?.role === 'owner' || access?.permissions[feature] === true;
}
