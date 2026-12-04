import { useEffect, useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Card, Loading, NoAccess, Notice } from '../components/Common';
import { useAccess } from '../context/AccessContext';
import { useAuth } from '../context/AuthContext';
import { canAccess } from '../lib/features';
import { supabase } from '../lib/supabase';

const ruleLabels: Record<string, string> = {
  target_acos: '目标 ACOS (%)', zero_order_spend: '零订单花费 ($)',
  minimum_clicks: '最少点击', low_ctr: '低 CTR (%)', target_roas: '目标 ROAS',
};

export function RulesPage() {
  const { access } = useAccess();
  const { session } = useAuth();
  const [keywords, setKeywords] = useState<any[]>([]);
  const [rules, setRules] = useState<any[]>([]);
  const [keyword, setKeyword] = useState('');
  const [keywordType, setKeywordType] = useState('positive');
  const [matchType, setMatchType] = useState('phrase');
  const [ruleType, setRuleType] = useState('target_acos');
  const [threshold, setThreshold] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function load() {
    if (!access) return;
    setLoading(true);
    const [keywordResult, ruleResult] = await Promise.all([
      supabase.from('keyword_library').select('*').eq('workspace_id', access.workspaceId).order('created_at', { ascending: false }),
      supabase.from('optimization_rules').select('*').eq('workspace_id', access.workspaceId).order('updated_at', { ascending: false }),
    ]);
    setKeywords(keywordResult.data ?? []);
    setRules(ruleResult.data ?? []);
    setError(keywordResult.error?.message ?? ruleResult.error?.message ?? '');
    setLoading(false);
  }
  useEffect(() => { void load(); }, [access]);

  async function addKeyword(event: FormEvent) {
    event.preventDefault();
    if (!access || !session) return;
    const { error: insertError } = await supabase.from('keyword_library').insert({
      workspace_id: access.workspaceId, owner_id: session.user.id,
      data_scope: access.dataScope, keyword: keyword.trim(), keyword_type: keywordType,
      match_type: matchType,
    });
    if (insertError) setError(insertError.message);
    else { setKeyword(''); await load(); }
  }

  async function addRule(event: FormEvent) {
    event.preventDefault();
    if (!access || !session) return;
    const value = Number(threshold);
    const normalized = ['target_acos', 'low_ctr'].includes(ruleType) ? value / 100 : value;
    await supabase.from('optimization_rules').update({ enabled: false })
      .eq('workspace_id', access.workspaceId).eq('owner_id', session.user.id).eq('rule_type', ruleType);
    const { error: insertError } = await supabase.from('optimization_rules').insert({
      workspace_id: access.workspaceId, owner_id: session.user.id,
      data_scope: access.dataScope, name: `${ruleLabels[ruleType]} ${value}`,
      rule_type: ruleType, threshold: normalized, enabled: true,
    });
    if (insertError) setError(insertError.message);
    else { setThreshold(''); await load(); }
  }

  async function remove(table: 'keyword_library' | 'optimization_rules', id: string) {
    const { error: deleteError } = await supabase.from(table).delete().eq('id', id);
    if (deleteError) setError(deleteError.message); else await load();
  }

  if (!canAccess(access, 'rules')) return <NoAccess feature="词库与规则" />;
  if (loading) return <Loading />;
  return <>
    <div className="page-head"><div><h1>词库与规则管理</h1><p>配置关键词和分析阈值。</p></div></div>
    {error && <Notice type="error">{error}</Notice>}
    <Card title="添加关键词">
      <form className="inline-form" onSubmit={addKeyword}>
        <input className="input" required value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="例如 dog bed large" />
        <select className="input" value={keywordType} onChange={(e) => setKeywordType(e.target.value)}><option value="positive">精准词</option><option value="negative">否定词</option></select>
        <select className="input" value={matchType} onChange={(e) => setMatchType(e.target.value)}><option value="broad">广泛</option><option value="phrase">词组</option><option value="exact">精确</option></select>
        <button className="btn"><Plus size={15} /> 添加</button>
      </form>
      <div className="simple-list">{keywords.map((item) => <div key={item.id}>
        <b>{item.keyword}</b><span className="pill">{item.keyword_type === 'negative' ? '否定词' : '精准词'}</span>
        <span>{item.match_type}</span><button className="icon-btn" onClick={() => void remove('keyword_library', item.id)}><Trash2 size={15} /></button>
      </div>)}</div>
    </Card>
    <Card title="分析规则">
      <form className="inline-form" onSubmit={addRule}>
        <select className="input" value={ruleType} onChange={(e) => setRuleType(e.target.value)}>
          {Object.entries(ruleLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
        <input className="input" type="number" min="0" step="0.01" required value={threshold} onChange={(e) => setThreshold(e.target.value)} placeholder="阈值" />
        <button className="btn"><Plus size={15} /> 保存规则</button>
      </form>
      <div className="simple-list">{rules.map((item) => <div key={item.id}>
        <b>{ruleLabels[item.rule_type]}</b><span>{Number(item.threshold)}</span>
        <span className="pill">{item.enabled ? '已启用' : '已停用'}</span>
        <button className="icon-btn" onClick={() => void remove('optimization_rules', item.id)}><Trash2 size={15} /></button>
      </div>)}</div>
    </Card>
  </>;
}
