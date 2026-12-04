import { useEffect, useState } from 'react';
import { BrainCircuit, Check, Sparkles, X } from 'lucide-react';
import { Card, Loading, NoAccess, Notice, formatDate } from '../components/Common';
import { useAccess } from '../context/AccessContext';
import { canAccess } from '../lib/features';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { generateRuleSuggestions } from '../lib/rulesFallback';

const actionLabels: Record<string, string> = {
  pause: '暂停投放', reduce_bid: '降低竞价', increase_bid: '提高竞价',
  negative_keyword: '添加否定词', increase_budget: '增加预算', review_listing: '优化商品页',
};

export function AiPage() {
  const { access } = useAccess();
  const { session } = useAuth();
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function load() {
    if (!access) return;
    setLoading(true);
    const { data, error: loadError } = await supabase.from('optimization_suggestions')
      .select('*').eq('workspace_id', access.workspaceId).order('created_at', { ascending: false });
    setSuggestions(data ?? []);
    setError(loadError?.message ?? '');
    setLoading(false);
  }

  useEffect(() => { void load(); }, [access]);

  async function generate() {
    setBusy(true);
    setError('');
    setMessage('');
    const { data, error: functionError } = await supabase.functions.invoke('analyze-ads', {
      body: { workspaceId: access?.workspaceId },
    });
    let count = data?.count ?? 0;
    if (functionError && access && session) {
      try {
        count = await generateRuleSuggestions({
          workspaceId: access.workspaceId,
          ownerId: session.user.id,
          dataScope: access.dataScope,
        });
        setMessage(`AI 服务暂不可用，已使用规则引擎生成 ${count} 条建议。`);
      } catch (fallbackError) {
        setError(fallbackError instanceof Error ? fallbackError.message : '分析失败');
        setBusy(false);
        return;
      }
    } else {
      setMessage(`分析完成，生成 ${count} 条建议。`);
    }
    setBusy(false);
    await load();
  }

  async function review(id: string, status: 'approved' | 'rejected') {
    const { error: updateError } = await supabase.from('optimization_suggestions')
      .update({ status, reviewed_by: (await supabase.auth.getUser()).data.user?.id, reviewed_at: new Date().toISOString() })
      .eq('id', id).eq('workspace_id', access?.workspaceId).eq('status', 'pending');
    if (updateError) setError(updateError.message);
    else await load();
  }

  if (!canAccess(access, 'ai_analysis')) return <NoAccess feature="AI 广告分析" />;
  if (loading) return <Loading />;
  const pending = suggestions.filter((item) => item.status === 'pending');

  return (
    <>
      <div className="page-head">
        <div><h1>AI 广告分析</h1><p>AI 与规则引擎生成建议，人工审核后执行。</p></div>
        <span className="pill">待审核 {pending.length} 条</span>
      </div>
      {message && <Notice>{message}</Notice>}
      {error && <Notice type="error">{error}</Notice>}
      <Card>
        <div className="action-row">
          <div className="icon-box"><BrainCircuit size={22} /></div>
          <div><h2>重新分析当前广告数据</h2><p>使用当前已启用模型，失败时自动回退规则引擎。</p></div>
          <button className="btn" onClick={() => void generate()} disabled={busy}>
            <Sparkles size={15} /> {busy ? '分析中…' : '生成优化建议'}
          </button>
        </div>
      </Card>
      <div className="suggestion-list">
        {suggestions.map((item) => (
          <Card key={item.id}>
            <div className="suggestion-head">
              <div>
                <span className={`priority ${item.priority}`}>{item.priority}</span>
                <span className="pill">{actionLabels[item.action_type] ?? item.action_type}</span>
                <span className="pill">{item.analysis_source === 'model' ? `AI：${item.ai_model}` : '规则引擎'}</span>
              </div>
              <span className="status">{item.status}</span>
            </div>
            <h2>{item.title}</h2>
            <p>{item.rationale}</p>
            <div className="metric-chips">
              <span>展示 {Number(item.metrics?.impressions ?? 0).toLocaleString()}</span>
              <span>点击 {item.metrics?.clicks ?? 0}</span>
              <span>花费 ${Number(item.metrics?.spend ?? 0).toFixed(2)}</span>
              <span>销售 ${Number(item.metrics?.sales ?? 0).toFixed(2)}</span>
              <span>订单 {item.metrics?.orders ?? 0}</span>
              <span>ACOS {(Number(item.metrics?.acos ?? 0) * 100).toFixed(1)}%</span>
            </div>
            <div className="item-footer">
              <small>{formatDate(item.created_at)}</small>
              {item.status === 'pending' && <div className="button-row">
                <button className="btn secondary" onClick={() => void review(item.id, 'rejected')}><X size={14} /> 拒绝</button>
                <button className="btn" onClick={() => void review(item.id, 'approved')}><Check size={14} /> 审核通过</button>
              </div>}
            </div>
          </Card>
        ))}
      </div>
    </>
  );
}
