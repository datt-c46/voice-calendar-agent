# Mô hình bắt câu gọi tiếng Anh và tiếng Trung chạy trên máy

Dùng khi app ở tiếng Anh hoặc tiếng Trung. Mô hình chỉ trả lời “câu gọi có được nói không, ở đâu”; câu lệnh phía sau luôn do
máy chủ nhận dạng. Câu gọi mặc định là “Hey calendar” và “你好日历”, đổi được trong Cài đặt mà không cần tải thêm gì.

Tải mô hình (9 MB, không đưa vào git): `pnpm stt:model`

- Mô hình: [sherpa-onnx-kws-zipformer-zh-en-3M-2025-12-20](https://github.com/k2-fsa/sherpa-onnx/releases/tag/kws-models),
  giấy phép Apache-2.0.
- Mô hình nghe theo âm, không theo chữ: tiếng Anh tra cách đọc trong `en.phone`, tiếng Trung đổi sang pinyin bằng `pinyin-pro`
  (`src/main/speech/keywords.ts`). Từ tiếng Anh không có trong `en.phone` thì không dùng làm câu gọi được.

## Vì sao `KEYWORD_SCORE = 2`, `KEYWORD_THRESHOLD = 0.2`

Đo trên 60 giọng **tổng hợp** cho mỗi câu, chưa đo với người thật gọi. Số lần bắt được, theo thứ tự yên tĩnh / nhiễu trắng
10 dB / có người nói 10 dB / phòng vang:

| Câu gọi      | Chỉ câu gọi         | Nói liền câu lệnh   | Câu nghe gần giống bị nhầm |
| ------------ | ------------------- | ------------------- | -------------------------- |
| Hey calendar | 98 / 88 / 95 / 65 % | 98 / 75 / 88 / 55 % | 27 / 300                   |
| 你好日历     | 80 / 75 / 82 / 75 % | 73 / 68 / 70 / 67 % | 1 / 300                    |

Các câu bị nhầm của “Hey calendar” chủ yếu bắt đầu bằng “Okay, calendar…”. Với giọng thật đọc văn bản (FLEURS) không có lần
kích nhầm nào trong 1,05 giờ tiếng Anh và 1,27 giờ tiếng Trung. Mức mặc định của sherpa-onnx (1 / 0.25) bắt kém hơn và không
ít nhầm hơn đáng kể (24 / 300).
