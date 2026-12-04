import {
  BarChart3,
  BookOpen,
  BrainCircuit,
  Database,
  Globe2,
  History,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Settings,
  Users,
} from 'lucide-react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAccess } from '../context/AccessContext';
import { useAuth } from '../context/AuthContext';
import { canAccess, type FeatureKey } from '../lib/features';
import { supabase } from '../lib/supabase';
import { Loading } from './Common';

const links = [
  ['/dashboard', '工作台', LayoutDashboard, 'dashboard'],
  ['/data', '广告数据总表', Database, 'ad_data'],
  ['/ai', 'AI 广告分析', BrainCircuit, 'ai_analysis'],
  ['/competitors', '竞品分析', Globe2, 'competitor_research'],
  ['/pricing', '赛道售价分析', BarChart3, 'pricing_analysis'],
  ['/optimization', '批量优化中心', ListChecks, 'bulk_optimization'],
  ['/history', '历史记录', History, 'history'],
  ['/rules', '词库与规则', BookOpen, 'rules'],
  ['/members', '成员与权限', Users, 'member_management'],
  ['/settings', '系统设置', Settings, 'system_settings'],
] as const;

export function Shell() {
  const { access, loading } = useAccess();
  const { session } = useAuth();
  const navigate = useNavigate();

  if (loading) return <Loading label="正在读取工作空间…" />;

  async function logout() {
    await supabase.auth.signOut();
    navigate('/login');
  }

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">A</span>
          <span>亚马逊广告优化工具</span>
        </div>
        <nav>
          {links
            .filter(([, , , key]) => canAccess(access, key as FeatureKey))
            .map(([to, label, Icon]) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) => (isActive ? 'active' : '')}
              >
                <Icon size={17} />
                <span>{label}</span>
              </NavLink>
            ))}
        </nav>
        <div className="sidebar-footer">
          <p>{session?.user.email}</p>
          <p>{access?.role ?? '—'} · {access?.workspaceName ?? '未加入工作空间'}</p>
          <button className="btn secondary" onClick={logout}>
            <LogOut size={15} /> 退出登录
          </button>
        </div>
      </aside>
      <main className="main">
        <header className="topbar">
          <strong>AI Amazon Ads Optimizer</strong>
          <span>{access?.workspaceName ?? ''}</span>
        </header>
        <div className="content"><Outlet /></div>
      </main>
    </div>
  );
}
