"use client";

/**
 * Trạng thái đăng nhập dùng chung cho cả app.
 *
 *   const { user, status, login, logout } = useAuth();
 *
 * - Mở trang: có token → gọi `/auth/me` lấy thông tin (status "loading" trong lúc chờ).
 * - Token hết hạn (đến giờ, hoặc API trả 401) → tự về "anonymous", `endReason = "expired"`.
 * - Đăng nhập / đăng xuất ở tab khác → tab này cập nhật theo.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { api } from "@/lib/api/client";
import type { TokenResponse, User } from "@/lib/api/types";
import { tokenStore } from "@/lib/auth/token";

export type AuthStatus = "loading" | "authenticated" | "anonymous" | "error";

export interface RegisterData {
  full_name: string;
  email: string;
  password: string;
  phone?: string | null;
}

interface AuthState {
  status: AuthStatus;
  user: User | null;
  /** Vì sao vừa thoát phiên: tự đăng xuất, hay token hết hạn */
  endReason: "logout" | "expired" | null;
  /** Trang đang mở lúc thoát phiên – guard chỉ dùng `endReason` khi vẫn ở đúng trang đó */
  endedAt: string | null;
  /** Lỗi khi lấy `/auth/me` (mất mạng…) – status "error" */
  error: unknown;
}

export interface AuthContextValue extends AuthState {
  isAdmin: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (data: RegisterData) => Promise<User>;
  logout: () => void;
  /** Tải lại thông tin người dùng (vd. sau lỗi mạng) */
  reload: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function here(): string | null {
  return typeof window === "undefined" ? null : window.location.pathname;
}

/** setTimeout tối đa ~24,8 ngày */
const MAX_TIMER_MS = 2 ** 31 - 1;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({
    status: "loading",
    user: null,
    endReason: null,
    endedAt: null,
    error: null,
  });
  /** Token mà state hiện tại đang ứng với – để bỏ qua sự kiện do chính tab này gây ra */
  const currentToken = useRef<string | null>(null);
  const loadSeq = useRef(0);

  const loadMe = useCallback(async () => {
    const token = tokenStore.get();
    currentToken.current = token;
    const seq = ++loadSeq.current;
    if (!token) {
      setState((s) => ({ ...s, status: "anonymous", user: null, error: null }));
      return;
    }
    setState((s) => ({ ...s, status: "loading", error: null }));
    try {
      const user = await api.get<User>("/api/v1/auth/me");
      if (seq !== loadSeq.current) return; // đã có lần tải mới hơn
      setState({ status: "authenticated", user, endReason: null, endedAt: null, error: null });
    } catch (error) {
      if (seq !== loadSeq.current) return;
      if (tokenStore.get() === null) {
        // 401: client đã xoá token
        currentToken.current = null;
        setState({ status: "anonymous", user: null, endReason: "expired", endedAt: here(), error: null });
      } else {
        setState({ status: "error", user: null, endReason: null, endedAt: null, error });
      }
    }
  }, []);

  // Lần đầu mở trang
  useEffect(() => {
    void loadMe();
  }, [loadMe]);

  // Token đổi: tab khác đăng nhập/đăng xuất, hoặc API trả 401 làm client xoá token
  useEffect(
    () =>
      tokenStore.subscribe(() => {
        const token = tokenStore.get();
        if (token === currentToken.current) return;
        if (token) {
          void loadMe();
        } else {
          currentToken.current = null;
          loadSeq.current++;
          setState((s) =>
            s.status === "anonymous"
              ? s
              : { status: "anonymous", user: null, endReason: "expired", endedAt: here(), error: null },
          );
        }
      }),
    [loadMe],
  );

  // Tự thoát đúng lúc token hết hạn
  useEffect(() => {
    if (state.status !== "authenticated") return;
    const expiresAt = tokenStore.expiresAt();
    if (expiresAt === null) return;
    const timer = setTimeout(() => tokenStore.clear(), Math.min(Math.max(expiresAt - Date.now(), 0), MAX_TIMER_MS));
    return () => clearTimeout(timer);
  }, [state.status, state.user]);

  const startSession = useCallback((res: TokenResponse) => {
    loadSeq.current++;
    currentToken.current = res.access_token;
    tokenStore.set(res.access_token, res.expires_in);
    setState({ status: "authenticated", user: res.user, endReason: null, endedAt: null, error: null });
    return res.user;
  }, []);

  const login = useCallback(
    async (email: string, password: string) =>
      startSession(
        await api.post<TokenResponse>("/api/v1/auth/login", { email, password }, { auth: false }),
      ),
    [startSession],
  );

  const register = useCallback(
    async (data: RegisterData) =>
      startSession(await api.post<TokenResponse>("/api/v1/auth/register", data, { auth: false })),
    [startSession],
  );

  const logout = useCallback(() => {
    loadSeq.current++;
    currentToken.current = null;
    // JWT không lưu phía server: đăng xuất = xoá token (backend B04)
    setState({ status: "anonymous", user: null, endReason: "logout", endedAt: here(), error: null });
    tokenStore.clear();
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      ...state,
      isAdmin: state.user?.role === "admin",
      login,
      register,
      logout,
      reload: () => void loadMe(),
    }),
    [state, login, register, logout, loadMe],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth phải dùng bên trong <AuthProvider>");
  return ctx;
}
