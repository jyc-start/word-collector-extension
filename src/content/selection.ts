/** 英文单词/短语正则：1-5 个英文单词，允许连字符和撇号 */
const ENGLISH_WORD_PATTERN = /^[a-zA-Z'-]+(?:\s[a-zA-Z'-]+){0,4}$/;

/** 句子边界字符 */
const SENTENCE_DELIMITERS = /[.!?;。！？；\n]/;

/**
 * 校验选中文本是否为有效英文单词/短语
 * 排除：纯中文、超长文本、纯数字、特殊字符等
 */
export function isValidEnglishWord(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length === 0 || trimmed.length > 60) {
    return false;
  }
  return ENGLISH_WORD_PATTERN.test(trimmed);
}

/** 获取当前选中的文本，校验后返回；无效则返回 null */
export function getSelectedWord(): string | null {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed) {
    return null;
  }
  const text = selection.toString().trim();
  if (!isValidEnglishWord(text)) {
    return null;
  }
  return text;
}

/**
 * 提取选中文本所在的句子作为上下文例句
 * 向前向后查找句子边界标点，截取完整句子
 */
export function getSentenceContext(): string {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) {
    return "";
  }

  const range = selection.getRangeAt(0);
  const container = range.commonAncestorContainer;

  // 获取所在文本节点或元素的完整文本
  const fullText =
    container.nodeType === Node.TEXT_NODE
      ? container.textContent || ""
      : (container as HTMLElement).innerText || "";

  if (!fullText) {
    return "";
  }

  const selectedText = selection.toString().trim();
  const selectedIndex = fullText.indexOf(selectedText);
  if (selectedIndex === -1) {
    return selectedText;
  }

  // 向前找句子起始位置
  let start = selectedIndex;
  while (start > 0) {
    if (SENTENCE_DELIMITERS.test(fullText[start - 1])) {
      break;
    }
    start--;
  }

  // 向后找句子结束位置
  let end = selectedIndex + selectedText.length;
  while (end < fullText.length) {
    if (SENTENCE_DELIMITERS.test(fullText[end])) {
      end++; // 包含结束标点
      break;
    }
    end++;
  }

  return fullText.slice(start, end).trim();
}
