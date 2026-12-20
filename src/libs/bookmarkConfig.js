// 使用保留的 .invalid 域名，避免把配置交给任何实际网站。
// 载荷始终是密文，且只放在片段中，不会出现在 HTTP 请求里。
export const BOOKMARK_HOST = "kiss-translator-config.invalid";
export const BOOKMARK_PATH = "/v1";
export const BOOKMARK_BASE = `https://${BOOKMARK_HOST}${BOOKMARK_PATH}#`;
export const BOOKMARK_QUERY = "bookmark-config";
export const BOOKMARK_PERMISSION = { permissions: ["bookmarks"] };
export const bookmarkConfigSupported = ["chrome", "firefox"].includes(
  process.env.REACT_APP_CLIENT
);

const LIMIT = 48_000;
const MAX_CONFIG = 1024 * 1024;
const SALT_SIZE = 16;
const IV_SIZE = 12;
const HEADER = SALT_SIZE + IV_SIZE;

export function isBookmarkPayload(token) {
  return (
    typeof token === "string" &&
    token.length >= 60 &&
    token.length <= LIMIT - BOOKMARK_BASE.length &&
    token.length % 4 !== 1 &&
    /^[A-Za-z0-9_-]+$/.test(token)
  );
}

export function readConfigBookmark(url) {
  if (typeof url !== "string" || !url.startsWith(BOOKMARK_BASE)) return null;
  const token = url.slice(BOOKMARK_BASE.length);
  return isBookmarkPayload(token) ? token : null;
}

export async function listConfigBookmarks(browser) {
  const found = await browser.bookmarks.search(BOOKMARK_BASE);
  return found.filter((entry) => readConfigBookmark(entry.url));
}

export async function writeConfigBookmark(browser, { target, title, url }) {
  if (!readConfigBookmark(url)) throw new Error("Invalid bookmark URL");
  if (!target) return browser.bookmarks.create({ title, url });

  // 书签可能刚被浏览器同步改写。只更新用户看到并选中的那一份。
  const [current] = await browser.bookmarks.get(target.id);
  if (current?.url !== target.url || !readConfigBookmark(current?.url))
    throw new Error("Bookmark changed; refresh and try again");
  return browser.bookmarks.update(target.id, { url });
}

export function installBookmarkNavigation(browser) {
  const event = browser.webNavigation?.onBeforeNavigate;
  if (!event) return;
  event.addListener(
    ({ url, tabId, frameId }) => {
      if (frameId !== 0 || tabId < 0) return;
      const token = readConfigBookmark(url);
      if (!token) return;
      // 只打开本地导入窗口，不解密、不写设置；失败时不记录密文链接。
      browser.tabs
        .update(tabId, {
          url: browser.runtime.getURL(
            `options.html#/?${BOOKMARK_QUERY}=${token}`
          ),
        })
        .catch(() => {});
    },
    {
      url: [
        {
          schemes: ["https"],
          hostEquals: BOOKMARK_HOST,
          pathEquals: BOOKMARK_PATH,
        },
      ],
    }
  );
}

function toBase64Url(bytes) {
  // 限制每次传入的参数数目，防止大配置在浏览器中栈溢出。
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192)
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function fromBase64Url(token) {
  const bytes = Uint8Array.from(
    atob(token.replace(/-/g, "+").replace(/_/g, "/")),
    (c) => c.charCodeAt(0)
  );
  if (toBase64Url(bytes) !== token) throw new Error("Noncanonical bookmark");
  return bytes;
}

const textEncoder = new TextEncoder();
const additionalData = textEncoder.encode("kiss-translator-config/v1");

async function deriveKey(password, salt, usage) {
  const subtle = globalThis.crypto.subtle;
  const source = await subtle.importKey(
    "raw",
    textEncoder.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: 600_000 },
    source,
    { name: "AES-GCM", length: 256 },
    false,
    [usage]
  );
}

export class BookmarkTooLargeError extends Error {}

export async function encodeConfigBookmark(json, password) {
  if (password.trim().length < 12 || password.length > 256)
    throw new Error("Invalid bookmark passphrase");
  const data = textEncoder.encode(json);
  if (data.length > MAX_CONFIG) throw new BookmarkTooLargeError();
  // 先压缩再加密；只压缩本地导出的完整对象，不接收远端输入或暴露网络响应。
  const compressed = await new Response(
    new Blob([data]).stream().pipeThrough(new CompressionStream("gzip"))
  ).arrayBuffer();
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(SALT_SIZE));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(IV_SIZE));
  const key = await deriveKey(password, salt, "encrypt");
  const encrypted = new Uint8Array(
    await globalThis.crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData },
      key,
      compressed
    )
  );
  const payload = new Uint8Array(HEADER + encrypted.length);
  payload.set(salt);
  payload.set(iv, SALT_SIZE);
  payload.set(encrypted, HEADER);
  const url = BOOKMARK_BASE + toBase64Url(payload);
  if (url.length > LIMIT) throw new BookmarkTooLargeError();
  return url;
}

export async function decodeConfigBookmark(token, password) {
  if (!isBookmarkPayload(token) || !password || password.length > 256)
    throw new Error("Invalid encrypted bookmark");
  const payload = fromBase64Url(token);
  const salt = payload.subarray(0, SALT_SIZE);
  const iv = payload.subarray(SALT_SIZE, HEADER);
  const key = await deriveKey(password, salt, "decrypt");
  const compressed = await globalThis.crypto.subtle.decrypt(
    { name: "AES-GCM", iv, additionalData },
    key,
    payload.subarray(HEADER)
  );
  const reader = new Blob([compressed])
    .stream()
    .pipeThrough(new DecompressionStream("gzip"))
    .getReader();
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_CONFIG) {
        await reader.cancel();
        throw new BookmarkTooLargeError();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(
    await new Blob(chunks).arrayBuffer()
  );
}
