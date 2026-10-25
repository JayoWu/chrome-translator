/* eslint-disable testing-library/no-container, testing-library/no-unnecessary-act */
// Direct React DOM fixtures require act and explicit DOM queries.
import { act } from "react";
import { createRoot } from "react-dom/client";
import ChatGPTLogin from "./ChatGPTLogin";
import { chatgptCommand } from "../../libs/chatgpt";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

jest.mock("../../libs/chatgpt", () => ({ chatgptCommand: jest.fn() }));

test("can clear unreadable local credentials and return to signed-out status", async () => {
  const unreadable = "无法读取本机加密凭据，请退出后重新登录。";
  chatgptCommand
    .mockRejectedValueOnce(new Error(unreadable))
    .mockResolvedValueOnce({ signedIn: false })
    .mockResolvedValueOnce({ signedIn: false });
  const onAccountChange = jest.fn();
  const container = document.createElement("div");
  let root = createRoot(container);
  try {
    await act(async () => {
      root.render(<ChatGPTLogin onAccountChange={onAccountChange} />);
    });
    expect(chatgptCommand).toHaveBeenNthCalledWith(1, "status");
    expect(container.textContent).toContain(unreadable);
    const logout = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent === "退出本机登录"
    );
    expect(logout.disabled).toBe(false);

    await act(async () => logout.click());
    expect(chatgptCommand).toHaveBeenNthCalledWith(2, "logout");
    expect(onAccountChange).toHaveBeenCalledTimes(1);
    expect(container.textContent).not.toContain(unreadable);
    expect(container.textContent).toContain("尚未登录");
    expect(logout.disabled).toBe(true);

    act(() => root.unmount());
    root = createRoot(container);
    await act(async () => root.render(<ChatGPTLogin />));
    expect(chatgptCommand).toHaveBeenNthCalledWith(3, "status");
    expect(container.textContent).toContain("尚未登录");
    expect(container.textContent).not.toContain(unreadable);
  } finally {
    act(() => root.unmount());
    chatgptCommand.mockReset();
  }
});
