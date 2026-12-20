/* eslint-disable testing-library/no-container, testing-library/no-unnecessary-act */
// 使用 React DOM 和真实 Hash Router，验证书签地址进设置页后的确认流程。
import { act } from "react";
import { createRoot } from "react-dom/client";
import { HashRouter } from "react-router-dom";
import OverviewBackup from "./OverviewBackup";
import { decodeConfigBookmark } from "../../libs/bookmarkConfig";
import {
  parseOverviewBackup,
  restoreOverviewBackup,
} from "../../libs/overviewBackup";

jest.mock("./UploadButton", () => () => null);
jest.mock("./BookmarkExport", () => () => null);
jest.mock("../../hooks/I18n", () => ({ useI18n: () => (key) => key }));
jest.mock("../../hooks/Alert", () => ({
  useAlert: () => ({ success: jest.fn() }),
}));
jest.mock("../../libs/bookmarkConfig", () => ({
  ...jest.requireActual("../../libs/bookmarkConfig"),
  bookmarkConfigSupported: true,
  decodeConfigBookmark: jest.fn(),
}));
jest.mock("../../libs/overviewBackup", () => ({
  backupGroups: () => ["setting"],
  parseOverviewBackup: jest.fn(),
  readBackupSummary: async () => ({}),
  restoreOverviewBackup: jest.fn().mockResolvedValue(undefined),
}));

describe("通过书签打开设置", () => {
  let container;
  let root;
  const token = "A".repeat(80);

  beforeEach(() => {
    jest.clearAllMocks();
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    window.history.replaceState(null, "", "/#/?bookmark-config=" + token);
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    window.history.replaceState(null, "", "/");
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
  });

  async function render() {
    await act(async () =>
      root.render(
        <HashRouter
          future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
        >
          <OverviewBackup />
        </HashRouter>
      )
    );
  }

  const button = (label) =>
    [...document.querySelectorAll("button")].find(
      (element) => element.textContent === label
    );
  async function unlock(value) {
    await act(async () => {
      const input = document.querySelector('input[type="password"]');
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value"
      ).set.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => button("backup_unlock").click());
  }

  it("移除地址里的密文，输错不写，解锁后需确认才按选定范围导入", async () => {
    const data = {
      format: "kiss-translator-backup",
      setting: { uiLang: "zh" },
    };
    decodeConfigBookmark
      .mockRejectedValueOnce(new Error("wrong password"))
      .mockResolvedValueOnce("{}");
    parseOverviewBackup.mockReturnValue(data);

    await render();
    expect(window.location.hash).toBe("#/");
    expect(document.querySelector('[role="dialog"]').textContent).toContain(
      "bookmark_import_title"
    );
    expect(restoreOverviewBackup).not.toHaveBeenCalled();

    await unlock("wrong");
    expect(document.querySelector('[role="dialog"]').textContent).toContain(
      "backup_unlock_failed"
    );
    expect(restoreOverviewBackup).not.toHaveBeenCalled();

    await unlock("right");
    expect(decodeConfigBookmark).toHaveBeenLastCalledWith(token, "right");
    expect(restoreOverviewBackup).not.toHaveBeenCalled();
    await act(async () => button("import").click());
    expect(restoreOverviewBackup).toHaveBeenCalledWith(
      data,
      ["setting"],
      "merge"
    );
  });

  it("取消不解密也不改配置", async () => {
    await render();
    await act(async () => button("cancel").click());
    expect(decodeConfigBookmark).not.toHaveBeenCalled();
    expect(restoreOverviewBackup).not.toHaveBeenCalled();
  });
});
