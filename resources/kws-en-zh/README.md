# Mô hình bắt câu gọi tiếng Anh và tiếng Trung chạy trên máy

Dùng khi app ở tiếng Anh hoặc tiếng Trung. Mô hình chỉ trả lời “câu gọi có được nói không, ở đâu”; câu lệnh phía sau luôn do
máy chủ nhận dạng. Câu gọi mặc định là “Hi agent” và “你好日历”, đổi được trong Cài đặt mà không cần tải thêm gì.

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

## “Hi agent” được nghe bằng bốn cách

Mô hình biết cả tiếng Anh lẫn tiếng Trung. Khi có nhiễu hoặc phòng vang nó hay nghe “Hi agent” thành “hǎi yī zhèn”, và chữ “t”
cuối hầu như không ai đọc ra. Vì vậy `HEARD_AS` trong `src/main/speech/keywords.ts` đưa cho mô hình bốn cách nghe câu này. Đo
trên 60 giọng tổng hợp, cùng thứ tự như bảng trên (bộ giọng và tiếng nhiễu khác, nên không so trực tiếp với bảng trên):

| Câu gọi                        | Chỉ câu gọi         | Nói liền câu lệnh   | Câu nghe gần giống bị nhầm |
| ------------------------------ | ------------------- | ------------------- | -------------------------- |
| Hi agent, chỉ cách đọc từ điển | 97 / 27 / 58 / 37 % | 63 / 15 / 35 / 52 % | 25 / 300                   |
| Hi agent, bốn cách nghe        | 97 / 82 / 88 / 82 % | 77 / 57 / 77 / 65 % | 30 / 300                   |
| Hey calendar                   | 97 / 97 / 92 / 88 % | 93 / 68 / 82 / 83 % | 0 / 300                    |

Những câu dễ bị nhầm: “high agency…”, “Hi Adrian”, “I ate Jen's…”. Trong 1,05 giờ giọng thật (FLEURS) không có lần kích nhầm nào.
Khi câu lệnh đến sau một nhịp nghỉ, “Hi agent” bắt được 97 / 77 / 93 / 83 %. Câu lệnh cắt ra vẫn đủ từ đầu: 38 / 40 câu được máy
chủ chép đúng từ đầu tiên.
