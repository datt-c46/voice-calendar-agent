# Mô hình nghe tiếng Việt chạy trên máy

Dùng khi app ở tiếng Việt (`src/main/speech/`):

- bắt câu gọi (mặc định “Này trợ lý”, đổi được trong Cài đặt);
- chép các câu lệnh chỉ một hai từ (“có”, “hủy”, “đồng ý”);
- chép thay cho server khi server không nhận dạng được.

Tải mô hình (77 MB, không đưa vào git): `pnpm stt:model`

- Mô hình: [Gipformer 1.5](https://huggingface.co/g-group-ai-lab/gipformer1.5-68M-rnnt) (Zipformer transducer 68 triệu tham số, bản int8), giấy phép MIT.
- `bpe.vocab` được tạo từ `bpe.model` đi kèm mô hình; cần để ưu tiên câu gọi khi giải mã. Mô hình dùng trước đây (sherpa-onnx-zipformer-vi-int8-2025-04-20) có cùng bộ từ.

## Số đo

Trên 1.752 câu lệnh tiếng Việt do 26 người thật nói ([Speech-MASSIVE](https://huggingface.co/datasets/FBK-MT/Speech-MASSIVE), tập validation, bỏ 2 người có bản ghi hỏng), tỷ lệ chép đúng cả câu:

| Ai chép                                            | Mọi câu | Câu một hai từ (36 câu) |
| -------------------------------------------------- | ------- | ----------------------- |
| Mô hình trên máy dùng trước đây                    | 68%     |                         |
| Gipformer 1.5 (trên máy)                           | 76%     | 81%                     |
| Cohere Transcribe 2.0 (server, `voice-backend`)    | 80%     | 42%                     |
| App: câu một hai từ do máy chép, còn lại do server | 81%     | 81%                     |

Vì vậy `SHORT_COMMAND_WORDS = 2` trong `src/renderer/src/utils/heardSpeech.ts`. Quy tắc này được chọn trên một nửa số người nói và vẫn đúng trên nửa còn lại. Với câu ba từ trở lên server chép chuẩn hơn.

Câu gọi (14 giọng tổng hợp, có tiếng ồn và tiếng người nói chen): Gipformer 1.5 bắt được 88%, mô hình trước 80%; cả hai không bị gọi nhầm lần nào trên 504 câu khác và 1.252 câu lệnh thật.
