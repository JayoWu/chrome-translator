/**
 * @file styles.js
 * @description Material 3 styles for the selection translation panel.
 *
 * These rules require CSS variables from hooks/M3Theme, including --kt-sf0,
 * --kt-linev, and --kt-spring, plus the kt-m3-rise and kt-m3-pop keyframes
 * from src/styles/m3.js. Use them only inside M3Theme.
 *
 * DraggableResizable.js emits the KT-draggable* classes. Their overrides need
 * !important to take precedence over the nodes' MUI sx styles.
 */
export const SELECTION_STYLES = String.raw`
.KT-draggable { overflow: visible !important; border-radius: 16px !important; animation: kt-m3-rise .16s var(--kt-spring); }
.KT-draggable-header { overflow: visible; }
.KT-draggable .kt-translation-panel__body { overscroll-behavior: contain; }
.KT-draggable .kt-selection-field-actions { flex: none; align-self: flex-start; margin: -4px 0; }
.KT-draggable .kt-resizable-text-field textarea { min-width: 0; }
.KT-draggable .kt-translation-source textarea,
.KT-draggable .kt-translation-result textarea,
.KT-draggable .kt-selection-simple .MuiTypography-root {
  font: 400 14px/1.7 "Segoe UI", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif;
  overflow-wrap: anywhere;
  overscroll-behavior: contain;
}
.KT-draggable .kt-translation-result textarea[lang|="zh"] { line-break: strict; }
.KT-draggable .kt-translation-result .MuiInputBase-root { background: var(--kt-sf1); border-radius: 12px; }
.KT-draggable .kt-translation-result .MuiInputLabel-root { color: var(--kt-pri); font-weight: 600; }
.kt-selection-simple { min-width: 0; overflow-wrap: anywhere; }
.kt-selection-simple .kt-word-provider { display: flex; align-items: center; gap: 6px; margin-bottom: 4px; }
.kt-translation-result > .kt-selection-retry { margin: 6px 8px 0; }
.kt-selection-simple + .kt-selection-simple { border-top: 1px solid var(--kt-linev); padding-top: 8px; }
.kt-selection-retry { display: inline-flex; align-items: center; gap: 4px; padding: 4px 8px; border: 0; border-radius: 8px; background: var(--kt-pric); color: var(--kt-onpric); font: 600 12px/1.5 system-ui; cursor: pointer; vertical-align: middle; }
.kt-selection-retry:hover { text-decoration: underline; }

.kt-word-toggle { display: flex; align-items: center; gap: 5px; min-width: 0; margin-inline-end: auto; padding: 5px 7px; border: 0; border-radius: 8px; background: transparent; color: var(--kt-pri); cursor: pointer; font: 600 12px/1.4 system-ui; }
.kt-word-toggle svg { width: 17px; height: 17px; }
.kt-word-toggle:hover { background: var(--kt-pric); }
.KT-draggable[data-word-card] .kt-tranbox-header { min-height: 44px; padding: 4px 7px; gap: 2px; background: var(--kt-sf1); }
.KT-draggable[data-word-card] .kt-tranbox-content { padding: 10px 15px 14px !important; }
.KT-draggable[data-word-card] .kt-tranbox-content > .MuiStack-root { gap: 9px; }
.KT-draggable[data-word-card] .kt-tranbox-content > .MuiStack-root > * { margin: 0; }
.kt-word-translation { display: flex; align-items: baseline; gap: 9px; border-top: 1px solid var(--kt-linev); padding-top: 9px; color: var(--kt-on); font-size: 14px; line-height: 1.6; overflow-wrap: anywhere; }
.kt-word-translation [role="alert"] { color: var(--kt-err); }
.kt-word-provider { flex-shrink: 0; max-width: 40%; color: var(--kt-pri); font-size: 12px; line-height: 1.5; font-weight: 600; }
.kt-word-dictionary { order: -1; overflow-wrap: anywhere; }
.kt-word-dictionary .MuiTypography-subtitle1 { font-size: 21px; line-height: 1.45; letter-spacing: -.02em; }
.kt-word-dictionary .MuiDivider-root { display: none; }
.kt-word-dictionary .kt-word-definition > div:first-child { color: var(--kt-onv); display: flex; flex-wrap: wrap; }
.kt-word-dictionary .kt-word-definition span { font-size: 13px; }
.kt-word-dictionary .kt-word-definition ul { display: grid; gap: 4px; list-style: none; padding: 0; margin: 6px 0 0; }
.kt-word-dictionary .kt-word-definition li { font-size: 14px; line-height: 1.6; }
@media (prefers-reduced-motion: reduce) { .KT-draggable { animation: none; } }

.KT-tranbtn { width: 40px; height: 40px; display: grid; place-items: center; padding: 0; border: 0; border-radius: 12px; appearance: none; background: var(--kt-pric); box-shadow: var(--kt-shadow-2); color: var(--kt-onpric); cursor: pointer; font: inherit; transition: background .2s, transform .15s; }
@media (hover: hover) {
  .KT-tranbtn:hover { background: color-mix(in srgb, var(--kt-onpric) 8%, var(--kt-pric)); }
}
.KT-tranbtn:active { background: color-mix(in srgb, var(--kt-onpric) 10%, var(--kt-pric)); transform: scale(.94); }
.KT-tranbtn:focus { outline: none; box-shadow: var(--kt-shadow-2), inset 0 0 0 3px var(--kt-pri); }
@supports selector(:focus-visible) {
  .KT-tranbtn:focus { box-shadow: var(--kt-shadow-2); }
  .KT-tranbtn:focus-visible { outline: none; box-shadow: var(--kt-shadow-2), inset 0 0 0 3px var(--kt-pri); }
}
.KT-tranbtn svg { width: 24px; height: 24px; fill: currentColor; }
`;
