import type { DictionaryResult } from "../types";

/**
 * 翻译文本（英文 -> 中文），利用谷歌翻译公共接口
 */
export async function translateText(text: string): Promise<string> {
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=zh-CN&dt=t&q=${encodeURIComponent(text)}`;
    const response = await fetch(url);
    if (!response.ok) return "";
    const data = await response.json();
    if (data && data[0]) {
      return data[0].map((x: any) => x[0]).join("") || "";
    }
    return "";
  } catch (err) {
    console.error("[划词记单词] 翻译失败:", err);
    return "";
  }
}

/**
 * 查询单词音标和中文释义
 * 1. 尝试从 DictionaryAPI 获取英文音标
 * 2. 尝试从有道 Suggest API 获取中文释义
 * 3. 失败时用谷歌翻译直接翻译单词作为兜底释义
 */
export async function lookupWord(
  word: string
): Promise<DictionaryResult | null> {
  let phonetic = "";
  let definitions = "";

  // 1. 获取音标 (DictionaryAPI)
  try {
    const dictResponse = await fetch(
      `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`
    );
    if (dictResponse.ok) {
      const data = await dictResponse.json();
      if (data && data[0]) {
        const entry = data[0];
        phonetic = entry.phonetic || "";
        if (!phonetic && entry.phonetics) {
          const found = entry.phonetics.find((p: any) => p.text);
          if (found) phonetic = found.text || "";
        }
      }
    }
  } catch (err) {
    console.error("[划词记单词] 获取音标出错:", err);
  }

  // 2. 获取中文释义 (有道词典联想接口)
  try {
    const youdaoUrl = `https://dict.youdao.com/suggest?q=${encodeURIComponent(word)}&le=eng&num=1&doctype=json`;
    const youdaoResponse = await fetch(youdaoUrl);
    if (youdaoResponse.ok) {
      const youdaoData = await youdaoResponse.json();
      if (youdaoData?.data?.entries?.[0]) {
        definitions = youdaoData.data.entries[0].explain || "";
      }
    }
  } catch (err) {
    console.error("[划词记单词] 获取有道释义出错:", err);
  }

  // 3. 兜底翻译 (谷歌翻译)
  if (!definitions) {
    definitions = await translateText(word);
  }

  if (!phonetic && !definitions) {
    return null;
  }

  return {
    phonetic,
    definitions,
  };
}
