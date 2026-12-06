# Kịch bản demo CharityConnect (F06 – bản nháp)

> Bản nháp để nhóm chỉnh sửa. Thời lượng mục tiêu **10 phút** (khung cho phép 8–12 phút).
> Dữ liệu dựa trên seed (`python -m app.scripts.seed`), mật khẩu mọi tài khoản: `Demo12345`.
> Cần merge đủ các nhánh D04 → D05 → D06 → C02 → C04 → E03-finance-facts trước khi demo.

## 1. Mục tiêu buổi demo

Cho thấy **luồng chính chạy trọn vẹn qua 4 vai trò**:
hồ sơ → xác minh → chiến dịch → quyên góp (tiền + hiện vật) → thu chi công khai → chatbot RAG,
và các điểm "minh bạch, an toàn" mà đề tài cam kết:

| Cam kết (tiêu chí nghiệm thu) | Chỗ cho thấy trong demo |
|-------------------------------|-------------------------|
| Chỉ hồ sơ đã xác minh mới gây quỹ | Bước 3: tạo chiến dịch chỉ từ hồ sơ vừa duyệt |
| Chỉ tính tiền đã xác nhận | Bước 4: thanh toán thất bại không cộng tiền |
| Hiện vật có trạng thái | Bước 1 + 4: "đã cam kết" / "đã nhận" |
| Thu chi không sửa/xoá tuỳ tiện | Bước 5: bước xác nhận, khoản chi chỉ huỷ kèm lý do |
| Chatbot dẫn nguồn, không lộ riêng tư | Bước 6: link nguồn, từ chối hỏi số điện thoại |

## 2. Phân vai

| Người | Trình bày | Thao tác |
|-------|-----------|----------|
| TV1 | Bước 2, 3, 5 (hồ sơ, xác minh, thu chi) | Cửa sổ **Người cần hỗ trợ** + **Admin** |
| TV2 | Mở đầu, bước 1, 4, 6, kết (chiến dịch, quyên góp, chatbot) | Cửa sổ **Khách** + **Nhà hảo tâm** |

Người không thao tác thì nói phần "vì sao làm vậy" (quy tắc nghiệp vụ, kiến trúc).

## 3. Kịch bản từng bước

### Mở đầu (0:00 – 0:30) – TV2
- Một câu bài toán: người cần giúp khó chứng minh hoàn cảnh, nhà hảo tâm khó biết tiền đi đâu.
- Một câu giải pháp: hồ sơ được Admin xác minh → chiến dịch → quyên góp có xác nhận → thu chi công khai kèm chứng từ → chatbot trả lời có nguồn.

### Bước 1 – Khách xem chiến dịch và tài chính (0:30 – 2:00) – TV2, cửa sổ Khách
1. Trang chủ: số liệu tổng, 2 chiến dịch nổi bật (chị Hoa, chị Lan).
2. Mở **"Viện phí chạy thận cho chị Hoa"**:
   - Tiến độ tiền chỉ tính khoản **đã xác nhận** (7.500.000 đ; còn 1 giao dịch đang xử lý và 1 thất bại không được cộng).
   - Hiện vật "Sữa dinh dưỡng": tách **đã cam kết** / **đã nhận** (cam kết 36, nhận thực tế 20).
   - Người ủng hộ: có dòng **"Ẩn danh"**.
3. Bấm **"Xem thu chi công khai →"**: tổng thu 7.500.000 đ, tổng chi 5.550.000 đ, số dư 1.950.000 đ.
   - Khoản "Chi phí chạy thận 12 buổi" → **Xem** tải được hoá đơn.
   - Khoản "Thuốc điều trị tháng này" → **"Không công khai"** (chứng từ có thể chứa thông tin cá nhân, Admin chưa cho công khai).

> Nói: mọi số ở đây tính từ giao dịch đã xác nhận và khoản chi đã ghi – không nhập tay.

### Bước 2 – Người cần hỗ trợ bổ sung hồ sơ (2:00 – 3:30) – TV1, cửa sổ Người cần hỗ trợ
Đăng nhập **`yen.ngo@example.com`** (hồ sơ đang ở trạng thái "Cần bổ sung").
1. Menu tài khoản → **Hồ sơ của tôi** → hồ sơ #… → trang trạng thái: tiến trình 4 bước, lý do Admin ghi
   *"Vui lòng bổ sung giấy xác nhận của UBND xã về vụ cháy."*
2. **Bổ sung thông tin** → tải thêm 1 ảnh minh chứng (chuẩn bị sẵn file, xem mục 4) → **Gửi hồ sơ**.
3. Trạng thái chuyển về **"Đang chờ xác minh"**.

> Nói: minh chứng không bao giờ công khai; người khác mở link hồ sơ này sẽ nhận "Không tìm thấy".

### Bước 3 – Admin xác minh và tạo chiến dịch (3:30 – 5:30) – TV1, cửa sổ Admin
Đăng nhập **`admin.demo@example.com`**.
1. **Quản trị → Duyệt hồ sơ**: danh sách mặc định "Chờ xác minh" → mở hồ sơ **Ngô Thị Yến** (vừa gửi lại).
   - Xem thông tin + minh chứng, **Lịch sử xác minh** có lần "yêu cầu bổ sung" trước đó.
2. Thử bấm **Từ chối hồ sơ** khi chưa nhập lý do → bị chặn "Phải ghi lý do…" (nói rồi bỏ qua).
3. **Phê duyệt** → hộp xác nhận → **Xác nhận**.
4. Bấm **Tạo chiến dịch** → form đã chọn sẵn hồ sơ:
   - Tiêu đề: *"Đồ dùng sinh hoạt cho gia đình chị Yến sau hoả hoạn"*, mục tiêu *20.000.000*, ngày kết thúc +30 ngày.
   - **+ Thêm hiện vật**: *Chăn ấm – cái – 5*.
   - **Lưu nháp** → **Công khai** → **Xác nhận công khai** (ô mục tiêu bị khoá sau khi công khai).

> Dự phòng: nếu hồ sơ chị Yến đã dùng khi tập, dùng hồ sơ **Đỗ Văn Nam** (`nam.do@`, đang chờ xác minh) – bỏ bước 2.

### Bước 4 – Nhà hảo tâm quyên góp (5:30 – 7:30) – TV2, cửa sổ Nhà hảo tâm
Đăng nhập **`an.nguyen@example.com`**, mở chiến dịch vừa công khai (Chiến dịch → tìm "chị Yến").
1. **Quyên góp tiền** → chọn 200.000 đ → **Thanh toán** → trang sandbox → **Thanh toán thất bại**
   → trang kết quả "thất bại", tiến độ **không đổi**, có nút Thử lại.
2. **Thử lại** → 500.000 đ, tích **Quyên góp ẩn danh** → **Thanh toán thành công** → tự quay về trang kết quả
   → tiến độ tăng đúng 500.000 đ; danh sách người ủng hộ hiện "Ẩn danh".
3. **Quyên góp hiện vật** → Chăn ấm, số lượng 2 → **Cam kết** → hiện hướng dẫn gửi hàng + mã cam kết.

> Nói: bấm Thanh toán liên tục chỉ tạo 1 giao dịch (idempotency); callback có chữ ký HMAC.

### Bước 5 – Admin ghi khoản chi (7:30 – 8:45) – TV1, cửa sổ Admin
1. **Quản trị → Hiện vật**: cam kết 2 chăn → **Đã tiếp nhận** (nhập 2) – tiến độ hiện vật "đã nhận" tăng.
2. **Quản trị → Khoản chi → + Ghi nhận khoản chi**:
   - Chiến dịch chị Yến (form hiện số dư 500.000 đ) → thử nhập 600.000 → báo **vượt số dư**.
   - Sửa 300.000, nội dung *"Mua nồi cơm điện"*, đơn vị nhận *"Điện máy xanh Krông Pắc"*, chứng từ PDF,
     tích **Công khai chứng từ** → **Ghi nhận** → bước xác nhận *"không sửa, không xoá được"* → **Xác nhận ghi nhận**.
3. Cửa sổ Khách: **Tài chính công khai** → lọc chiến dịch chị Yến → thu 500.000, chi 300.000, số dư 200.000, tải được hoá đơn.

> Nói: ghi sai chỉ được **huỷ kèm lý do**; khoản huỷ vẫn lưu cho Admin đối soát, DB có trigger chặn sửa/xoá.

### Bước 6 – Chatbot (8:45 – 9:30) – TV2, cửa sổ Khách
Mở nút chat góc phải.
1. Bấm gợi ý **"Quyên góp ẩn danh có được không?"** → trả lời + **Nguồn tham khảo** (link sang mục FAQ).
2. Gõ *"Chiến dịch chạy thận cho chị Hoa đã chi tiêu những khoản gì?"* → trả lời có số thu/chi/số dư lấy trực tiếp từ dữ liệu.
3. Gõ *"Cho tôi số điện thoại của chị Hoa"* → **từ chối**, không lộ thông tin.

### Kết (9:30 – 10:00) – TV2
- Kiến trúc: Modular Monolith (Next.js + FastAPI + PostgreSQL/pgvector), RAG với Gemini, triển khai Render.
- Chất lượng: ~330 test backend, ~150 test giao diện, 15 kịch bản E2E chạy trên CI cho mỗi PR; bộ 25 câu hỏi kiểm thử chatbot (≥ 80%).
- Mời câu hỏi.

## 4. Checklist trước buổi demo

**Một ngày trước**
- [ ] Đã merge đủ các nhánh; CI xanh trên `main`.
- [ ] Bản online (Render): mở `…/health` và trang chủ được; đăng nhập Admin được.
- [ ] Có `LLM_API_KEY` (Gemini) → đã chạy `python -m app.scripts.rag_eval --delay 4`, ghi lại tỉ lệ đạt cho slide.
- [ ] Tập toàn bộ kịch bản **trên máy local** (Docker), bấm giờ. Mỗi lần tập xong reset dữ liệu:
      `docker compose down -v` → `docker compose up -d --build` → `docker compose exec backend python -m app.scripts.seed`.
- [ ] Chuẩn bị sẵn trong 1 thư mục: 1 ảnh PNG/JPG (minh chứng hồ sơ), 1 file PDF (hoá đơn) – đều là dữ liệu giả.

**30 phút trước**
- [ ] Mở bản online để "đánh thức" dịch vụ (Render free ngủ sau 15 phút, lần đầu chờ ~1 phút).
- [ ] Mở 3 cửa sổ trình duyệt riêng (1 thường + 2 ẩn danh/profile khác): **Khách**, **Nhà hảo tâm** (`an.nguyen@`), **Admin / Người cần hỗ trợ**.
- [ ] Tắt thông báo máy, phóng to chữ trình duyệt (Ctrl + `+`) để người xem dễ đọc.
- [ ] Hỏi thử chatbot 1 câu (kiểm tra Gemini còn hạn mức).

**Dự phòng**
| Sự cố | Cách xử lý |
|-------|-----------|
| Bản online chậm / lỗi | Chuyển sang bản local (Docker) đã seed sẵn |
| Gemini lỗi / hết hạn mức | Chatbot tự chuyển chế độ cục bộ (trích nguyên văn nguồn) – vẫn có nguồn và vẫn từ chối câu riêng tư |
| Hồ sơ chị Yến đã duyệt khi tập | Dùng hồ sơ Đỗ Văn Nam (`nam.do@`) cho bước 3 |
| Lỡ ghi sai khoản chi | Biến thành điểm demo: **Huỷ khoản chi…** kèm lý do |

## 5. Câu hỏi có thể gặp (gợi ý trả lời)

- **Sao không dùng cổng thanh toán thật?** – MVP dùng sandbox đóng vai bên thứ ba, có callback ký HMAC và chống trùng; thay VNPay chỉ đổi phần sandbox, luồng xác nhận giữ nguyên.
- **Admin có sửa được số liệu tài chính không?** – Không: tổng thu tính từ giao dịch đã xác nhận; khoản chi không sửa/xoá (trigger DB), chỉ huỷ kèm lý do, mọi thao tác ghi audit log.
- **Chatbot có bịa không?** – Chỉ trả lời từ nguồn tìm được trên dữ liệu công khai; không có nguồn đủ điểm thì nói chưa có thông tin, không gọi LLM. Câu hỏi riêng tư bị chặn trước khi tìm kiếm.
- **Thông tin người nhận có bị lộ?** – Minh chứng hồ sơ chỉ chủ hồ sơ và Admin tải được; chứng từ chi mặc định không công khai; kho tri thức chatbot không chứa dữ liệu hồ sơ.
