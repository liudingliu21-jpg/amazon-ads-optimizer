import { useEffect, useState, type FormEvent } from 'react';
import { ShieldCheck, UserPlus } from 'lucide-react';
import { Card, Loading, NoAccess, Notice } from '../components/Common';
import { useAccess } from '../context/AccessContext';
import { useAuth } from '../context/AuthContext';
import { FEATURES, canAccess, type DataScope, type MemberRole } from '../lib/features';
import { supabase } from '../lib/supabase';

type Member = {
  user_id: string;
  role: MemberRole;
  data_scope: DataScope;
  profile: { display_name?: string; email?: string };
  permissions: Record<string, boolean>;
};

export function MembersPage() {
  const { access, refresh } = useAccess();
  const { session } = useAuth();
  const [members, setMembers] = useState<Member[]>([]);
  const [email, setEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'member' | 'admin'>('member');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function load() {
    if (!access) return;
    setLoading(true);
    const { data: memberRows, error: memberError } = await supabase
      .from('workspace_members').select('user_id, role, data_scope')
      .eq('workspace_id', access.workspaceId).order('created_at');
    if (memberError) {
      setError(memberError.message);
      setLoading(false);
      return;
    }
    const ids = (memberRows ?? []).map((row) => row.user_id);
    const [profileResult, permissionResult] = await Promise.all([
      supabase.from('profiles').select('id, display_name, email').in('id', ids),
      supabase.from('member_permissions').select('user_id, feature_key, enabled')
        .eq('workspace_id', access.workspaceId).in('user_id', ids),
    ]);
    const profiles = new Map((profileResult.data ?? []).map((row) => [row.id, row]));
    const permissionMap: Record<string, Record<string, boolean>> = {};
    for (const row of permissionResult.data ?? []) {
      permissionMap[row.user_id] ??= {};
      permissionMap[row.user_id][row.feature_key] = row.enabled;
    }
    setMembers((memberRows ?? []).map((row) => ({
      user_id: row.user_id, role: row.role, data_scope: row.data_scope,
      profile: profiles.get(row.user_id) ?? {},
      permissions: permissionMap[row.user_id] ?? {},
    })));
    setLoading(false);
  }

  useEffect(() => { void load(); }, [access]);

  async function invite(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    const { data, error: inviteError } = await supabase.rpc('invite_workspace_member', {
      p_workspace_id: access?.workspaceId,
      p_email: email.trim(),
      p_role: inviteRole,
      p_data_scope: 'private',
    });
    setBusy(false);
    if (inviteError) setError(inviteError.message);
    else {
      const status = data?.status;
      setMessage(status === 'added' ? '成员已加入工作空间。' : status === 'already_member' ? '该账号已是成员。' : '邀请已保存，对方注册后自动加入。');
      setEmail('');
      await load();
    }
  }

  async function updateMember(member: Member, patch: Partial<Member>) {
    setError('');
    const role = patch.role ?? member.role;
    const dataScope = patch.data_scope ?? member.data_scope;
    const { error: updateError } = await supabase.from('workspace_members')
      .update({ role, data_scope: dataScope })
      .eq('workspace_id', access?.workspaceId).eq('user_id', member.user_id);
    if (updateError) setError(updateError.message);
    else await load();
  }

  async function togglePermission(member: Member, key: string) {
    if (!access) return;
    const { error: permissionError } = await supabase.from('member_permissions').upsert({
      workspace_id: access.workspaceId, user_id: member.user_id,
      feature_key: key, enabled: !member.permissions[key], updated_at: new Date().toISOString(),
    }, { onConflict: 'workspace_id,user_id,feature_key' });
    if (permissionError) setError(permissionError.message);
    else await load();
  }

  if (!canAccess(access, 'member_management')) return <NoAccess feature="成员管理" />;
  if (loading) return <Loading />;
  const isAdmin = access?.role === 'owner' || access?.role === 'admin';

  return (
    <>
      <div className="page-head"><div><h1>成员与权限</h1><p>{access?.workspaceName} · {members.length} 位成员</p></div></div>
      {message && <Notice>{message}</Notice>}
      {error && <Notice type="error">{error}</Notice>}
      {isAdmin && <Card title="邀请成员">
        <form className="inline-form" onSubmit={invite}>
          <input className="input" type="email" required placeholder="member@company.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          <select className="input" value={inviteRole} onChange={(e) => setInviteRole(e.target.value as 'member' | 'admin')}>
            <option value="member">成员</option>{access?.role === 'owner' && <option value="admin">管理员</option>}
          </select>
          <button className="btn" disabled={busy}><UserPlus size={15} /> 邀请</button>
        </form>
      </Card>}
      {members.map((member) => {
        const locked = !isAdmin || member.role === 'owner' || member.user_id === session?.user.id;
        return <Card key={member.user_id}>
          <div className="member-head">
            <div className="avatar">{(member.profile.display_name || member.profile.email || '?').slice(0, 1).toUpperCase()}</div>
            <div><b>{member.profile.display_name || '未设置姓名'}</b><p>{member.profile.email}</p></div>
            <select className="input small-input" value={member.role} disabled={locked}
              onChange={(e) => void updateMember(member, { role: e.target.value as MemberRole })}>
              <option value="owner">Owner</option><option value="admin">管理员</option><option value="member">成员</option>
            </select>
            <select className="input small-input" value={member.data_scope} disabled={locked}
              onChange={(e) => void updateMember(member, { data_scope: e.target.value as DataScope })}>
              <option value="private">个人独立</option><option value="shared">团队共享</option>
            </select>
          </div>
          <details className="permission-box">
            <summary><ShieldCheck size={15} /> 功能权限</summary>
            <div className="permission-grid">
              {FEATURES.map((feature) => <label key={feature.key}>
                <input type="checkbox" disabled={locked || !isAdmin}
                  checked={member.role === 'owner' || Boolean(member.permissions[feature.key])}
                  onChange={() => void togglePermission(member, feature.key)} />
                {feature.label}
              </label>)}
            </div>
          </details>
        </Card>;
      })}
    </>
  );
}
