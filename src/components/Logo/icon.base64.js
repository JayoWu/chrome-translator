import { LOGO_BLUE, LOGO_PATH } from "./mark";

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="${LOGO_BLUE}"/><path d="${LOGO_PATH}" stroke="white" stroke-width="3.5" stroke-linecap="round" fill="none"/></svg>`;
export const FAVICON_BASE64 = "data:image/svg+xml;base64," + btoa(svg);
export default FAVICON_BASE64;
