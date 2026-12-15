import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import Original from "./Original";

// Keep a lightweight placeholder for each page. The two papers share a row,
// so no scroll synchronization or translated-height estimates are needed.
const Row = memo(function Row({ doc, number, mode, results, target, onRead }) {
  const row = useRef(null);
  const [near, setNear] = useState(false);
  const [sheet, setSheet] = useState(null);
  const [error, setError] = useState(false);
  const [aspect, setAspect] = useState(doc.aspect);
  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        setNear(entry.isIntersecting);
      },
      { root: row.current.parentElement.parentElement, rootMargin: "75% 0px" }
    );
    observer.observe(row.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!near) {
      setSheet(null);
      return;
    }
    let active = true;
    setError(false);
    doc
      .page(number)
      .then((data) => {
        if (!active) return;
        setAspect(data.viewport.width / data.viewport.height);
        setSheet(data);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [near, doc, number]);

  return (
    <section
      className="pageRow"
      data-page={number}
      aria-label={"第 " + number + " 页"}
      ref={row}
      style={{ "--aspect": aspect }}
    >
      {sheet ? (
        <Original
          sheet={sheet}
          TextLayer={doc.TextLayer}
          mode={mode}
          results={results}
          target={target}
          onRead={(index) => onRead(number, index)}
        />
      ) : (
        <div className="paper placeholder">
          {error ? "本页读取失败" : number}
        </div>
      )}
    </section>
  );
});

export default function Continuous({
  doc,
  first,
  mode,
  zoom,
  results,
  target,
  jump,
  onPage,
  onRead,
}) {
  const scroller = useRef(null);
  const stack = useRef(null);
  const anchor = useRef({ number: first, fraction: 0 });
  useLayoutEffect(() => {
    const el = scroller.current;
    const rows = stack.current.children;
    function locate() {
      const y = el.scrollTop + Math.min(140, el.clientHeight * 0.25);
      let low = 0,
        high = rows.length - 1;
      while (low < high) {
        const mid = Math.ceil((low + high) / 2);
        if (rows[mid].offsetTop <= y) low = mid;
        else high = mid - 1;
      }
      if (
        el.scrollTop > 0 &&
        el.scrollTop + el.clientHeight >= el.scrollHeight - 1
      )
        low = rows.length - 1;
      const row = rows[low];
      anchor.current = {
        number: low + 1,
        fraction: (el.scrollTop - row.offsetTop) / row.offsetHeight,
      };
      onPage(low + 1);
    }
    function restore() {
      const { number, fraction } = anchor.current;
      const row = rows[number - 1];
      el.scrollTop = row.offsetTop + fraction * row.offsetHeight;
      locate();
    }
    jump.current = (number) => {
      anchor.current = { number, fraction: 0 };
      restore();
    };
    restore();
    const observer = new ResizeObserver(restore);
    observer.observe(stack.current);
    el.addEventListener("scroll", locate);
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", locate);
      jump.current = null;
    };
  }, [jump, onPage]);
  return (
    <div
      className={"pages " + mode}
      ref={scroller}
      tabIndex={0}
      aria-label="连续阅读"
    >
      <div
        className="pageStack"
        ref={stack}
        style={{ width: zoom * 100 + "%" }}
      >
        {Array.from({ length: doc.count }, (_, i) => (
          <Row
            key={i}
            number={i + 1}
            doc={doc}
            mode={mode}
            results={results[i + 1]}
            target={target}
            onRead={onRead}
          />
        ))}
      </div>
    </div>
  );
}
