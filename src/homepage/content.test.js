import { homepageContent, languageOptions } from "./content";

const expectedOpenOptions = {
  en: "Open Script Settings",
  zh_CN: "打开脚本设置",
  zh_TW: "開啟腳本設定",
  ja: "スクリプト設定を開く",
  ko: "스크립트 설정 열기",
  fr: "Ouvrir les paramètres du script",
  de: "Skripteinstellungen öffnen",
  es: "Abrir configuración del script",
  vi: "Mở cài đặt tập lệnh",
  ru: "Открыть настройки скрипта",
};

describe("homepage content", () => {
  test("provides complete content for every homepage language", () => {
    expect(languageOptions.map(({ value }) => value)).toEqual(
      Object.keys(expectedOpenOptions)
    );

    languageOptions.forEach(({ value }) => {
      const content = homepageContent[value];

      expect(content.title).toBeTruthy();
      expect(content.subtitle).toBeTruthy();
      expect(content.videoTitle).toBeTruthy();
      expect(content.videoSubtitle).toBeTruthy();
      expect(content.videoLabel).toBeTruthy();
      expect(content.watchOnYouTube).toBeTruthy();
      expect(content.features).toHaveLength(9);
      expect(content.installs).toHaveLength(6);
      expect(content.ecosystemProjects).toHaveLength(2);
      expect(content.ecosystemProjects.map(({ name }) => name)).toEqual([
        "kiss-worker",
        "kiss-rules",
      ]);
    });
  });

  test("extension downloads target this project in every language", () => {
    for (const { value } of languageOptions) {
      for (const item of homepageContent[value].installs.slice(0, 4)) {
        expect(item.href).toBe(
          "https://github.com/JayoWu/chrome-translator/releases"
        );
      }
    }
  });

  test("uses consistent userscript download targets", () => {
    const englishTargets = homepageContent.en.installs
      .slice(4)
      .map(({ href }) => href);

    languageOptions.forEach(({ value }) => {
      expect(
        homepageContent[value].installs.slice(4).map(({ href }) => href)
      ).toEqual(englishTargets);
    });
  });

  test("labels the options action as script settings in every language", () => {
    Object.entries(expectedOpenOptions).forEach(([language, label]) => {
      expect(homepageContent[language].openOptions).toBe(label);
    });
  });
});
