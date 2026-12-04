import { useEffect, useRef, useState, type FormEvent } from 'react';
import { readSheet } from 'read-excel-file/browser';
import writeXlsxFile from 'write-excel-file/browser';
import { Download, FileSpreadsheet, Upload } from 'lucide-react';
import { Card, Loading, NoAccess, Notice, formatDate, money } from '../components/Common';
import { useAccess } from '../context/AccessContext';
import { useAuth } from '../context/AuthContext';
import { canAccess, type DataScope } from '../lib/features';
import { supabase } from '../lib/supabase';

const aliases: Record<string, string> = {
  date: 'report_date', 'report date': 'report_date', 日期: 'report_date', 报告日期: 'report_date',
  'campaign name': 'campaign_name', campaign: 'campaign_name', 广告活动: 'campaign_name', 广告活动名称: 'campaign_name',
  'ad group name': 'ad_group_name', 'ad group': 'ad_group_name', 广告组: 'ad_group_name',
  keyword: 'keyword_text', 'keyword text': 'keyword_text', 关键词: 'keyword_text', 客户搜索词: 'keyword_text',
  'match type': 'match_type', 匹配类型: 'match_type',
  asin: 'asin', sku: 'sku',
  impressions: 'impressions', 展示量: 'impressions', 点击量: 'clicks', clicks: 'clicks',
  spend: 'spend', cost: 'spend', 花费: 'spend', 广告花费: 'spend',
  sales: 'sales', 销售额: 'sales', 广告销售额: 'sales',
  orders: 'orders', 订单量: 'orders', 订单数: 'orders',
};

function normalizeHeader(value: unknown) {
  return String(value ?? '').trim().toLowerCase().replace(/[\s_\-/（）()]+/g, '');
}

function normalizeNumber(value: unknown) {
  const text = String(value ?? '').replace(/[$￥¥,\s]/g, '');
  const number = Number(text);
  return Number.isFinite(number) ? number : 0;
}

function normalizeDate(value: unknown) {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'number' && value > 20000) {
    return new Date(Date.UTC(1899, 11, 30) + value * 86400000).toISOString().slice(0, 10);
  }
  const text = String(value).trim().replace(/[./]/g, '-');
  const match = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (match) return `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`;
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
}

async function parseFile(file: File): Promise<Record<string, unknown>[]> {
  const extension = file.name.split('.').pop()?.toLowerCase();
  let matrix: unknown[][];
  if (extension === 'xlsx') {
    matrix = (await readSheet(file)) as unknown[][];
  } else if (extension === 'csv' || extension === 'txt') {
    const text = await file.text();
    const delimiter = text.split(/\r?\n/)[0].includes('\t') ? '\t' : ',';
    matrix = text.split(/\r?\n/).filter(Boolean).map((line) =>
      line.split(delimiter).map((cell) => cell.replace(/^"|"$/g, '').trim()),
    );
  } else {
    throw new Error('仅支持 .xlsx、.csv 和 .txt');
  }
  const headerIndex = matrix.findIndex((row) => row.filter(Boolean).length >= 2);
  if (headerIndex < 0) throw new Error('没有找到表头');
  const headers = matrix[headerIndex];
  const keys = headers.map((header) => aliases[normalizeHeader(header)] ?? null);
  if (!keys.some((key) => ['impressions', 'clicks', 'spend', 'sales', 'orders'].includes(key ?? ''))) {
    throw new Error('没有识别到广告指标列');
  }
  return matrix.slice(headerIndex + 1).filter((row) => row.some(Boolean)).map((row) => {
    const raw: Record<string, unknown> = {};
    const mapped: Record<string, unknown> = { raw_data: raw };
    headers.forEach((header, index) => {
      const key = keys[index];
      raw[String(header)] = row[index] ?? null;
      if (key) mapped[key] = row[index] ?? null;
    });
    return {
      report_date: normalizeDate(mapped.report_date),
      campaign_name: mapped.campaign_name || null,
      ad_group_name: mapped.ad_group_name || null,
      keyword_text: mapped.keyword_text || null,
      match_type: mapped.match_type || null,
      asin: mapped.asin || null,
      sku: mapped.sku || null,
      impressions: Math.max(0, Math.trunc(normalizeNumber(mapped.impressions))),
      clicks: Math.max(0, Math.trunc(normalizeNumber(mapped.clicks))),
      spend: Math.max(0, normalizeNumber(mapped.spend)),
      sales: Math.max(0, normalizeNumber(mapped.sales)),
      orders: Math.max(0, Math.trunc(normalizeNumber(mapped.orders))),
      raw_data: raw,
    };
  });
}

export function DataPage() {
  const { access } = useAccess();
  const { session } = useAuth();
  const fileRef = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<any[]>([]);
  const [jobs, setJobs] = useState<any[]>([]);
  const [scope, setScope] = useState<DataScope>(access?.dataScope ?? 'private');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function load() {
    if (!access) return;
    setLoading(true);
    const [rowResult, jobResult] = await Promise.all([
      supabase.from('ad_data_rows')
        .select('id, report_date, campaign_name, ad_group_name, keyword_text, asin, impressions, clicks, spend, sales, orders, data_scope, created_at')
        .eq('workspace_id', access.workspaceId).order('created_at', { ascending: false }).limit(500),
      supabase.from('import_jobs')
        .select('id, file_name, status, row_count, data_scope, created_at')
        .eq('workspace_id', access.workspaceId).order('created_at', { ascending: false }).limit(100),
    ]);
    setRows(rowResult.data ?? []);
    setJobs(jobResult.data ?? []);
    setError(rowResult.error?.message ?? jobResult.error?.message ?? '');
    setLoading(false);
  }

  useEffect(() => { void load(); }, [access]);

  async function upload(event: FormEvent) {
    event.preventDefault();
    const file = fileRef.current?.files?.[0];
    if (!file || !access || !session) return;
    if (file.size > 4 * 1024 * 1024) return setError('文件不能超过 4MB。');
    setBusy(true);
    setError('');
    setMessage('');

    try {
      const parsed = await parseFile(file);
      if (!parsed.length || parsed.length > 5000) throw new Error('数据行数必须在 1–5000 之间');
      const { data: job, error: jobError } = await supabase.from('import_jobs').insert({
        workspace_id: access.workspaceId,
        owner_id: session.user.id,
        data_scope: scope,
        file_name: file.name,
        status: 'processing',
        row_count: 0,
      }).select('id').single();
      if (jobError || !job) throw jobError ?? new Error('创建导入任务失败');

      const payload = parsed.map((row) => ({
        ...row,
        workspace_id: access.workspaceId,
        owner_id: session.user.id,
        import_job_id: job.id,
        data_scope: scope,
      }));
      for (let index = 0; index < payload.length; index += 300) {
        const { error: insertError } = await supabase.from('ad_data_rows').insert(payload.slice(index, index + 300));
        if (insertError) throw insertError;
      }
      await supabase.from('import_jobs').update({ status: 'completed', row_count: payload.length }).eq('id', job.id);
      setMessage(`已写入 ${payload.length} 行广告数据。`);
      if (fileRef.current) fileRef.current.value = '';
      await load();
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : '导入失败');
    } finally {
      setBusy(false);
    }
  }

  async function exportExcel() {
    const data = [
      ['日期', '广告活动', '广告组', '关键词', 'ASIN', '展示', '点击', '花费', '销售额', '订单', '数据范围'],
      ...rows.map((row) => [
        row.report_date ?? '', row.campaign_name ?? '', row.ad_group_name ?? '',
        row.keyword_text ?? '', row.asin ?? '', Number(row.impressions),
        Number(row.clicks), Number(row.spend), Number(row.sales),
        Number(row.orders), row.data_scope === 'shared' ? '团队共享' : '个人独立',
      ]),
    ];
    const workbook = writeXlsxFile(data, {
      sheet: '广告明细',
    });
    await workbook.toFile(
      `amazon-ad-data-${new Date().toISOString().slice(0, 10)}.xlsx`,
    );
  }

  if (!canAccess(access, 'ad_data')) return <NoAccess feature="广告数据总表" />;
  if (loading) return <Loading />;
  const spend = rows.reduce((sum, row) => sum + Number(row.spend), 0);
  const sales = rows.reduce((sum, row) => sum + Number(row.sales), 0);

  return (
    <>
      <div className="page-head">
        <div><h1>广告数据总表</h1><p>浏览器直接解析报表，数据按 RLS 显示。</p></div>
        <button className="btn secondary" onClick={() => void exportExcel()}><Download size={15} /> 导出 Excel</button>
      </div>
      {message && <Notice>{message}</Notice>}
      {error && <Notice type="error">{error}</Notice>}
      <div className="metrics three">
        <Card><span>可见记录</span><strong>{rows.length}</strong></Card>
        <Card><span>广告花费</span><strong>{money(spend)}</strong></Card>
        <Card><span>广告销售额</span><strong>{money(sales)}</strong></Card>
      </div>
      <Card title="导入广告报表">
        <form className="upload-form" onSubmit={upload}>
          <label className="file-box"><Upload size={20} /><b>{fileRef.current?.files?.[0]?.name ?? '选择 .xlsx / .csv / .txt'}</b>
            <input ref={fileRef} type="file" accept=".xlsx,.csv,.txt" /></label>
          <select className="input" value={scope} onChange={(e) => setScope(e.target.value as DataScope)}>
            <option value="private">个人独立数据</option><option value="shared">团队共享数据</option>
          </select>
          <button className="btn" disabled={busy}>{busy ? '导入中…' : '开始导入'}</button>
        </form>
      </Card>
      <Card title="广告明细">
        <div className="table-wrap"><table><thead><tr>
          <th>日期</th><th>广告活动</th><th>关键词/ASIN</th><th>展示</th><th>点击</th><th>花费</th><th>销售额</th><th>订单</th><th>范围</th>
        </tr></thead><tbody>
          {rows.map((row) => <tr key={row.id}>
            <td>{row.report_date ?? '—'}</td><td>{row.campaign_name ?? '—'}<small>{row.ad_group_name}</small></td>
            <td>{row.keyword_text ?? row.asin ?? '—'}</td><td>{Number(row.impressions).toLocaleString()}</td>
            <td>{Number(row.clicks).toLocaleString()}</td><td>{money(row.spend)}</td><td>{money(row.sales)}</td>
            <td>{row.orders}</td><td><span className="pill">{row.data_scope === 'shared' ? '团队共享' : '个人独立'}</span></td>
          </tr>)}
        </tbody></table></div>
      </Card>
      <Card title="导入任务">
        <div className="simple-list">{jobs.map((job) => <div key={job.id}>
          <FileSpreadsheet size={17} /><b>{job.file_name}</b><span>{job.row_count} 行</span>
          <span>{job.status === 'completed' ? '已完成' : job.status}</span><small>{formatDate(job.created_at)}</small>
        </div>)}</div>
      </Card>
    </>
  );
}
