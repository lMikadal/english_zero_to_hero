// @vitest-environment node
import { describe, expect, it } from "vitest";
import { GET, dynamicParams, generateStaticParams } from "./route";

const call = (file: string) => GET(new Request(`http://localhost/icons/${file}`), { params: Promise.resolve({ file }) });

describe("/icons/[file]", () => {
  it("is built once at build time for exactly the manifest icons; any other name is a 404", () => {
    expect(generateStaticParams()).toEqual([{ file: "icon-192.png" }, { file: "icon-512.png" }, { file: "maskable-512.png" }]);
    expect(dynamicParams).toBe(false);
  });

  it.each(["icon-192.png", "icon-512.png", "maskable-512.png"])("serves %s as a PNG", async (file) => {
    const res = await call(file);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect((await res.arrayBuffer()).byteLength).toBeGreaterThan(500);
  });

  it.each(["apple", "favicon", "nope.png"])("404 for %s (not a manifest icon)", async (file) => {
    expect((await call(file)).status).toBe(404);
  });
});
