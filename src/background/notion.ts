import type { WordData, DictionaryResult } from "../types";

const NOTION_API_BASE = "https://api.notion.com/v1";
const NOTION_VERSION = "2022-06-28";
const MAX_RETRIES = 3;

interface NotionError {
  status: number;
  code: string;
  message: string;
}

/** 构造请求头 */
function buildHeaders(token: string): HeadersInit {
  return {
    Authorization: `Bearer ${token}`,
    "Notion-Version": NOTION_VERSION,
    "Content-Type": "application/json",
  };
}

/** 指数退避等待 */
function backoffDelay(attempt: number): Promise<void> {
  const ms = Math.min(1000 * Math.pow(2, attempt), 8000);
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * 构造带有发音超链接的释义富文本块
 */
function buildDefinitionRichText(
  dictResult: DictionaryResult | null,
  word: string
): any[] {
  const blocks: any[] = [];
  const encWord = encodeURIComponent(word);

  // 1. 添加音标
  if (dictResult?.phonetic) {
    blocks.push({
      text: { content: `${dictResult.phonetic}   ` },
    });
  }

  // 2. 添加美音/英音发音链接
  blocks.push({
    text: {
      content: "🔊美音 ",
      link: { url: `https://dict.youdao.com/dictvoice?type=0&audio=${encWord}` },
    },
    annotations: {
      color: "blue",
    },
  });

  blocks.push({
    text: {
      content: "🔊英音",
      link: { url: `https://dict.youdao.com/dictvoice?type=1&audio=${encWord}` },
    },
    annotations: {
      color: "blue",
    },
  });

  // 3. 添加换行和释义文本
  if (dictResult?.definitions) {
    blocks.push({
      text: { content: `\n${dictResult.definitions}` },
    });
  }

  // 截断各部分的文本长度防止超出 Notion 限制
  return blocks.map((b) => ({
    ...b,
    text: {
      ...b.text,
      content: truncateText(b.text.content, 2000),
    },
  }));
}

/**
 * 在例句中自动检索并加粗高亮划选的单词，同时拼接中文翻译
 */
function buildSentenceRichText(sentence: string, word: string): any[] {
  const delimiter = "\n翻译：";
  const parts = sentence.split(delimiter);
  const original = parts[0];
  const translation = parts[1];

  const blocks: any[] = [];

  if (original && word) {
    const escapedWord = word.replace(/[-\/\\^$*+?.()|[\]{}]/g, "\\$&");
    const regex = new RegExp(`\\b(${escapedWord})\\b`, "gi");
    let lastIndex = 0;
    let match;

    while ((match = regex.exec(original)) !== null) {
      if (match.index > lastIndex) {
        blocks.push({
          text: { content: original.substring(lastIndex, match.index) },
        });
      }
      blocks.push({
        text: { content: match[1] },
        annotations: {
          bold: true,
          color: "purple",
        },
      });
      lastIndex = regex.lastIndex;
    }

    if (lastIndex < original.length) {
      blocks.push({
        text: { content: original.substring(lastIndex) },
      });
    }

    if (blocks.length === 0) {
      blocks.push({ text: { content: original } });
    }
  } else {
    blocks.push({ text: { content: original || "" } });
  }

  if (translation) {
    blocks.push({
      text: { content: `\n翻译：${translation}` },
    });
  }

  return blocks.map((b) => ({
    ...b,
    text: {
      ...b.text,
      content: truncateText(b.text.content, 2000),
    },
  }));
}

/**
 * 将单词数据写入 Notion 数据库
 * 处理 429 限流（指数退避重试）、401/404 错误提示
 */
export async function saveToNotion(
  token: string,
  databaseId: string,
  wordData: WordData,
  dictResult: DictionaryResult | null,
  relatedWords: string
): Promise<void> {
  const body = {
    parent: { database_id: databaseId },
    properties: {
      单词: {
        title: [{ text: { content: wordData.word } }],
      },
      释义: {
        rich_text: buildDefinitionRichText(dictResult, wordData.word),
      },
      例句: {
        rich_text: buildSentenceRichText(wordData.sentence, wordData.word),
      },
      相关词汇: {
        rich_text: [
          { text: { content: truncateText(relatedWords, 2000) } },
        ],
      },
      来源网址: {
        url: wordData.url,
      },
      来源页面标题: {
        rich_text: [
          { text: { content: truncateText(wordData.pageTitle, 2000) } },
        ],
      },
      添加时间: {
        date: { start: new Date().toISOString() },
      },
      复习状态: {
        select: { name: "未复习" },
      },
    },
  };

  let lastError: string = "";

  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    try {
      const response = await fetch(`${NOTION_API_BASE}/pages`, {
        method: "POST",
        headers: buildHeaders(token),
        body: JSON.stringify(body),
      });

      if (response.ok) {
        return;
      }

      const errorData: NotionError = await response.json();

      // 429 限流：指数退避重试
      if (response.status === 429) {
        lastError = "Notion API 限流，正在重试...";
        await backoffDelay(attempt);
        continue;
      }

      // 401：token 无效
      if (response.status === 401) {
        throw new Error("Notion Token 无效或已过期，请在设置中重新配置");
      }

      // 404：数据库未找到或未分享给集成
      if (response.status === 404) {
        throw new Error(
          "数据库未找到，请确认数据库 ID 正确且已分享给集成"
        );
      }

      // 400：字段不匹配等
      if (response.status === 400) {
        throw new Error(
          `请求参数错误: ${errorData.message || "请检查数据库字段配置"}`
        );
      }

      throw new Error(
        `Notion API 错误 (${response.status}): ${errorData.message || "未知错误"}`
      );
    } catch (err) {
      if (err instanceof Error && !err.message.includes("重试")) {
        throw err;
      }
      lastError = err instanceof Error ? err.message : "网络请求失败";
    }
  }

  throw new Error(lastError || "多次重试后仍然失败");
}
/**
 * 测试 Notion 连接并初始化数据库属性
 */
export async function testConnection(
  token: string,
  databaseId: string
): Promise<void> {
  const response = await fetch(`${NOTION_API_BASE}/databases/${databaseId}`, {
    method: "GET",
    headers: buildHeaders(token),
  });

  if (!response.ok) {
    if (response.status === 401) {
      throw new Error("Token 无效或已过期");
    }
    if (response.status === 404) {
      throw new Error("数据库未找到，请确认 ID 正确且已分享给集成");
    }
    const errorData: NotionError = await response.json();
    throw new Error(
      `连接失败 (${response.status}): ${errorData.message || "未知错误"}`
    );
  }

  const data = await response.json();
  const props = data.properties || {};

  // 1. 查找标题属性，如果不是“单词”则准备重命名
  let titlePropName = "";
  for (const key in props) {
    if (props[key].type === "title") {
      titlePropName = key;
      break;
    }
  }

  const patchProps: any = {};
  if (titlePropName && titlePropName !== "单词") {
    // 确保没有已冲突的“单词”属性，或者如果有且是 title，就不需要重命名
    if (!props["单词"] || props["单词"].type !== "title") {
      patchProps[titlePropName] = {
        name: "单词",
      };
    }
  }

  // 2. 检查并添加缺失的属性，按预想的排列顺序定义
  const requiredProps: any = {
    "例句": { rich_text: {} },
    "释义": { rich_text: {} },
    "相关词汇": { rich_text: {} },
    "来源网址": { url: {} },
    "来源页面标题": { rich_text: {} },
    "复习状态": {
      select: {
        options: [
          { name: "未复习", color: "red" },
          { name: "已复习", color: "green" },
        ],
      },
    },
    "添加时间": { date: {} },
  };

  for (const [name, config] of Object.entries(requiredProps)) {
    if (!props[name]) {
      patchProps[name] = config;
    }
  }

  // 3. 如果有缺失或需要重命名的属性，发送 PATCH 请求进行自动创建
  if (Object.keys(patchProps).length > 0) {
    console.log("[划词记单词] 发现缺失的 Notion 属性，开始自动初始化:", patchProps);
    const patchResponse = await fetch(`${NOTION_API_BASE}/databases/${databaseId}`, {
      method: "PATCH",
      headers: buildHeaders(token),
      body: JSON.stringify({ properties: patchProps }),
    });

    if (!patchResponse.ok) {
      const errorData: NotionError = await patchResponse.json();
      throw new Error(
        `数据库连接成功，但自动创建属性列失败: ${
          errorData.message || "请检查该 Notion 集成是否拥有写入权限"
        }`
      );
    }
    console.log("[划词记单词] Notion 数据库属性自动初始化成功！");
  }
}

/** 截断文本到指定长度，Notion 单个 rich_text 块最长 2000 字符 */
function truncateText(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  return text.slice(0, maxLength - 3) + "...";
}
