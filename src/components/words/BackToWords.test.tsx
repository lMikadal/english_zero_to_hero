import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BackToWords } from "./BackToWords";
import { rememberWordsQuery } from "./last-query";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

afterEach(() => {
  push.mockReset();
  window.sessionStorage.clear();
});

describe("BackToWords (/words/[id])", () => {
  it("is a link to /words", () => {
    render(<BackToWords />);
    expect(screen.getByRole("link", { name: "กลับไปคลังคำ" })).toHaveAttribute("href", "/words");
  });

  it("goes back to the list with the filters it last showed", async () => {
    rememberWordsQuery("?level=A1&status=known");
    render(<BackToWords />);
    await userEvent.click(screen.getByRole("link", { name: "กลับไปคลังคำ" }));
    expect(push).toHaveBeenCalledWith("/words?level=A1&status=known");
  });
});
