import { FLOATING_BUTTON_STYLES } from "../../components/FloatingButton.styles";

/**
 * Material 3 styles for the content FAB and its action menu.
 * These rules depend on the CSS variables injected by M3Theme.
 */
export const ACTION_STYLES = String.raw`${FLOATING_BUTTON_STYLES}
.kt-content-fab-menu { min-width: 190px; max-height: min(360px, calc(100vh - 24px)); overflow-x: hidden; overflow-y: auto; overscroll-behavior: contain; padding: 6px; border: 1px solid var(--kt-linev); border-radius: 14px; background: var(--kt-sf0); box-shadow: var(--kt-shadow-2); }
.kt-content-fab-menu .MuiMenu-list { display: flex; flex-direction: column; gap: 4px; padding: 0; }
.kt-content-fab-menu__item { min-height: 40px; gap: 10px; padding: 0 12px; border-radius: 8px; color: var(--kt-on); font-size: 13px; font-weight: 550; white-space: nowrap; transition: background .15s ease, transform .15s ease; }
@media (hover: hover) {
  .kt-content-fab-menu__item:hover { background: var(--kt-sf1); }
}
.kt-content-fab-menu__item:active { transform: scale(.97); }
.kt-content-fab-menu__item .MuiListItemIcon-root { min-width: 24px; color: var(--kt-pri); }
.kt-content-fab-menu__item svg { width: 19px; height: 19px; }
`;
