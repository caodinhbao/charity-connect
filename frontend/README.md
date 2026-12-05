# Frontend – Next.js

Next.js 15 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · Vitest.

## Chạy

```bash
cd frontend
npm install
npm run dev          # http://localhost:3000  (backend chạy ở http://localhost:8000)
```

Địa chỉ backend lấy từ `NEXT_PUBLIC_API_URL` (mặc định `http://localhost:8000`). Muốn đổi: tạo `frontend/.env.local`:

```
NEXT_PUBLIC_API_URL=http://localhost:8000
```

| Lệnh | Việc |
|------|------|
| `npm run dev` | Chạy dev, tự tải lại |
| `npm run lint` | ESLint |
| `npm run typecheck` | Kiểm tra kiểu TypeScript |
| `npm test` | Test (Vitest + Testing Library) |
| `npm run build && npm start` | Chạy bản production |
| `npm run e2e` | E2E (Playwright): build production rồi chạy trên Chromium – xem mục E2E |

CI chạy đủ lint → typecheck → test → build cho mỗi PR.

**Xem bộ UI**: mở http://localhost:3000/ui khi chạy `npm run dev` (bản production trả 404).

## Cấu trúc

```
src/
├── app/                    # Trang (App Router): layout.tsx, page.tsx, not-found, error
│   ├── (auth)/login, register   # Đăng nhập / đăng ký
│   ├── account/            # Tài khoản của tôi; donations/ = lịch sử quyên góp (S-D03)
│   ├── campaigns/          # Danh sách (?q=&category=…), chi tiết /[id], /[id]/donate, /[id]/pledge
│   ├── donations/[id]/result   # Kết quả thanh toán (sandbox chuyển về đây)
│   ├── chat/, faq/         # Trợ lý hỏi đáp (E04), câu hỏi thường gặp
│   ├── admin/              # Khu Admin – layout.tsx chặn người không phải Admin; campaigns/ (S-C04–06), donations/, in-kind/ (S-D05, S-D07)
│   └── ui/                 # Trang tra cứu UI kit (chỉ dev)
├── components/
│   ├── auth/               # LoginForm, RegisterForm, RequireAuth (route guard)
│   ├── admin/              # AdminDonations, AdminInKind; campaigns/ = danh sách, tạo, sửa/công khai/đóng
│   ├── campaigns/          # CampaignCard, CampaignBrowser, CampaignDetail, NeededItems, DonorList
│   ├── donations/          # DonateForm, PledgeForm, DonationResult, DonationHistory
│   ├── chat/               # ChatPanel (dùng chung), ChatWidget (nút chat nổi)
│   ├── layout/             # Header (menu mobile), UserMenu, Footer, Container, nav.ts
│   └── ui/                 # UI kit dùng chung – import từ "@/components/ui"
└── lib/
    ├── api/client.ts       # API client: api.get/post/patch/put/delete, ApiError
    ├── api/types.ts        # Kiểu dùng chung: Page<T>, User, lỗi API…
    ├── api/campaigns.ts    # Kiểu + hàm gọi API chiến dịch, người ủng hộ
    ├── api/donations.ts    # Quyên góp tiền + hiện vật: kiểu, API, idempotency key, kiểm tra số tiền
    ├── useFetch.ts         # useFetch(key, fetcher): data/error/loading/reload, tự huỷ yêu cầu cũ
    ├── auth/AuthProvider.tsx  # useAuth(): user, status, login, register, logout
    ├── auth/redirect.ts    # safeNext (chống open redirect), loginUrl
    ├── auth/token.ts       # Lưu access token (localStorage, có hạn)
    ├── campaignForm.ts     # Form chiến dịch: kiểm tra (khớp backend), chỉ gửi trường đã đổi
    ├── format.ts           # formatVND, formatDate, formatDateTime, formatPercent
    └── cn.ts               # Ghép className
```

Thêm trang: tạo `src/app/<đường-dẫn>/page.tsx`. Thêm vào menu: sửa `components/layout/nav.ts`.

## Gọi API

```ts
import { api, isApiError } from "@/lib/api/client";
import type { Page } from "@/lib/api/types";

const page = await api.get<Page<Campaign>>("/api/v1/campaigns", {
  query: { q: "viện phí", page: 2 },          // giá trị rỗng/undefined tự bỏ
});
await api.post("/api/v1/profiles", { full_name: "B" });
await api.post(`/api/v1/profiles/${id}/documents`, formData);   // upload: truyền FormData
await api.post("/api/v1/auth/login", body, { auth: false });   // không gửi token
```

- Tự gắn `Authorization: Bearer <token>` khi đã đăng nhập (`tokenStore.set(token, expires_in)`).
- Mọi lỗi ném `ApiError` với `status`, `code` (khớp mã backend: `profile_not_editable`, `campaign_not_accepting`…), `message` tiếng Việt, `details`.
- Lỗi 422 → `err.fieldErrors` = `{ "email": "…", "needed_items.0.quantity": "…" }` để hiện dưới từng ô.
- Mất mạng → `code: "network_error"`, quá 20 giây → `"timeout"`; 401 → tự xoá token.
- Đường dẫn backend trả về (`payment_url`, `cover_url`) → `absoluteApiUrl(path)`.

## Đăng nhập & phân quyền (B05)

```tsx
import { useAuth } from "@/lib/auth/AuthProvider";
import { RequireAuth } from "@/components/auth/RequireAuth";

const { user, status, isAdmin, logout } = useAuth();   // status: loading | authenticated | anonymous | error

// Trang cần đăng nhập (C02 hồ sơ, D03 lịch sử quyên góp…)
export default function MyProfilesPage() {
  return <RequireAuth><MyProfiles /></RequireAuth>;
}
```

- **Trang Admin**: đặt dưới `src/app/admin/…` – `admin/layout.tsx` đã bọc `<RequireAuth role="admin">`, không cần làm gì thêm.
- Chưa đăng nhập → chuyển sang `/login?next=<trang đang mở>`, đăng nhập xong quay lại đúng trang. `next` chỉ nhận đường dẫn nội bộ (`safeNext`).
- Token hết hạn (đến giờ, hoặc API trả 401) → tự thoát, trang cần đăng nhập chuyển sang `/login?reason=expired` (hiện "Phiên đăng nhập đã hết hạn").
- Đăng xuất = xoá token (JWT không lưu phía server); đang ở trang cần đăng nhập thì về trang chủ. Đăng nhập/đăng xuất ở tab khác → tab này cập nhật theo.
- Mất mạng khi kiểm tra đăng nhập → báo lỗi + nút "Thử lại", **không** xoá token.
- Thêm link vào menu người dùng (Tài khoản của tôi, Quản trị…): sửa `accountLinks` trong `components/layout/UserMenu.tsx`.
- Guard chỉ là lớp giao diện: quyền thật do backend kiểm tra ở mọi API (NFR-SEC-02). Không đặt dữ liệu riêng tư trong server component của trang Admin – lấy qua API kèm token.

## Luồng quyên góp (D03)

- **Tiền**: `/campaigns/[id]/donate` → `POST /donations` → chuyển sang trang sandbox (`payment_url`) → sandbox tự quay về `/donations/[id]/result` → trang này hỏi lại trạng thái 2 giây/lần (tối đa ~1 phút) và hiện *Đang xử lý / Thành công / Thất bại*.
- **Chống tạo trùng**: mỗi nội dung quyên góp có một `idempotency_key`; bấm lại hay thử lại sau lỗi mạng gửi **cùng** key (backend trả giao dịch cũ). Đổi số tiền/lời nhắn → key mới.
- **Hiện vật**: `/campaigns/[id]/pledge` (`?item=<id>` chọn sẵn món) → hiện hướng dẫn gửi hàng.
- **Lịch sử**: `/account/donations` (tab Tiền / Hiện vật – `?tab=in-kind`): tiếp tục thanh toán giao dịch còn chờ, huỷ cam kết còn chờ, tải minh chứng bàn giao.
- **Admin**: `/admin/donations` (lọc, xem chi tiết), `/admin/in-kind` (tiếp nhận, bàn giao kèm minh chứng, huỷ cam kết quá hạn).

## Chatbot (E04)

- Nút 💬 nổi ở mọi trang (trừ `/chat`, `/admin`) và trang `/chat` đầy đủ – cùng `ChatPanel` + hook `useChat` (`lib/chat/useChat.ts`).
- Lịch sử chỉ lưu trong `sessionStorage` của tab (đóng tab là mất); server không lưu (BR-R04).
- Trạng thái: câu hỏi gợi ý, "Đang trả lời…", lỗi + "Thử lại" (gửi lại đúng câu hỏi), từ chối câu hỏi riêng tư, nguồn tham khảo có link (`/faq#…`, `/campaigns/<id>`).
- Câu hỏi ≤ 500 ký tự; Enter gửi, Shift+Enter xuống dòng.

## E2E (F02 – Playwright)

Thư mục `e2e/`, cấu hình `playwright.config.ts`. Cần backend chạy ở `http://localhost:8000` (đổi bằng `E2E_API_URL`) và **đã seed**:

```bash
docker compose up -d db backend
docker compose exec backend python -m app.scripts.seed
cd frontend
npx playwright install chromium   # lần đầu
npm run e2e                        # build + chạy; đã build rồi thì: npm run e2e:run
npx playwright show-report         # xem báo cáo (khi chạy trên CI: tải artifact playwright-report)
```

| File | Kịch bản |
|------|----------|
| `public.spec.ts` | Khách: trang chủ → lọc → chi tiết (tiến độ hiện vật, ẩn danh); bắt đăng nhập rồi quay lại; chặn trang Admin; chatbot có nguồn + từ chối hỏi riêng tư |
| `donation.spec.ts` | Đăng ký → quyên góp → sandbox thành công → tiến độ tăng đúng số tiền; thất bại không cộng tiền + thử lại; bấm liên tục chỉ 1 giao dịch |
| `in-kind.spec.ts` | Cam kết → Admin tiếp nhận (nhận thiếu) → bàn giao (bắt buộc minh chứng) → nhà hảo tâm thấy + tải minh chứng |
| `admin-campaign.spec.ts` | Admin tạo chiến dịch từ hồ sơ đã duyệt → nháp khách không thấy → công khai (khoá mục tiêu) → khách thấy → đóng |

Test tự tạo tài khoản/chiến dịch riêng (tên có mã ngẫu nhiên), luôn đóng chiến dịch đã tạo → chạy lại được; nhưng **thêm dữ liệu test vào DB – đừng chạy trên DB dùng để demo**.

## UI kit

```tsx
import { Button, FormField, Input, ErrorAlert, StatusBadge, ProgressBar, useToast } from "@/components/ui";

<FormField label="Email" required error={errors.email}>
  <Input name="email" type="email" />
</FormField>
<Button type="submit" loading={submitting} block>Gửi</Button>
<ErrorAlert error={error} onRetry={reload} />
<StatusBadge status="need_more_info" />        // → "Cần bổ sung" màu vàng
<ProgressBar percent={campaign.progress_percent} />   // > 100% vẫn hiện số thật

const toast = useToast();
toast.success("Đã gửi hồ sơ"); toast.error(err);
```

| Thành phần | Dùng cho |
|-----------|----------|
| `Button`, `ButtonLink` | 5 kiểu (`primary`, `secondary`, `outline`, `ghost`, `danger`), 3 cỡ, `loading` chống bấm 2 lần, `block` |
| `FormField` + `Input`/`Textarea`/`Select`/`Checkbox` | Nhãn, dấu `*`, gợi ý, lỗi dưới ô; tự gắn `id`, `aria-invalid`, `aria-describedby` |
| `Alert`, `ErrorAlert` | Thông báo trong trang (info/success/warning/error), lỗi có nút "Thử lại" |
| `useToast` | Thông báo nổi ngắn sau thao tác |
| `StatusBadge`, `Badge` | Nhãn tiếng Việt + màu cho **mọi** trạng thái backend (`STATUS` trong `Badge.tsx`) |
| `Card`, `CardHeader`, `CardBody`, `EmptyState` | Khung nội dung, trạng thái rỗng |
| `Spinner`, `LoadingBlock` | Đang tải |
| `Pagination` | Dùng với `Page<T>`; mobile hiện gọn "3 / 10" |
| `ProgressBar` | Tiến độ gây quỹ |

Màu thương hiệu, màu chữ, viền… khai báo ở `src/app/globals.css` (`--color-brand-*`, `ink`, `muted`, `line`) – dùng qua class `bg-brand-600`, `text-muted`, `border-line`.

**Trạng thái tải / rỗng / lỗi** (NFR-USA-02): mỗi trang gọi API phải có đủ 3 trạng thái – `LoadingBlock`, `EmptyState`, `ErrorAlert`. Cần hiệu ứng tải khi chuyển trang thì thêm `loading.tsx` **trong thư mục của trang đó** (không đặt ở `app/` gốc: sẽ làm `notFound()` trả mã 200 thay vì 404).

## Responsive

Thiết kế mobile-first, kiểm tra từ 360 px (NFR-USA-01). Header < 768 px chuyển sang nút ☰. Dùng tiền tố `sm:` (≥ 640), `md:` (≥ 768), `lg:` (≥ 1024).

## Docker

`docker compose up -d --build` ở gốc repo chạy cả db + backend + frontend (http://localhost:3000). `NEXT_PUBLIC_API_URL` được nhúng vào JS **lúc build** – đổi thì phải build lại image.

## Ghi chú bảo mật thư viện

- `overrides.postcss` trong `package.json`: ép Next dùng PostCSS đã vá (bản Next kèm theo có lỗ hổng). `npm audit --omit=dev` = 0 lỗ hổng.
- Vitest 3.x còn 2 cảnh báo mức trung bình chỉ ảnh hưởng chế độ UI/browser của Vitest (dự án chỉ chạy `vitest run`, không mở server). Bản vá ở Vitest 4 hiện gặp lỗi cài đặt của npm 10.9 – nâng khi npm sửa.
