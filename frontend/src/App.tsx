import { useEffect, useState } from 'react';
import { fetchHealth, type HealthResponse } from './lib/api';

export default function App() {
  const [health, setHealth] = useState<HealthResponse['data'] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchHealth()
      .then((res) => setHealth(res.data))
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Unable to reach backend API');
      });
  }, []);

  return (
    <main className="min-h-screen flex items-center justify-center p-6">
      <div className="w-full max-w-xl rounded-2xl bg-white p-8 shadow-sm border border-slate-200">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Block Pages</h1>
          <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700">
            Phase 1 Setup
          </span>
        </div>

        <p className="mt-2 text-sm text-slate-600">
          Modular block-based content management system with RBAC, nested toggles, fractional
          ordering, optimistic locking, revision history, and real-time SSE updates.
        </p>

        <section className="mt-6 rounded-xl bg-slate-50 p-4 border border-slate-200">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Backend Health Check
          </h2>

          {health && (
            <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-slate-500">Status</dt>
                <dd className="font-semibold text-emerald-600">{health.status}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Database</dt>
                <dd className="font-medium text-slate-800">{health.database}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Environment</dt>
                <dd className="font-medium text-slate-800">{health.environment}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Uptime</dt>
                <dd className="font-medium text-slate-800">{health.uptimeSeconds}s</dd>
              </div>
            </dl>
          )}

          {error && (
            <p className="mt-3 text-sm text-amber-700">
              Backend not reachable yet ({error}). Start the backend server on port 4000 to verify
              connectivity.
            </p>
          )}

          {!health && !error && (
            <p className="mt-3 text-sm text-slate-500">Checking backend health...</p>
          )}
        </section>
      </div>
    </main>
  );
}
