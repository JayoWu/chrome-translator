import { createRoot } from "react-dom/client";
import { browser } from "./libs/browser";
import { getSettingWithDefault, getRulesWithDefault } from "./libs/storage";
import { getEnabledApis } from "./libs/apiSelection";
import { GLOBLA_RULE, GLOBAL_KEY, resolveApiPromptList } from "./config";
import Reader from "./pdf/Reader";
import "./pdf/reader.css";

globalThis.__KISS_CONTEXT__ = "pdf";
const root = createRoot(document.getElementById("root"));
async function start() {
  const [setting, rules] = await Promise.all([
    getSettingWithDefault(),
    getRulesWithDefault(),
  ]);
  const rule = {
    ...GLOBLA_RULE,
    ...rules.find((r) => r.pattern === GLOBAL_KEY),
  };
  const apis = getEnabledApis(
    resolveApiPromptList(
      setting.transApis,
      setting.prompts,
      setting.subtitleSetting
    )
  );
  const id = new URLSearchParams(window.location.hash.slice(1)).get("tab");
  const tab =
    id && /^\d+$/.test(id)
      ? await browser.tabs.get(Number(id)).catch(() => null)
      : null;
  root.render(<Reader apis={apis} rule={rule} tab={tab} />);
}
start().catch(() =>
  root.render(
    <p role="alert">无法读取插件配置，请重新打开阅读器或检查扩展设置。</p>
  )
);
