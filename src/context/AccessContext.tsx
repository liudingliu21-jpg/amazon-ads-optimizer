import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { FEATURES, type AccessContextValue, type FeatureKey } from '../lib/features';
import { supabase } from '../lib/supabase';
import { useAuth } from './AuthContext';

type AccessValue = {
  access: AccessContextValue | null;
  loading: boolean;
  error: string;
  refresh: () => Promise<void>;
};

const AccessContext = createContext<AccessValue>({
  access: null,
  loading: true,
  error: '',
  refresh: async () => undefined,
});

type AccessPayload = {
  membership: {
    workspace_id: string;
    role: AccessContextValue['role'];
    data_scope: AccessContextValue['dataScope'];
  };
  workspace: { id: string; name: string };
  permissions: Record<string, boolean>;
};

export function AccessProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const [access, setAccess] = useState<AccessContextValue | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    if (!session) {
      setAccess(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');
    let { data, error: rpcError } = await supabase.rpc('get_my_access_context');

    if (!rpcError && !data) {
      await supabase.rpc('accept_my_invitations');
      ({ data, error: rpcError } = await supabase.rpc('get_my_access_context'));
    }

    if (rpcError) {
      setError(rpcError.message);
      setAccess(null);
      setLoading(false);
      return;
    }
    if (!data) {
      setAccess(null);
      setLoading(false);
      return;
    }

    const payload = data as AccessPayload;
    const permissions = Object.fromEntries(
      FEATURES.map((feature) => [feature.key, false]),
    ) as Record<FeatureKey, boolean>;
    for (const [key, enabled] of Object.entries(payload.permissions ?? {})) {
      if (key in permissions) permissions[key as FeatureKey] = enabled === true;
    }

    setAccess({
      workspaceId: payload.membership.workspace_id,
      workspaceName: payload.workspace.name,
      role: payload.membership.role,
      dataScope: payload.membership.data_scope,
      permissions,
    });
    setLoading(false);
  }, [session]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return (
    <AccessContext.Provider value={{ access, loading, error, refresh }}>
      {children}
    </AccessContext.Provider>
  );
}

export function useAccess() {
  return useContext(AccessContext);
}
