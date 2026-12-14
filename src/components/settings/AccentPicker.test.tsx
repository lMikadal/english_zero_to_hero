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
    expect(new Headers(init.headers).get("learner-claim")).toBe("local"); // through apiFetch (login plan F.2)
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

  it("takes one choice at a time: while one is being saved the group is disabled, so two requests can never cross", async () => {
    let answer!: (r: Response) => void;
    fetchMock.mockImplementationOnce(() => new Promise<Response>((r) => { answer = r; }));
    render(<AccentPicker initial="us" />);
    fireEvent.click(screen.getByRole("radio", { name: "อังกฤษ" }));
    for (const r of screen.getAllByRole("radio")) expect(r).toBeDisabled();
    fireEvent.click(screen.getByRole("radio", { name: "อเมริกัน" }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    answer(ok());
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("บันทึกแล้ว"));
    for (const r of screen.getAllByRole("radio")) expect(r).toBeEnabled();
    expect(screen.getByRole("radio", { name: "อังกฤษ" })).toBeChecked();
  });

  it("gives up on a request that never answers (a time limit travels with it)", async () => {
    fetchMock.mockResolvedValue(ok());
    render(<AccentPicker initial="us" />);
    fireEvent.click(screen.getByRole("radio", { name: "อังกฤษ" }));
    expect((fetchMock.mock.calls[0] as [string, RequestInit])[1].signal).toBeInstanceOf(AbortSignal);
    await waitFor(() => expect(screen.getByRole("status")).toBeInTheDocument());
  });
});
