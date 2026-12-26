import { describe, expect, it } from "vitest";

import { ApiError } from "@/lib/api";

import en from "@/messages/en.json";

import { apiErrorToFieldErrors, ruleMessageKey, userFormSchema } from "./user-form";

describe("ruleMessageKey", () => {
  it("maps each backend business-rule message to its translation, which has the same English text", () => {
    const rules = en.admin.users.rules as Record<string, string>;
    for (const [key, english] of Object.entries(rules)) {
      expect(ruleMessageKey(english), english).toBe(key);
    }
  });

  it("returns undefined for messages it doesn't know", () => {
    expect(ruleMessageKey("Something else went wrong.")).toBeUndefined();
  });
});

describe("userFormSchema", () => {
  it("accepts the minimum a school admin must enter", () => {
    expect(userFormSchema.safeParse({ email: "a@b.co", full_name: "A", role: "faculty" }).success).toBe(true);
  });

  it("rejects an invalid email", () => {
    expect(userFormSchema.safeParse({ email: "nope", full_name: "A", role: "faculty" }).success).toBe(false);
  });

  it("rejects roles a school admin can't assign", () => {
    expect(userFormSchema.safeParse({ email: "a@b.co", full_name: "A", role: "super_admin" }).success).toBe(false);
  });

  it("trims input, defaults the language to English and allows an empty phone", () => {
    const parsed = userFormSchema.parse({ email: "  a@b.co ", full_name: " Aye ", phone: "", role: "student" });
    expect(parsed).toEqual({ email: "a@b.co", full_name: "Aye", phone: "", role: "student", preferred_language: "en" });
  });

  it("enforces the backend's length limits", () => {
    const base = { email: "a@b.co", role: "faculty" };
    expect(userFormSchema.safeParse({ ...base, full_name: "" }).success).toBe(false);
    expect(userFormSchema.safeParse({ ...base, full_name: "x".repeat(150) }).success).toBe(true);
    expect(userFormSchema.safeParse({ ...base, full_name: "x".repeat(151) }).success).toBe(false);
    expect(userFormSchema.safeParse({ ...base, full_name: "A", phone: "1".repeat(31) }).success).toBe(false);
    expect(userFormSchema.safeParse({ ...base, full_name: "A", preferred_language: "fr" }).success).toBe(false);
  });

  it("uses message keys, not English text, so the form can translate them", () => {
    const result = userFormSchema.safeParse({ email: "nope", full_name: "", role: "super_admin" });
    expect(result.success).toBe(false);
    const messages = Object.fromEntries(result.error!.issues.map((issue) => [issue.path[0], issue.message]));
    expect(messages).toEqual({ email: "emailInvalid", full_name: "nameRequired", role: "roleRequired" });
  });
});

describe("apiErrorToFieldErrors", () => {
  it("puts a business-rule detail on the form", () => {
    expect(apiErrorToFieldErrors(new ApiError(400, { detail: "A user with this email already exists." }))).toEqual({
      form: "A user with this email already exists.",
      fields: {},
    });
  });

  it("puts DRF field errors on their fields", () => {
    expect(apiErrorToFieldErrors(new ApiError(400, { email: ["Enter a valid email address."] }))).toEqual({
      fields: { email: "Enter a valid email address." },
    });
  });

  it("treats non_field_errors as a form error and keeps the first message per field", () => {
    expect(
      apiErrorToFieldErrors(
        new ApiError(400, { non_field_errors: ["Bad input."], role: ["Not allowed.", "Second."], phone: "Too long." }),
      ),
    ).toEqual({ form: "Bad input.", fields: { role: "Not allowed.", phone: "Too long." } });
  });

  it("returns nothing it can show for bodies that aren't DRF errors", () => {
    expect(apiErrorToFieldErrors(new ApiError(500, "<html>Server Error</html>"))).toEqual({ fields: {} });
    expect(apiErrorToFieldErrors(new ApiError(502, null))).toEqual({ fields: {} });
  });
});
