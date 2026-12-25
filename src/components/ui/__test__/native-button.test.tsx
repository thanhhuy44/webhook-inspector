import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const nativeButtonHits = (
  spy: ReturnType<typeof vi.spyOn>,
): unknown[][] =>
  spy.mock.calls.filter((call: unknown[]) =>
    String(call[0]).includes("native <button>"),
  );

describe("nativeButton warning repro", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("plain Button does not warn", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    render(<Button>OK</Button>);
    expect(nativeButtonHits(spy)).toHaveLength(0);
  });

  it("open Select with items does not warn", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <Select defaultValue="a" open>
        <SelectTrigger>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="a">A</SelectItem>
          <SelectItem value="b">B</SelectItem>
        </SelectContent>
      </Select>,
    );
    expect(nativeButtonHits(spy)).toHaveLength(0);
  });

  it("Button with render=<a> does not warn and renders the anchor", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    render(<Button render={<a href="/login">Sign in</a>} />);
    const anchor = screen.getByRole("button", { name: "Sign in" });
    expect(anchor.tagName).toBe("A");
    expect(anchor).toHaveAttribute("href", "/login");
    expect(nativeButtonHits(spy)).toHaveLength(0);
  });

  it("Button with render=<button> does not warn", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <Button
        render={
          <button type="button">Native</button>
        }
      />,
    );
    expect(
      screen.getByRole("button", { name: "Native" }),
    ).toBeInTheDocument();
    expect(nativeButtonHits(spy)).toHaveLength(0);
  });

  it("SelectTrigger with render=<span> does not warn", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <Select defaultValue="a">
        <SelectTrigger render={<span />}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="a">A</SelectItem>
        </SelectContent>
      </Select>,
    );
    expect(nativeButtonHits(spy)).toHaveLength(0);
  });
});
