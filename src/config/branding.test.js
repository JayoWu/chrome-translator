import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { APP_NAME, APP_LCNAME, APP_VERSION } from "./app";
import { I18N } from "./i18n";
import {
  STOKEY_SETTING,
  STOKEY_RULES,
  STOKEY_WORDS,
  STOKEY_SYNC,
} from "./storage";

test("all packaged locales and settings use the same product name", () => {
  expect(APP_NAME).toBe("Chrome Translator");
  expect(new Set(Object.values(I18N.app_name))).toEqual(new Set([APP_NAME]));
  const locales = join(process.cwd(), "public", "_locales");
  for (const dir of readdirSync(locales, { withFileTypes: true })) {
    if (!dir.isDirectory()) continue;
    const file = join(locales, dir.name, "messages.json");
    expect(JSON.parse(readFileSync(file, "utf8")).app_name.message).toBe(
      APP_NAME
    );
  }
});

test("renaming the extension preserves installed data and WebDAV paths", () => {
  expect(STOKEY_SETTING).toBe(`KISS-Translator_setting_v${APP_VERSION[0]}`);
  expect(STOKEY_RULES).toBe(`KISS-Translator_rules_v${APP_VERSION[0]}`);
  expect(STOKEY_WORDS).toBe("KISS-Translator_words");
  expect(STOKEY_SYNC).toBe("KISS-Translator_sync");
  expect(APP_LCNAME).toBe("kiss-translator");
});
