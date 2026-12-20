import React from "react";
import ReactDOM from "react-dom/client";
import Options from "./views/Options";
import { registerI18n, UI_LANGS } from "./config/i18n";
import { RULE_EDITOR_I18N } from "./config/i18n.ruleEditor";
import { SUBTITLE_PLAYGROUND_I18N } from "./config/locales/subtitlePlayground";
import { TERMINOLOGY_PLAYGROUND_I18N } from "./config/locales/terminologyPlayground";
import { FILE_TRANSLATE_I18N } from "./config/locales/fileTranslate";
import { BOOKMARK_CONFIG_I18N } from "./config/locales/bookmarkConfig";
import { CUSTOM_API_HELP_I18N } from "./config/locales/customApiHelp";

if (process.env.REACT_APP_LITE === "true") {
  document.title = `${process.env.REACT_APP_NAME || "KISS Translator"} Lite v${process.env.REACT_APP_VERSION}`;
  registerI18n(require("./config/locales/lite").LITE_I18N);
} else {
  registerI18n(require("./config/locales/localAi").LOCAL_AI_I18N);
}
registerI18n(RULE_EDITOR_I18N);
registerI18n(SUBTITLE_PLAYGROUND_I18N);
registerI18n(TERMINOLOGY_PLAYGROUND_I18N);
registerI18n(FILE_TRANSLATE_I18N);
registerI18n(CUSTOM_API_HELP_I18N);
for (const translation of Object.values(BOOKMARK_CONFIG_I18N)) {
  // 试用版先提供中英文，其他界面语言沿用英文，不显示内部键名。
  for (const [lang] of UI_LANGS) translation[lang] ??= translation.en;
}
registerI18n(BOOKMARK_CONFIG_I18N);

// 标记当前上下文为 "options"，方便其他共享库得知当前处于设置选项页环境
globalThis.__KISS_CONTEXT__ = "options";

const root = ReactDOM.createRoot(document.getElementById("root"));
root.render(
  <React.StrictMode>
    <Options />
  </React.StrictMode>
);
