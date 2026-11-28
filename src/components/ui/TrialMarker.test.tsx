import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TrialMarker } from "./TrialMarker";

describe("TrialMarker", () => {
  it("the real app shows nothing at all", () => {
    const { container } = render(<TrialMarker trial={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("a trial stack: says it is a trial and that the data is not real, with the stack's name", () => {
    render(<TrialMarker trial={{ name: "stage" }} />);
    expect(screen.getByRole("note")).toHaveTextContent("แอปทดลอง (stage) · ข้อมูลไม่ใช่ของจริง");
  });

  it("a trial stack with no known name: the same words without a name", () => {
    render(<TrialMarker trial={{ name: null }} />);
    expect(screen.getByRole("note")).toHaveTextContent(/^แอปทดลอง · ข้อมูลไม่ใช่ของจริง$/);
  });

  it("never blocks a tap and never takes room in the page: fixed, pointer-events off, above the nav", () => {
    render(<TrialMarker trial={{ name: "dev" }} />);
    const marker = screen.getByTestId("trial-marker");
    expect(marker).toHaveClass("fixed", "pointer-events-none", "top-0", "z-50");
    expect(marker.className).not.toMatch(/bottom-/); // the bottom belongs to the nav and the player's action bar
  });

  it("is a note, not a live region: nothing is announced when pages change", () => {
    render(<TrialMarker trial={{ name: "dev" }} />);
    const marker = screen.getByTestId("trial-marker");
    expect(marker.closest("[aria-live], [role=status], [role=alert]")).toBeNull();
    expect(marker.querySelector("[aria-live], [role=status], [role=alert]")).toBeNull();
  });

  it("both looks carry the same words", () => {
    for (const variant of ["strip", "pill"] as const) {
      const view = render(<TrialMarker trial={{ name: "stage" }} variant={variant} />);
      expect(screen.getByRole("note")).toHaveTextContent("แอปทดลอง (stage) · ข้อมูลไม่ใช่ของจริง");
      view.unmount();
    }
  });
});
