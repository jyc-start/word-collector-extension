import type { MessageRequest, MessageResponse } from "../types";

// 内联样式，不依赖外部 CSS 文件，避免 Shadow DOM 样式注入问题
const BUBBLE_STYLES = `
.wc-bubble, .wc-btn, .wc-toast {
  all: unset !important;
  box-sizing: border-box !important;
}

.wc-bubble {
  display: flex !important;
  flex-direction: column !important;
  align-items: center !important;
  gap: 4px !important;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important;
}

.wc-btn {
  width: 36px !important;
  height: 36px !important;
  border-radius: 50% !important;
  border: none !important;
  cursor: pointer !important;
  display: flex !important;
  align-items: center !important;
  justify-content: center !important;
  background: #4f46e5 !important;
  color: white !important;
  box-shadow: 0 2px 8px rgba(79, 70, 229, 0.4) !important;
  transition: transform 0.15s ease, box-shadow 0.15s ease, background 0.15s ease !important;
  pointer-events: auto !important;
}

.wc-btn:hover {
  transform: scale(1.12) !important;
  box-shadow: 0 4px 14px rgba(79, 70, 229, 0.5) !important;
}

.wc-btn:active {
  transform: scale(0.95) !important;
}

.wc-btn svg {
  pointer-events: none !important;
}

.wc-btn.loading {
  background: #6366f1 !important;
  pointer-events: none !important;
}

.wc-btn.loading svg {
  animation: wc-spin 0.8s linear infinite !important;
}

.wc-btn.success {
  background: #10b981 !important;
  pointer-events: none !important;
}

.wc-btn.error {
  background: #ef4444 !important;
  pointer-events: none !important;
}

.wc-toast {
  padding: 4px 10px !important;
  border-radius: 6px !important;
  font-size: 12px !important;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important;
  white-space: nowrap !important;
  background: rgba(0, 0, 0, 0.75) !important;
  color: white !important;
  opacity: 0 !important;
  transition: opacity 0.2s ease !important;
  display: none !important;
}

.wc-toast.visible {
  display: block !important;
  opacity: 1 !important;
}

@keyframes wc-spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
`;

// SVG 图标
const ICON_SAVE = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>`;
const ICON_LOADING = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/></svg>`;
const ICON_SUCCESS = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;
const ICON_ERROR = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;

type BubbleState = "idle" | "loading" | "success" | "error";

let hostElement: HTMLDivElement | null = null;
let btnEl: HTMLButtonElement | null = null;
let toastEl: HTMLDivElement | null = null;
let onClickCallback: (() => void) | null = null;

/** 创建气泡 DOM（不使用 Shadow DOM，直接操作普通 div） */
function ensureBubbleCreated(): void {
  if (hostElement) return;

  // 宿主容器：fixed 定位，初始隐藏，只允许子元素交互（通过 pointer-events: none）
  hostElement = document.createElement("div");
  hostElement.id = "word-collector-bubble-host";
  hostElement.style.cssText = [
    "position: fixed",
    "z-index: 2147483647",
    "display: none",
    "flex-direction: column",
    "align-items: center",
    "gap: 4px",
    "pointer-events: none",
    "margin: 0",
    "padding: 0",
    "border: none",
    "background: transparent",
    "box-sizing: border-box",
  ].join(" !important; ") + " !important";

  // 注入 scoped 样式
  const styleEl = document.createElement("style");
  styleEl.textContent = BUBBLE_STYLES;
  hostElement.appendChild(styleEl);

  // 内部容器
  const bubbleInner = document.createElement("div");
  bubbleInner.className = "wc-bubble";

  // 收藏按钮
  btnEl = document.createElement("button");
  btnEl.className = "wc-btn";
  btnEl.innerHTML = ICON_SAVE;
  btnEl.addEventListener("click", (e) => {
    e.stopPropagation();
    e.preventDefault();
    onClickCallback?.();
  });

  // 提示文字
  toastEl = document.createElement("div");
  toastEl.className = "wc-toast";

  bubbleInner.appendChild(btnEl);
  bubbleInner.appendChild(toastEl);
  hostElement.appendChild(bubbleInner);
  document.documentElement.appendChild(hostElement);

  console.log("[划词记单词] 气泡 DOM 已创建");
}

/** 在指定坐标显示气泡 */
export function showBubble(x: number, y: number, onClick: () => void): void {
  ensureBubbleCreated();
  if (!hostElement || !btnEl || !toastEl) return;

  onClickCallback = onClick;

  // 重置状态
  btnEl.className = "wc-btn";
  btnEl.innerHTML = ICON_SAVE;
  toastEl.className = "wc-toast";
  toastEl.textContent = "";

  // 定位：在选区右上方偏移显示
  const posX = Math.min(x + 8, window.innerWidth - 50);
  const posY = Math.max(y - 44, 8);
  hostElement.style.setProperty("left", posX + "px", "important");
  hostElement.style.setProperty("top", posY + "px", "important");
  hostElement.style.setProperty("display", "flex", "important");

  console.log("[划词记单词] 气泡显示, 位置:", posX, posY);
}

/** 隐藏气泡 */
export function hideBubble(): void {
  if (!hostElement) return;
  hostElement.style.setProperty("display", "none", "important");
  onClickCallback = null;
}

/** 更新气泡状态 */
export function setBubbleState(
  state: BubbleState,
  message?: string
): void {
  if (!btnEl || !toastEl) return;

  btnEl.classList.remove("loading", "success", "error");

  switch (state) {
    case "loading":
      btnEl.classList.add("loading");
      btnEl.innerHTML = ICON_LOADING;
      break;
    case "success":
      btnEl.classList.add("success");
      btnEl.innerHTML = ICON_SUCCESS;
      showToast(message || "已收藏 ✓");
      autoHide();
      break;
    case "error":
      btnEl.classList.add("error");
      btnEl.innerHTML = ICON_ERROR;
      showToast(message || "收藏失败");
      autoHide(3000);
      break;
    case "idle":
      btnEl.innerHTML = ICON_SAVE;
      break;
  }
}

function showToast(text: string): void {
  if (!toastEl) return;
  toastEl.textContent = text;
  toastEl.classList.add("visible");
}

function autoHide(delay = 1500): void {
  setTimeout(() => {
    hideBubble();
  }, delay);
}

/** 发送消息到 background 并返回响应 */
export async function sendToBackground(
  message: MessageRequest
): Promise<MessageResponse> {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(message, (response: MessageResponse) => {
      if (chrome.runtime.lastError) {
        resolve({
          success: false,
          error: chrome.runtime.lastError.message || "通信失败",
        });
        return;
      }
      resolve(response);
    });
  });
}
