# Privacy Policy — FPT Browser Agent

_Last updated: December 1, 2026_

FPT Browser Agent ("the extension") is an AI agent that operates your Chrome browser on your instructions. This
policy explains what data the extension handles and where it goes.

## Summary

- The developer of the extension does **not** run any server and does **not** collect, receive, store or sell any of
  your data. There is no analytics or tracking.
- When you give the agent a task, the content it needs is sent **directly from your browser to the AI provider you
  chose** (FPT AI Token Factory, FPT Cloud Marketplace, OpenRouter, or a custom endpoint you entered).
- Your API keys and settings are stored only in your browser.

## Data stored on your device

| Data | Where | How long |
|---|---|---|
| Settings (provider, endpoint, model, options) | `chrome.storage.local` | Until you change them or remove the extension |
| API keys you enter | `chrome.storage.local` | Until you change them or remove the extension |
| Conversation and agent steps (text only, no screenshots) | `chrome.storage.local`, if "Keep conversations" is on (default) | Until you start a new conversation, turn the setting off (this deletes the saved copy) or remove the extension |

## Data sent to your chosen AI provider

Only while the agent is working on a task you gave it, the extension sends to the AI provider you selected:

- your instructions in the chat;
- content of the tab the agent works in: page URL and title, visible text, a list of interactive elements, and
  screenshots of the visible area (screenshots only if "send screenshots" is enabled and the model accepts images);
- titles and URLs of tabs in the current window, only when the agent lists tabs;
- your API key, as the authorization header for that provider.

Tokens, codes and passwords in URLs are replaced by `REDACTED` before they are sent (setting "Mask tokens in URLs", on by default).

Values of password, one-time-code (OTP/2FA) and payment-card fields are masked before page content is sent, and
the agent is blocked from typing into those fields.

What the provider does with this data is governed by that provider's own terms and privacy policy, for example
[FPT AI](https://fpt.ai), [FPT Cloud](https://fptcloud.com), [OpenRouter](https://openrouter.ai/privacy). For a
custom endpoint, the operator of that endpoint is responsible.

Your API key is only sent to the endpoint of the provider it belongs to, and only over HTTPS (plain HTTP is allowed
only for a server on your own computer, `localhost`).

## What the extension does not do

- It does not sell or transfer your data to third parties, other than sending task content to the AI provider you
  chose, as described above.
- It does not use your data for advertising, profiling, or creditworthiness/lending purposes.
- It does not read pages or act on tabs unless you give the agent a task.
- It does not load or run remote code.

## Permissions

- `debugger`: send real mouse and keyboard input and take screenshots of the tab the agent works in.
- `scripting`: read the page's text and interactive elements, and show the agent's cursor on the page.
- `tabs`, `tabGroups`: know the active tab, open/switch/close tabs for the agent, and group each session's tabs.
- `sidePanel`: show the chat interface in Chrome's side panel.
- `downloads`: save files the agent creates for you (reports, CSV, JSON, screenshots…) into `Downloads/FPT Browser Agent`. Can be turned off in Settings.
- `notifications` (optional, asked when you save the setting): tell you when a task is done or needs you while you are not looking at the panel.
- `storage`: save your settings and API keys on your device.
- Host access to all sites: the agent can work on whichever website you ask it to, and call the AI provider you
  configured.

## Contact

Questions about this policy: open an issue at https://github.com/littlebeanhp/fpt-browser-agent/issues

---

# Chính sách quyền riêng tư — FPT Browser Agent

_Cập nhật: 01/12/2026_

FPT Browser Agent ("extension") là agent AI thao tác trình duyệt Chrome theo yêu cầu của bạn. Chính sách này giải
thích extension xử lý dữ liệu gì và gửi đi đâu.

## Tóm tắt

- Nhà phát triển extension **không** vận hành máy chủ nào và **không** thu thập, nhận, lưu hay bán dữ liệu của bạn.
  Không có analytics hay theo dõi.
- Khi bạn giao việc cho agent, nội dung cần thiết được gửi **thẳng từ trình duyệt của bạn tới nhà cung cấp AI bạn
  chọn** (FPT AI Token Factory, FPT Cloud Marketplace, OpenRouter, hoặc endpoint tuỳ chỉnh do bạn nhập).
- API key và cài đặt chỉ được lưu trong trình duyệt của bạn.

## Dữ liệu lưu trên máy bạn

| Dữ liệu | Nơi lưu | Thời hạn |
|---|---|---|
| Cài đặt (provider, endpoint, model, tuỳ chọn) | `chrome.storage.local` | Tới khi bạn đổi hoặc gỡ extension |
| API key bạn nhập | `chrome.storage.local` | Tới khi bạn đổi hoặc gỡ extension |
| Cuộc trò chuyện và các bước của agent (chỉ văn bản, không có ảnh chụp) | `chrome.storage.local`, nếu bật "Lưu hội thoại" (mặc định bật) | Đến khi bạn bắt đầu cuộc trò chuyện mới, tắt cài đặt này (bản đã lưu bị xoá) hoặc gỡ extension |

## Dữ liệu gửi tới nhà cung cấp AI bạn chọn

Chỉ trong lúc agent đang làm việc bạn giao, extension gửi tới nhà cung cấp AI bạn đã chọn:

- yêu cầu bạn gõ trong khung chat;
- nội dung tab agent đang làm việc: URL và tiêu đề trang, văn bản hiển thị, danh sách phần tử tương tác, và ảnh chụp
  phần đang hiển thị (ảnh chỉ được gửi nếu bật "gửi ảnh chụp màn hình" và model nhận được ảnh);
- tiêu đề và URL các tab trong cửa sổ hiện tại, chỉ khi agent liệt kê tab;
- API key của bạn, làm header xác thực với nhà cung cấp đó.

Giá trị của ô mật khẩu, mã OTP/2FA và thông tin thẻ thanh toán bị che trước khi gửi nội dung trang, và agent bị chặn
không cho nhập vào các ô đó.

Cách nhà cung cấp xử lý dữ liệu này tuân theo điều khoản và chính sách quyền riêng tư của chính họ, ví dụ
[FPT AI](https://fpt.ai), [FPT Cloud](https://fptcloud.com), [OpenRouter](https://openrouter.ai/privacy). Với
endpoint tuỳ chỉnh, bên vận hành endpoint đó chịu trách nhiệm.

API key chỉ được gửi tới endpoint của đúng nhà cung cấp sở hữu key, và chỉ qua HTTPS (HTTP thường chỉ được phép với
server chạy trên chính máy bạn, `localhost`).

## Những gì extension không làm

- Không bán hay chuyển dữ liệu của bạn cho bên thứ ba, ngoài việc gửi nội dung tác vụ tới nhà cung cấp AI bạn chọn
  như mô tả ở trên.
- Không dùng dữ liệu của bạn cho quảng cáo, lập hồ sơ người dùng, hay đánh giá tín dụng/cho vay.
- Không đọc trang hay thao tác trên tab khi bạn chưa giao việc cho agent.
- Không tải hay chạy mã từ xa.

## Quyền truy cập

- `debugger`: gửi thao tác chuột, bàn phím thật và chụp màn hình tab agent đang làm việc.
- `scripting`: đọc văn bản và phần tử tương tác của trang, hiển thị con trỏ của agent trên trang.
- `tabs`, `tabGroups`: biết tab đang mở, mở/chuyển/đóng tab cho agent, gom tab của mỗi phiên vào một nhóm.
- `sidePanel`: hiển thị giao diện chat trong side panel của Chrome.
- `downloads`: lưu file agent tạo cho bạn (báo cáo, CSV, JSON, ảnh chụp…) vào `Downloads/FPT Browser Agent`. Có thể tắt trong Cài đặt.
- `notifications` (tuỳ chọn, hỏi khi bạn lưu cài đặt): báo khi tác vụ xong hoặc cần bạn lúc bạn không nhìn panel.
- `storage`: lưu cài đặt và API key trên máy bạn.
- Quyền truy cập mọi trang web: agent làm việc trên bất kỳ trang nào bạn yêu cầu, và gọi tới nhà cung cấp AI bạn
  đã cấu hình.

## Liên hệ

Câu hỏi về chính sách này: tạo issue tại https://github.com/littlebeanhp/fpt-browser-agent/issues
