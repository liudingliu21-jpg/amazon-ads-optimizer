import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Content-Type': 'application/json',
};

type AdRow = {
  keyword_text: string | null;
  campaign_name: string | null;
  ad_group_name: string | null;
  impressions: number;
  clicks: number;
  spend: number;
  sales: number;
  orders: number;
};

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authorization = request.headers.get('Authorization') ?? '';
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    const client = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false },
    });

    const { data: userData, error: userError } = await client.auth.getUser();
    if (userError || !userData.user) {
      return json({ error: '请先登录' }, 401);
    }

    const body = await request.json() as { workspaceId?: string };
    const workspaceId = body.workspaceId;
    if (!workspaceId) return json({ error: '缺少工作空间' }, 400);

    const { data: access, error: accessError } = await client.rpc('get_my_access_context');
    if (accessError || !access || access.membership?.workspace_id !== workspaceId) {
      return json({ error: '没有分析权限' }, 403);
    }

    const { data: provider } = await client.from('ai_provider_configs')
      .select('id, base_url, model')
      .eq('workspace_id', workspaceId)
      .eq('is_active', true)
      .maybeSingle();
    if (!provider) {
      return json({ error: '当前账号没有可用的管理员模型配置' }, 403);
    }

    const { data: apiKey, error: keyError } = await client.rpc('get_ai_provider_key', {
      p_workspace_id: workspaceId,
      p_provider_id: provider.id,
    });
    if (keyError || !apiKey) return json({ error: '无法读取模型密钥' }, 403);

    const [rowResult, ruleResult] = await Promise.all([
      client.from('ad_data_rows')
        .select('keyword_text, campaign_name, ad_group_name, impressions, clicks, spend, sales, orders')
        .eq('workspace_id', workspaceId).limit(5000),
      client.from('optimization_rules').select('rule_type, threshold')
        .eq('workspace_id', workspaceId).eq('enabled', true)
        .order('updated_at', { ascending: false }),
    ]);
    if (rowResult.error) throw rowResult.error;

    const groups = new Map<string, Record<string, unknown>>();
    for (const row of (rowResult.data ?? []) as AdRow[]) {
      const keyword = row.keyword_text?.trim();
      const adGroup = row.ad_group_name?.trim();
      const campaign = row.campaign_name?.trim();
      const entityType = keyword ? 'keyword' : adGroup ? 'ad_group' : 'campaign';
      const entityKey = keyword || adGroup || campaign || '未命名广告对象';
      const key = `${entityType}:${entityKey.toLowerCase()}`;
      const current = groups.get(key) ?? {
        entity_type: entityType, entity_key: entityKey,
        impressions: 0, clicks: 0, spend: 0, sales: 0, orders: 0,
      };
      current.impressions += Number(row.impressions);
      current.clicks += Number(row.clicks);
      current.spend += Number(row.spend);
      current.sales += Number(row.sales);
      current.orders += Number(row.orders);
      groups.set(key, current);
    }
    const entities = Array.from(groups.values()).slice(0, 30);
    if (!entities.length) return json({ error: '没有广告数据' }, 400);

    const thresholds: Record<string, number> = {
      target_acos: 0.35, zero_order_spend: 5, minimum_clicks: 10,
      low_ctr: 0.003, target_roas: 4,
    };
    const seen = new Set<string>();
    for (const rule of ruleResult.data ?? []) {
      if (!seen.has(rule.rule_type)) {
        seen.add(rule.rule_type);
        thresholds[rule.rule_type] = Number(rule.threshold);
      }
    }

    const prompt = `你是严谨的亚马逊广告优化分析师。仅根据提供的指标给出建议。
阈值：${JSON.stringify(thresholds)}
对象：${JSON.stringify(entities)}
action_type 只能是 pause、reduce_bid、increase_bid、negative_keyword、increase_budget、review_listing。
priority 只能是 high、medium、low。
每个 entity_key 最多一条，总建议不超过 20 条。
只返回 JSON：{"suggestions":[{"entity_key":"","action_type":"","priority":"","title":"","rationale":""}]}`;

    const modelResponse = await fetch(`${provider.base_url}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: provider.model,
        temperature: 0.2,
        max_tokens: 1400,
        messages: [
          { role: 'system', content: '你是亚马逊广告优化分析器。' },
          { role: 'user', content: prompt },
        ],
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!modelResponse.ok) throw new Error(`模型服务返回 ${modelResponse.status}`);
    const payload = await modelResponse.json() as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = payload.choices?.[0]?.message?.content ?? '';
    const parsed = JSON.parse(
      content.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''),
    ) as { suggestions?: Record<string, unknown>[] };

    const lookup = new Map(
      entities.map((entity) => [
        `${entity.entity_type}:${String(entity.entity_key).toLowerCase()}`,
        entity,
      ]),
    );
    const allowedActions = new Set([
      'pause', 'reduce_bid', 'increase_bid', 'negative_keyword',
      'increase_budget', 'review_listing',
    ]);
    const output = (parsed.suggestions ?? []).slice(0, 20).flatMap((item) => {
      const action = String(item.action_type ?? '');
      const priority = String(item.priority ?? '');
      const key = String(item.entity_key ?? '').toLowerCase();
      if (!allowedActions.has(action) || !['high', 'medium', 'low'].includes(priority)) return [];
      const entity = lookup.get(`keyword:${key}`) ?? lookup.get(`ad_group:${key}`) ?? lookup.get(`campaign:${key}`);
      if (!entity) return [];
      const impressions = Number(entity.impressions);
      const clicks = Number(entity.clicks);
      const spend = Number(entity.spend);
      const sales = Number(entity.sales);
      return [{
        workspace_id: workspaceId, owner_id: userData.user.id,
        data_scope: access.membership.data_scope,
        entity_type: entity.entity_type, entity_key: entity.entity_key,
        title: String(item.title ?? '广告优化建议').slice(0, 300),
        rationale: String(item.rationale ?? '').slice(0, 2000),
        action_type: action, priority,
        status: 'pending', analysis_source: 'model',
        ai_provider_id: provider.id, ai_model: provider.model,
        metrics: {
          impressions, clicks, spend, sales, orders: Number(entity.orders),
          ctr: impressions ? clicks / impressions : 0,
          cpc: clicks ? spend / clicks : 0,
          acos: sales ? spend / sales : 1,
          roas: spend ? sales / spend : 0,
          source_rows: 1,
        },
      }];
    });

    await client.from('optimization_suggestions').delete()
      .eq('workspace_id', workspaceId).eq('owner_id', userData.user.id).eq('status', 'pending');
    if (!output.length) return json({ count: 0 });
    const { error: insertError } = await client.from('optimization_suggestions').insert(output);
    if (insertError) throw insertError;
    return json({ count: output.length });
  } catch (error) {
    console.error(error);
    return json(
      { error: error instanceof Error ? error.message : '分析失败' },
      500,
    );
  }
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}
