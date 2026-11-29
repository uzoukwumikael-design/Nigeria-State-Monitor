// @vitest-environment node

import { describe, expect, it } from "vitest";
import {
  accountIdentityHash,
  hashPassword,
  hashSessionToken,
  newSessionToken,
  verifyAgainstDummy,
  verifyPassword,
} from "@/lib/community/password";
import { loginSchema, newPasswordSchema, signupSchema, usernameSchema } from "@/lib/community/rules";

describe("passwords", () => {
  it("hashes with a unique salt and verifies only the right password", async () => {
    const one = await hashPassword("correct horse battery");
    const two = await hashPassword("correct horse battery");
    expect(one).not.toBe(two);
    expect(one.startsWith("scrypt$")).toBe(true);
    expect(one).not.toContain("correct horse");
    expect(await verifyPassword("correct horse battery", one)).toBe(true);
    expect(await verifyPassword("correct horse batterz", one)).toBe(false);
    expect(await verifyPassword("", one)).toBe(false);
  });

  it("treats equivalent unicode as the same password", async () => {
    const hash = await hashPassword("caf\u00e9-password-1");
    expect(await verifyPassword("cafe\u0301-password-1", hash)).toBe(true);
  });

  it("rejects malformed or hostile stored hashes without throwing", async () => {
    expect(await verifyPassword("x", "")).toBe(false);
    expect(await verifyPassword("x", "plain-text")).toBe(false);
    expect(await verifyPassword("x", "scrypt$99999999$8$1$00$00")).toBe(false);
    expect(await verifyPassword("x", "scrypt$16384$8$1$zz$zz")).toBe(false);
  });

  it("spends real time checking an unknown user", async () => {
    expect(await verifyAgainstDummy("anything at all")).toBe(false);
  });

  it("makes unguessable session tokens that are stored only as hashes", () => {
    const a = newSessionToken();
    const b = newSessionToken();
    expect(a.token).not.toBe(b.token);
    expect(a.token.length).toBeGreaterThanOrEqual(40);
    expect(a.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(a.tokenHash).toBe(hashSessionToken(a.token));
    expect(a.tokenHash).not.toContain(a.token);
  });

  it("derives a stable, well-formed identity from an account id", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    expect(accountIdentityHash(id)).toMatch(/^[0-9a-f]{64}$/);
    expect(accountIdentityHash(id)).toBe(accountIdentityHash(id.toUpperCase()));
  });
});

describe("account input rules", () => {
  it("normalises and validates usernames", () => {
    expect(usernameSchema.parse("  Ada_99 ")).toBe("ada_99");
    for (const bad of ["ab", "has space", "x".repeat(21), "naïve", "a-b"]) {
      expect(usernameSchema.safeParse(bad).success).toBe(false);
    }
  });

  it("requires a reasonably strong password", () => {
    expect(newPasswordSchema.safeParse("short1").success).toBe(false);
    expect(newPasswordSchema.safeParse("password123").success).toBe(false);
    expect(newPasswordSchema.safeParse("aaaaaaaaaaaa").success).toBe(false);
    expect(newPasswordSchema.safeParse("x".repeat(129)).success).toBe(false);
    expect(newPasswordSchema.safeParse("river-stone-lamp-42").success).toBe(true);
  });

  it("refuses a password that contains the username", () => {
    expect(signupSchema.safeParse({ username: "adaobi", password: "adaobi-is-great-1" }).success).toBe(false);
    expect(signupSchema.safeParse({ username: "adaobi", password: "river-stone-lamp-42" }).success).toBe(true);
  });

  it("accepts any non-empty login password so old accounts can still sign in", () => {
    expect(loginSchema.safeParse({ username: "ada", password: "x" }).success).toBe(true);
    expect(loginSchema.safeParse({ username: "ada", password: "" }).success).toBe(false);
  });
});
