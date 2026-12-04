import { Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { Loading } from './components/Common';
import { Shell } from './components/Shell';
import { AccessProvider } from './context/AccessContext';
import { useAuth } from './context/AuthContext';
import { AiPage } from './pages/AiPage';
import {
  AuthCallbackPage,
  ForgotPasswordPage,
  LoginPage,
  ResetPasswordPage,
  SignupPage,
} from './pages/AuthPages';
import { CompetitorsPage, PricingPage } from './pages/CompetitorPages';
import { DashboardPage } from './pages/DashboardPage';
import { DataPage } from './pages/DataPage';
import { MembersPage } from './pages/MembersPage';
import { HistoryPage, OptimizationPage } from './pages/OperationsPages';
import { RulesPage } from './pages/RulesPage';
import { SettingsPage } from './pages/SettingsPage';

function ProtectedLayout() {
  const { session, loading } = useAuth();
  if (loading) return <Loading label="正在检查登录状态…" />;
  if (!session) return <Navigate to="/login" replace />;
  return (
    <AccessProvider>
      <Shell />
    </AccessProvider>
  );
}

function HomeRedirect() {
  const { session, loading } = useAuth();
  if (loading) return <Loading />;
  return <Navigate to={session ? '/dashboard' : '/login'} replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<HomeRedirect />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/signup" element={<SignupPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/auth/callback" element={<AuthCallbackPage />} />
      <Route element={<ProtectedLayout />}>
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/data" element={<DataPage />} />
        <Route path="/ai" element={<AiPage />} />
        <Route path="/competitors" element={<CompetitorsPage />} />
        <Route path="/pricing" element={<PricingPage />} />
        <Route path="/optimization" element={<OptimizationPage />} />
        <Route path="/history" element={<HistoryPage />} />
        <Route path="/rules" element={<RulesPage />} />
        <Route path="/members" element={<MembersPage />} />
        <Route path="/settings" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
