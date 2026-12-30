/** Menangkap error render: dicatat (Console + server) dan menampilkan layar pemulihan, bukan layar putih. */
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { logError } from '../lib/log';

export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    logError('render', error, { komponen: info.componentStack?.split('\n').slice(0, 6).join(' ← ').trim() });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-card">
          <h1 className="text-lg font-semibold text-slate-900">Terjadi kesalahan</h1>
          <p className="mt-2 text-sm text-slate-600">Halaman gagal ditampilkan. Data yang sudah tersimpan aman. Muat ulang halaman; kalau terulang, laporkan ke admin.</p>
          <p className="mt-3 break-words rounded-lg bg-slate-50 px-3 py-2 font-mono text-xs text-slate-500">{this.state.error.message}</p>
          <button
            type="button"
            onClick={() => location.reload()}
            className="mt-4 h-11 w-full rounded-xl bg-brand-600 text-sm font-semibold text-white hover:bg-brand-700"
          >
            Muat ulang
          </button>
        </div>
      </div>
    );
  }
}
