<!--
Bộ FAQ / quy trình công khai cho chatbot (E05 – bản khởi đầu, TV2 bổ sung/sửa).
Mỗi mục "## " là một nguồn trích dẫn riêng (link /faq#<mã>). Dòng ngay sau tiêu đề
dạng `{#ma-muc}` đặt mã cố định cho link; thiếu thì tự sinh từ tiêu đề.
Sửa xong chạy: python -m app.scripts.rag_index
CHỈ ghi thông tin công khai – không ghi dữ liệu của người nhận hỗ trợ.
-->

## CharityConnect là gì?
{#gioi-thieu}

CharityConnect là nền tảng kết nối người có hoàn cảnh khó khăn đã được xác minh với các nhà hảo tâm.
Mỗi chiến dịch gây quỹ được lập từ một hồ sơ hoàn cảnh đã được quản trị viên kiểm tra.
Nhà hảo tâm có thể quyên góp bằng tiền hoặc hiện vật, và theo dõi tiến độ, thu chi công khai của từng chiến dịch.

## Làm sao để quyên góp tiền?
{#quyen-gop-tien}

1. Đăng nhập (bắt buộc đăng nhập mới quyên góp được).
2. Mở trang chi tiết chiến dịch đang gây quỹ và bấm "Quyên góp tiền".
3. Chọn mức gợi ý hoặc tự nhập số tiền, có thể ghi lời nhắn và chọn ẩn danh.
4. Bấm "Thanh toán" để sang cổng thanh toán, xác nhận thanh toán.
5. Hệ thống chuyển về trang kết quả với một trong ba trạng thái: đang xử lý, thành công hoặc thất bại.

Số tiền tối thiểu mỗi lần là 10.000 đồng, là số nguyên (VND). Phiên bản demo dùng cổng thanh toán giả lập (sandbox), không trừ tiền thật.

## Vì sao số tiền "đã nhận" của chiến dịch chưa tăng ngay?
{#tien-da-nhan}

Số "đã nhận" chỉ tính các giao dịch đã được cổng thanh toán xác nhận thành công.
Giao dịch đang xử lý hoặc thất bại không được cộng vào. Nếu thanh toán thất bại, bạn không bị tính tiền và có thể thử lại.
Gửi lại cùng một yêu cầu thanh toán hoặc cổng thanh toán báo trùng cũng không làm cộng tiền hai lần.

## Quyên góp ẩn danh có được không?
{#an-danh}

Có. Khi quyên góp, chọn "Quyên góp ẩn danh". Trong danh sách người ủng hộ công khai, tên bạn sẽ hiện là "Ẩn danh".
Hệ thống vẫn lưu thông tin để bạn xem lại trong Lịch sử quyên góp của mình.

## Quy trình quyên góp hiện vật như thế nào?
{#hien-vat}

1. Trên trang chiến dịch, bấm "Quyên góp hiện vật" và chọn món trong danh sách chiến dịch đang cần.
2. Nhập số lượng, cách gửi (mang đến điểm tiếp nhận hoặc gửi bưu điện), ngày dự kiến và ghi chú, rồi bấm "Cam kết".
3. Hệ thống ghi nhận cam kết và hiện hướng dẫn gửi hàng, kèm mã cam kết.
4. Khi nhận được hàng, ban tổ chức xác nhận "Đã tiếp nhận" với số lượng thực nhận.
5. Sau khi trao cho người nhận, ban tổ chức xác nhận "Đã bàn giao" kèm ảnh hoặc biên bản bàn giao.

Trên trang chiến dịch, tiến độ hiện vật tách rõ "đã cam kết" và "đã nhận". Bạn có thể huỷ cam kết khi hàng chưa được tiếp nhận.

## Hồ sơ hoàn cảnh được xác minh như thế nào?
{#xac-minh}

Người cần hỗ trợ đăng ký tài khoản, điền hồ sơ hoàn cảnh và tải lên giấy tờ minh chứng, sau đó gửi hồ sơ.
Quản trị viên xem xét và quyết định: duyệt, từ chối (có lý do) hoặc yêu cầu bổ sung thông tin.
Chỉ hồ sơ đã được duyệt mới được dùng để lập chiến dịch gây quỹ. Giấy tờ minh chứng không bao giờ được công khai.

## Chiến dịch kết thúc khi nào?
{#ket-thuc}

Chiến dịch tự kết thúc khi qua ngày kết thúc, hoặc quản trị viên có thể đóng sớm kèm lý do.
Chiến dịch đã kết thúc vẫn xem được nhưng không nhận quyên góp mới.
Chiến dịch đạt mục tiêu vẫn tiếp tục nhận quyên góp cho tới ngày kết thúc; thanh tiến độ có thể hiển thị trên 100%.

## Tiền quyên góp được sử dụng và công khai thế nào?
{#minh-bach}

Mỗi chiến dịch có phần thu chi công khai: tổng tiền đã nhận (chỉ giao dịch thành công) và các khoản chi kèm chứng từ.
Mọi thao tác quan trọng của quản trị viên đều được ghi nhật ký để đối soát.

## Thông tin cá nhân của người nhận hỗ trợ có được công khai không?
{#rieng-tu}

Không. Số căn cước, số điện thoại, địa chỉ chi tiết và giấy tờ minh chứng của người nhận hỗ trợ không được công khai và chatbot cũng không cung cấp.
Trang chiến dịch chỉ hiển thị phần mô tả công khai đã được quản trị viên kiểm duyệt.

## Tôi cần hỗ trợ thêm thì liên hệ ai?
{#lien-he}

Nếu câu hỏi chưa được giải đáp, vui lòng liên hệ quản trị viên của nền tảng. Với giao dịch cụ thể, hãy ghi kèm mã giao dịch hoặc mã cam kết hiện vật trong Lịch sử quyên góp.
