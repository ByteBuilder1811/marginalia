import { useCallback, useEffect, useRef, useState } from "react";

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = init?.body && !(init.body instanceof FormData) ? { "Content-Type": "application/json" } : undefined;
  let res: Response;
  try {
    res = await fetch(`/api${path}`, { ...init, headers });
  } catch {
    throw new Error("The Marginalia API is not reachable. Check that the backend is running.");
  }
  if (res.status === 401 && !path.startsWith("/auth/")) window.dispatchEvent(new Event("ct-unauth"));
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    const detail = body?.detail;
    throw new Error(typeof detail === "string" ? detail : Array.isArray(detail) ? "Some fields are invalid." : `Request failed (${res.status}).`);
  }
  return res.json();
}

export const send = <T,>(path: string, body?: unknown, method = "POST") =>
  api<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });

/** Fetch with loading, error and optional polling. Stale responses are ignored. */
export function useApi<T>(path: string | null, pollMs?: (data: T) => number | false) {
  const [state, set] = useState<{ path: string | null; data?: T; error?: string }>({ path: null });
  const [tick, setTick] = useState(0);
  const poll = useRef(pollMs);
  poll.current = pollMs;
  useEffect(() => {
    if (!path) return;
    let live = true;
    let timer: number | undefined;
    api<T>(path).then(
      (data) => {
        if (!live) return;
        set({ path, data });
        const wait = poll.current?.(data);
        if (wait) timer = window.setTimeout(() => setTick((t) => t + 1), wait);
      },
      (e: Error) => live && set((s) => ({ path, data: s.path === path ? s.data : undefined, error: e.message })),
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [path, tick]);
  const current = state.path === path;
  return {
    data: current ? state.data : undefined,
    error: current ? state.error : undefined,
    loading: !current,
    reload: useCallback(() => setTick((t) => t + 1), []),
  };
}
