import { useEffect } from 'react';
import { Toaster } from 'react-hot-toast';
import { ErrorBoundary } from './components/layout/ErrorBoundary';
import { AppRouter } from './routes/AppRouter';
import { useAuthStore } from './store/useAuthStore';

export default function App() {
  const initializeAuth = useAuthStore((s) => s.initialize);

  useEffect(() => {
    const cleanup = initializeAuth();
    return () => {
      cleanup?.();
    };
  }, [initializeAuth]);

  return (
    <ErrorBoundary>
      <AppRouter />
      <Toaster
        position="top-center"
        toastOptions={{
          duration: 3000,
          style: {
            borderRadius: '10px',
            background: '#0F172A',
            color: '#FFFFFF',
            fontSize: '13px',
            padding: '10px 14px',
          },
        }}
      />
    </ErrorBoundary>
  );
}
