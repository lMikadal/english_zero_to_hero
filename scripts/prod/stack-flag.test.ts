// Which stack says what about itself (APP_STACK, read by src/lib/stack/stack.ts): only the real project may say `real`,
// every trial stack names itself, and nothing can make a trial say `real` by accident (an env file, a compose default).
// @vitest-environment node
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "../..");
const read = (file: string) => fs.readFileSync(path.join(root, file), "utf8");
/** Lines that are not comments. */
const code = (file: string) => read(file).split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");

describe("APP_STACK in the stacks", () => {
  it("dev (docker-compose.yml): the app service names itself dev", () => {
    expect(code("docker-compose.yml")).toMatch(/^\s+APP_STACK: dev$/m);
  });

  it("the production compose file has no value of its own: it passes on what make gives, and nothing = trial", () => {
    const lines = code("docker-compose.prod.yml").split("\n").filter((l) => l.includes("APP_STACK"));
    expect(lines.map((l) => l.trim())).toEqual(["APP_STACK: ${APP_STACK:-}"]);
    expect(code("docker-compose.e2e-prod.yml")).not.toContain("APP_STACK");
  });

  it("the Makefile derives the value from the project name: ezh_prod is the only `real`, every other project its own name", () => {
    const make = code("Makefile");
    expect(make).toContain("PROD_STACK = $(if $(filter ezh_prod,$(PROD_PROJECT)),real,$(patsubst ezh_%,%,$(PROD_PROJECT)))");
    // every compose call of a prod-like stack goes through $(PROD), which carries the value (the shell wins over --env-file)
    expect(make).toMatch(/^PROD := env [^\n]*\bAPP_STACK=\$\(PROD_STACK\)[^\n]* \$\(COMPOSE\) -p \$\(PROD_PROJECT\)/m);
    // `real` is written in exactly one place
    const noHelp = make.split("\n").map((l) => l.replace(/#.*$/, "")).join("\n");
    expect(noHelp.match(/\breal\b/g)?.length, "the word `real` in the Makefile's code").toBe(1);
  });

  it("no env file template sets it (the value never comes from a file someone can copy between stacks)", () => {
    for (const file of [".env.prod.example", ".env.example"]) expect(read(file), file).not.toContain("APP_STACK");
  });

  it("the server reads it at run time: the Dockerfile bakes no APP_STACK into an image", () => {
    expect(read("Dockerfile")).not.toContain("APP_STACK");
  });
});
