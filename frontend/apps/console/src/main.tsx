import { StrictMode, Suspense, lazy, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { App as AntApp } from 'antd';
import { createBrowserRouter, RouterProvider, useLocation, useNavigate } from 'react-router-dom';
import { ThemeProvider } from '@daos/app-shell';
import { SkeletonCard } from '@daos/ui';
import './app.css';
import { AUTH_EXPIRED_EVENT, api, tokenStore } from './api';
import { parseRoute } from './routing/routes';

const LoginPage = lazy(() =>
  import('./shell/LoginPage').then((module) => ({ default: module.LoginPage }))
);
const ModelerPage = lazy(() =>
  import('./shell/ModelerPage').then((module) => ({ default: module.ModelerPage }))
);
const AppRunShell = lazy(() =>
  import('./shell/AppRunShell').then((module) => ({ default: module.AppRunShell }))
);

/** 应用启动/懒加载占位：骨架屏保持页面版式稳定，替代全屏 Spin。 */
function loadingShell() {
  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24
      }}
    >
      <div style={{ width: 'min(720px, 100%)' }}>
        <SkeletonCard avatar rows={4} />
      </div>
    </div>
  );
}

type AuthState = 'checking' | 'authenticated' | 'anonymous';

function Console() {
  const [auth, setAuth] = useState<AuthState>(() =>
    tokenStore.get() ? 'checking' : 'anonymous'
  );
  const [displayName, setDisplayName] = useState<string>();
  const location = useLocation();
  const navigate = useNavigate();
  const isLoginPath = location.pathname === '/login';
  // /app/... 运行态（含裸地址 /apps/:appId）走独立运行外壳，脱离控制台布局。
  const isRunRoute = parseRoute(location)?.key === 'run';
  const nextTarget = new URLSearchParams(location.search).get('next');

  // 未登录：统一跳到登录页 /login，并用 next 记住来时地址（登录后原位恢复）。
  useEffect(() => {
    if (auth !== 'anonymous' || isLoginPath) return;
    const target = location.pathname === '/' ? '/apps' : location.pathname + location.search;
    navigate(`/login?next=${encodeURIComponent(target)}`, { replace: true });
  }, [auth, isLoginPath, location, navigate]);

  // 已登录访问登录页：回目标页（缺省应用列表）。
  useEffect(() => {
    if (auth !== 'authenticated' || !isLoginPath) return;
    navigate(nextTarget && nextTarget.startsWith('/') ? nextTarget : '/apps', { replace: true });
  }, [auth, isLoginPath, nextTarget, navigate]);

  useEffect(() => {
    const expire = () => {
      tokenStore.clear();
      setAuth('anonymous');
    };
    window.addEventListener(AUTH_EXPIRED_EVENT, expire);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, expire);
  }, []);

  useEffect(() => {
    if (auth !== 'checking') return;
    let cancelled = false;
    api
      .me()
      .then((info) => {
        if (!cancelled) {
          setDisplayName(info.displayName);
          setAuth('authenticated');
        }
      })
      .catch(() => {
        if (cancelled) return;
        tokenStore.clear();
        setAuth('anonymous');
      });
    return () => {
      cancelled = true;
    };
  }, [auth]);

  const logout = async () => {
    try {
      await api.logout();
    } catch {
      // 会话可能已过期，本地令牌仍需清除
    } finally {
      tokenStore.clear();
      setDisplayName(undefined);
      setAuth('anonymous');
    }
  };

  return (
    <ThemeProvider>
      <AntApp>
        <Suspense fallback={loadingShell()}>
          {auth === 'checking' ? (
            loadingShell()
          ) : isLoginPath ? (
            // 已登录访问 /login 时上方 effect 会立即回跳，这里短暂渲染登录页。
            <LoginPage onLoggedIn={() => setAuth('authenticated')} />
          ) : auth === 'authenticated' ? (
            isRunRoute ? (
              <AppRunShell onLogout={logout} displayName={displayName} />
            ) : (
              <ModelerPage onLogout={logout} displayName={displayName} />
            )
          ) : (
            // 未登录的其他地址：effect 正在跳 /login，先渲染登录页避免骨架屏闪烁。
            <LoginPage onLoggedIn={() => setAuth('authenticated')} />
          )}
        </Suspense>
      </AntApp>
    </ThemeProvider>
  );
}

/**
 * 单条 catch-all 路由：路径解析在 ModelerPage 内的 parseRoute 完成，
 * 避免 data router 按 route id 重挂载导致草稿状态丢失。
 */
const router = createBrowserRouter([{ path: '*', element: <Console /> }]);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>
);
