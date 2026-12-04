import { supabase } from './supabase';

type Row = {
  keyword_text?: string | null;
  campaign_name?: string | null;
  ad_group_name?: string | null;
  impressions: number;
  clicks: number;
  spend: number;
  sales: number;
  orders: number;
};

export async function generateRuleSuggestions({
  workspaceId,
  ownerId,
  dataScope,
}: {
  workspaceId: string;
  ownerId: string;
  dataScope: 'private' | 'shared';
}) {
  const [rowResult, ruleResult] = await Promise.all([
    supabase.from('ad_data_rows')
      .select('keyword_text, campaign_name, ad_group_name, impressions, clicks, spend, sales, orders')
      .eq('workspace_id', workspaceId).limit(5000),
    supabase.from('optimization_rules').select('rule_type, threshold')
      .eq('workspace_id', workspaceId).eq('enabled', true)
      .order('updated_at', { ascending: false }),
  ]);
  if (rowResult.error) throw rowResult.error;

  const thresholds: Record<string, number> = {
    target_acos: 0.35,
    zero_order_spend: 5,
    minimum_clicks: 10,
    low_ctr: 0.003,
    target_roas: 4,
  };
  const seenTypes = new Set<string>();
  for (const rule of ruleResult.data ?? []) {
    if (!seenTypes.has(rule.rule_type)) {
      seenTypes.add(rule.rule_type);
      thresholds[rule.rule_type] = Number(rule.threshold);
    }
  }

  const groups = new Map<string, Row & { entityType: string; key: string; sourceRows: number }>();
  for (const row of (rowResult.data ?? []) as Row[]) {
    const keyword = row.keyword_text?.trim();
    const adGroup = row.ad_group_name?.trim();
    const campaign = row.campaign_name?.trim();
    const entityType = keyword ? 'keyword' : adGroup ? 'ad_group' : 'campaign';
    const key = keyword || adGroup || campaign || '未命名广告对象';
    const groupKey = `${entityType}:${key}`;
    const current = groups.get(groupKey) ?? {
      ...row, entityType, key, sourceRows: 0,
      impressions: 0, clicks: 0, spend: 0, sales: 0, orders: 0,
    };
    current.impressions += Number(row.impressions);
    current.clicks += Number(row.clicks);
    current.spend += Number(row.spend);
    current.sales += Number(row.sales);
    current.orders += Number(row.orders);
    current.sourceRows += 1;
    groups.set(groupKey, current);
  }

  const suggestions: Record<string, unknown>[] = [];
  for (const group of groups.values()) {
    const ctr = group.impressions ? group.clicks / group.impressions : 0;
    const acos = group.sales ? group.spend / group.sales : 1;
    const roas = group.spend ? group.sales / group.spend : 0;
    const metrics = {
      impressions: group.impressions, clicks: group.clicks,
      spend: group.spend, sales: group.sales, orders: group.orders,
      ctr, cpc: group.clicks ? group.spend / group.clicks : 0,
      acos, roas, source_rows: group.sourceRows,
    };
    const base = { entity_type: group.entityType, entity_key: group.key, metrics };
    if (group.spend >= thresholds.zero_order_spend && group.orders === 0 && group.clicks >= thresholds.minimum_clicks) {
      suggestions.push({
        ...base,
        action_type: group.entityType === 'keyword' ? 'negative_keyword' : 'pause',
        priority: 'high',
        title: group.entityType === 'keyword' ? `将“${group.key}”加入否定词` : `暂停低效对象“${group.key}”`,
        rationale: `已花费 $${group.spend.toFixed(2)}，产生 ${group.clicks} 次点击但没有订单。`,
      });
    } else if (group.spend >= thresholds.zero_order_spend && group.sales > 0 && acos >= thresholds.target_acos) {
      suggestions.push({
        ...base, action_type: 'reduce_bid', priority: 'high',
        title: `下调“${group.key}”竞价`,
        rationale: `ACOS 为 ${(acos * 100).toFixed(1)}%，高于当前目标 ${(thresholds.target_acos * 100).toFixed(1)}%。`,
      });
    } else if (group.impressions >= 1000 && ctr < thresholds.low_ctr) {
      suggestions.push({
        ...base, action_type: 'review_listing', priority: 'medium',
        title: `检查“${group.key}”的点击吸引力`,
        rationale: `${group.impressions} 次展示只有 ${group.clicks} 次点击，CTR 为 ${(ctr * 100).toFixed(2)}%。`,
      });
    } else if (group.orders >= 2 && roas >= thresholds.target_roas) {
      suggestions.push({
        ...base, action_type: 'increase_bid', priority: 'medium',
        title: `提高“${group.key}”竞价测试`,
        rationale: `ROAS 为 ${roas.toFixed(2)}，达到当前目标 ${thresholds.target_roas.toFixed(2)}。`,
      });
    }
  }

  await supabase.from('optimization_suggestions').delete()
    .eq('workspace_id', workspaceId).eq('owner_id', ownerId).eq('status', 'pending');
  if (suggestions.length) {
    const { error } = await supabase.from('optimization_suggestions').insert(
      suggestions.map((item) => ({
        ...item, workspace_id: workspaceId, owner_id: ownerId,
        data_scope: dataScope, status: 'pending', analysis_source: 'rules',
      })),
    );
    if (error) throw error;
  }
  return suggestions.length;
}
