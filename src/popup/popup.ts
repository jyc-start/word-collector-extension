import { getSettings, saveSettings } from "../storage";
import type { MessageRequest, MessageResponse, Settings } from "../types";

const tokenInput = document.getElementById("notion-token") as HTMLInputElement;
const dbIdInput = document.getElementById("database-id") as HTMLInputElement;
const dictSwitch = document.getElementById("enable-dict") as HTMLInputElement;
const testBtn = document.getElementById("test-btn") as HTMLButtonElement;
const form = document.getElementById("settings-form") as HTMLFormElement;
const statusEl = document.getElementById("status") as HTMLDivElement;

/** 页面加载时读取已保存的设置 */
async function loadSettings(): Promise<void> {
  const settings = await getSettings();
  tokenInput.value = settings.notionToken;
  dbIdInput.value = settings.databaseId;
  dictSwitch.checked = settings.enableDictionary;
}

/** 显示状态提示 */
function showStatus(
  message: string,
  type: "success" | "error" | "info"
): void {
  statusEl.textContent = message;
  statusEl.className = `status ${type}`;
  statusEl.style.display = "block";

  if (type !== "error") {
    setTimeout(() => {
      statusEl.style.display = "none";
    }, 3000);
  }
}

/** 表单校验 */
function validateInputs(): { token: string; databaseId: string } | null {
  const token = tokenInput.value.trim();
  const databaseId = dbIdInput.value.trim();

  if (!token) {
    showStatus("请输入 Notion Integration Token", "error");
    tokenInput.focus();
    return null;
  }
  if (!databaseId) {
    showStatus("请输入数据库 ID", "error");
    dbIdInput.focus();
    return null;
  }
  return { token, databaseId };
}

/** 发送消息到 background */
function sendMessage(message: MessageRequest): Promise<MessageResponse> {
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

/** 测试连接 */
testBtn.addEventListener("click", async () => {
  const validated = validateInputs();
  if (!validated) return;

  testBtn.disabled = true;
  testBtn.textContent = "连接中...";

  const response = await sendMessage({
    type: "TEST_CONNECTION",
    token: validated.token,
    databaseId: validated.databaseId,
  });

  testBtn.disabled = false;
  testBtn.textContent = "测试连接";

  if (response.success) {
    showStatus("✅ 连接成功！", "success");
  } else {
    showStatus(`❌ ${response.error || "连接失败"}`, "error");
  }
});

/** 保存设置 */
form.addEventListener("submit", async (e) => {
  e.preventDefault();

  const validated = validateInputs();
  if (!validated) return;

  const saveBtn = form.querySelector("button[type='submit']") as HTMLButtonElement;
  const originalText = saveBtn.textContent;

  saveBtn.disabled = true;
  saveBtn.textContent = "验证中...";
  showStatus("正在验证并自动初始化数据库属性...", "info");

  const response = await sendMessage({
    type: "TEST_CONNECTION",
    token: validated.token,
    databaseId: validated.databaseId,
  });

  saveBtn.disabled = false;
  saveBtn.textContent = originalText;

  if (response.success) {
    const settings: Settings = {
      notionToken: validated.token,
      databaseId: validated.databaseId,
      enableDictionary: dictSwitch.checked,
    };

    await saveSettings(settings);
    showStatus("✅ 保存成功且数据库初始化完毕！", "success");
  } else {
    showStatus(`❌ 保存失败: ${response.error || "连接测试失败"}`, "error");
  }
});

// 初始化
loadSettings();
