# Kế hoạch refactor UI/UX — Voice Calendar Agent

## Mục tiêu

Làm lại giao diện desktop theo đúng vai trò của sản phẩm: một trợ lý lịch bằng tiếng Việt,
ưu tiên thao tác nhanh bằng câu lệnh và giọng nói. Không mở rộng sang các tính năng của
ứng dụng web tham chiếu như lưới tuần/tháng, nhiều tài khoản, Outlook, khách mời hay Zoom.

## Căn cứ

- Báo cáo định kỳ 2: FR-14 (lịch sử) và FR-15 (cài đặt) mới hoàn thành một phần ở desktop.
- FR-16 (wake word/chạy nền) vẫn để sau MVP theo `AGENTS.md`.
- Mã hiện tại đã có luồng đăng nhập, chat, lệnh mẫu, voice activity, xác nhận và thẻ sự kiện.
- Thiết kế hệ thống trong `design-system/tr-l-l-ch-n-i/MASTER.md`.

## Hướng thiết kế

- **Bố cục:** app shell ba vùng nhẹ: thanh đầu trang (thương hiệu, kết nối, theme), khu hội
  thoại chính, dock thao tác giọng nói/lệnh ở đáy. Không biến app thành bản sao lịch web.
- **Ngôn ngữ:** tất cả copy hiển thị bằng tiếng Việt; bỏ câu lệnh mẫu tiếng Anh và các nhãn
  kỹ thuật không cần thiết. Tên API/intent nội bộ không thay đổi.
- **Màu:** nền xanh ngọc rất nhạt ở theme sáng và than xanh ở theme tối; teal là hành động
  chính, cam là cảnh báo/chờ xác nhận, đỏ chỉ cho lỗi/phá huỷ.
- **Chữ:** ưu tiên Be Vietnam Pro nếu máy có sẵn, fallback Noto Sans/system; cỡ chữ cơ bản
  tối thiểu 14px, line-height thoáng, không dùng chữ in hoa để trang trí.
- **Tương tác:** focus nhìn thấy, nút tối thiểu 40px, phản hồi loading rõ, tôn trọng
  `prefers-reduced-motion`. Theme là lựa chọn rõ ràng và lưu ở localStorage.

## Phạm vi triển khai đợt này

1. Thay token và layout CSS “paper and ink” bằng design system phẳng, hỗ trợ sáng/tối chủ động.
2. Làm mới Header thành thanh điều hướng rõ trạng thái kết nối và nút đổi theme.
3. Làm mới chat, thẻ sự kiện, confirmation card, voice dock và command composer theo cùng hệ
   thống khoảng cách/bán kính/trạng thái.
4. Xóa copy tiếng Anh khỏi câu lệnh mẫu và hint giao diện.
5. Thêm trạng thái rỗng, loading, lỗi và disabled dễ hiểu; giữ nguyên API/IPC và business logic.
6. Thêm kiểm thử UI tĩnh cho theme/copy nếu hạ tầng test hiện có cho phép.

## Ngoài phạm vi

- Wake word, system tray, background listening, streaming và ngắt lời bằng giọng nói.
- Lưới lịch tuần/tháng, nhiều tài khoản, Outlook, khách mời, nhắc lịch, lặp lại, Zoom.
- Tự ý thay đổi backend, schema, OAuth scope hoặc giao thức IPC.

## Kiểm chứng và bàn giao

1. `pnpm typecheck`.
2. `pnpm test` và các E2E hiện có nếu môi trường cho phép.
3. `pnpm build`.
4. Chạy app và kiểm tra tối thiểu theme sáng/tối, chưa đăng nhập, đã đăng nhập, đang xử lý,
   confirmation, lỗi backend và kích thước cửa sổ hẹp/rộng.
5. Chỉ commit sau khi các kiểm tra trên có kết quả; push lên `origin/main` chỉ sau khi xác
   nhận lại vì đây là thay đổi trực tiếp trên branch chính. Deploy cần đích triển khai cụ thể
   (Electron artifact/release hay backend Docker host); repo hiện chưa có cấu hình auto-deploy.
