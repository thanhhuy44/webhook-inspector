import { type Mock, vi } from "vitest";

export const stubClipboard = (): Mock<(text: string) => Promise<void>> => {
  const writeText: Mock<(text: string) => Promise<void>> = vi.fn<
    (text: string) => Promise<void>
  >(async (): Promise<void> => undefined);
  Object.defineProperty(window.navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
  return writeText;
};
