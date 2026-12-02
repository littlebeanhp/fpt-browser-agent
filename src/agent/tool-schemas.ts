// Tool definitions sent to the model (OpenAI function-calling format).

export type ToolName =
  | "read_page" | "get_text" | "screenshot" | "click" | "hover" | "type" | "key"
  | "scroll" | "drag" | "select_option" | "navigate" | "tabs" | "wait"

interface ToolSchema {
  name: ToolName
  description: string
  parameters: { type: "object"; properties: Record<string, object>; required?: string[] }
}

const int = (description?: string) => ({ type: "integer", ...(description ? { description } : {}) })
const num = { type: "number" }

export const TOOLS: readonly ToolSchema[] = [
  {
    name: "read_page",
    description:
      "Đọc trang hiện tại: URL, tiêu đề, vị trí cuộn và danh sách phần tử tương tác, mỗi phần tử có số ref [n]. Dùng ref để click/type chính xác. Gọi lại sau khi trang thay đổi.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "get_text",
    description: "Lấy toàn bộ văn bản hiển thị của trang (để đọc nội dung, tóm tắt, tìm thông tin).",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "screenshot",
    description: "Chụp màn hình phần đang hiển thị của tab. Toạ độ x,y trong ảnh dùng được cho click/scroll/drag.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "click",
    description:
      "Di chuột tới rồi click như người thật. Ưu tiên truyền ref (từ read_page). Nếu không có ref (canvas, iframe, ...) thì truyền x,y theo pixel của ảnh screenshot gần nhất.",
    parameters: {
      type: "object",
      properties: {
        ref: int("Số ref từ read_page"),
        x: num,
        y: num,
        button: { type: "string", enum: ["left", "right", "middle"] },
        double: { type: "boolean", description: "Double-click" },
      },
    },
  },
  {
    name: "hover",
    description: "Di chuột tới phần tử (ref) hoặc toạ độ (x,y) mà không click, ví dụ để mở menu hover.",
    parameters: { type: "object", properties: { ref: int(), x: num, y: num } },
  },
  {
    name: "type",
    description: "Gõ văn bản. Nếu có ref thì click vào ô đó trước. clear=true để xoá nội dung cũ. submit=true để nhấn Enter sau khi gõ.",
    parameters: {
      type: "object",
      properties: { text: { type: "string" }, ref: int(), clear: { type: "boolean" }, submit: { type: "boolean" } },
      required: ["text"],
    },
  },
  {
    name: "key",
    description: 'Nhấn phím hoặc tổ hợp phím, cách nhau bằng dấu cách để nhấn tuần tự. Ví dụ: "Enter", "ctrl+a Backspace", "Tab", "Escape", "ArrowDown".',
    parameters: { type: "object", properties: { keys: { type: "string" } }, required: ["keys"] },
  },
  {
    name: "scroll",
    description:
      "Cuộn bằng con lăn chuột. direction: down/up/left/right. amount: số 'nấc' (mỗi nấc ~ 300px, mặc định 3, tối đa 20). Có thể cuộn trong một vùng cụ thể bằng ref hoặc x,y.",
    parameters: {
      type: "object",
      properties: { direction: { type: "string", enum: ["down", "up", "left", "right"] }, amount: num, ref: int(), x: num, y: num },
      required: ["direction"],
    },
  },
  {
    name: "drag",
    description: "Kéo thả chuột từ điểm này tới điểm khác. Mỗi đầu dùng ref hoặc toạ độ ảnh screenshot.",
    parameters: {
      type: "object",
      properties: { from_ref: int(), from_x: num, from_y: num, to_ref: int(), to_x: num, to_y: num },
    },
  },
  {
    name: "select_option",
    description: "Chọn một option trong thẻ <select> (role select trong read_page) theo text hoặc value.",
    parameters: { type: "object", properties: { ref: int(), value: { type: "string" } }, required: ["ref", "value"] },
  },
  {
    name: "navigate",
    description: 'Mở URL trong tab hiện tại. Dùng "back" / "forward" / "reload" để điều hướng lịch sử.',
    parameters: { type: "object", properties: { url: { type: "string" } }, required: ["url"] },
  },
  {
    name: "tabs",
    description:
      'Quản lý tab. action="list" liệt kê tab, "switch" chuyển sang tab_id, "new" mở tab mới với url, "close" đóng tab_id (chỉ tab do chính bạn mở).',
    parameters: {
      type: "object",
      properties: { action: { type: "string", enum: ["list", "switch", "new", "close"] }, tab_id: int(), url: { type: "string" } },
      required: ["action"],
    },
  },
  {
    name: "wait",
    description: "Đợi một lúc (giây, tối đa 10) để trang tải xong hoặc animation kết thúc.",
    parameters: { type: "object", properties: { seconds: num }, required: ["seconds"] },
  },
]

/** Tools that act on the page: followed by a load wait and (with vision) an automatic screenshot. */
export const ACTIONS = new Set<string>(["click", "type", "key", "scroll", "drag", "navigate", "tabs", "select_option", "hover"])

export function toolsFor(vision: boolean) {
  return TOOLS.filter((t) => vision || t.name !== "screenshot").map((t) => ({ type: "function" as const, function: t }))
}
