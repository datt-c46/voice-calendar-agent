# Kịch bản demo trợ lý lịch

Tài liệu này dùng để trình bày đồ án trước giảng viên: nói câu nào, trợ lý trả lời ra sao và lịch thay đổi thế nào.

Mọi câu ở [phần 3](#3-các-kịch-bản) đã được chạy trên máy chủ thật, theo đúng thứ tự trong bài, và so từng câu trả lời cùng nội dung lịch sau mỗi kịch bản. [Phần 6](#6-đã-kiểm-tra-những-gì) ghi rõ cái gì đã kiểm, cái gì chưa và cách chạy lại.

## 1. Trợ lý làm được gì

| Nhóm việc             | Ví dụ                                                                    | Kịch bản   |
| --------------------- | ------------------------------------------------------------------------ | ---------- |
| Đặt lịch              | một câu đủ ý; thiếu giờ thì hỏi lại; một câu nhiều lịch                  | 1, 2, 3    |
| Sửa lịch              | dời, kéo dài, đổi nơi, đổi màu, đổi thông báo, thêm ghi chú, nhân bản    | 3, 4, 5, 8 |
| Hiểu ngữ cảnh         | "cả hai", "thôi để 10 giờ đi", "không phải, 5 giờ chiều cơ", "make it 5" | 3, 5, 6    |
| Xem lịch              | lịch theo ngày, lịch đầu tiên, giờ rảnh                                  | 7          |
| Xóa an toàn           | trùng tên thì hỏi, hỏi lại rồi mới xóa, chọn nhiều lịch                  | 8, 9       |
| Lịch lặp lại          | theo thứ trong tuần, giới hạn số lần, sửa tất cả hay một buổi            | 10         |
| Ba ngôn ngữ           | tiếng Việt, tiếng Anh, tiếng Trung                                       | 12, 13     |
| Riêng Google Calendar | khách mời, Google Meet, riêng tư, email nhắc, trả lời lời mời            | phần 4     |

Nếu ít thời gian, nên chọn **1, 2, 4, 5 và 8**: đủ đặt, hỏi lại, sửa, đổi ý và không xóa nhầm.

## 2. Chuẩn bị

1. Chạy `voice-backend` và phần nhận dạng giọng nói (`npm run stt`), rồi mở app. Cách làm: [README](../README.md#kết-nối-voice-backend).
2. Đăng nhập bằng một tài khoản có lịch **ngày mai** và **ngày mốt** còn trống. Nếu ngày đó đã có lịch khác, trợ lý vẫn làm đúng nhưng danh sách dài hơn và số thứ tự ("số 2") sẽ khác. Chỉ muốn thử thì dùng nút **Đăng nhập thử** (hiện khi `.env` của app có `VOICE_BACKEND_DEV_EMAIL`), lịch khi đó nằm trên máy chủ chứ không phải Google Calendar.
3. Trong **Cài đặt**: ngôn ngữ để **Tiếng Việt** (tab **Chung**), tab **Micro** thử micro một lần.
4. Không cần AI: các câu dưới đây trợ lý tự hiểu theo mẫu câu có sẵn, không hỏi mô hình nào, nên trả lời ngay. Trong tab **AI**, để **Cloud** và không lưu API key nào. Đang dùng AI (Cloud có key, hoặc Local có model) thì mọi câu lệnh mới đều do model đọc, nên câu trả lời có thể khác chữ so với bài này và chậm hơn (Local chỉ có CPU: khoảng 10 đến 20 giây mỗi câu).

**Nói hay gõ đều được.** Muốn nói thì gọi "Chào trợ lý" (hoặc bấm nút micro ở đầu ô nhập), chờ tiếng báo rồi nói. Hai điểm khác khi nói:

- Đặt lịch mới bằng giọng nói thì trợ lý đọc lại và chờ bạn nói **"có"** mới ghi vào lịch, phòng khi nghe nhầm. Gõ chữ thì ghi luôn.
- Chữ nghe được hiện ngay trong khung chat. Nếu nghe nhầm, nói "không" rồi nói lại, hoặc gõ câu đó.

## 3. Các kịch bản

Chạy theo thứ tự: kịch bản sau dùng tiếp lịch của kịch bản trước. Chữ trong ngoặc vuông là ngày thật, ví dụ **[ngày mai]** sẽ hiện là "Thứ Năm 17/12/2026"; **[buổi đầu]** là Thứ Hai, Thứ Tư hoặc Thứ Sáu gần nhất. Câu hỏi nào của trợ lý cũng kết thúc bằng "Trả lời "có" để xác nhận hoặc "không" để hủy", bảng dưới lược bớt cho gọn.

<!-- Các kịch bản: ghi bằng `pnpm demo:check --write` -->

<!-- prettier-ignore-start -->

### 1. Đặt lịch bằng một câu

Một câu nói thường ngày có đủ tên, giờ, nơi, thông báo và màu; trợ lý tách đúng từng phần.

| Bạn nói | Trợ lý trả lời |
| --- | --- |
| Thêm lịch họp nhóm đồ án lúc 3 giờ chiều mai ở thư viện, nhắc trước 30 phút, màu đỏ | Đã tạo lịch "Họp nhóm đồ án" (15:00 - 16:00, [ngày mai]). Nhắc trước 30 phút, màu đỏ. |

Trên lịch sau đó:

- [ngày mai] 15:00 - 16:00 Họp nhóm đồ án (thư viện, nhắc trước 30 phút, màu đỏ)

### 2. Thiếu giờ thì hỏi lại

Câu chưa có giờ thì trợ lý không tự đoán mà đưa ra các giờ còn trống để bấm chọn, hoặc nghe câu trả lời. Nó hiểu theo việc đang nói: "7 giờ" của bữa tối là 19:00.

| Bạn nói | Trợ lý trả lời |
| --- | --- |
| Đặt lịch khám răng ngày mai | Bạn muốn đặt lịch "Khám răng" vào mấy giờ ngày [ngày mai]? |
| 9 giờ sáng | Đã tạo lịch "Khám răng" (09:00 - 10:00, [ngày mai]). |
| Đặt lịch gặp giảng viên hướng dẫn vào ngày mốt | Bạn muốn đặt lịch "Gặp giảng viên hướng dẫn" vào mấy giờ ngày [ngày mốt]? |
| _bấm_ **11:00** | Đã tạo lịch "Gặp giảng viên hướng dẫn" (11:00 - 12:00, [ngày mốt]). |
| Đặt lịch ăn tối với Lan ngày mốt | Bạn muốn đặt lịch "Ăn tối với Lan" vào mấy giờ ngày [ngày mốt]? |
| 7 giờ | Đã tạo lịch "Ăn tối với Lan" (19:00 - 20:00, [ngày mốt]). |

Trên lịch sau đó:

- [ngày mai] 09:00 - 10:00 Khám răng
- [ngày mốt] 11:00 - 12:00 Gặp giảng viên hướng dẫn
- [ngày mốt] 19:00 - 20:00 Ăn tối với Lan

### 3. Một câu, nhiều lịch

Hai giờ trong một câu thành hai lịch, và "cả hai" ở câu sau là hai lịch vừa tạo.

| Bạn nói | Trợ lý trả lời |
| --- | --- |
| Thêm lịch nộp hồ sơ bảo hiểm vào ngày mai, lúc 10 giờ sáng và 3 giờ chiều, có thông báo luôn | Đã tạo 2 lịch:<br>• Nộp hồ sơ bảo hiểm (10:00 - 11:00, [ngày mai])<br>• Nộp hồ sơ bảo hiểm (15:00 - 16:00, [ngày mai])<br>Nhắc trước 30 phút. |
| cả hai nhắc trước 15 phút nhé | Đã cập nhật lịch "Nộp hồ sơ bảo hiểm" (10:00 - 11:00, [ngày mai]): nhắc trước 15 phút.<br>Đã cập nhật lịch "Nộp hồ sơ bảo hiểm" (15:00 - 16:00, [ngày mai]): nhắc trước 15 phút. |

Trên lịch sau đó:

- [ngày mai] 10:00 - 11:00 Nộp hồ sơ bảo hiểm (nhắc trước 15 phút)
- [ngày mai] 15:00 - 16:00 Nộp hồ sơ bảo hiểm (nhắc trước 15 phút)

### 4. Thêm ghi chú bằng câu nói tự nhiên

Câu dài, nói vòng vẫn tìm đúng lịch, và ghi chú mới được thêm vào sau ghi chú cũ chứ không đè lên.

| Bạn nói | Trợ lý trả lời |
| --- | --- |
| Đặt lịch gọi điện với khách hàng lúc 11 giờ sáng mai, ghi chú chuẩn bị báo giá | Đã tạo lịch "Gọi điện với khách hàng" (11:00 - 11:30, [ngày mai]). |
| Cái lịch gọi điện với khách hàng ngày mai á bạn thêm vào mô tả giúp tôi là tôi cần phải mang theo điện thoại nữa | Bạn có muốn cập nhật lịch "Gọi điện với khách hàng" (11:00 - 11:30, [ngày mai]): thêm vào ghi chú "Tôi cần phải mang theo điện thoại"? |
| có | Đã cập nhật lịch "Gọi điện với khách hàng" (11:00 - 11:30, [ngày mai]): thêm vào ghi chú "Tôi cần phải mang theo điện thoại". |

Trên lịch sau đó:

- [ngày mai] 11:00 - 11:30 Gọi điện với khách hàng (ghi chú: Chuẩn bị báo giá / Tôi cần phải mang theo điện thoại)

### 5. Dời lịch, đổi ý giữa chừng, sửa chi tiết

Trợ lý đọc lại thay đổi và chờ "có" rồi mới ghi. Đổi ý ngay trong câu trả lời thì trợ lý sửa lại đề nghị.

| Bạn nói | Trợ lý trả lời |
| --- | --- |
| Dời họp nhóm đồ án sang 4 giờ chiều mai | Bạn có muốn đổi lịch "Họp nhóm đồ án" (15:00 - 16:00, [ngày mai]) thành 16:00 - 17:00, [ngày mai]? |
| không phải, 5 giờ chiều cơ | Bạn có muốn đổi lịch "Họp nhóm đồ án" (15:00 - 16:00, [ngày mai]) thành 17:00 - 18:00, [ngày mai]? |
| có | Đã cập nhật lịch "Họp nhóm đồ án" (17:00 - 18:00, [ngày mai]). |
| kéo dài họp nhóm đồ án thêm 30 phút | Bạn có muốn đổi lịch "Họp nhóm đồ án" (17:00 - 18:00, [ngày mai]) thành 17:00 - 18:30, [ngày mai]? |
| có | Đã cập nhật lịch "Họp nhóm đồ án" (17:00 - 18:30, [ngày mai]). |
| đổi địa điểm họp nhóm đồ án thành hội trường lớn và gắn màu xanh lá | Bạn có muốn cập nhật lịch "Họp nhóm đồ án" (17:00 - 18:30, [ngày mai]): màu xanh lá, địa điểm hội trường lớn? |
| có | Đã cập nhật lịch "Họp nhóm đồ án" (17:00 - 18:30, [ngày mai]): màu xanh lá, địa điểm hội trường lớn. |

Trên lịch sau đó:

- [ngày mai] 17:00 - 18:30 Họp nhóm đồ án (hội trường lớn, nhắc trước 30 phút, màu xanh lá)
- ~~[ngày mai] 15:00 - 16:00 Họp nhóm đồ án (thư viện, nhắc trước 30 phút, màu đỏ)~~

### 6. Nói tắt về lịch vừa đặt

Không cần nhắc lại tên lịch: trợ lý nhớ đang nói về lịch nào.

| Bạn nói | Trợ lý trả lời |
| --- | --- |
| Đặt lịch cà phê với Nam lúc 8 giờ sáng ngày mốt | Đã tạo lịch "Cà phê với Nam" (08:00 - 08:30, [ngày mốt]). |
| thôi để 10 giờ đi | Bạn có muốn đổi lịch "Cà phê với Nam" (08:00 - 08:30, [ngày mốt]) thành 10:00 - 10:30, [ngày mốt]? |
| có | Đã cập nhật lịch "Cà phê với Nam" (10:00 - 10:30, [ngày mốt]). |
| thôi không đặt nữa | Bạn có chắc muốn xóa lịch "Cà phê với Nam" (10:00 - 10:30, [ngày mốt])? |
| có | Đã xóa lịch "Cà phê với Nam" (10:00 - 10:30, [ngày mốt]). |

Lịch không thay đổi.

### 7. Hỏi lịch và giờ rảnh

Xem theo ngày, hỏi lịch đầu tiên, hỏi một giờ hay cả buổi có rảnh không.

| Bạn nói | Trợ lý trả lời |
| --- | --- |
| Ngày mai tôi có lịch gì? | Bạn có 5 lịch vào [ngày mai]:<br>• Khám răng (09:00 - 10:00, [ngày mai])<br>• Nộp hồ sơ bảo hiểm (10:00 - 11:00, [ngày mai])<br>• Gọi điện với khách hàng (11:00 - 11:30, [ngày mai])<br>• Nộp hồ sơ bảo hiểm (15:00 - 16:00, [ngày mai])<br>• Họp nhóm đồ án (17:00 - 18:30, [ngày mai]) |
| Ngày mai lịch đầu tiên là gì? | Lịch đầu tiên vào [ngày mai] của bạn là "Khám răng" (09:00 - 10:00, [ngày mai]). |
| 3 giờ chiều mai tôi có rảnh không? | Bạn bận trong khoảng 15:00 - 16:00, [ngày mai]:<br>• Nộp hồ sơ bảo hiểm (15:00 - 16:00, [ngày mai]) |
| Sáng mốt tôi có rảnh không? | Bạn bận trong khoảng 06:00 - 12:00, [ngày mốt]:<br>• Gặp giảng viên hướng dẫn (11:00 - 12:00, [ngày mốt]) |

Lịch không thay đổi.

### 8. Trùng tên thì hỏi, không có thì nói không có

Trợ lý không xóa nhầm: có hai lịch cùng tên thì hỏi lịch nào, trả lời "không" thì giữ nguyên.

| Bạn nói | Trợ lý trả lời |
| --- | --- |
| Nhân bản lịch họp nhóm đồ án sang ngày mốt | Đã tạo lịch "Họp nhóm đồ án" (17:00 - 18:30, [ngày mốt]). Nhắc trước 30 phút, màu xanh lá. |
| Giúp tôi xóa lịch họp nhóm đồ án | Có 2 lịch có thể phù hợp, bạn muốn xóa lịch nào?<br>1. Họp nhóm đồ án (17:00 - 18:30, [ngày mai])<br>2. Họp nhóm đồ án (17:00 - 18:30, [ngày mốt]) |
| số 2 | Bạn có chắc muốn xóa lịch "Họp nhóm đồ án" (17:00 - 18:30, [ngày mốt])? |
| không | Đã hủy thao tác, lịch "Họp nhóm đồ án" được giữ nguyên. |
| Giúp tôi xóa lịch đá bóng | Không tìm thấy lịch phù hợp để xóa. |

Trên lịch sau đó:

- [ngày mốt] 17:00 - 18:30 Họp nhóm đồ án (hội trường lớn, nhắc trước 30 phút, màu xanh lá)

### 9. Xóa nhiều lịch một lần

Chọn nhiều lịch trong một câu (hoặc bấm chọn nhiều dòng), xác nhận một lần.

| Bạn nói | Trợ lý trả lời |
| --- | --- |
| Giúp tôi xóa lịch ngày mai | Có 5 lịch có thể phù hợp, bạn muốn xóa lịch nào?<br>1. Khám răng (09:00 - 10:00, [ngày mai])<br>2. Nộp hồ sơ bảo hiểm (10:00 - 11:00, [ngày mai]) |
| số 1 và số 2 | Bạn có chắc muốn xóa 2 lịch sau?<br>• Khám răng (09:00 - 10:00, [ngày mai])<br>• Nộp hồ sơ bảo hiểm (10:00 - 11:00, [ngày mai]) |
| có | Đã xóa 2 lịch:<br>• Khám răng (09:00 - 10:00, [ngày mai])<br>• Nộp hồ sơ bảo hiểm (10:00 - 11:00, [ngày mai]) |

Trên lịch sau đó:

- ~~[ngày mai] 09:00 - 10:00 Khám răng~~
- ~~[ngày mai] 10:00 - 11:00 Nộp hồ sơ bảo hiểm (nhắc trước 15 phút)~~

### 10. Lịch lặp lại

Hiểu "thứ 2, 4, 6 hàng tuần", giới hạn số lần, đổi tất cả các buổi hoặc chỉ xóa một buổi.

| Bạn nói | Trợ lý trả lời |
| --- | --- |
| Đặt lịch học tiếng Anh thứ 2, 4, 6 hàng tuần lúc 7 giờ tối | Đã tạo lịch "Học tiếng Anh" (19:00 - 20:00, [buổi đầu]). Lặp lại vào Thứ Hai, Thứ Tư và Thứ Sáu hàng tuần. |
| cho lịch học tiếng Anh lặp 10 lần thôi | Bạn có muốn cập nhật lịch "Học tiếng Anh" (19:00 - 20:00, [buổi đầu]): lặp lại vào Thứ Hai, Thứ Tư và Thứ Sáu hàng tuần, 10 lần? |
| có | Đã cập nhật lịch "Học tiếng Anh" (19:00 - 20:00, [buổi đầu]): lặp lại vào Thứ Hai, Thứ Tư và Thứ Sáu hàng tuần, 10 lần. |
| đổi lịch học tiếng Anh sang 8 giờ tối | Lịch này lặp lại vào Thứ Hai, Thứ Tư và Thứ Sáu hàng tuần, 10 lần, bạn muốn đổi lần nào? |
| tất cả | Đã cập nhật tất cả các lần của lịch "Học tiếng Anh" (20:00 - 21:00, [buổi đầu] |
| giúp tôi xóa lịch học tiếng Anh | Lịch "Học tiếng Anh" lặp lại vào Thứ Hai, Thứ Tư và Thứ Sáu hàng tuần, 10 lần, bạn muốn xóa lần nào? |
| _bấm_ **Chỉ lần này** | Đã xóa lịch "Học tiếng Anh" (20:00 - 21:00, [buổi đầu]). Các lần khác vẫn giữ nguyên. |

Trên lịch sau đó:

- 20:00 - 21:00 Học tiếng Anh, còn 9 buổi vào Thứ Hai, Thứ Tư và Thứ Sáu

### 11. Trò chuyện

Chào hỏi, hỏi trợ lý làm được gì và cảm ơn đều có câu trả lời, không bị coi là lệnh đặt lịch.

| Bạn nói | Trợ lý trả lời |
| --- | --- |
| Xin chào | Chào bạn! Bạn muốn xem, tạo hay đổi lịch gì không? _(mỗi lần một câu khác)_ |
| Bạn làm được gì? | Tôi giúp bạn quản lý lịch bằng giọng nói hoặc gõ chữ. |
| Cảm ơn bạn | Không có gì! Bạn cần gì thêm cứ nói nhé. _(mỗi lần một câu khác)_ |

Lịch không thay đổi.

### 12. Tiếng Anh

Cùng trợ lý đó bằng tiếng Anh, kể cả câu sửa rất ngắn "make it 5".

Trước đó đổi ngôn ngữ sang **English** (Cài đặt → Chung).

| Bạn nói | Trợ lý trả lời |
| --- | --- |
| Schedule a team sync tomorrow at 4pm for 45 minutes | Scheduled "Team sync" (16:00 - 16:45 on [ngày mai]). |
| make it 5 | Change "Team sync" (16:00 - 16:45 on [ngày mai]) to 17:00 - 17:45 on [ngày mai]? |
| yes | Updated "Team sync" (17:00 - 17:45 on [ngày mai]). |
| remind me 10 minutes before the team sync | Update "Team sync" (17:00 - 17:45 on [ngày mai]): notification 10 minutes before? |
| yes | Updated "Team sync" (17:00 - 17:45 on [ngày mai]): notification 10 minutes before. |
| what do I have tomorrow? | You have 4 events on [ngày mai]: |

Trên lịch sau đó:

- [ngày mai] 17:00 - 17:45 Team sync (nhắc trước 10 phút)

### 13. Tiếng Trung

Và bằng tiếng Trung: đặt ăn với Tiểu Minh lúc 6 giờ tối mai, đổi sang 7 giờ, rồi hỏi lịch ngày mai.

Trước đó đổi ngôn ngữ sang **中文** (Settings → General).

| Bạn nói | Trợ lý trả lời |
| --- | --- |
| 明天下午六点安排和小明吃饭 | 已创建日程“和小明吃饭”（[ngày mai] 18:00 - 19:00）。 |
| 改到晚上七点 | 日程“和小明吃饭”（[ngày mai] 18:00 - 19:00） |
| 好的 | 日程“和小明吃饭”（[ngày mai] 19:00 - 20:00） |
| 我明天有什么安排？ | [ngày mai]有 5 个日程： |

Trên lịch sau đó:

- [ngày mai] 19:00 - 20:00 和小明吃饭

<!-- prettier-ignore-end -->

## 4. Phần chỉ có với Google Calendar

Cần đăng nhập Google. Nói sau kịch bản 1, khi đã có lịch "Họp nhóm đồ án". Thay `lan@example.com` bằng một địa chỉ của nhóm bạn.

| Bạn nói                                                 | Trợ lý hỏi lại                                              | Trả lời                                                        |
| ------------------------------------------------------- | ----------------------------------------------------------- | -------------------------------------------------------------- |
| Mời lan@example.com vào lịch họp nhóm đồ án             | … mời lan@example.com? … Google sẽ gửi email mời cho khách. | **có, không gửi email** (nói "có" thì Google gửi thư mời thật) |
| Thêm link Google Meet vào lịch họp nhóm đồ án           | … có Google Meet?                                           | có                                                             |
| Đặt lịch họp nhóm đồ án ở chế độ riêng tư               | … riêng tư?                                                 | có                                                             |
| Gửi email nhắc tôi trước 1 ngày cho lịch họp nhóm đồ án | … email nhắc trước 1 ngày?                                  | có                                                             |
| Xác nhận tham gia _(tên một lịch người khác mời bạn)_   | … bạn sẽ tham gia?                                          | có                                                             |

Các mục này cũng sửa được bằng tay: bấm vào lịch ở cột bên cạnh khung chat để mở bảng chi tiết.

## 5. Khi có trục trặc

| Hiện tượng               | Cách xử lý                                                                                                                 |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| Trợ lý nghe nhầm một từ  | Nói "không" rồi nói lại chậm hơn, hoặc gõ câu đó. Tên riêng tiếng nước ngoài và mã phòng ("B201") dễ bị nghe nhầm, nên gõ. |
| Gọi mà không thấy đáp    | Bấm nút micro ở đầu ô nhập để nói luôn, không cần câu gọi.                                                                 |
| Lỡ đặt sai               | Nói "thôi không đặt nữa" rồi "có".                                                                                         |
| Danh sách khác trong bài | Ngày đó đã có lịch khác; chọn theo tên thay vì theo số.                                                                    |
| Báo mất kết nối          | Kiểm tra máy chủ: mở địa chỉ máy chủ, thêm `/ready`, phải thấy `"status":"ok"`.                                            |

Giới hạn hiện tại: trợ lý chỉ làm việc với lịch chính của tài khoản Google, chưa đính kèm được tệp, và câu quá dài hay nhiều ý lồng nhau cần bật AI trong **Cài đặt**.

## 6. Đã kiểm tra những gì

| Nội dung            | Cách kiểm                                                                                    | Kết quả                                            |
| ------------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| Phần 3, gõ chữ      | `pnpm demo:check` trên máy chủ thật, lịch lưu trên máy chủ                                   | 13 kịch bản, 56 câu, đều đúng                      |
| Phần 3, như khi nói | `pnpm demo:check --voice`: bỏ dấu phẩy như chữ nhận dạng được, có bước xác nhận khi đặt lịch | 13 kịch bản, 56 câu, đều đúng                      |
| Phần 4              | test của máy chủ với Google Calendar **giả lập**                                             | đều đúng; **chưa** chạy trên tài khoản Google thật |
| Nghe giọng nói      | **không** nằm trong hai lệnh trên: kết quả tùy micro, giọng và độ ồn                         | nên nói thử các câu định dùng trước buổi trình bày |

Chạy lại bất cứ lúc nào (máy chủ phải bật `AUTH_DEV_LOGIN_ENABLED=true`):

```bash
pnpm demo:check                                          # như gõ chữ
pnpm demo:check --voice                                  # như nói
DEMO_BACKEND_URL=http://localhost:4001 pnpm demo:check   # máy chủ ở địa chỉ khác
```

Lệnh này đăng nhập bằng một tài khoản thử riêng (`demo-check@example.com`), xóa lịch của tài khoản đó trước và sau khi chạy, không đụng tới Google Calendar của ai. Câu nói và câu trả lời nằm trong `test/demo/scenarios.ts`; sửa xong thì chạy `pnpm demo:check --write` để cập nhật phần 3.
