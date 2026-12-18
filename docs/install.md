# Cài Voice Calendar Agent

App cần máy chủ của nó chạy trên cùng máy. Làm lần lượt 2 bước dưới, rồi đăng nhập bằng tài khoản Google bất kỳ.

## 1. Chạy máy chủ bằng Docker

Cài Docker: Ubuntu dùng [Docker Engine](https://docs.docker.com/engine/install/ubuntu/), Windows dùng [Docker Desktop](https://docs.docker.com/desktop/setup/install/windows-install/) rồi mở **Git Bash**. Sau đó copy **cả khối lệnh** dưới, dán vào terminal và bấm Enter:

```bash
bash <<'VCA_EOF'
PORT=4001
IMG=victor1905/voice-calendar-backend:latest
CONF="$HOME/.voice-calendar-backend.env"
if [ ! -f "$CONF" ]; then
  umask 077
  {
    echo "JWT_SECRET=$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')"
    echo "TOKEN_ENCRYPTION_KEY=$(head -c 32 /dev/urandom | base64)"
  } > "$CONF"
fi
docker pull "$IMG"
docker network create vca >/dev/null 2>&1
docker rm -f vca-backend >/dev/null 2>&1
for c in $(docker ps -q --filter "publish=$PORT"); do docker stop "$c" >/dev/null; done
docker start vca-db >/dev/null 2>&1 || docker run -d --name vca-db --network vca --restart unless-stopped \
  -e POSTGRES_USER=voice -e POSTGRES_PASSWORD=voice -e POSTGRES_DB=voice_backend \
  -v vca-pgdata:/var/lib/postgresql/data postgres:16-alpine >/dev/null
until docker exec vca-db pg_isready -U voice -d voice_backend >/dev/null 2>&1; do sleep 1; done
docker run -d --name vca-backend --network vca --restart unless-stopped -p "$PORT:4000" \
  --env-file "$CONF" \
  -e DATABASE_URL=postgresql://voice:voice@vca-db:5432/voice_backend \
  -e PUBLIC_BASE_URL="http://localhost:$PORT" \
  "$IMG" >/dev/null
READY_URL="http://localhost:$PORT/ready"
until curl -fs "$READY_URL"
do sleep 2
done
echo
echo "Server ready on port $PORT"
VCA_EOF
```

- Lần đầu lệnh tải khoảng 1,2 GB và tạo file `~/.voice-calendar-backend.env`, giữ các mã bí mật của máy chủ.
- Khối lệnh trên [trang Releases](https://github.com/datt-c46/voice-calendar-agent/releases/latest) có thêm 2 dòng đăng nhập Google: hãy copy bản ở đó.
- Chạy lại lệnh lúc nào cũng được: dữ liệu giữ nguyên. Máy chủ tự chạy lại khi bật máy.
- Thấy `{"status":"ok","db":"up"}` và `Server ready on port 4001` là xong.

## 2. Cài app

**Windows 10/11 (64-bit)**: tải file `…-setup.exe` ở trang [Releases](https://github.com/datt-c46/voice-calendar-agent/releases) rồi mở. File chưa có chữ ký số nên Windows có thể cảnh báo: bấm **More info** rồi **Run anyway**.

**Ubuntu 22.04 trở lên (64-bit)**: tải file `.deb` rồi chạy `sudo apt install ./voice-calendar-agent-<phiên bản>-amd64.deb`.

App tự tìm máy chủ ở `http://localhost:4001`, không cần cài đặt gì thêm.

## Đổi cổng máy chủ

Cổng 4001 đã bận, hoặc muốn dùng cổng khác (ví dụ 4005):

1. Trong khối lệnh ở bước 1, sửa dòng `PORT=4001` thành `PORT=4005` rồi chạy lại.
2. Báo cho app biết cổng mới: tạo file `.env` trong thư mục dữ liệu của app, chứa dòng `VOICE_BACKEND_URL=http://localhost:4005`, rồi đóng hẳn và mở lại app.

   | Hệ điều hành | Thư mục dữ liệu của app           |
   | ------------ | --------------------------------- |
   | Windows      | `%APPDATA%\voice-calendar-agent\` |
   | Ubuntu       | `~/.config/voice-calendar-agent/` |

   Trên Ubuntu hoặc Git Bash, 1 lệnh là xong (Git Bash: thay `~/.config` bằng `"$APPDATA"`):

   ```bash
   mkdir -p ~/.config/voice-calendar-agent && echo 'VOICE_BACKEND_URL=http://localhost:4005' > ~/.config/voice-calendar-agent/.env
   ```

3. Đăng nhập Google chỉ chạy ở cổng 4001, cổng đã khai báo với Google. Cổng khác cần chủ app thêm redirect URI `http://localhost:<cổng>/api/v1/auth/google/callback` trên Google Cloud.

## Kiểm tra, xem log, dừng

```bash
curl http://localhost:4001/ready      # {"status":"ok","db":"up"}
docker logs -f vca-backend            # nhật ký của máy chủ
docker stop vca-backend vca-db        # dừng (chạy lại khối lệnh để bật)
```

Xóa hẳn máy chủ và dữ liệu: `docker rm -f vca-backend vca-db && docker volume rm vca-pgdata`.

## Cập nhật bản mới

1. **Máy chủ trước**: chạy lại khối lệnh ở bước 1. Lệnh tự tải máy chủ mới; dữ liệu giữ nguyên, máy chủ tự cập nhật cơ sở dữ liệu khi khởi động.
2. **Rồi tới app**: cài bản mới đè lên bản cũ như ở bước 2.

## Lần đầu mở app

1. Chọn ngôn ngữ: bấm vào quốc kỳ (Vietnam, United Kingdom hoặc China) rồi bấm **Continue**. Đổi lại được ở **Cài đặt → Chung**.
2. Đăng nhập, rồi làm theo phần hướng dẫn cho người mới.
3. Cần xem cách làm 1 việc thì bấm **Trợ giúp** ở góc trên bên phải và chọn hướng dẫn: app tô sáng chỗ cần bấm và dẫn từng bước.

## AI cho trợ lý

Lần đầu mở app, phần hướng dẫn giúp chọn AI; xem lại ở **Cài đặt → AI** hoặc **Trợ giúp → Chọn AI cho trợ lý**.

- **Cloud**: làm theo hình từng bước để lấy API key Gemini miễn phí rồi dán vào app (hoặc dùng key của OpenAI, Anthropic, OpenRouter, DeepSeek).
- **Local**: app xem máy có bao nhiêu RAM, card đồ họa và ổ đĩa trống, ghi model nào hợp với máy và gợi ý 1 model; bấm **Tải về**. Máy chưa có Ollama thì app tự tải Ollama (khoảng 1,8 GB, chỉ lần đầu) rồi tải model; lần đầu cần gần 10 GB ổ đĩa trống. Máy không có card đồ họa rời thì mỗi câu lệnh có thể mất 10 đến 20 giây.

Giọng đọc mặc định là Piper. Có key Gemini thì chọn được giọng Gemini ở **Cài đặt → Âm thanh → Bộ đọc**.
