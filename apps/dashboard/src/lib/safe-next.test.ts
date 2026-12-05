import { describe, expect, it } from "vitest";
import { safeNext } from "./safe-next.ts";

describe("safeNext", () => {
  it.each(["/", "/tenants/abc", "/tenants?archived=1"])("allows %s", (path) => {
    expect(safeNext(path)).toBe(path);
  });

  it.each(["https://evil.example", "//evil.example", "/\\evil.example", "tenants", "", undefined, null, 42])(
    "rejects %j",
    (path) => {
      expect(safeNext(path)).toBe("/");
    },
  );
});
