import { useEffect, useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Card, Loading, NoAccess, Notice, money } from '../components/Common';
import { useAccess } from '../context/AccessContext';
import { useAuth } from '../context/AuthContext';
import { canAccess } from '../lib/features';
import { supabase } from '../lib/supabase';

function median(values: number[]) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

export function CompetitorsPage() {
  const { access } = useAccess();
  const { session } = useAuth();
  const [projects, setProjects] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [activeId, setActiveId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [projectForm, setProjectForm] = useState({ name: '', inputType: 'asin', inputValue: '' });
  const [productForm, setProductForm] = useState({ name: '', brand: '', asin: '', price: '' });

  async function load() {
    if (!access) return;
    setLoading(true);
    const [projectResult, productResult] = await Promise.all([
      supabase.from('competitor_projects').select('*').eq('workspace_id', access.workspaceId).order('created_at', { ascending: false }),
      supabase.from('competitor_products').select('*').eq('workspace_id', access.workspaceId).order('price'),
    ]);
    setProjects(projectResult.data ?? []);
    setProducts(productResult.data ?? []);
    setActiveId((current) => current || projectResult.data?.[0]?.id || '');
    setError(projectResult.error?.message ?? productResult.error?.message ?? '');
    setLoading(false);
  }
  useEffect(() => { void load(); }, [access]);

  async function addProject(event: FormEvent) {
    event.preventDefault();
    if (!access || !session) return;
    const { data, error: insertError } = await supabase.from('competitor_projects').insert({
      workspace_id: access.workspaceId, owner_id: session.user.id,
      data_scope: access.dataScope, name: projectForm.name.trim(),
      input_type: projectForm.inputType, input_value: projectForm.inputValue.trim(),
    }).select('id').single();
    if (insertError) return setError(insertError.message);
    setProjectForm({ name: '', inputType: 'asin', inputValue: '' });
    setActiveId(data?.id ?? '');
    await load();
  }

  async function addProduct(event: FormEvent) {
    event.preventDefault();
    if (!access || !session || !activeId) return;
    const project = projects.find((item) => item.id === activeId);
    const { error: insertError } = await supabase.from('competitor_products').insert({
      project_id: activeId, workspace_id: access.workspaceId, owner_id: session.user.id,
      data_scope: project?.data_scope ?? 'private', product_name: productForm.name.trim(),
      brand: productForm.brand.trim() || null, asin: productForm.asin.trim().toUpperCase() || null,
      price: Number(productForm.price), currency: 'USD', reviews: 0,
    });
    if (insertError) setError(insertError.message);
    else { setProductForm({ name: '', brand: '', asin: '', price: '' }); await load(); }
  }

  async function removeProduct(id: string) {
    await supabase.from('competitor_products').delete().eq('id', id);
    await load();
  }

  if (!canAccess(access, 'competitor_research')) return <NoAccess feature="竞品分析" />;
  if (loading) return <Loading />;
  const active = projects.find((item) => item.id === activeId);
  const activeProducts = products.filter((item) => item.project_id === activeId);
  const prices = activeProducts.map((item) => Number(item.price));

  return <>
    <div className="page-head"><div><h1>亚马逊竞品分析</h1><p>管理研究项目和竞品数据。</p></div></div>
    {error && <Notice type="error">{error}</Notice>}
    <Card title="新建竞品研究">
      <form className="inline-form" onSubmit={addProject}>
        <input className="input" required placeholder="项目名称" value={projectForm.name} onChange={(e) => setProjectForm({ ...projectForm, name: e.target.value })} />
        <select className="input" value={projectForm.inputType} onChange={(e) => setProjectForm({ ...projectForm, inputType: e.target.value })}><option value="asin">ASIN</option><option value="url">商品链接</option><option value="keyword">关键词</option></select>
        <input className="input" required placeholder="ASIN / 链接 / 关键词" value={projectForm.inputValue} onChange={(e) => setProjectForm({ ...projectForm, inputValue: e.target.value })} />
        <button className="btn"><Plus size={15} /> 创建项目</button>
      </form>
    </Card>
    <div className="project-layout">
      <Card title="研究项目"><div className="project-list">{projects.map((item) => <button key={item.id} className={item.id === activeId ? 'active' : ''} onClick={() => setActiveId(item.id)}><b>{item.name}</b><small>{item.input_value}</small></button>)}</div></Card>
      <div className="stack">
        {active && <><div className="metrics four">
          <Card><span>竞品数量</span><strong>{activeProducts.length}</strong></Card>
          <Card><span>最低价</span><strong>{money(prices[0] ?? 0)}</strong></Card>
          <Card><span>中位价</span><strong>{money(median(prices))}</strong></Card>
          <Card><span>平均价</span><strong>{money(prices.length ? prices.reduce((a, b) => a + b, 0) / prices.length : 0)}</strong></Card>
        </div>
        <Card title="添加竞品"><form className="inline-form" onSubmit={addProduct}>
          <input className="input" required placeholder="商品名称" value={productForm.name} onChange={(e) => setProductForm({ ...productForm, name: e.target.value })} />
          <input className="input" placeholder="品牌" value={productForm.brand} onChange={(e) => setProductForm({ ...productForm, brand: e.target.value })} />
          <input className="input" placeholder="ASIN" value={productForm.asin} onChange={(e) => setProductForm({ ...productForm, asin: e.target.value })} />
          <input className="input" required type="number" step="0.01" min="0" placeholder="价格" value={productForm.price} onChange={(e) => setProductForm({ ...productForm, price: e.target.value })} />
          <button className="btn">添加</button>
        </form></Card>
        <Card title={`${active.name} 竞品明细`}><div className="simple-list">{activeProducts.map((item) => <div key={item.id}>
          <b>{item.product_name}</b><span>{item.brand || '—'}</span><span>{item.asin || '—'}</span><span>{money(item.price)}</span>
          <button className="icon-btn" onClick={() => void removeProduct(item.id)}><Trash2 size={15} /></button>
        </div>)}</div></Card></>}
      </div>
    </div>
  </>;
}

export function PricingPage() {
  const { access } = useAccess();
  const [projects, setProjects] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [projectId, setProjectId] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!access) return;
    Promise.all([
      supabase.from('competitor_projects').select('id, name').eq('workspace_id', access.workspaceId),
      supabase.from('competitor_products').select('id, project_id, price').eq('workspace_id', access.workspaceId).order('price'),
    ]).then(([a, b]) => {
      setProjects(a.data ?? []); setProducts(b.data ?? []); setLoading(false);
    });
  }, [access]);
  if (!canAccess(access, 'pricing_analysis')) return <NoAccess feature="赛道售价分析" />;
  if (loading) return <Loading />;
  const prices = products.filter((item) => !projectId || item.project_id === projectId).map((item) => Number(item.price)).sort((a, b) => a - b);
  const q = (p: number) => {
    if (!prices.length) return 0;
    const index = (prices.length - 1) * p;
    const lo = Math.floor(index), hi = Math.ceil(index);
    return prices[lo] + (prices[hi] - prices[lo]) * (index - lo);
  };
  return <>
    <div className="page-head"><div><h1>赛道售价分析</h1><p>基于当前可见竞品计算价格区间。</p></div>
      <select className="input small-input" value={projectId} onChange={(e) => setProjectId(e.target.value)}><option value="">全部竞品</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
    </div>
    <div className="metrics four">
      <Card><span>竞品数量</span><strong>{prices.length}</strong></Card>
      <Card><span>最低价</span><strong>{money(prices[0] ?? 0)}</strong></Card>
      <Card><span>中位价</span><strong>{money(q(0.5))}</strong></Card>
      <Card><span>25%–75% 区间</span><strong>{money(q(0.25))}–{money(q(0.75))}</strong></Card>
    </div>
    <Card title="价格决策参考"><p>当前主流价格区间为 <b>{money(q(0.25))}–{money(q(0.75))}</b>，中位价为 <b>{money(q(0.5))}</b>。可结合评分、评论数和 BSR 决定入市价格。</p></Card>
  </>;
}
