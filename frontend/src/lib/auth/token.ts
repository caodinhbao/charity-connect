/**
 * Lưu access token phía trình duyệt (localStorage) kèm thời điểm hết hạn.
 * JWT không lưu phía server: đăng xuất = xoá token (backend README – B04).
 *
 * Các tab khác / component khác nghe thay đổi qua `subscribe`.
 */

const KEY = "cc.auth";
const EVENT = "cc:auth-changed";

interface Stored {
  token: string;
  expiresAt: number; // epoch ms
}

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null; // chế độ riêng tư / bị chặn
  }
}

function read(): Stored | null {
  const raw = storage()?.getItem(KEY);
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as Stored;
    return typeof data.token === "string" && typeof data.expiresAt === "number" ? data : null;
  } catch {
    return null;
  }
}

function notify() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENT));
}

export const tokenStore = {
  /** Token còn hạn, hoặc null */
  get(): string | null {
    const data = read();
    if (!data) return null;
    if (Date.now() >= data.expiresAt) {
      this.clear();
      return null;
    }
    return data.token;
  },

  /** Thời điểm token hết hạn (epoch ms), hoặc null nếu chưa đăng nhập */
  expiresAt(): number | null {
    return read()?.expiresAt ?? null;
  },

  /** `expiresIn` tính bằng giây (trường `expires_in` của API đăng nhập) */
  set(token: string, expiresIn: number): void {
    const data: Stored = { token, expiresAt: Date.now() + expiresIn * 1000 };
    storage()?.setItem(KEY, JSON.stringify(data));
    notify();
  },

  clear(): void {
    const had = storage()?.getItem(KEY) != null;
    storage()?.removeItem(KEY);
    if (had) notify();
  },

  /** Nghe khi token đổi (cùng tab hoặc tab khác). Trả hàm huỷ. */
  subscribe(listener: () => void): () => void {
    if (typeof window === "undefined") return () => {};
    const onStorage = (e: StorageEvent) => e.key === KEY && listener();
    window.addEventListener(EVENT, listener);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(EVENT, listener);
      window.removeEventListener("storage", onStorage);
    };
  },
};
