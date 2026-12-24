import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import * as ContextModule from "@/features/todo/context";
import { UpsertTodo } from "@/features/todo/modals/upsert";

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

  it("UpsertTodo with opened status select does not warn", async () => {
    const user = userEvent.setup();
    vi.spyOn(ContextModule, "useTodoContext").mockReturnValue({
      action: "create",
      setAction: vi.fn(),
      selectedTodo: null,
      setSelectedTodo: vi.fn(),
      listQuery: {} as never,
      createMutation: { mutate: vi.fn(), isPending: false } as never,
      updateMutation: { mutate: vi.fn(), isPending: false } as never,
      deleteMutation: {} as never,
    });
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    render(<UpsertTodo />);
    await user.click(screen.getByRole("combobox"));

    await waitFor(() => {
      expect(
        screen.getByRole("option", { name: "Draft" }),
      ).toBeInTheDocument();
    });
    expect(nativeButtonHits(spy)).toHaveLength(0);
  });

  it("Button with render=<a> does not warn and renders the anchor", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    render(<Button render={<a href="/todos">Todos</a>} />);
    const anchor = screen.getByRole("button", { name: "Todos" });
    expect(anchor.tagName).toBe("A");
    expect(anchor).toHaveAttribute("href", "/todos");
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
