import type { WordData } from "../types";
import { getSelectedWord, getSentenceContext } from "./selection";
import { showBubble, hideBubble, setBubbleState, sendToBackground } from "./bubble";

console.log("[划词记单词] content script 已加载");

/** 防止在插件自身的气泡上触发 */
function isInsideBubble(target: EventTarget | null): boolean {
  if (!target || !(target instanceof Element)) return false;
  return target.closest("#word-collector-bubble-host") !== null;
}

/** 处理收藏单词的核心逻辑 */
async function handleSaveWord(word: string, sentence: string): Promise<void> {
  setBubbleState("loading");

  const data: WordData = {
    word,
    sentence,
    url: location.href,
    pageTitle: document.title,
  };

  console.log("[划词记单词] 准备向后台发送保存请求, 数据:", data);
  const response = await sendToBackground({ type: "SAVE_WORD", data });

  if (response.success) {
    console.log("[划词记单词] 保存成功 ✓");
    setBubbleState("success");
  } else {
    console.error("[划词记单词] 保存失败 ✗, 原因:", response.error);
    setBubbleState("error", response.error || "同步失败，请检查 Notion 授权");
  }
}

/**
 * 监听 mouseup 事件，检测划词并显示气泡
 * 用 setTimeout 延迟处理，确保 selection 已更新
 */
document.addEventListener("mouseup", (event) => {
  // 忽略气泡内部的点击
  if (isInsideBubble(event.target)) return;

  setTimeout(() => {
    const selection = window.getSelection();
    const rawText = selection?.toString().trim() || "";
    console.log("[划词记单词] 选中文本:", JSON.stringify(rawText));

    const word = getSelectedWord();
    console.log("[划词记单词] 校验结果:", word);
    if (!word) {
      hideBubble();
      return;
    }

    const sentence = getSentenceContext();
    showBubble(event.clientX, event.clientY, () => {
      handleSaveWord(word, sentence);
    });
  }, 10);
});

/** 点击页面空白处隐藏气泡 */
document.addEventListener("mousedown", (event) => {
  if (isInsideBubble(event.target)) return;
  hideBubble();
});
