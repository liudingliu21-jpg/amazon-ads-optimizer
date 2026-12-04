import { useEffect, useState } from 'react';
import { useAccess } from '../context/AccessContext';
import { useAuth } from '../context/AuthContext';
import { canAccess } from '../lib/features';
import { supabase } from '../lib/supabase';
import { Card, Loading, NoAccess, money } from '../components/Common';

export function DashboardPage() {
  const { access } = useAccess();
  const { session } = useAuth();
  const [rows, setRows] = useState<any[]>([]);
  const [counts, setCounts] = useState({ pending: 0, jobs: 0, competitors: 0 });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!access) return;
    setLoading(true);
    Promise.all([
      supabase.from('ad_data_rows')
        .select('report_date, spend, sales, orders, clicks, impressions')
        .eq('workspace_id', access.workspaceId).limit(5000),
      supabase.from('optimization_suggestions')
        .select('id', { count: 'exact', head: true })
        .eq('workspace_id', access.workspaceId).eq('status', 'pending'),
      supabase.from('import_jobs')
        .select('id', { count: 'exact', head: true })
        .eq('workspace_id', access.workspaceId),
      supabase.from('competitor_products')
        .select('id', { count: 'exact', head: true })
        .eq('workspace_id', access.workspaceId),
    ]).then(([adResult, pendingResult, jobResult, competitorResult]) => {
      setRows(adResult.data ?? []);
      setCounts({
        pending: pendingResult.count ?? 0,
        jobs: jobResult.count ?? 0,
        competitors: competitorResult.count ?? 0,
      });
      setLoading(false);
    });
  }, [access]);

  if (!canAccess(access, 'dashboard')) return <NoAccess feature="工作台" />;
  if (loading) return <Loading />;

  const spend = rows.reduce((sum, row) => sum + Number(row.spend), 0);
  const sales = rows.reduce((sum, row) => sum + Number(row.sales), 0);
  const orders = rows.reduce((sum, row) => sum + Number(row.orders), 0);
  const acos = sales > 0 ? spend / sales : 0;
  const roas = spend > 0 ? sales / spend : 0;
  const trend = Object.entries(
    rows.reduce<Record<string, number>>((result, row) => {
      if (row.report_date) result[row.report_date] = (result[row.report_date] ?? 0) + Number(row.sales);
      return result;
    }, {}),
  ).sort(([a], [b]) => a.localeCompare(b)).slice(-7);
  const maxTrend = Math.max(...trend.map(([, value]) => value), 1);

  return (
    <>
      <div className="page-head">
        <div><h1>广告数据工作台</h1><p>实时广告经营概览。</p></div>
        <span className="pill">静态云端版</span>
      </div>
      <div className="metrics">
        <Card><span>广告花费</span><strong>{money(spend)}</strong><small>{rows.length} 行数据</small></Card>
        <Card><span>广告销售额</span><strong>{money(sales)}</strong><small>{orders} 个订单</small></Card>
        <Card><span>ACOS</span><strong>{sales ? `${(acos * 100).toFixed(1)}%` : '—'}</strong><small>ROAS {spend ? roas.toFixed(2) : '—'}</small></Card>
        <Card><span>待审核建议</span><strong>{counts.pending}</strong><small>需要人工处理</small></Card>
      </div>
      <div className="dashboard-grid">
        <Card title="最近销售趋势">
          {trend.length ? (
            <div className="trend">
              {trend.map(([date, value]) => (
                <div key={date}>
                  <b>{money(value)}</b>
                  <i style={{ height: `${Math.max(8, (value / maxTrend) * 130)}px` }} />
                  <small>{date.slice(5)}</small>
                </div>
              ))}
            </div>
          ) : <p className="muted">导入广告数据后显示趋势。</p>}
        </Card>
        <Card title="工作空间">
          <dl className="details">
            <dt>工作空间</dt><dd>{access?.workspaceName}</dd>
            <dt>账号</dt><dd>{session?.user.email}</dd>
            <dt>角色</dt><dd>{access?.role}</dd>
            <dt>导入任务</dt><dd>{counts.jobs}</dd>
            <dt>竞品商品</dt><dd>{counts.competitors}</dd>
          </dl>
        </Card>
      </div>
    </>
  );
}
