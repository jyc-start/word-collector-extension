/** 划词收集的单词数据 */
export interface WordData {
  word: string;
  sentence: string;
  url: string;
  pageTitle: string;
}

/** 词典查询结果 */
export interface DictionaryResult {
  phonetic: string;
  definitions: string;
}

/** 插件设置 */
export interface Settings {
  notionToken: string;
  databaseId: string;
  enableDictionary: boolean;
}

/** content → background 消息类型 */
export type MessageRequest =
  | { type: "SAVE_WORD"; data: WordData }
  | { type: "TEST_CONNECTION"; token: string; databaseId: string };

/** background → content/popup 响应类型 */
export interface MessageResponse {
  success: boolean;
  error?: string;
}

/** 默认设置 */
export const DEFAULT_SETTINGS: Settings = {
  notionToken: "",
  databaseId: "",
  enableDictionary: true,
};
