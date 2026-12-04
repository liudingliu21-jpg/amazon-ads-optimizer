import { useEffect, useState, type FormEvent } from 'react';
import { Bot, Building2, KeyRound, Trash2, UserRound } from 'lucide-react';
import { Card, Loading, NoAccess, Notice } from '../components/Common';
import { useAccess } from '../context/AccessContext';
import { useAuth } from '../context/AuthContext';
import { canAccess } from '../lib/features';
import { supabase } from '../lib/supabase';

export function SettingsPage() {
  const { access, refresh } = useAccess();
  const { session } = useAuth();
  const [profileName, setProfileName] = useState('');
  const [workspaceName, setWorkspaceName] = useState(access?.workspaceName ?? '');
  const [providers, setProviders] = useState<any[]>([]);
  const [providerForm, setProviderForm] = useState({
    displayName: '', provider: 'deepseek', model: 'deepseek-chat',
    baseUrl: 'https://api.deepseek.com/v1', apiKey: '', active: true,
  });
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function load() {
    if (!session || !access) return;
    setLoading(true);
    const [profileResult, providerResult] = await Promise.all([
      supabase.from('profiles').select('display_name').eq('id', session.user.id).maybeSingle(),
      supabase.from('ai_provider_configs')
        .select('id, display_name, provider, model, base_url, is_active')
        .eq('workspace_id', access.workspaceId).order('created_at', { ascending: false }),
    ]);
    setProfileName(profileResult.data?.display_name ?? '');
    setProviders(providerResult.data ?? []);
    setLoading(false);
  }
  useEffect(() => { void load(); }, [session, access]);

  async function saveProfile(event: FormEvent) {
    event.preventDefault();
    if (!session) return;
    const { error: saveError } = await supabase.from('profiles')
      .update({ display_name: profileName.trim(), updated_at: new Date().toISOString() })
      .eq('id', session.user.id);
    saveError ? setError(saveError.message) : setMessage('个人资料已保存。');
  }

  async function saveWorkspace(event: FormEvent) {
    event.preventDefault();
    if (!access) return;
    const { error: saveError } = await supabase.from('workspaces')
      .update({ name: workspaceName.trim() }).eq('id', access.workspaceId);
    if (saveError) setError(saveError.message);
    else { setMessage('工作空间名称已保存。'); await refresh(); }
  }

  async function saveProvider(event: FormEvent) {
    event.preventDefault();
    if (!access) return;
    const { error: saveError } = await supabase.rpc('save_ai_provider_config', {
      p_workspace_id: access.workspaceId,
      p_provider: providerForm.provider,
      p_display_name: providerForm.displayName,
      p_base_url: providerForm.baseUrl.replace(/\/$/, ''),
      p_model: providerForm.model,
      p_api_key: providerForm.apiKey,
      p_make_active: providerForm.active,
    });
    if (saveError) setError(saveError.message);
    else {
      setProviderForm({ ...providerForm, displayName: '', apiKey: '' });
      setMessage('模型配置已加密保存。'); await load();
    }
  }

  async function activate(id: string) {
    if (!access) return;
    await supabase.from('ai_provider_configs').update({ is_active: false })
      .eq('workspace_id', access.workspaceId).eq('is_active', true);
    await supabase.from('ai_provider_configs').update({ is_active: true })
      .eq('workspace_id', access.workspaceId).eq('id', id);
    await load();
  }

  async function removeProvider(id: string) {
    await supabase.from('ai_provider_configs').delete()
      .eq('workspace_id', access?.workspaceId).eq('id', id);
    await load();
  }

  if (!canAccess(access, 'system_settings') && !canAccess(access, 'ai_settings')) {
    return <NoAccess feature="系统设置" />;
  }
  if (loading) return <Loading />;
  const canSystem = canAccess(access, 'system_settings');
  const canAi = canAccess(access, 'ai_settings') && ['owner', 'admin'].includes(access?.role ?? '');

  return <>
    <div className="page-head"><div><h1>系统设置</h1><p>管理个人、工作空间与 AI 模型。</p></div></div>
    {message && <Notice>{message}</Notice>}{error && <Notice type="error">{error}</Notice>}
    <div className="settings-grid">
      <Card title="个人资料"><form className="form-stack" onSubmit={saveProfile}>
        <label>显示姓名<input className="input" value={profileName} onChange={(e) => setProfileName(e.target.value)} /></label>
        <label>登录邮箱<input className="input" value={session?.user.email ?? ''} disabled /></label>
        <button className="btn"><UserRound size={15} /> 保存个人资料</button>
      </form></Card>
      {canSystem && <Card title="工作空间"><form className="form-stack" onSubmit={saveWorkspace}>
        <label>工作空间名称<input className="input" value={workspaceName} onChange={(e) => setWorkspaceName(e.target.value)} /></label>
        <label>当前角色<input className="input" value={access?.role ?? ''} disabled /></label>
        <button className="btn"><Building2 size={15} /> 保存工作空间</button>
      </form></Card>}
    </div>
    {canAi && <Card title="AI 模型配置">
      <form className="inline-form" onSubmit={saveProvider}>
        <input className="input" required placeholder="配置名称" value={providerForm.displayName} onChange={(e) => setProviderForm({ ...providerForm, displayName: e.target.value })} />
        <select className="input" value={providerForm.provider} onChange={(e) => setProviderForm({ ...providerForm, provider: e.target.value })}>
          <option value="deepseek">DeepSeek</option><option value="openai">OpenAI</option><option value="openrouter">OpenRouter</option><option value="openai-compatible">OpenAI 兼容</option>
        </select>
        <input className="input" required placeholder="模型名称" value={providerForm.model} onChange={(e) => setProviderForm({ ...providerForm, model: e.target.value })} />
        <input className="input" required type="url" placeholder="Base URL" value={providerForm.baseUrl} onChange={(e) => setProviderForm({ ...providerForm, baseUrl: e.target.value })} />
        <input className="input" required type="password" placeholder="API Key（保存后不显示）" value={providerForm.apiKey} onChange={(e) => setProviderForm({ ...providerForm, apiKey: e.target.value })} />
        <label className="checkbox"><input type="checkbox" checked={providerForm.active} onChange={(e) => setProviderForm({ ...providerForm, active: e.target.checked })} />设为当前</label>
        <button className="btn"><KeyRound size={15} /> 加密保存</button>
      </form>
      <div className="simple-list">{providers.map((provider) => <div key={provider.id}>
        <Bot size={16} /><b>{provider.display_name || provider.provider}</b><span>{provider.model}</span>
        <span className="pill">{provider.is_active ? '当前模型' : '未启用'}</span>
        {!provider.is_active && <button className="btn secondary small" onClick={() => void activate(provider.id)}>设为当前</button>}
        <button className="icon-btn" onClick={() => void removeProvider(provider.id)}><Trash2 size={15} /></button>
      </div>)}</div>
    </Card>}
  </>;
}
