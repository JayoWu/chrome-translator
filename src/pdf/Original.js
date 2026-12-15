import { useRef, useEffect, useState } from "react";

export default function Original({
  sheet,
  TextLayer,
  zoom,
  selected,
  onLocate,
}) {
  const pane = useRef(null),
    canvas = useRef(null),
    layer = useRef(null),
    marker = useRef(null);
  const [width, setWidth] = useState(0);
  const [error, setError] = useState(false);
  const { page, viewport, content, blocks } = sheet;
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      setWidth(entry.contentRect.width)
    );
    observer.observe(pane.current);
    return () => observer.disconnect();
  }, []);
  const scale = (width / viewport.width) * zoom;
  useEffect(() => {
    if (!scale) return;
    let active = true;
    setError(false);
    const view = page.getViewport({ scale });
    const ratio = Math.min(
      window.devicePixelRatio || 1.5,
      2,
      Math.sqrt(16000000 / (view.width * view.height))
    );
    const el = canvas.current;
    el.width = Math.ceil(view.width * ratio);
    el.height = Math.ceil(view.height * ratio);
    const renderer = page.render({
      canvasContext: el.getContext("2d"),
      viewport: view,
      transform: [ratio, 0, 0, ratio, 0, 0],
    });
    renderer.promise.catch(() => {
      if (active) setError(true);
    });
    const container = layer.current;
    const text = new TextLayer({
      textContentSource: content,
      viewport: view,
      container,
    });
    text.render().catch(() => {
      if (active) setError(true);
    });
    return () => {
      active = false;
      renderer.cancel();
      text.cancel();
      container.replaceChildren();
      page.cleanup();
    };
  }, [scale, page, content, TextLayer]);
  useEffect(() => {
    if (selected !== null)
      marker.current?.scrollIntoView({
        block: "center",
        inline: "nearest",
        behavior: "smooth",
      });
  }, [selected]);
  const block = blocks[selected];
  return (
    <div className="original" ref={pane}>
      {error && <p role="alert">本页渲染不完整，可继续查看右侧文字。</p>}
      <div
        className="paper"
        style={{
          width: viewport.width * scale,
          height: viewport.height * scale,
          "--total-scale-factor": scale,
        }}
        onClick={(event) => {
          if (!window.getSelection().isCollapsed) return;
          const rect = event.currentTarget.getBoundingClientRect();
          const x = (event.clientX - rect.left) / scale,
            y = (event.clientY - rect.top) / scale;
          const index = blocks.findIndex(
            (b) => b.left <= x && x <= b.right && b.top <= y && y <= b.bottom
          );
          if (index >= 0) onLocate(index);
        }}
      >
        <canvas ref={canvas} />
        <div ref={layer} className="textLayer" />
        {block && (
          <div
            ref={marker}
            className="highlight"
            style={{
              top: block.top * scale,
              left: block.left * scale,
              width: (block.right - block.left) * scale,
              height: (block.bottom - block.top) * scale,
            }}
          />
        )}
      </div>
    </div>
  );
}
