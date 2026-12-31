import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface Props {
  children?: ReactNode;
  inline?: boolean;
}

function clearAccountSessionKeys(): void {
  try {
    const uid = localStorage.getItem("levelup_active_uid") || localStorage.getItem("levelup_active_namespace") || "guest";
    const prefix = uid && uid !== "guest" ? `${uid}_` : "guest_";
    const keysToRemove: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (k && (k.startsWith(prefix) || k === "missedDayInputs")) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => sessionStorage.removeItem(k));
  } catch {
    // ignore storage errors
  }
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public props: Props;
  public state: State = {
    hasError: false,
    error: null
  };
  
  constructor(props: Props) {
    super(props);
  }

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      const wrapperClass = this.props.inline
        ? "min-h-[55vh] rounded-3xl border border-rose-500/25 dark:bg-[#060b13] bg-slate-50 flex flex-col items-center justify-center p-6 text-center"
        : "fixed inset-0 dark:bg-[#060b13] bg-slate-50 flex flex-col items-center justify-center p-6 text-center z-[10000]";
      return (
        <div className={wrapperClass}>
          <AlertTriangle className="w-16 h-16 dark:text-rose-400 text-rose-700 mb-6 drop-shadow-md animate-bounce" />
          <h1 className="text-2xl sm:text-3xl font-black dark:text-white text-slate-900 tracking-widest uppercase mb-4">
            System Interface Interrupted
          </h1>
          <p className="dark:text-slate-400 text-slate-600 font-mono mb-6 max-w-md text-sm">
            An unexpected error occurred during rendering. Your study progression data is preserved in local storage.
          </p>
          {this.state.error && (
            <div className="mb-6 p-3 bg-rose-950/30 border border-rose-800/40 rounded-lg max-w-lg w-full text-left overflow-auto max-h-32 text-xs font-mono text-rose-300">
              {this.state.error.message || String(this.state.error)}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              onClick={() => {
                try {
                  const uid = localStorage.getItem("levelup_active_uid") || localStorage.getItem("levelup_active_namespace") || "guest";
                  const candidates = [uid && uid !== "guest" ? `jee_tracker_state_${uid}` : "jee_tracker_state_guest", "jee_tracker_state"];
                  const key = candidates.find((k) => Boolean(localStorage.getItem(k)));
                  if (key) {
                    const stateStr = localStorage.getItem(key);
                    if (stateStr) {
                      const parsed = JSON.parse(stateStr);
                      if (Array.isArray(parsed.todos)) {
                        parsed.todos = parsed.todos.map((t: any) => {
                          if (!t || typeof t !== 'object') return t;
                          if (t.startTime && (String(t.startTime).includes("NaN") || isNaN(new Date(t.startTime).getTime()))) {
                            delete t.startTime;
                          }
                          if (t.endTime && (String(t.endTime).includes("NaN") || isNaN(new Date(t.endTime).getTime()))) {
                            delete t.endTime;
                          }
                          if (t.dateScheduled && String(t.dateScheduled).includes("NaN")) {
                            delete t.dateScheduled;
                          }
                          return t;
                        });
                        localStorage.setItem(key, JSON.stringify(parsed));
                      }
                    }
                  }
                } catch (e) {
                  console.error("Auto repair error:", e);
                }
                clearAccountSessionKeys();
                window.location.reload();
              }}
              className="flex items-center gap-2 bg-emerald-600/30 hover:bg-emerald-600/40 dark:text-emerald-300 text-emerald-800 px-5 py-2.5 rounded-lg border border-emerald-500/40 font-mono font-bold text-sm transition-all shadow-md"
            >
              <RefreshCw className="w-4 h-4" />
              AUTO-REPAIR & RESTORE
            </button>
            <button
              onClick={() => window.location.reload()}
              className="flex items-center gap-2 bg-rose-600/20 hover:bg-rose-600/30 dark:text-rose-400 text-rose-700 px-5 py-2.5 rounded-lg border border-rose-500/30 font-mono font-bold text-sm transition-all"
            >
              <RefreshCw className="w-4 h-4" />
              RELOAD APP
            </button>
            <button
              onClick={() => {
                try {
                  clearAccountSessionKeys();
                  const uid = localStorage.getItem("levelup_active_uid") || localStorage.getItem("levelup_active_namespace") || "guest";
                  const candidates = [uid && uid !== "guest" ? `jee_tracker_state_${uid}` : "jee_tracker_state_guest", "jee_tracker_state"];
                  const key = candidates.find((k) => Boolean(localStorage.getItem(k)));
                  if (key) {
                    const stateStr = localStorage.getItem(key);
                    if (stateStr) {
                      const parsed = JSON.parse(stateStr);
                      if (Array.isArray(parsed.todos)) {
                        const now = Date.now();
                        parsed.todos = parsed.todos.map((t: any) =>
                          t && String(t.startTime).includes("NaN")
                            ? { ...t, isDeleted: true, deletedAt: now, updatedAt: now }
                            : t,
                        );
                        localStorage.setItem(key, JSON.stringify(parsed));
                      }
                    }
                  }
                } catch (e) {}
                window.location.reload();
              }}
              className="flex items-center gap-2 bg-slate-800 hover:bg-slate-700 text-slate-200 px-5 py-2.5 rounded-lg border border-slate-600 font-mono font-bold text-sm transition-all"
            >
              CLEAR SESSION & RESTART
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
