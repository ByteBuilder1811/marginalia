import { describe, expect, it } from "vitest";
import { segment } from "./highlight";

describe("segment", () => {
  it("keeps the text intact and marks overlaps with both ids", () => {
    const out = segment("abcdefgh", [{ id: 1, start: 1, end: 5 }, { id: 2, start: 3, end: 7 }]);
    expect(out.map((s) => s.text).join("")).toBe("abcdefgh");
    expect(out.find((s) => s.text === "de")?.ids).toEqual([1, 2]);
    expect(out[0].ids).toEqual([]);
  });
});
