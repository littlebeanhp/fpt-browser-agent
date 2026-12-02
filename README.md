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

1. Build: `npm install && npm run build` (Node 20+). Kết quả nằm ở `dist/`.
2. Mở `chrome://extensions`, bật **Developer mode**, bấm **Load unpacked** rồi chọn thư mục `dist/`.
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

Provider và model mặc định lấy từ `public/config.js` (tuỳ chọn, copy từ `config.example.js`, rồi build lại).
Extension không bao giờ đọc API key từ `config.js`, nên gói hay chia sẻ thư mục này không làm lộ key.

## Phát triển

Stack: React 19 + Vite 8 + TypeScript + Tailwind CSS v4 + shadcn/ui (Radix) và AI Elements. Token màu
shadcn mang bảng màu FPT, tự theo sáng/tối của hệ thống (`src/sidepanel/styles/app.css`). Thêm component:
`npx shadcn@latest add <tên>` (cấu hình ở `components.json`). Không dùng plugin CRX: Vite build hai entry (`sidepanel.html` và
`src/background/index.ts` → `background.js`), `public/` (manifest, icon) được copy nguyên vào `dist/`.

| Thư mục | Vai trò |
|---|---|
| `src/browser/` | Điều khiển trình duyệt: CDP (chuột, phím, screenshot), snapshot DOM, overlay, chặn ô nhạy cảm |
| `src/agent/` | Tool schema, system prompt, vòng lặp agent, client LLM, lịch sử (nén ảnh và kết quả cũ), quản lý tab |
| `src/shared/` | Provider, settings (`chrome.storage.local`), i18n (`i18n/`: vi là bộ gốc, en, ja) |
| `src/sidepanel/` | UI React: store session, form cài đặt, component, CSS token sáng/tối |
| `src/components/ui/` | Component shadcn/ui (sinh bởi CLI, sửa trực tiếp được) |
| `src/components/ai-elements/` | AI Elements đã rút gọn: conversation, message, prompt-input, chain-of-thought, suggestion, shimmer — không kéo theo `ai`/streamdown; câu trả lời render bằng Markdown an toàn của dự án |
| `src/background/` | Mở side panel; gỡ debugger và overlay khi panel đóng |

Agent và panel giao tiếp bằng event chuẩn [AG-UI](https://docs.ag-ui.com) (`@ag-ui/core`, xem `src/agent/agui.ts`):
`RUN_STARTED` → `STEP_STARTED`/`STEP_FINISHED` (kèm token usage) → `TEXT_MESSAGE_*` và `TOOL_CALL_*` (ảnh chụp là image part
trong `TOOL_CALL_RESULT`) → `RUN_FINISHED` (kết quả: trả lời xong / dừng / hết bước) hoặc `RUN_ERROR`. Reducer của panel
(`sidepanel/store/session-reducer.ts`) dựng hội thoại từ các event này, và chịu được text hay arguments gửi thành nhiều phần.
Spec Generative UI (`src/shared/ui-spec.ts`) được kiểm tra hai lần, ở agent và ở panel: chỉ cho qua chuỗi thuần, link http(s)
không kèm thông tin đăng nhập, và có giới hạn kích thước.

Import trong `src/` luôn dùng alias `@/` (vd `@/agent/agent`), không dùng `./`/`../`; unit test `src/import-alias.test.ts` chặn import tương đối.

Ngôn ngữ giao diện: Tiếng Việt, English, 日本語 — chọn ở ⚙ Cài đặt (áp dụng ngay, mặc định theo ngôn ngữ trình duyệt).
Thêm chuỗi: khai báo key trong `src/shared/i18n/vi.ts`, TypeScript bắt `en.ts`/`ja.ts` phải có đủ; unit test kiểm tra tham số
`{…}` khớp giữa các ngôn ngữ. Tên/mô tả extension ở `public/_locales/`. System prompt, mô tả tool và kết quả tool gửi cho model
luôn bằng tiếng Anh; agent trả lời theo ngôn ngữ người dùng viết.

`npm run dev` build lại khi file thay đổi (reload extension trong `chrome://extensions`). `npm run typecheck`,
`npm test` (unit test, vitest).

## Bảo mật

- Key chỉ được gửi tới endpoint của provider đã chọn và qua HTTPS. Endpoint Custom phải là `https://` (riêng
  localhost được dùng `http://`), không được chứa user/mật khẩu hay `?query`. Mỗi provider có key riêng, nên key của
  provider này không bao giờ bị gửi sang provider khác.
- Key được xác thực trước khi lưu. Với OpenRouter, extension kiểm tra qua `/api/v1/key`, vì `/models` của OpenRouter
  không kiểm tra key.
- Agent chỉ được mở URL `http(s)`. Các dạng `javascript:`, `data:`, `file:`, `chrome://`, `chrome-extension://`
  đều bị chặn.
- Agent không được gõ hay dán vào ô mật khẩu, ô OTP/2FA hay ô thông tin thẻ, kể cả khi ô nằm trong iframe (form
  đăng nhập SSO, cổng thanh toán), và giá trị của các ô này bị ẩn khi đọc trang.
- Mọi dữ liệu đến từ trang (nội dung, tiêu đề và URL tab, danh sách option, kết quả điều hướng) gửi cho model đều
  được bọc trong `<untrusted_web_content>`, và model được dặn không làm theo chỉ dẫn nằm trong đó (chống prompt
  injection).
- UI render bằng React, không dùng `innerHTML`; markdown của model được dựng thành phần tử React. CSP chặn script
  inline và script từ nguồn ngoài.
- Khi đóng side panel, debugger và overlay được gỡ khỏi mọi tab (background làm nốt nếu panel đóng đột ngột).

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
| `render_ui` | Không đụng tới trình duyệt: hiển thị kết quả có cấu trúc trong khung chat dưới dạng thẻ (`cards`), bảng (`table`), số liệu (`stats`), danh sách nguồn (`links`) hoặc hộp lưu ý (`callout`). Model gọi tool này cùng lời tóm tắt trong câu trả lời cuối, nên không tốn thêm lượt gọi LLM |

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

Agent chỉ đóng được tab do chính nó mở. Nếu bạn đóng tab của một session đang chạy, agent báo lỗi và tự mở tab mới
hoặc hỏi bạn, chứ không chuyển sang thao tác trên tab khác. Nút Dừng (hoặc Esc) huỷ ngay thao tác đang chạy.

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
- Kết quả tool cũ được rút gọn và chỉ giữ 2 ảnh gần nhất, để hội thoại dài không vượt context của model.
- Lịch sử hội thoại và các session mất khi đóng side panel. Mỗi cửa sổ Chrome có side panel và danh sách session
  riêng.

## Kiểm thử

```bash
npm test                 # unit test (vitest)
npm run chrome           # tải Chrome for Testing (~450 MB) vào test/.chrome (đã gitignore)
npm run e2e              # build dist/ + dist-test/, chạy e2e với mock API, không gọi LLM thật
FPT_API_KEY=... npm run e2e:llm   # thêm một tác vụ thật qua FPT Token Factory (tuỳ chọn FPT_MODEL)
```

E2E dùng bản build `--mode test` (`dist-test/`), bản này mở các hook nội bộ cho test. Bản `dist/` để phát hành không
chứa các hook đó (test có kiểm tra). Chrome bản thường không dùng được vì nó chặn `--load-extension`. Trên Windows
truyền đường dẫn `chrome.exe` làm tham số: `node test/e2e.mjs "<path>"`.

## Phát hành

Workflow `.github/workflows/release.yml` chỉ chạy khi push tag `v*`. Nó chạy typecheck, unit test và e2e (mock
API), đóng gói `dist/` thành `fpt-browser-agent-<version>.zip`, rồi tạo GitHub Release kèm file đó. File zip dùng
được cho Chrome Web Store và cho Load unpacked (giải nén trước).

```bash
# 1. Tăng version ở cả package.json và public/manifest.json (phải trùng nhau)
# 2. Commit, rồi:
git tag v0.3.0 && git push origin v0.3.0
```

Tag lệch version thì workflow dừng ngay (`scripts/check-version.mjs`). Tag có hậu tố (`v0.4.0-rc.1`, khi đó
package.json là `0.4.0-rc.1`, manifest là `0.4.0`) được tạo thành pre-release.
