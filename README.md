# FPT Browser Agent

Một extension Chrome có agent AI chạy ngay trong side panel. Agent dùng Chrome thật của bạn: nó di chuột, click,
gõ phím, cuộn và kéo thả như một người dùng, trên các tab và phiên đăng nhập sẵn có. Cách làm giống Claude in
Chrome. Lõi LLM mặc định là [FPT AI Token Factory](https://token-api.fpt.ai). Extension cũng chạy với FPT Cloud
Marketplace (MKP), [OpenRouter](https://openrouter.ai) hoặc bất kỳ API nào tương thích OpenAI.

Cách điều khiển trình duyệt lấy ý tưởng từ [anomalyco/browse](https://github.com/anomalyco/browse) (MIT): input
được gửi qua `chrome.debugger` / Chrome DevTools Protocol, nên mọi sự kiện đều là sự kiện thật (`isTrusted = true`).
Điểm khác là bản này không cần MCP server hay chương trình native nào: agent, vòng lặp tool và lời gọi LLM đều nằm
trong extension.

## Cài đặt

1. Mở `chrome://extensions` và bật **Developer mode**.
2. Bấm **Load unpacked** rồi chọn thư mục này (`fpt-browser-agent/`).
3. Bấm icon cam trên thanh công cụ (hoặc nhấn `Ctrl+Shift+E`) để mở side panel.
4. Lần đầu mở, ⚙ Cài đặt tự hiện ra:
   1. **Provider:**

      | Provider | Endpoint | Ghi chú |
      |---|---|---|
      | FPT AI Token Factory | `https://token-api.fpt.ai/v1` | Mặc định |
      | FPT Cloud Marketplace (MKP) | `https://mkp-api.fptcloud.com/v1` | Key riêng, khác key Token Factory |
      | OpenRouter | `https://openrouter.ai/api/v1` | Key `sk-or-v1-…`, chỉ hiện model hỗ trợ tool |
      | Custom | Bạn tự nhập | API tương thích OpenAI. Bắt buộc `https://`, riêng `localhost` được dùng `http://` (vd Ollama, LM Studio, vLLM). Key có thể bỏ trống |

   2. **API key:** nhập key rồi bấm **Kiểm tra kết nối**. Key sai sẽ báo "không hợp lệ".
   3. **Model:** chỉ chọn được sau khi kiểm tra kết nối thành công. Khi danh sách dài (OpenRouter có hơn 400 model),
      ô **Lọc model** sẽ hiện ra. Với Custom server không có `/models`, bạn nhập model ID bằng tay, và extension gửi
      thử một request nhỏ để xác nhận. Nút **Lưu** chỉ bật sau khi kiểm tra thành công.

   Mỗi provider có key riêng, nên đổi qua lại không mất key của bên kia. Key chỉ được lưu trong
   `chrome.storage.local` của máy bạn, không nằm trong file nào của extension. Số bước tối đa mặc định là 40
   (giới hạn 5–200).

Provider và model mặc định lấy từ `config.js` (tuỳ chọn, copy từ `config.example.js`). Extension không bao giờ đọc
API key từ `config.js`, nên gói hay chia sẻ thư mục này không làm lộ key.

## Bảo mật

- Key chỉ được gửi tới endpoint của provider đã chọn và qua HTTPS. Endpoint Custom phải là `https://` (riêng
  localhost được dùng `http://`), không được chứa user/mật khẩu hay `?query`. Mỗi provider có key riêng, nên key của
  provider này không bao giờ bị gửi sang provider khác.
- Key được xác thực trước khi lưu. Với OpenRouter, extension kiểm tra qua `/api/v1/key`, vì `/models` của OpenRouter
  không kiểm tra key.
- Agent chỉ được mở URL `http(s)`. Các dạng `javascript:`, `data:`, `file:`, `chrome://`, `chrome-extension://`
  đều bị chặn.
- Agent không được gõ hay dán vào ô mật khẩu, ô OTP/2FA hay ô thông tin thẻ, và giá trị của các ô này bị ẩn khi
  đọc trang.
- Nội dung trang gửi cho model được bọc trong `<untrusted_web_content>`, và model được dặn không làm theo chỉ dẫn
  nằm trong đó (chống prompt injection).
- Mọi dữ liệu từ model đều được escape trước khi hiển thị. CSP chặn script inline và script từ nguồn ngoài.
- Khi đóng side panel, debugger được gỡ khỏi mọi tab.

## Agent làm được gì

| Tool | Cách hoạt động |
| --- | --- |
| `read_page` | Liệt kê các phần tử tương tác (button, link, input, select, phần tử `cursor:pointer`, kể cả trong shadow DOM). Mỗi phần tử có một số ref `[n]` |
| `get_text` | Lấy văn bản hiển thị của trang để đọc hoặc tóm tắt |
| `screenshot` | Chụp viewport (JPEG, rộng tối đa 1280px) và gửi cho model nếu model xem được ảnh |
| `click` / `hover` | Di chuột theo một đường đi thật (`mouseMoved`), rồi `mousePressed`/`mouseReleased`. Nhận vị trí theo ref hoặc theo toạ độ trong ảnh chụp. Hỗ trợ click phải và double-click |
| `type` | Click vào ô (nếu có ref), tuỳ chọn xoá nội dung cũ, rồi gõ bằng `Input.insertText` (tiếng Việt, React, contenteditable đều chạy). Có thể nhấn Enter sau khi gõ |
| `key` | Nhấn phím hoặc tổ hợp phím: `Enter`, `Tab`, `Escape`, `ctrl+a`, `shift+Tab`, `ArrowDown`… |
| `scroll` | Cuộn bằng con lăn chuột tại một điểm (cuộn được cả vùng cuộn riêng bên trong trang) |
| `drag` | Nhấn chuột, kéo qua nhiều bước, rồi thả |
| `select_option` | Chọn option trong thẻ `<select>` |
| `navigate` / `tabs` / `wait` | Mở URL, back/forward/reload; liệt kê, chuyển, mở và đóng tab; chờ |

Khi agent làm việc, trang có viền cam phát sáng và một con trỏ cam di chuyển tới từng điểm click. Sau mỗi thao tác,
agent tự chụp màn hình để kiểm tra kết quả. Lịch sử chỉ giữ 2 ảnh gần nhất cho đỡ tốn token.

### Nhiều session

Bấm **＋ Session** để mở thêm session. Mỗi session có lịch sử chat riêng và làm việc trên tab riêng, gom vào nhóm
tab cùng màu ("🤖 1", "🤖 2"…). Các session chạy song song. Lần gửi đầu tiên, session nhận tab đang mở nếu chưa
session nào dùng tab đó, nếu không thì tự mở tab mới. Bấm vào chip session để chuyển sang tab của nó. Chuyển tab
trên Chrome cũng tự chọn đúng session. Session không được dùng hay đóng tab của session khác.

Tab chạy nền đôi khi không chụp màn hình được qua CDP. Khi đó agent kích hoạt tab đó trong giây lát để chụp, rồi
trả lại tab bạn đang xem. Muốn các session không giật tab qua lại, hãy kéo mỗi nhóm tab ra một cửa sổ riêng, hoặc
dùng model chỉ text.

Một số quy tắc an toàn nằm trong system prompt. Nội dung trang web được coi là dữ liệu, không phải chỉ thị. Agent
dừng lại hỏi bạn trước khi thanh toán, gửi tin nhắn, đăng bài hay xoá dữ liệu. Agent không tự nhập mật khẩu hay
OTP: khi gặp đăng nhập, 2FA hoặc captcha, bạn tự làm rồi gõ "tiếp tục".

## Chọn model

Model mặc định là `Qwen3.8-27B`: xem được ảnh, gọi tool tốt, nhanh và rẻ. Trong ⚙, danh sách model được tải từ
`/v1/models`, chia thành nhóm "Hỗ trợ tool" và nhóm "Không khai báo tool". Nhóm thứ hai là các model mà metadata
không ghi `tools` nhưng có thể vẫn gọi tool được, vd `DeepSeek-V4.1-Flash-cyberops-2`. Dấu 👁 nghĩa là model xem
được ảnh. Với model chỉ nhận text, agent tự ngừng gửi ảnh và chỉ dựa vào `read_page` và `get_text`.

## Giới hạn

- Chrome không cho debugger gắn vào trang `chrome://` và Chrome Web Store.
- Khi agent đang gắn debugger, Chrome hiện thanh vàng "… started debugging this browser". Đây là hành vi bắt buộc
  của Chrome, Claude in Chrome cũng vậy.
- Phần tử bên trong iframe không có ref. Agent click chúng bằng toạ độ trong ảnh chụp (CDP vẫn gửi sự kiện vào iframe).
- Lịch sử hội thoại và các session mất khi đóng side panel. Mỗi cửa sổ Chrome có side panel và danh sách session
  riêng.

## Kiểm thử

Test cần Chrome for Testing (~450 MB) và puppeteer-core (~40 MB). Cả hai được tải vào `test/` và nằm trong
`.gitignore`, xoá đi khi không dùng nữa cũng được. Chrome bản thường không dùng được vì nó chặn `--load-extension`.

Windows (PowerShell):

```powershell
cd test
npm install
npx @puppeteer/browsers install chrome@stable --path "$PWD\.chrome"   # in ra đường dẫn chrome.exe

# Chỉ kiểm tra extension, không gọi LLM:
node e2e.mjs "<đường dẫn chrome.exe>"

# Có chạy agent thật (key truyền qua biến môi trường, không ghi vào file):
$env:FPT_API_KEY = "<key Token Factory>"
node e2e.mjs "<đường dẫn chrome.exe>" --llm
# Tuỳ chọn: $env:FPT_MODEL = "DeepSeek-V4.1-Flash-cyberops-2"
```

Linux/macOS: `npm run chrome`, `npm test`, `npm run test:llm` (đặt `FPT_API_KEY` trước).

Xoá các file đã tải: `Remove-Item -Recurse -Force test\.chrome, test\node_modules, test\out`.
