import { describe, expect, it } from "vitest";
import { deriveAccountId } from "./e2eHelpers.js";

const A = "0x1111111111111111111111111111111111111111";
const B = "0x2222222222222222222222222222222222222222";

describe("deriveAccountId", () => {
  it("is deterministic for the same signer and label", () => {
    expect(deriveAccountId(A, "x")).toBe(deriveAccountId(A, "x"));
  });

  it("differs by signer and by label", () => {
    expect(deriveAccountId(A, "x")).not.toBe(deriveAccountId(B, "x"));
    expect(deriveAccountId(A, "x")).not.toBe(deriveAccountId(A, "y"));
  });

  it("returns a valid v5 UUID", () => {
    expect(deriveAccountId(A, "x")).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });
});
