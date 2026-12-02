"use client";

import { useCallback, useEffect, useState } from "react";

export interface FetchState<T> {
  data: T | undefined;
  error: unknown;
  loading: boolean;
  /** Tải lại (nút "Thử lại") */
  reload: () => void;
}

/**
 * Gọi API khi `key` đổi; huỷ yêu cầu cũ (tránh kết quả về muộn ghi đè kết quả mới).
 * `key = null` → không gọi.
 *
 *   const { data, error, loading, reload } = useFetch(`campaign:${id}`, (s) => campaignsApi.get(id, s));
 */
export function useFetch<T>(
  key: string | null,
  fetcher: (signal: AbortSignal) => Promise<T>,
): FetchState<T> {
  const [state, setState] = useState<{ key: string | null; data?: T; error: unknown }>({
    key: null,
    error: null,
  });
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (key === null) return;
    const controller = new AbortController();
    setState((s) => ({ key: null, data: s.data, error: null })); // giữ dữ liệu cũ khi đang tải trang mới
    fetcher(controller.signal).then(
      (data) => !controller.signal.aborted && setState({ key, data, error: null }),
      (error) => !controller.signal.aborted && setState({ key, data: undefined, error }),
    );
    return () => controller.abort();
    // fetcher thường là hàm inline – chỉ chạy lại theo key/nonce
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, nonce]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return {
    data: state.data,
    error: state.error,
    loading: key !== null && state.key !== key && !state.error,
    reload,
  };
}
