import type { ReactNode } from 'react';
import { LockKeyhole } from 'lucide-react';
import { Link } from 'react-router-dom';

export function Card({
  title,
  children,
  actions,
}: {
  title?: string;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <section className="card">
      {(title || actions) && (
        <div className="card-head">
          {title && <h2>{title}</h2>}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

export function Notice({ type = 'success', children }: {
  type?: 'success' | 'error';
  children: ReactNode;
}) {
  return <div className={`notice ${type}`}>{children}</div>;
}

export function Loading({ label = '正在加载…' }: { label?: string }) {
  return (
    <div className="loading-block">
      <span className="spinner" />
      <span>{label}</span>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function NoAccess({ feature }: { feature: string }) {
  return (
    <Card>
      <div className="no-access">
        <div className="icon-box"><LockKeyhole size={22} /></div>
        <h2>没有访问权限</h2>
        <p>当前账号未开启“{feature}”功能权限。</p>
        <Link className="btn" to="/dashboard">返回工作台</Link>
      </div>
    </Card>
  );
}

export function money(value: number) {
  return `$${Number(value || 0).toFixed(2)}`;
}

export function formatDate(value?: string | null) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('zh-CN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}
