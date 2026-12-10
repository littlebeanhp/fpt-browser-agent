// Human-in-the-loop: actions that are hard to undo always ask the user, whatever the model decided.
// A button's label (or the site it is on) is matched against these phrases after normalisation (lower case, no
// diacritics, đ→d, non-alphanumerics → space). A phrase starting with "=" must match the WHOLE label.

export type Category = "send_message" | "purchase" | "transfer_money" | "publish" | "delete" | "account_change" | "sensitive_site" | "review_action"

export const KEYWORDS: Record<Exclude<Category, "sensitive_site" | "review_action">, string[]> = {
  send_message: ["=gửi", "gửi ngay", "gửi thư", "gửi email", "gửi tin nhắn", "gửi tin", "gửi đi", "=send", "send now", "send email", "send message"],
  purchase: ["đặt hàng", "thanh toán", "mua ngay", "xác nhận đơn", "xác nhận đặt", "đặt vé", "đặt phòng", "đặt chỗ", "=buy", "buy now", "place order", "pay now", "=pay", "checkout", "complete purchase", "complete booking", "one click", "1 click", "subscribe now"],
  transfer_money: ["chuyển tiền", "chuyển khoản", "xác nhận chuyển", "rút tiền", "nạp tiền", "transfer money", "confirm transfer", "send money", "withdraw"],
  publish: ["đăng bài", "=đăng", "xuất bản", "chia sẻ công khai", "=post", "publish", "tweet", "share publicly", "go live"],
  delete: ["xoá", "xóa", "gỡ bỏ", "xoá vĩnh viễn", "xóa vĩnh viễn", "=delete", "delete account", "remove permanently", "empty trash", "erase", "deactivate"],
  account_change: ["đổi mật khẩu", "đổi email", "đổi số điện thoại", "xoá tài khoản", "xóa tài khoản", "liên kết tài khoản", "đồng ý điều khoản", "change password", "change email", "update password", "accept terms", "agree and continue", "i agree", "link account", "revoke access", "authorize"],
}

/** Banks, wallets and payment pages: every button there asks. A host also covers its subdomains. */
export const SENSITIVE_HOSTS = [
  "vietcombank.com.vn", "vietinbank.vn", "bidv.com.vn", "agribank.com.vn", "techcombank.com", "mbbank.com.vn", "acb.com.vn", "vpbank.com.vn", "tpb.vn",
  "sacombank.com.vn", "hdbank.com.vn", "shb.com.vn", "ocb.com.vn", "vib.com.vn", "msb.com.vn", "seabank.com.vn", "lpbank.com.vn",
  "momo.vn", "zalopay.vn", "vnpay.vn", "viettelpay.vn", "shopeepay.vn", "paypal.com", "stripe.com", "wise.com", "payoneer.com",
]

export function normalize(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[đĐ]/g, "d").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()
}

const words = (s: string) => normalize(s).split(" ").filter(Boolean)

/** Does the phrase occur in the label as a run of whole words (or as the whole label when it starts with "=")? */
export function matches(phrase: string, label: string): boolean {
  if (phrase.startsWith("=")) {
    const whole = normalize(label)
    return whole !== "" && whole === normalize(phrase.slice(1))
  }
  const p = words(phrase)
  const w = words(label)
  if (!p.length || p.length > w.length) return false
  for (let i = 0; i + p.length <= w.length; i++) if (p.every((x, j) => w[i + j] === x)) return true
  return false
}

const covers = (host: string) => SENSITIVE_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))

export interface Target {
  /** Visible name of the button, link or field the action lands on. */
  name: string
  role: string
}

/** The category an action on this target falls in, or undefined when it needs no confirmation. */
export function classify(target: Target, host: string): Category | undefined {
  for (const [category, phrases] of Object.entries(KEYWORDS) as [Category, string[]][]) {
    if (phrases.some((p) => matches(p, target.name))) return category
  }
  // Fields themselves are harmless to click: only buttons and links on a sensitive site ask.
  if (covers(host) && /^(button|link|clickable|menuitem|tab|checkbox|switch)/.test(target.role)) return "sensitive_site"
  return undefined
}
