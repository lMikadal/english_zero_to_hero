import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MixedText } from "./MixedText";

describe("MixedText", () => {
  it("wraps runs of English words in lang=en and leaves Thai alone", () => {
    const { container } = render(<p><MixedText text="เช่น sit กับ seat (ที่นั่ง) และ Good morning/afternoon" /></p>);
    const en = Array.from(container.querySelectorAll("[lang=en]")).map((n) => n.textContent);
    expect(en).toEqual(["sit", "seat", "Good morning/afternoon"]);
    expect(container.textContent).toBe("เช่น sit กับ seat (ที่นั่ง) และ Good morning/afternoon");
  });

  it("keeps an IPA transcription between slashes in one lang=en run, spaces and stress marks included", () => {
    const text = "ออกเสียง /iː/ ยาว ไม่ใช่ /ɪ/ เช่น QUICKly /ˈkwɪkli/ และ must have /ˈmʌst əv/: read /red/";
    const { container } = render(<p><MixedText text={text} /></p>);
    const en = Array.from(container.querySelectorAll("[lang=en]")).map((n) => n.textContent);
    expect(en).toEqual(["/iː/", "/ɪ/", "QUICKly", "/ˈkwɪkli/", "must have", "/ˈmʌst əv/", "read", "/red/"]);
    expect(container.textContent).toBe(text);
  });

  it("does not take slashes that separate alternatives for IPA", () => {
    const { container } = render(<p><MixedText text="ใช้ I/you/we + กริยา (US zee / UK zed) และ What/Where do/does" /></p>);
    const en = Array.from(container.querySelectorAll("[lang=en]")).map((n) => n.textContent);
    expect(en).toEqual(["I/you/we", "US zee", "UK zed", "What/Where do/does"]);
  });

  it("renders plain Thai as it is", () => {
    const { container } = render(<p><MixedText text="สวัสดี" /></p>);
    expect(container.querySelector("[lang]")).toBeNull();
  });
});
