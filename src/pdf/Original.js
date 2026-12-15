import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";

function bounds(block, scale) {
  return {
    top: block.top * scale,
    left: block.left * scale,
    width: (block.right - block.left) * scale,
    height: (block.bottom - block.top) * scale,
  };
}

// Fit the actual font and line breaks in the browser, including CJK fallback fonts.
const Overlay = memo(function Overlay({ block, scale, text, index, target }) {
  const box = useRef(null);
  useLayoutEffect(() => {
    const el = box.current;
    const height = (block.bottom - block.top) * scale;
    let lo = 0,
      hi = block.size * scale * 1.1;
    for (let i = 0; i < 7; i++) {
      const size = (lo + hi) / 2;
      el.style.fontSize = size + "px";
      if (
        el.scrollHeight > Math.ceil(height) ||
        el.scrollWidth > el.clientWidth
      )
        hi = size;
      else lo = size;
    }
    el.style.fontSize = lo + "px";
  }, [block, scale, text, target]);
  return (
    <div
      ref={box}
      className="overlay"
      data-index={index}
      dir="auto"
      lang={target}
      style={{
        ...bounds(block, scale),
        fontWeight: block.heading ? 700 : 400,
        textAlign: block.centered ? "center" : "start",
      }}
    >
      {text}
    </div>
  );
});

export default function Original({
  sheet,
  TextLayer,
  mode,
  results,
  target,
  onRead,
}) {
  const pane = useRef(null),
    canvas = useRef(null),
    copy = useRef(null),
    layer = useRef(null);
  const [width, setWidth] = useState(0);
  const [error, setError] = useState(false);
  const [hover, setHover] = useState(-1);
  const { page, viewport, content, blocks } = sheet;
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      setWidth(entry.contentRect.width)
    );
    observer.observe(pane.current);
    return () => observer.disconnect();
  }, []);
  const scale = width / viewport.width;
  useEffect(() => {
    if (!scale) return;
    let active = true;
    setError(false);
    const view = page.getViewport({ scale });
    const ratio = Math.min(
      Math.max(window.devicePixelRatio, 1.5),
      2,
      Math.sqrt(5000000 / (view.width * view.height))
    );
    const el = canvas.current;
    el.width = Math.ceil(view.width * ratio);
    el.height = Math.ceil(view.height * ratio);
    const renderer = page.render({
      canvasContext: el.getContext("2d"),
      viewport: view,
      transform: [ratio, 0, 0, ratio, 0, 0],
    });
    const failed = () => {
      if (active) setError(true);
    };
    renderer.promise
      .then(() => {
        if (!active || !copy.current) return;
        copy.current.width = el.width;
        copy.current.height = el.height;
        copy.current.getContext("2d").drawImage(el, 0, 0);
      })
      .catch(failed);
    // The content is already in memory. Let PDF.js finish its single chunk
    // in a detached layer if the view changes before its microtask runs.
    // Cancelling mid-chunk clears the reader while PDF.js is still pumping.
    const container = layer.current && document.createElement("div");
    if (container) {
      container.className = "textLayer";
      layer.current.replaceChildren(container);
      const text = new TextLayer({
        textContentSource: content,
        viewport: view,
        container,
      });
      text.render().catch(failed);
    }
    return () => {
      active = false;
      renderer.cancel();
      container?.remove();
      page.cleanup();
    };
  }, [scale, page, content, TextLayer, mode]);

  function hit(event) {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - rect.left) / scale;
    const y = (event.clientY - rect.top) / scale;
    return blocks.findIndex(
      (b) => b.left <= x && x <= b.right && b.top <= y && y <= b.bottom
    );
  }
  const events = {
    onMouseMove: (e) => setHover(hit(e)),
    onMouseLeave: () => setHover(-1),
    onClick(e) {
      const index = hit(e);
      if (results?.[index]?.text && window.getSelection()?.isCollapsed)
        onRead(index);
    },
  };
  const marker = blocks[hover] &&
    mode === "split" &&
    results?.[hover]?.text && (
      <div className="highlight" style={bounds(blocks[hover], scale)} />
    );
  const translations =
    scale > 0 &&
    mode !== "original" &&
    blocks.map((block, index) => {
      const text = results?.[index]?.text;
      return (
        text &&
        text !== block.text && (
          <Overlay
            key={index}
            block={block}
            text={text}
            index={index}
            scale={scale}
            target={target}
          />
        )
      );
    });
  return (
    <>
      <div
        className="paper"
        ref={pane}
        style={{ "--total-scale-factor": scale }}
        aria-label={mode === "translated" ? "译文" : "原文"}
        {...events}
      >
        <canvas ref={canvas} />
        {mode === "translated" ? translations : <div ref={layer} />}
        {error && <span role="alert">本页渲染不完整</span>}
        {marker}
      </div>
      {mode === "split" && (
        <div className="paper" aria-label="译文" {...events}>
          <canvas ref={copy} />
          {translations}
          {marker}
        </div>
      )}
    </>
  );
}
