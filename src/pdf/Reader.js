import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { apiTranslate } from "../apis";
import {
  OPT_LANGS_FROM_REVERSED,
  OPT_LANGS_TO_REVERSED,
  OPT_LANGS_TO_SPEC,
  OPT_LANGS_SPEC_DEFAULT,
} from "../config";
import { isPdfTab, pdfUrl } from "./source";
import { openDocument } from "./document";
import { translateBlocks } from "./translate";
import Original from "./Original";

export default function Reader({ apis, rule, tab }) {
  const [book, setBook] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const file = useRef(null),
    load = useRef(null);

  async function open(source, fromTab = false) {
    load.current?.abort();
    const controller = new AbortController();
    load.current = controller;
    const { signal } = controller;
    setLoading(true);
    setBook(null);
    setError("");
    try {
      const input = source instanceof File ? source : pdfUrl(source, fromTab);
      const doc = await openDocument(input, signal);
      if (signal.aborted) return;
      let name =
        input.name || input.pathname.split("/").pop() || "Document.pdf";
      try {
        name = decodeURIComponent(name);
      } catch {
        /* Keep original name. */
      }
      const start = Number(
        new URLSearchParams(input.hash?.slice(1)).get("page")
      );
      setBook({
        doc,
        name,
        first:
          Number.isInteger(start) && start > 0 && start <= doc.count
            ? start
            : 1,
      });
      document.title = name + " · PDF 对照阅读";
    } catch (err) {
      if (signal.aborted) return;
      setError(
        err.name === "PasswordException"
          ? "文件已加密，请先解锁 PDF。"
          : err instanceof TypeError
            ? "无法读取文件，请下载后从本地打开。"
            : err.message
      );
      controller.abort();
    } finally {
      if (load.current === controller) setLoading(false);
    }
  }

  useEffect(() => {
    if (isPdfTab(tab)) open(tab.url, true);
    return () => load.current?.abort();
  }, [tab]);

  return (
    <main
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const next = e.dataTransfer.files[0];
        if (next) open(next);
      }}
    >
      <header>
        <img src="images/logo48.png" alt="" width="28" height="28" />
        <strong>PDF 对照阅读</strong>
        <span className="filename" title={book?.name}>
          {book?.name}
        </span>
        <input
          type="file"
          ref={file}
          hidden
          accept=".pdf,application/pdf"
          onChange={(e) => {
            if (e.target.files[0]) open(e.target.files[0]);
            e.target.value = "";
          }}
        />
        {book && (
          <button
            onClick={() => {
              load.current?.abort();
              setBook(null);
              document.title = "PDF 对照阅读";
            }}
          >
            更换文档
          </button>
        )}
        <button onClick={() => file.current.click()}>打开文件</button>
      </header>
      {book ? (
        <Workspace {...book} apis={apis} rule={rule} />
      ) : (
        <section className="start">
          {loading ? (
            <>
              <h1>正在读取 PDF…</h1>
              <button
                onClick={() => {
                  load.current.abort();
                  setLoading(false);
                }}
              >
                取消
              </button>
            </>
          ) : (
            <>
              <div className="sheetIcon">PDF</div>
              <h1>打开一份 PDF</h1>
              <p>拖放文件到这里，或粘贴论文的 PDF 直链</p>
              <button className="primary" onClick={() => file.current.click()}>
                选择本地文件
              </button>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  open(e.currentTarget.elements.url.value);
                }}
              >
                <input
                  name="url"
                  type="url"
                  required
                  aria-label="PDF 直链"
                  placeholder="https://arxiv.org/pdf/1706.03762"
                />
                <button>打开链接</button>
              </form>
              {error && <p role="alert">{error}</p>}
              <small>
                本地解析，最大 100
                MB。点击翻译后才会将提取的文字发送至所选服务。
              </small>
            </>
          )}
        </section>
      )}
    </main>
  );
}

function Workspace({ doc, name, first, apis, rule }) {
  const [number, setNumber] = useState(first);
  const [sheet, setSheet] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [mode, setMode] = useState("split");
  const [selected, setSelected] = useState(null);
  const [slug, setSlug] = useState(
    apis.find((a) => a.apiSlug === rule.apiSlug)?.apiSlug || apis[0]?.apiSlug
  );
  const [from, setFrom] = useState(rule.fromLang || "auto");
  const [to, setTo] = useState(rule.toLang || "zh-CN");
  const [progress, setProgress] = useState("");
  const [notice, setNotice] = useState("");
  const [pageError, setPageError] = useState(false);
  const [results, setResults] = useState({});
  const [printPages, setPrintPages] = useState([]);
  const [exporting, setExporting] = useState(false);
  const job = useRef(null);
  const panel = useRef(null);
  const api = apis.find((a) => a.apiSlug === slug);
  const targets = OPT_LANGS_TO_REVERSED.filter(([code]) =>
    (OPT_LANGS_TO_SPEC[api?.apiType] || OPT_LANGS_SPEC_DEFAULT).has(code)
  );
  const target = targets.some(([code]) => code === to) ? to : targets[0]?.[0];

  useEffect(() => {
    let active = true;
    doc
      .page(number)
      .then((value) => {
        if (active) setSheet(value);
      })
      .catch(() => {
        if (active) setPageError(true);
      });
    return () => {
      active = false;
    };
  }, [doc, number]);
  useEffect(() => () => job.current?.abort(), []);
  function go(n) {
    if (!Number.isInteger(n) || n < 1 || n > doc.count || n === number) return;
    setSheet(null);
    setPageError(false);
    setSelected(null);
    setNumber(n);
    if (panel.current) panel.current.scrollTop = 0;
  }
  function stop() {
    job.current?.abort();
    job.current = null;
    setProgress("");
  }
  function reset() {
    stop();
    setResults({});
    setNotice("");
  }
  async function run(all) {
    stop();
    setNotice("");
    const controller = new AbortController();
    job.current = controller;
    const { signal } = controller;
    const total = all ? doc.count : 1;
    let failed = 0,
      skipped = 0;
    try {
      for (let i = 0; i < total; i++) {
        const n = ((number - 1 + i) % doc.count) + 1;
        setProgress(
          all
            ? "全文 " + (i + 1) + " / " + total + " · 第 " + n + " 页"
            : "正在翻译第 " + n + " 页"
        );
        const data = await doc.page(n);
        if (signal.aborted) return;
        if (!data.blocks.length) {
          skipped++;
          continue;
        }
        const done = results[n] || {};
        let pageFailures = 0;
        await translateBlocks({
          blocks: data.blocks,
          api,
          fromLang: from,
          toLang: target,
          signal,
          translate: apiTranslate,
          done,
          onResult(index, value) {
            if (value.error) pageFailures++;
            setResults((prev) => ({
              ...prev,
              [n]: { ...prev[n], [index]: value },
            }));
          },
        });
        if (signal.aborted) return;
        failed += pageFailures;
        if (pageFailures === data.blocks.length) break;
      }
      if (!signal.aborted)
        setNotice(
          failed
            ? failed + " 段失败，请检查翻译接口后重试。"
            : skipped
              ? "已跳过 " + skipped + " 页无可译文字的页面。"
              : all
                ? "全文翻译完成"
                : "本页翻译完成"
        );
    } catch {
      if (!signal.aborted) setNotice("页面读取失败，已保留完成的译文。");
    } finally {
      if (job.current === controller) stop();
    }
  }
  async function download(print) {
    const pages = [];
    setExporting(true);
    try {
      for (const [n, entries] of Object.entries(results)) {
        const data = await doc.page(Number(n));
        const pairs = data.blocks.flatMap(({ text }, index) =>
          entries[index]?.text ? [[text, entries[index].text]] : []
        );
        if (pairs.length) pages.push({ n, pairs });
      }
      if (print) {
        flushSync(() => setPrintPages(pages));
        window.print();
        setPrintPages([]);
        return;
      }
      const parts = pages.flatMap(({ n, pairs }) => [
        "第 " + n + " 页\n",
        ...pairs.map((pair) => pair.join("\n") + "\n"),
      ]);
      const link = document.createElement("a");
      link.href = URL.createObjectURL(
        new Blob(["\uFEFF", parts.join("\n")], {
          type: "text/plain;charset=utf-8",
        })
      );
      link.download = name.replace(/\.pdf$/i, "") + "-双语.txt";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    } catch {
      setNotice("导出失败，请重试。");
    } finally {
      setExporting(false);
    }
  }
  const current = results[number] || {};
  const translated = Object.values(current).filter((v) => v.text).length;
  const hasText = Object.values(results).some((page) =>
    Object.values(page).some((v) => v.text)
  );
  const ready = !!(api && target);
  return (
    <>
      <nav>
        <select
          aria-label="翻译服务"
          value={slug}
          onChange={(e) => {
            reset();
            setSlug(e.target.value);
          }}
        >
          {apis.map((a) => (
            <option key={a.apiSlug} value={a.apiSlug}>
              {a.apiName || a.apiSlug}
            </option>
          ))}
        </select>
        <select
          aria-label="源语言"
          value={from}
          onChange={(e) => {
            reset();
            setFrom(e.target.value);
          }}
        >
          {OPT_LANGS_FROM_REVERSED.map(([code, label]) => (
            <option key={code} value={code}>
              {code === "auto" ? "自动检测" : label.split(" - ")[0]}
            </option>
          ))}
        </select>
        <span>→</span>
        <select
          aria-label="目标语言"
          value={target}
          onChange={(e) => {
            reset();
            setTo(e.target.value);
          }}
        >
          {targets.map(([code, label]) => (
            <option key={code} value={code}>
              {label.split(" - ")[0]}
            </option>
          ))}
        </select>
        <button
          className="primary"
          disabled={!ready || !sheet?.blocks.length || !!progress}
          onClick={() => run(false)}
        >
          翻译本页
        </button>
        <button disabled={!ready || !!progress} onClick={() => run(true)}>
          翻译全文
        </button>
        {progress && <button onClick={stop}>停止</button>}
        <span className="spacer" />
        <button
          disabled={!hasText || exporting}
          onClick={() => download(false)}
        >
          导出双语 TXT
        </button>
        <button
          disabled={!hasText || exporting}
          onClick={() => download(true)}
          title="打印已经完成的双语段落，可在打印窗口选择另存为 PDF"
        >
          打印 / 存为 PDF
        </button>
      </nav>
      <div className="tools">
        <button
          aria-label="上一页"
          disabled={number === 1}
          onClick={() => go(number - 1)}
        >
          ‹
        </button>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            go(Number(e.currentTarget.elements.page.value));
          }}
        >
          <input
            aria-label="页码"
            name="page"
            type="number"
            key={number}
            defaultValue={number}
            min="1"
            max={doc.count}
            onBlur={(e) => {
              go(Number(e.target.value));
              e.target.value = number;
            }}
          />
        </form>
        <span>/ {doc.count}</span>
        <button
          aria-label="下一页"
          disabled={number === doc.count}
          onClick={() => go(number + 1)}
        >
          ›
        </button>
        <select
          aria-label="缩放"
          value={zoom}
          onChange={(e) => setZoom(Number(e.target.value))}
        >
          {[0.75, 1, 1.25, 1.5, 2].map((z) => (
            <option key={z} value={z}>
              {z === 1 ? "适应宽度" : z * 100 + "%"}
            </option>
          ))}
        </select>
        <select
          aria-label="阅读模式"
          value={mode}
          onChange={(e) => setMode(e.target.value)}
        >
          <option value="split">双栏对照</option>
          <option value="original">仅原文</option>
          <option value="text">双语精读</option>
        </select>
        <span className="spacer" />
        <span role="status">
          {!api
            ? "请在设置中启用翻译服务"
            : progress || notice || "仅向所选服务发送待译文字"}
        </span>
      </div>
      {printPages.length > 0 && (
        <div className="printDocument">
          {printPages.map(({ n, pairs }) => (
            <section key={n}>
              <h2>
                {name} · 第 {n} 页
              </h2>
              {pairs.map(([source, translation], i) => (
                <div key={i}>
                  <p dir="auto">{source}</p>
                  <p dir="auto" lang={target}>
                    {translation}
                  </p>
                </div>
              ))}
            </section>
          ))}
        </div>
      )}
      {!sheet ? (
        <p className="center">
          {pageError ? "本页读取失败，请尝试其他页。" : "正在排版…"}
        </p>
      ) : (
        <div className={"pages " + mode}>
          {mode !== "text" && (
            <Original
              key={number}
              sheet={sheet}
              TextLayer={doc.TextLayer}
              zoom={zoom}
              selected={selected}
              onLocate={(i) => {
                setSelected(i);
                panel.current
                  ?.querySelector('[data-index="' + i + '"]')
                  ?.scrollIntoView({ block: "center", behavior: "smooth" });
              }}
            />
          )}
          {mode !== "original" && (
            <section ref={panel} className="translation" key={"page" + number}>
              <div className="sectionTitle">
                <strong>{mode === "text" ? "双语精读" : "段落对照"}</strong>
                <span>
                  {translated} / {sheet.blocks.length} 段已译
                </span>
              </div>
              {!sheet.blocks.length && (
                <p>本页没有可提取的文字。扫描件请先进行 OCR 文字识别。</p>
              )}
              {sheet.blocks.map((block, index) => {
                const result = current[index];
                const output = result?.text || (progress && result?.partial);
                return (
                  <article
                    key={index}
                    data-index={index}
                    className={selected === index ? "active" : ""}
                  >
                    <button
                      title="定位原文"
                      aria-label={"定位第 " + (index + 1) + " 段"}
                      onClick={() => setSelected(index)}
                    >
                      {String(index + 1).padStart(2, "0")}
                    </button>
                    {(!output || mode === "text") && (
                      <p dir="auto" className={output ? "source" : ""}>
                        {block.text}
                      </p>
                    )}
                    {output && (
                      <p dir="auto" lang={target}>
                        {output}
                      </p>
                    )}
                    {result?.error && (
                      <small role="alert">
                        此段翻译失败，可点击「翻译本页」重试。
                      </small>
                    )}
                  </article>
                );
              })}
            </section>
          )}
        </div>
      )}
    </>
  );
}
