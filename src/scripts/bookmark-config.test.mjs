import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import {
  BOOKMARK_BASE,
  BookmarkTooLargeError,
  decodeConfigBookmark,
  encodeConfigBookmark,
  installBookmarkNavigation,
  listConfigBookmarks,
  readConfigBookmark,
  writeConfigBookmark,
} from "../libs/bookmarkConfig.js";

const secret = "a-unique-test-passphrase";
const sample = JSON.stringify({ service: "测试", token: "fixture-api-key" });

test("round trips a private UTF-8 configuration with randomized encryption", async () => {
  const url = await encodeConfigBookmark(sample, secret);
  assert.ok(url.startsWith(BOOKMARK_BASE));
  assert.ok(!url.includes("fixture-api-key"));
  assert.notEqual(url, await encodeConfigBookmark(sample, secret));
  assert.equal(
    await decodeConfigBookmark(readConfigBookmark(url), secret),
    sample
  );
  await assert.rejects(() => encodeConfigBookmark(sample, "too short"));
});

test("does not accept a wrong passphrase or a modified ciphertext", async () => {
  const token = readConfigBookmark(await encodeConfigBookmark(sample, secret));
  await assert.rejects(() =>
    decodeConfigBookmark(token, "a-wrong-test-passphrase")
  );
  const changed =
    token.slice(0, 46) + (token[46] === "A" ? "B" : "A") + token.slice(47);
  await assert.rejects(() => decodeConfigBookmark(changed, secret));
});

test("rejects unrelated, malformed and oversized URLs", async () => {
  const url = await encodeConfigBookmark(sample, secret);
  for (const candidate of [
    url.replace(".invalid", ".invalid.example"),
    url.replace("https:", "http:"),
    url.replace("/v1", "/v2"),
    url + "?passphrase=readme",
    BOOKMARK_BASE + "A".repeat(48_000),
    BOOKMARK_BASE + "A".repeat(61),
  ])
    assert.equal(readConfigBookmark(candidate), null);
  await assert.rejects(
    () => encodeConfigBookmark("x".repeat(2 ** 20 + 1), secret),
    BookmarkTooLargeError
  );
  await assert.rejects(
    () => encodeConfigBookmark(randomBytes(60_000).toString("hex"), secret),
    BookmarkTooLargeError
  );
});

test("bookmark updates preserve IDs/titles and decline stale or unrelated bookmarks", async () => {
  const first = BOOKMARK_BASE + "A".repeat(80);
  const second = BOOKMARK_BASE + "Z".repeat(80);
  const target = { id: "5", url: first, title: "Profile" };
  let current = target;
  let update;
  const browser = {
    bookmarks: {
      search: async () => [target, { id: "6", url: "https://example.com/" }],
      create: async (entry) => ({ ...entry, id: "7" }),
      get: async () => [current],
      update: async (id, patch) => {
        update = [id, patch];
        return { ...target, ...patch };
      },
    },
  };
  assert.deepEqual(await listConfigBookmarks(browser), [target]);
  assert.equal(
    (await writeConfigBookmark(browser, { title: "New", url: second })).id,
    "7"
  );
  assert.equal(
    (await writeConfigBookmark(browser, { target, url: second })).title,
    "Profile"
  );
  assert.deepEqual(update, ["5", { url: second }]);
  current = { ...target, url: "https://example.com/" };
  await assert.rejects(() =>
    writeConfigBookmark(browser, { target, url: second })
  );
});

test("only handles the exact top-level navigation, with no storage or config side effects", () => {
  let handle;
  const visits = [];
  installBookmarkNavigation({
    webNavigation: {
      onBeforeNavigate: {
        addListener: (cb) => {
          handle = cb;
        },
      },
    },
    runtime: { getURL: (path) => "moz-extension://fixture/" + path },
    tabs: { update: async (id, options) => visits.push([id, options]) },
  });
  const token = "A".repeat(80);
  handle({ url: BOOKMARK_BASE + token, tabId: 3, frameId: 1 });
  handle({ url: "https://example.com/#" + token, tabId: 3, frameId: 0 });
  handle({ url: BOOKMARK_BASE + token, tabId: 3, frameId: 0 });
  assert.deepEqual(visits, [
    [
      3,
      {
        url: "moz-extension://fixture/options.html#/?bookmark-config=" + token,
      },
    ],
  ]);
});
