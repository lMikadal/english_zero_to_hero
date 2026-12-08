import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccentPicker } from "./AccentPicker";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  refresh.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const ok = () => new Response(JSON.stringify({ accent: "uk" }), { status: 200, headers: { "content-type": "application/json" } });

describe("AccentPicker", () => {
  it("is a labelled radio group with อเมริกัน / อังกฤษ, the learner's one checked", () => {
    render(<AccentPicker initial="uk" />);
    expect(screen.getByRole("radiogroup", { name: "สำเนียงเสียงอ่าน" })).toBeInTheDocument();
    expect(screen.getAllByRole("radio").map((r) => (r as HTMLInputElement).value)).toEqual(["us", "uk"]);
    expect(screen.getByRole("radio", { name: "อังกฤษ" })).toBeChecked();
  });

  it("saves the choice to the server and says so", async () => {
    fetchMock.mockResolvedValue(ok());
    render(<AccentPicker initial="us" />);
    fireEvent.click(screen.getByRole("radio", { name: "อังกฤษ" }));
    expect(screen.getByRole("radio", { name: "อังกฤษ" })).toBeChecked(); // at once, before the answer
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("บันทึกแล้ว"));
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/settings/accent");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ accent: "uk" });
    expect(new Headers(init.headers).get("content-type")).toBe("application/json");
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["the network fails", () => Promise.reject(new TypeError("offline"))],
    ["the server refuses", () => Promise.resolve(new Response("{}", { status: 503 }))],
  ])("goes back to the saved accent and says it was not saved when %s", async (_n, answer) => {
    fetchMock.mockImplementation(answer);
    render(<AccentPicker initial="us" />);
    fireEvent.click(screen.getByRole("radio", { name: "อังกฤษ" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("บันทึกไม่ได้"));
    expect(screen.getByRole("radio", { name: "อเมริกัน" })).toBeChecked();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("only the last of two quick choices decides what is shown", async () => {
    let first!: (r: Response) => void;
    fetchMock.mockImplementationOnce(() => new Promise<Response>((r) => { first = r; })).mockResolvedValueOnce(new Response(JSON.stringify({ accent: "us" }), { status: 200 }));
    render(<AccentPicker initial="us" />);
    fireEvent.click(screen.getByRole("radio", { name: "อังกฤษ" }));
    fireEvent.click(screen.getByRole("radio", { name: "อเมริกัน" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("บันทึกแล้ว"));
    first(new Response("{}", { status: 500 })); // the late failure of the older choice changes nothing
    await Promise.resolve();
    expect(screen.getByRole("radio", { name: "อเมริกัน" })).toBeChecked();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
