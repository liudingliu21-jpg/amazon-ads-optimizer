import { useEffect, useState } from 'react';
import { CheckCircle2, CircleAlert } from 'lucide-react';
import { Card, Loading, NoAccess, Notice, formatDate } from '../components/Common';
import { useAccess } from '../context/AccessContext';
import { useAuth } from '../context/AuthContext';
import { canAccess } from '../lib/features';
import { supabase } from '../lib/supabase';

export function OptimizationPage() {
  const { access } = useAccess();
  const { session } = useAuth();
  const [items, setItems] = useState<any[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');

  async function load() {
    if (!access) return;
    setLoading(true);
    const { data } = await supabase.from('optimization_suggestions').select('*')
      .eq('workspace_id', access.workspaceId).in('status', ['approved', 'executed'])
      .order('created_at', { ascending: false });
    setItems(data ?? []);
    setLoading(false);
  }
  useEffect(() => { void load(); }, [access]);

  async function execute() {
    if (!access || !session || !selected.length) return;
    const { error } = await supabase.from('optimization_suggestions').update({
      status: 'executed', executed_by: session.user.id, executed_at: new Date().toISOString(),
      execution_note: '人工确认执行；Amazon Ads API 尚未接入',
    }).eq('workspace_id', access.workspaceId).eq('status', 'approved').in('id', selected);
    if (!error) {
      await supabase.from('activity_logs').insert({
        workspace_id: access.workspaceId, actor_id: session.user.id,
        action: 'execute_optimization_batch', target_type: 'optimization_suggestions',
        details: { count: selected.length, suggestion_ids: selected, execution_mode: 'manual_confirmation' },
      });
      setSelected([]); setMessage(`已执行 ${selected.length} 条建议。`); await load();
    }
  }

  if (!canAccess(access, 'bulk_optimization')) return <NoAccess feature="批量优化中心" />;
  if (loading) return <Loading />;
  const approved = items.filter((item) => item.status === 'approved');
  const executed = items.filter((item) => item.status === 'executed');
  return <>
    <div className="page-head"><div><h1>批量优化中心</h1><p>人工确认已审核建议。</p></div><span className="pill">待执行 {approved.length}</span></div>
    {message && <Notice>{message}</Notice>}
    <div className="notice"><CircleAlert size={17} /> 当前只记录人工确认，不修改 Amazon Ads 后台。</div>
    <Card title="待执行队列">
      {approved.map((item) => <label className="check-row" key={item.id}>
        <input type="checkbox" checked={selected.includes(item.id)} onChange={() => setSelected((prev) => prev.includes(item.id) ? prev.filter((id) => id !== item.id) : [...prev, item.id])} />
        <span><b>{item.title}</b><small>{item.rationale}</small></span>
      </label>)}
      <button className="btn" onClick={() => void execute()} disabled={!selected.length}>确认执行所选建议</button>
    </Card>
    <Card title="最近执行记录">{executed.map((item) => <div className="simple-list-row" key={item.id}>
      <CheckCircle2 size={16} /><b>{item.title}</b><small>{formatDate(item.executed_at)}</small>
    </div>)}</Card>
  </>;
}

export function HistoryPage() {
  const { access } = useAccess();
  const [jobs, setJobs] = useState<any[]>([]);
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [activities, setActivities] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!access) return;
    Promise.all([
      supabase.from('import_jobs').select('*').eq('workspace_id', access.workspaceId).order('created_at', { ascending: false }).limit(100),
      supabase.from('optimization_suggestions').select('*').eq('workspace_id', access.workspaceId).order('created_at', { ascending: false }).limit(100),
      supabase.from('activity_logs').select('*').eq('workspace_id', access.workspaceId).order('created_at', { ascending: false }).limit(100),
    ]).then(([a, b, c]) => {
      setJobs(a.data ?? []); setSuggestions(b.data ?? []); setActivities(c.data ?? []); setLoading(false);
    });
  }, [access]);
  if (!canAccess(access, 'history')) return <NoAccess feature="历史记录" />;
  if (loading) return <Loading />;
  return <>
    <div className="page-head"><div><h1>历史记录</h1><p>导入、分析与操作记录。</p></div></div>
    <div className="history-grid">
      <Card title="导入任务">{jobs.map((item) => <div className="simple-list-row" key={item.id}><b>{item.file_name}</b><span>{item.row_count} 行</span><small>{formatDate(item.created_at)}</small></div>)}</Card>
      <Card title="分析建议">{suggestions.map((item) => <div className="simple-list-row" key={item.id}><b>{item.title}</b><span className="pill">{item.status}</span><small>{formatDate(item.created_at)}</small></div>)}</Card>
    </div>
    <Card title="操作活动">{activities.map((item) => <div className="simple-list-row" key={item.id}><b>{item.action}</b><span>{item.details?.count ?? 0} 条</span><small>{formatDate(item.created_at)}</small></div>)}</Card>
  </>;
}
