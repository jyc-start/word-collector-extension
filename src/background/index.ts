import type { MessageRequest, MessageResponse } from "../types";
import { getSettings } from "../storage";
import { lookupWord, translateText, getRelatedWords } from "./dictionary";
import { saveToNotion, testConnection } from "./notion";

/**
 * Background Service Worker 入口
 * 监听来自 content script / popup 的消息并分发处理
 */
chrome.runtime.onMessage.addListener(
  (
    message: MessageRequest,
    _sender: chrome.runtime.MessageSender,
    sendResponse: (response: MessageResponse) => void
  ) => {
    handleMessage(message)
      .then(sendResponse)
      .catch((err) => {
        sendResponse({
          success: false,
          error: err instanceof Error ? err.message : "未知错误",
        });
      });

    // 返回 true 表示异步响应
    return true;
  }
);

async function handleMessage(
  message: MessageRequest
): Promise<MessageResponse> {
  switch (message.type) {
    case "SAVE_WORD":
      return handleSaveWord(message);
    case "TEST_CONNECTION":
      return handleTestConnection(message);
    default:
      return { success: false, error: "未知消息类型" };
  }
}

async function handleSaveWord(
  message: Extract<MessageRequest, { type: "SAVE_WORD" }>
): Promise<MessageResponse> {
  const settings = await getSettings();

  if (!settings.notionToken || !settings.databaseId) {
    return {
      success: false,
      error: "请先在插件设置中配置 Notion Token 和数据库 ID",
    };
  }

  // 1. 查询词典（获取发音和中文释义）
  let dictResult = null;
  if (settings.enableDictionary) {
    dictResult = await lookupWord(message.data.word);
  }

  // 2. 自动翻译例句，并将中英文以 "\n翻译：" 拼接
  let originalSentence = message.data.sentence;
  let translatedSentence = "";
  if (originalSentence) {
    try {
      translatedSentence = await translateText(originalSentence);
    } catch (err) {
      console.error("[划词记单词] 翻译例句失败:", err);
    }
  }

  const finalSentence = translatedSentence
    ? `${originalSentence}\n翻译：${translatedSentence}`
    : originalSentence;

  const finalWordData = {
    ...message.data,
    sentence: finalSentence,
  };

  // 3. 获取相关词汇（同根词/形近词）
  let relatedWords = "";
  try {
    relatedWords = await getRelatedWords(message.data.word);
  } catch (err) {
    console.error("[划词记单词] 获取相关词汇失败:", err);
  }

  // 4. 保存到 Notion
  await saveToNotion(
    settings.notionToken,
    settings.databaseId,
    finalWordData,
    dictResult,
    relatedWords
  );

  return { success: true };
}

async function handleTestConnection(
  message: Extract<MessageRequest, { type: "TEST_CONNECTION" }>
): Promise<MessageResponse> {
  await testConnection(message.token, message.databaseId);
  return { success: true };
}
