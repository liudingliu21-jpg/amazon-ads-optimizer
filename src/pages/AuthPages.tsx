import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { absoluteSiteUrl, supabase } from '../lib/supabase';

function AuthBox({ children }: { children: React.ReactNode }) {
  return (
    <main className="auth-page">
      <div className="auth-box">
        <div className="brand auth-brand">
          <span className="brand-mark">A</span>
          <span>亚马逊广告优化工具</span>
        </div>
        {children}
      </div>
    </main>
  );
}

export function LoginPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const { error: authError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    setBusy(false);
    if (authError) {
      setError('邮箱或密码不正确，请检查后重试。');
      return;
    }
    navigate('/dashboard', { replace: true });
  }

  return (
    <AuthBox>
      <h1>欢迎回来</h1>
      <p className="muted">登录工作空间，开始管理广告优化任务。</p>
      {error && <div className="notice error">{error}</div>}
      <form onSubmit={submit} className="form-stack">
        <label>邮箱地址
          <input className="input" type="email" required value={email}
            onChange={(event) => setEmail(event.target.value)} />
        </label>
        <div className="label-row">
          <label>密码</label>
          <Link to="/forgot-password">忘记密码？</Link>
        </div>
        <input className="input" type="password" required value={password}
          onChange={(event) => setPassword(event.target.value)} />
        <button className="btn full" disabled={busy}>
          {busy ? '登录中…' : '登录'}
        </button>
      </form>
      <p className="auth-footer">
        已有管理员邀请？<Link to="/signup">注册成员账号</Link>
      </p>
    </AuthBox>
  );
}

export function SignupPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '', confirmation: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (form.password.length < 8) return setError('密码至少需要 8 个字符。');
    if (form.password !== form.confirmation) return setError('两次密码不一致。');
    setBusy(true);
    setError('');
    const { data, error: signupError } = await supabase.auth.signUp({
      email: form.email.trim(),
      password: form.password,
      options: {
        data: { full_name: form.name.trim() },
        emailRedirectTo: absoluteSiteUrl('auth/callback?next=dashboard'),
      },
    });
    setBusy(false);
    if (signupError) {
      setError(signupError.message);
      return;
    }
    if (data.session) navigate('/dashboard', { replace: true });
    else setError('注册成功，请打开邮箱完成验证。');
  }

  return (
    <AuthBox>
      <h1>注册成员账号</h1>
      <p className="muted">请使用管理员已添加的邮箱注册。</p>
      {error && <div className={error.includes('注册成功') ? 'notice' : 'notice error'}>{error}</div>}
      <form onSubmit={submit} className="form-stack">
        <label>姓名<input className="input" required value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
        <label>邮箱<input className="input" type="email" required value={form.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
        <label>密码<input className="input" type="password" required value={form.password}
          onChange={(e) => setForm({ ...form, password: e.target.value })} /></label>
        <label>确认密码<input className="input" type="password" required value={form.confirmation}
          onChange={(e) => setForm({ ...form, confirmation: e.target.value })} /></label>
        <button className="btn full" disabled={busy}>{busy ? '注册中…' : '注册'}</button>
      </form>
      <p className="auth-footer"><Link to="/login">已有账号，返回登录</Link></p>
    </AuthBox>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: absoluteSiteUrl('auth/callback?next=reset'),
    });
    if (resetError) setError(resetError.message);
    else setMessage('密码恢复邮件已发送，请检查邮箱。');
  }

  return (
    <AuthBox>
      <h1>找回密码</h1>
      <p className="muted">输入账号邮箱，我们将发送恢复链接。</p>
      {message && <div className="notice">{message}</div>}
      {error && <div className="notice error">{error}</div>}
      <form className="form-stack" onSubmit={submit}>
        <label>邮箱<input className="input" type="email" required value={email}
          onChange={(e) => setEmail(e.target.value)} /></label>
        <button className="btn full">发送恢复邮件</button>
      </form>
      <p className="auth-footer"><Link to="/login">返回登录</Link></p>
    </AuthBox>
  );
}

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (password.length < 8) return setError('密码至少需要 8 个字符。');
    const { error: updateError } = await supabase.auth.updateUser({ password });
    if (updateError) return setError(updateError.message);
    setMessage('密码已更新，正在返回登录页…');
    await supabase.auth.signOut();
    setTimeout(() => navigate('/login', { replace: true }), 800);
  }

  return (
    <AuthBox>
      <h1>设置新密码</h1>
      <p className="muted">新密码至少 8 个字符。</p>
      {message && <div className="notice">{message}</div>}
      {error && <div className="notice error">{error}</div>}
      <form className="form-stack" onSubmit={submit}>
        <label>新密码<input className="input" type="password" required value={password}
          onChange={(e) => setPassword(e.target.value)} /></label>
        <button className="btn full">保存新密码</button>
      </form>
    </AuthBox>
  );
}

export function AuthCallbackPage() {
  const navigate = useNavigate();
  const [error, setError] = useState('');

  useEffect(() => {
    async function exchange() {
      const hashQuery = window.location.hash.split('?')[1] ?? '';
      const topParams = new URLSearchParams(window.location.search);
      const hashParams = new URLSearchParams(hashQuery);
      const params = topParams.get('code') ? topParams : hashParams;
      const code = params.get('code');
      const next = params.get('next');
      if (!code) {
        setError('验证链接无效或已过期。');
        return;
      }
      const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
      if (exchangeError) {
        setError(exchangeError.message);
        return;
      }
      window.history.replaceState({}, '', `${window.location.pathname}#/dashboard`);
      navigate(next === 'reset' ? '/reset-password' : '/dashboard', { replace: true });
    }
    void exchange();
  }, [navigate]);

  return (
    <AuthBox>
      <h1>验证账号</h1>
      {error ? <div className="notice error">{error}</div> : <p>正在验证登录链接…</p>}
      {error && <Link to="/login">返回登录</Link>}
    </AuthBox>
  );
}
