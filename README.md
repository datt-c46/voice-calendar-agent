# Voice Calendar Agent

Trợ lý lịch bằng giọng nói (Electron + React + TypeScript).

**Cài đặt cho người dùng** (chạy máy chủ bằng Docker chỉ với 1 khối lệnh, đổi cổng, cài app): [docs/install.md](docs/install.md).

## Kết nối voice-backend

App là client mỏng của [`voice-backend`](../voice-backend): đăng nhập Google, lịch, agent, nhận dạng giọng nói (STT) và giọng đọc (Piper TTS) đều chạy trên server. Main process giữ token (mã hóa bằng `safeStorage`), renderer không bao giờ thấy token.

1. Chạy backend: bằng Docker theo [docs/install.md](docs/install.md), hoặc từ mã nguồn (xem `../voice-backend/README.md`). App tìm nó ở `http://localhost:4001`.
2. Tạo `.env` từ `.env.example` nếu backend ở địa chỉ khác (`VOICE_BACKEND_URL`). App chỉ đọc các khóa `VOICE_BACKEND_*`, nên có thể xóa `GOOGLE_CLIENT_SECRET` / `GEMINI_API_KEY` cũ khỏi `.env` (và nên thu hồi chúng trên Google Cloud).
3. `pnpm dev` → bấm **Đăng nhập bằng Google** (mở trình duyệt, OAuth 2.0 loopback). Với server dev có `AUTH_DEV_LOGIN_ENABLED=true`, đặt `VOICE_BACKEND_DEV_EMAIL` để có nút **Đăng nhập thử** (dùng lịch local trên server).

Xóa/sửa lịch cần xác nhận: bấm **Xác nhận/Hủy** hoặc nói "có"/"không". Khi tạo lịch mà chưa nói giờ, trợ lý hỏi "lúc nào?" kèm các giờ còn trống để bấm chọn (hoặc ô **Giờ khác** để chọn ngày giờ bất kỳ, hoặc nói "3 giờ chiều mai"); "ok đặt đi" sau khi trợ lý đề nghị đặt lịch cũng dẫn tới câu hỏi này.

Lịch có thông báo riêng (đặt trong bảng chi tiết, hoặc nói "nhắc trước 30 phút") thì máy tính hiện thông báo đúng giờ, miễn là app đang chạy, kể cả khi cửa sổ thu nhỏ; bấm vào thông báo là mở lại cửa sổ. Lịch để "Theo mặc định của lịch" thì app không nhắc.

Có model ngôn ngữ (LLM trực tuyến hoặc SLM trên máy, xem **AI** bên dưới) thì hỏi gì cũng được, không chỉ chuyện lịch: giải thích, viết, dịch, tính toán, viết mã, lên kế hoạch nhiều buổi rồi đặt luôn vào lịch. Câu trả lời dài và từng đoạn mã có nút **Sao chép**. Trong ô nhập, `Enter` để gửi, `Shift + Enter` để xuống dòng; mỗi tin nhắn tối đa 8000 ký tự.

Nút ở đầu ô nhập bật và tắt việc nghe lệnh. Chưa nghe thì nút là hình micro (có nền màu khi đang chờ câu gọi), đang nghe thì là bốn chấm ngang. Có tiếng nói thì bốn chấm vươn lên thành sóng: cao thấp theo giọng của bạn, nhịp đều khi trợ lý đọc câu trả lời; không ai nói thì nằm yên, dù xung quanh ồn. Máy đặt "giảm chuyển động" thì các chấm chỉ sáng lên.

Kịch bản để trình bày (nói gì, trợ lý trả lời sao, lịch đổi thế nào): [docs/demo-scenarios.md](docs/demo-scenarios.md).

### Chọn ngôn ngữ lần đầu

Lần đầu mở app, việc đầu tiên là chọn ngôn ngữ: một bảng bằng tiếng Anh với quốc kỳ và tên nước (Vietnam, United Kingdom, China), kèm tên ngôn ngữ. App chọn sẵn ngôn ngữ của máy nếu app có, không thì tiếng Việt. Bảng không đóng bằng `Esc`; bấm **Continue** (hoặc `Enter`) thì giao diện, câu gọi, câu trả lời và giọng đọc đổi theo, rồi mới tới hướng dẫn cho người mới. Ngôn ngữ chọn ở đây cũng được lưu vào tài khoản khi đăng nhập, kể cả khi đăng nhập sau. Đổi lại ở **Cài đặt → Chung**. Quốc kỳ vẽ bằng SVG (`src/renderer/src/components/flags.tsx`), vì Windows không hiện emoji cờ.

### Trợ giúp

Nút **Trợ giúp** (dấu hỏi) ở góc trên bên phải mở danh sách hướng dẫn theo nhóm: **Bắt đầu**, **Đặt và xem lịch**, **Giọng nói**, **Trò chuyện**, **Cài đặt** và **Nâng cao**. Chọn 1 hướng dẫn thì app vào chế độ hướng dẫn như phần cho người mới: tô sáng chỗ cần bấm, đọc to việc cần làm, và người dùng làm thật trên lịch của mình.

- Hướng dẫn có câu mẫu thì có nút **Điền câu mẫu**; gửi đi thì hướng dẫn chờ câu trả lời rồi giải thích. Trợ lý hỏi lại (giờ nào, lịch nào, có đồng ý không) thì hướng dẫn chỉ vào câu hỏi đó và chỉ đi tiếp khi trợ lý không còn hỏi gì.
- Hướng dẫn về cài đặt mở thẳng đúng tab và làm nhấp nháy đúng dòng cần chỉnh (ví dụ **Âm thanh → Bộ đọc**).
- Nhóm **Nâng cao**: nhiều lịch trong 1 câu, lịch lặp lại với số lần, và tạo 1 lịch đầy đủ qua nhiều lượt nói (giờ, địa điểm, màu, nhắc trước, ghi chú).
- Câu mẫu của mọi hướng dẫn được thử bằng `pnpm help:check` (3 ngôn ngữ). Danh sách và các bước nằm ở `src/renderer/src/tour/guides.ts`, chữ ở mục `help` của `src/shared/i18n/`.

### Hướng dẫn cho người mới

Lần đầu mở app, sau khi chọn ngôn ngữ, phần hướng dẫn tự hiện: cả màn hình tối đi, chỗ cần bấm được tô sáng, ô chữ bên cạnh nói việc cần làm và đọc to lên. Người dùng làm thật ngay tại đó: trước hết chọn AI cho trợ lý (bấm **Cài đặt** đang sáng thì mở thẳng tab **AI** với phần hướng dẫn chọn AI, hướng dẫn tạm ẩn và đi tiếp khi đóng Cài đặt; ai đã có AI thì app nói tên AI đang dùng và có nút **Tiếp tục**), rồi bấm câu mẫu rồi gửi, bấm micro rồi nói, tắt micro; sau đó lần lượt tới câu gọi, lịch, các cuộc trò chuyện và Cài đặt. Chuột và phím `Tab` chỉ dùng được chỗ đang sáng và ô hướng dẫn. Bước nào cũng bỏ qua được, bấm `Esc` hoặc **×** để thoát. Đi hết hoặc thoát một lần thì nó không tự hiện nữa; xem lại trong **Trợ giúp** hoặc bằng nút **Xem hướng dẫn** trong **Cài đặt**, tab **Chung** (app mở một cuộc trò chuyện mới để không lẫn vào cuộc đang có).

Giọng hướng dẫn là giọng đọc câu trả lời, có nút tắt ngay trên ô chữ; tab **Âm thanh** đang để “Không đọc” thì nó cũng im. Riêng bước đăng nhập dùng câu thu sẵn, vì server chỉ đọc cho người đã đăng nhập: sửa câu đó thì phải thu lại, cách làm ghi ở `src/renderer/src/tour/signInVoice.ts`. Thêm, bớt hay đổi thứ tự các bước ở `src/renderer/src/tour/steps.ts`.

### Cuộc trò chuyện

Mỗi lần mở app là một cuộc trò chuyện mới. Các cuộc trước nằm sau nút **Trò chuyện** ở góc phải thanh đầu trang, cuộc mới dùng xếp trên cùng: bấm vào là xem lại và nói tiếp được ngay trong cuộc đó, kể cả trả lời câu hỏi còn chờ **Xác nhận/Hủy** (trong vòng 5 phút). Cuộc mới chỉ được lưu khi có câu trả lời đầu tiên, nên không có cuộc trống. Xóa một cuộc không ảnh hưởng tới lịch.

Tên mỗi cuộc có dạng `Khám răng và đón con - 16/12/2026`: phần đầu do AI tóm tắt, phần sau là ngày bắt đầu; rê chuột lên để xem đủ tên và giờ. AI ở đây là LLM trực tuyến hoặc SLM trên máy, tùy cái nào đang bật trong tab **AI**, và chỉ đọc những gì bạn nói, không đọc câu trả lời hay lịch. Cuộc đang mở giữ nguyên tên; bạn nói thêm chuyện khác thì tên được cập nhật khi bạn rời cuộc đó. Không bật AI nào thì tên lấy theo sự kiện đầu tiên trong cuộc, không có sự kiện thì theo câu nói rõ ý nhất. SLM đặt tên từng cuộc một, khi app đã rảnh 10 giây, và nhường ngay cho câu lệnh của bạn. Mã nguồn: `src/renderer/src/utils/conversationTitles.ts`.

Nút đó mở danh sách thành một bảng giữa cửa sổ. Bảng đóng khi chọn xong một cuộc (hoặc bấm **Cuộc trò chuyện mới**), khi bấm `Esc` hay bấm ra ngoài bảng, và khi bạn nói một câu lệnh; mở lại app thì bảng đóng. Cửa sổ hẹp hơn 860 px chỉ hiện hình của nút.

### Cài đặt

Cài đặt chia thành 9 tab, đổi mục nào là lưu ngay mục đó:

| Tab                 | Có gì                                                                                                             |
| ------------------- | ----------------------------------------------------------------------------------------------------------------- |
| **Chung**           | ngôn ngữ, luôn hiện trên cùng, xem lại hướng dẫn cho người mới                                                    |
| **Giao diện**       | sáng/tối, màu chủ đề, hình nền, độ trong của khung và tin nhắn, cỡ chữ, hiệu ứng                                  |
| **Âm thanh**        | bộ đọc (Piper hay Gemini), khi nào đọc câu trả lời, giọng, tốc độ, loa; âm báo hiệu: âm lượng, bật/tắt, thử       |
| **Micro**           | chọn và thử micro, lọc ồn, câu gọi, thời gian chờ, phím tắt toàn hệ thống                                         |
| **AI**              | hướng dẫn chọn AI; Cloud hay Local; API key của LLM trực tuyến; SLM trên máy (kiểm tra máy, gợi ý, tải, thử, xóa) |
| **Lịch**            | kết nối Google Calendar, múi giờ, thời lượng mặc định, hỏi trước khi sửa/xóa                                      |
| **Tài khoản**       | đăng xuất (máy này hoặc mọi thiết bị), tải dữ liệu, xóa lịch sử, xóa tài khoản                                    |
| **Góp ý & báo lỗi** | gửi góp ý hay báo lỗi cho nhóm phát triển, kèm thông tin kỹ thuật nếu muốn                                        |
| **Giới thiệu**      | phiên bản, kiểm tra kết nối server, đặt lại cài đặt của máy                                                       |

Ngôn ngữ, giọng đọc và tab **Lịch** lưu theo tài khoản trên server; phần còn lại lưu trên máy (`src/renderer/src/utils/deviceSettings.ts`). Vài điều cần biết:

- **Ngôn ngữ**: tiếng Việt, tiếng Anh hoặc tiếng Trung, mỗi lúc một ngôn ngữ cho cả giao diện, câu gọi, câu lệnh, câu trả lời và giọng đọc. Chữ của từng ngôn ngữ nằm ở `src/shared/i18n/`.
- **Giao diện**: 8 màu chủ đề, màu tự chọn hoặc màu lấy theo hình nền; 6 hình nền có sẵn (mỗi hình có bản sáng và bản tối) hoặc ảnh của bạn. Ảnh của bạn được thu nhỏ, bỏ thông tin kèm theo (như nơi chụp) và chỉ lưu trên máy này. Độ trong của các khung và của tin nhắn chỉnh riêng bằng hai thanh trượt. Tới 60%, app tự giữ khung đủ đặc để chữ luôn đạt độ tương phản 4,5:1 (WCAG AA) với mọi hình nền; quá 60% thì hình hiện rõ theo ý bạn, chữ có thêm viền nhưng có thể khó đọc hơn. Hình được làm mờ một lần khi chọn chứ không phải mỗi khung hình, nên không làm app nặng thêm. Mã nguồn: `src/renderer/src/look/`.
- **Câu gọi trợ lý**: mỗi ngôn ngữ một câu, mặc định là “Chào trợ lý”, “Hi agent”, “你好日历”. Câu gọi được bắt ngay trên máy; âm thanh chỉ gửi lên server sau khi được gọi. Cần tải mô hình một lần bằng `pnpm stt:model` (86 MB, vào `resources/stt-vi` và `resources/kws-en-zh`); app chỉ nạp mô hình của ngôn ngữ đang chọn.
- **Nhận dạng câu lệnh**: sau khi được gọi, câu lệnh gửi lên server để chép thành chữ (server chạy mô hình lớn, chép câu dài chuẩn hơn). Riêng tiếng Việt, câu chỉ một hai từ (“có”, “hủy”, “đồng ý”) do mô hình trên máy chép luôn vì nó nghe câu ngắn tốt hơn, và khi server không nhận dạng được thì app dùng chữ của mô hình trên máy. Số đo: [`resources/stt-vi/README.md`](resources/stt-vi/README.md).
- **LLM trực tuyến**: mỗi người dùng API key của mình, của Gemini, OpenAI, Anthropic, OpenRouter hoặc DeepSeek. Lưu key là bật, xóa key là tắt; lưu nhiều key thì chọn nhà cung cấp và model muốn dùng. Có key thì mọi câu lệnh mới đều do LLM đọc, kèm cách đọc nhanh của các mẫu câu làm gợi ý; riêng câu trả lời cho câu hỏi trợ lý đang chờ và câu sửa nhanh lịch vừa tạo thì được xử lý ngay. Không có key thì trợ lý chỉ hiểu các câu về lịch theo mẫu có sẵn. Key được kiểm tra với nhà cung cấp rồi mã hóa trên backend, app không giữ lại. Tin nhắn được gửi tới nhà cung cấp đang chọn (kể cả tin nhắn của các cuộc trò chuyện trước, để đặt tên cho chúng), còn nội dung đang có trong lịch thì không. Có key Gemini thì chọn được giọng Gemini ở **Âm thanh → Bộ đọc** (server cần `TTS_PROVIDER=gemini`); lưu key không tự đổi giọng, và khi Gemini không đọc được thì Piper đọc thay. Danh sách nhà cung cấp nằm ở `src/shared/llmProviders.ts`, phải khớp với backend.
- **Cloud hay Local**: hai ô lớn ở mục **Model trả lời bạn** của tab **AI** cho biết model nào đang trả lời, bấm là đổi. Ngoài màn hình chính, nhãn cạnh nút **Cài đặt** luôn ghi model đang dùng (đám mây xanh dương là Cloud, máy tính xanh lá là Local), báo một câu khi vừa đổi, và bấm vào thì mở tab **AI**. Dưới mỗi câu trả lời có tên model đã được hỏi; không có tên nghĩa là app tự hiểu bằng các mẫu câu có sẵn. Mã nguồn: `src/renderer/src/utils/answeringModel.ts`, `src/renderer/src/components/ModelBadge.tsx`.
- **Góp ý & báo lỗi** gửi qua server vào bảng `feedback`; người vận hành đọc bằng `npm run feedback` trong voice-backend. Thông tin kỹ thuật gồm phiên bản, hệ điều hành, ngôn ngữ, model đang dùng và 10 mã lỗi gần nhất (`src/main/backend/errorLog.ts`), hiện ra đầy đủ trước khi gửi và tắt được; không có nội dung trò chuyện, lịch hay key. Chưa gửi được thì chữ đã gõ vẫn còn, và có nút sao chép để gửi cách khác.
- **Các cột**: cửa sổ rộng từ 1120 px có ba cột: **Lịch của bạn** bên trái (Tuần này, Tháng này, Sau này, tuần bắt đầu từ thứ Hai; lịch vừa qua nằm ở cuối, chữ nhạt hơn), khung chat ở giữa, câu lệnh mẫu và thẻ **Giọng nói** bên phải. Từ 860 px tới 1119 px chỉ lịch đứng thành cột, câu mẫu thành một hàng trên khung chat; hẹp hơn nữa thì lịch thu lại thành một dòng trên cùng. Bấm vào tiêu đề của một thẻ trong cột để thu gọn thẻ đó còn một dòng, bấm lại để mở. Máy nhớ thẻ nào đang thu gọn; khi thu gọn, thẻ **Giọng nói** vẫn cho thấy trạng thái micro và **Lịch của bạn** vẫn ghi số lịch sắp tới (`src/renderer/src/hooks/useFold.ts`).
- **SLM trên máy này**: chọn một trong bốn mô hình nhỏ rồi bấm **Tải về**: Qwen3.5 2B (2,7 GB, nhẹ nhất), Qwen3.5 4B (3,3 GB, nên dùng), Gemma 3 4B (3,4 GB) hoặc Qwen3.5 9B (6,6 GB, cần máy mạnh). Mô hình hiểu các câu về lịch, trò chuyện, viết, dịch, trả lời câu hỏi và đặt tên cho các cuộc trò chuyện; vì nhỏ nên dễ sai hơn LLM trực tuyến ở câu khó. Nút **Chạy thử** hỏi model một câu ngắn rồi hiện nguyên văn câu trả lời và số giây. Cần [Ollama](https://ollama.com/download). App nhờ Ollama tải, hiện % và dùng luôn khi xong; nếu đang dùng một mô hình khác trên máy thì mô hình đó trả lời tiếp cho tới khi bạn bấm **Dùng** ở mô hình mới. Có nhiều mô hình trên máy thì đổi qua lại bằng nút **Dùng**, và chỉ mô hình đang dùng nằm trong bộ nhớ. Danh sách nằm ở `src/shared/localModels.ts`. Mọi câu đều do model trên máy đọc, không gửi tới nhà cung cấp nào kể cả khi đã lưu key, kèm cách đọc nhanh của các mẫu câu làm gợi ý (hỏi lần đầu để biết bạn muốn gì, và nếu là trò chuyện thì hỏi lần hai để viết câu trả lời); riêng câu trả lời cho câu hỏi trợ lý đang chờ (như “có”, “không”) và câu sửa nhanh lịch vừa tạo hoặc vừa đổi (như “à nhầm, 4 giờ”, “thứ 6 nữa”) thì được xử lý ngay. Model được nạp vào bộ nhớ ngay khi chọn Local (và khi mở app mà đang chọn Local), được giữ ở đó khi app còn mở và nhả ra khi chuyển sang Cloud. Model lỗi hoặc quá chậm (quá 45 giây) thì trợ lý hiểu theo mẫu có sẵn. Chỉ có CPU thì mỗi câu phải hỏi model mất khoảng 10 đến 20 giây (đo trên i5-13400F); có card đồ họa rời thì nhanh hơn nhiều. App gọi Ollama ở `http://127.0.0.1:11434` (đổi bằng `VOICE_CALENDAR_OLLAMA_URL`, chỉ nhận địa chỉ của chính máy này). Mã nguồn: `src/main/llm/localLlm.ts`.

### Test

```bash
pnpm test        # unit: client backend (fake server), handler IPC, đăng nhập Google (loopback), TTS/streaming, tiện ích
pnpm test:e2e    # end-to-end với voice-backend THẬT (~3 phút)
pnpm demo:check  # các câu trong docs/demo-scenarios.md với một voice-backend đang chạy (--voice: như khi nói)
pnpm help:check  # câu mẫu của các hướng dẫn trong Trợ giúp, 3 ngôn ngữ, với một voice-backend tạm chỉ dùng mẫu câu (như test:e2e)
```

`pnpm test:e2e` tự làm hết:

- build `../voice-backend` nếu cần (đổi bằng `VOICE_BACKEND_DIR`);
- tạo database tạm trên `postgres-test` (cổng 55433, tự `docker compose up -d postgres-test` nếu chưa chạy; đổi bằng `E2E_DATABASE_ADMIN_URL`) và xóa nó khi xong;
- chạy backend với dev login, NLU rule, TTS mock, một Gemini giả cục bộ (`GOOGLE_GEMINI_BASE_URL`) và một Ollama giả (không đụng tới Ollama thật của máy);
- chạy các bộ test:
  - `test/e2e/api.e2e.ts`: mọi kênh `window.api` qua code main thật.
  - `test/e2e/gui.e2e.ts`: mở app Electron thật, điều khiển qua DevTools protocol. Micro giả phát `/usr/share/sounds/alsa/Front_Center.wav` (đổi bằng `E2E_SPEECH_WAV`), nên chạy đủ chuỗi VAD → STT → agent → TTS.
  - `test/e2e/settings.e2e.ts`: từng mục trong Cài đặt, kiểm tra cả tác dụng thật (âm lượng, loa, micro, phím tắt, dữ liệu trên server).
  - `test/e2e/look.e2e.ts`: tab Giao diện: màu chủ đề, hình nền có sẵn và ảnh của người dùng, độ mờ, và đo độ tương phản của từng dòng chữ trên màn hình với một hình nền kẻ ô đen trắng.
  - `test/e2e/tour.e2e.ts`: hướng dẫn cho người mới: chỗ nào sáng, chỗ nào bấm được, gõ thử và nói thử, giọng đọc, bàn phím, cửa sổ nhỏ, xem lại từ Cài đặt. Các bộ GUI khác mở app như người đã xem hướng dẫn và đã chọn ngôn ngữ.
  - `test/e2e/help.e2e.ts`: bảng chọn ngôn ngữ lần đầu (tiếng Anh, quốc kỳ, `Esc` không đóng, lựa chọn được lưu vào tài khoản) và Trợ giúp: gửi câu mẫu, trả lời câu hỏi của trợ lý, mở Cài đặt đúng dòng, mở các cuộc trò chuyện.
  - `test/e2e/event-details.e2e.ts`: danh sách lịch cạnh khung chat, thẻ lịch và bảng sửa chi tiết (địa điểm, thông báo, lặp lại, tag màu, trạng thái, mô tả), sửa riêng một lần hoặc tất cả các lần của lịch lặp. Đặt `E2E_SHOTS=<thư mục>` để lưu thêm ảnh chụp cửa sổ.
  - `test/e2e/conversations.e2e.ts`: bảng các cuộc trò chuyện: cuộc mới mỗi lần mở app, mở lại và nói tiếp cuộc cũ, đổi cuộc khi đang chờ trả lời, đặt tên (bằng LLM, bằng SLM, không có AI), xóa, tải thêm, mở và đóng bảng ở nhiều cỡ cửa sổ. `E2E_SHOTS` cũng dùng được ở đây.
  - `test/e2e/wake.e2e.ts`: với từng ngôn ngữ, câu gọi → câu lệnh → đồng ý → ngủ lại sau 30 giây, giọng nói do Piper tạo. Cần `pnpm stt:model`, `PIPER_BINARY_PATH` và, cho tiếng Anh, tiếng Trung, `WHISPER_STT_URL` (cùng tên với biến trong `voice-backend/.env`). Thiếu thì tự bỏ qua.

Bộ GUI cần màn hình (DISPLAY), sẽ tự bỏ qua nếu không có. Cửa sổ app hiện lên trong lúc chạy. Dữ liệu app nằm trong thư mục tạm, không đụng profile thật.

## Recommended IDE Setup

- [VSCode](https://code.visualstudio.com/) + [ESLint](https://marketplace.visualstudio.com/items?itemName=dbaeumer.vscode-eslint) + [Prettier](https://marketplace.visualstudio.com/items?itemName=esbenp.prettier-vscode)

## Project Setup

### Install

```bash
$ pnpm install
```

### Development

```bash
$ pnpm dev
```

### Build

```bash
# Windows: dist/…-setup.exe
$ pnpm build:win

# Ubuntu: dist/….deb
$ pnpm build:linux

# macOS
$ pnpm build:mac
```

Chạy `pnpm stt:model` trước, vì mô hình nghe câu gọi được đóng gói cùng app.

### Phát hành

Bản cài đặt nằm ở trang [Releases](https://github.com/datt-c46/voice-calendar-agent/releases). Để ra bản mới: đổi `version` trong `package.json`, viết `docs/releases/v<version>.md`, rồi đẩy tag `v<version>`. Nếu bản mới cần server mới (như 1.0.5, đăng nhập không còn PKCE) thì đẩy image `victor1905/voice-calendar-backend` lên Docker Hub trước khi đẩy tag. GitHub Actions (`.github/workflows/release.yml`) tạo file `.exe` và `.deb`, cài thử và mở thử từng bản (`scripts/check-package.mjs`), sau đó đăng lên trang Releases.

App đã cài tìm server ở `http://localhost:4001`, nên chạy máy chủ bằng Docker trên cùng máy là dùng được ngay. Server ở chỗ khác thì đặt `VOICE_BACKEND_URL=…` trong file `.env` ở `%APPDATA%\voice-calendar-agent\` (Windows) hoặc `~/.config/voice-calendar-agent/` (Ubuntu).
