import { describe, expect, it } from "vitest";
import { parseNumericQuantity } from "./quantity-parser";

describe("parseNumericQuantity", () => {
  it.each([
    ["2", 2, false],
    ["225", 225, false],
    ["0.5", 0.5, false],
    ["1,5", 1.5, false],
    ["3/4", 0.75, false],
    ["2 1/4", 2.25, false],
    ["2 and 1/4", 2.25, false],
    ["1-1/2", 1.5, false],
    ["1½", 1.5, false],
    ["1 ½", 1.5, false],
    ["1 and ½", 1.5, false],
    ["¾", 0.75, false],
  ])("parses exact quantity %s as %d", (input, expected, approx) => {
    expect(parseNumericQuantity(input)).toMatchObject({
      value: expected,
      isApproximate: approx,
    });
  });

  it("parses ranges as midpoint and marks them approximate", () => {
    expect(parseNumericQuantity("1-2")).toMatchObject({
      value: 1.5,
      isApproximate: true,
    });
    expect(parseNumericQuantity("1/2 to 3/4")).toMatchObject({
      value: 0.625,
      isApproximate: true,
    });
    expect(parseNumericQuantity("about 2")).toMatchObject({
      value: 2,
      isApproximate: true,
    });
  });

  it("returns null for empty, zero, malformed, or package-size quantities", () => {
    expect(parseNumericQuantity("")).toBeNull();
    expect(parseNumericQuantity("0")).toBeNull();
    expect(parseNumericQuantity("1/0")).toBeNull();
    expect(parseNumericQuantity("to taste")).toBeNull();
    expect(parseNumericQuantity("1 (14 ounce)")).toBeNull();
  });
});
