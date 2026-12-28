import { describe, expect, it } from "vitest";

import { ApiError } from "@/lib/api";

import en from "@/messages/en.json";
import my from "@/messages/my.json";

import {
  isSettingsMessageKey,
  PROFILE_FIELDS,
  profileSchema,
  RULES_FIELDS,
  rulesSchema,
  SETTINGS_MESSAGE_KEYS,
  settingsFormErrors,
  settingsMessageKey,
} from "./school-settings-form";

const ok = { name: " Demo School ", name_my: "", address_en: "", address_my: "", phone: " 09 1 ", email: " Office@Demo.TEST " };
const locked = "Per-period attendance needs the timetable, which isn't built yet.";

describe("profileSchema", () => {
  it("trims every field and lower-cases the email", () => {
    expect(profileSchema.parse(ok)).toEqual({
      name: "Demo School",
      name_my: "",
      address_en: "",
      address_my: "",
      phone: "09 1",
      email: "office@demo.test",
    });
  });

  it("needs an English name of at most 200 characters", () => {
    expect(profileSchema.safeParse({ ...ok, name: "   " }).error?.issues[0].message).toBe("required");
    expect(profileSchema.safeParse({ ...ok, name: "x".repeat(201) }).error?.issues[0].message).toBe("tooLong");
    expect(profileSchema.safeParse({ ...ok, name: "x".repeat(200) }).success).toBe(true);
  });

  it("limits the other fields to the API's lengths", () => {
    expect(profileSchema.safeParse({ ...ok, phone: "1".repeat(41) }).error?.issues[0].message).toBe("tooLong");
    expect(profileSchema.safeParse({ ...ok, address_my: "မ".repeat(251) }).success).toBe(false);
    expect(profileSchema.safeParse({ ...ok, address_en: "a".repeat(251) }).error?.issues[0].message).toBe("tooLong");
    expect(profileSchema.safeParse({ ...ok, name_my: "မ".repeat(201) }).error?.issues[0].message).toBe("tooLong");
  });

  it("accepts a valid email or a blank one", () => {
    expect(profileSchema.safeParse({ ...ok, email: "not-an-email" }).error?.issues[0].message).toBe("invalidEmail");
    expect(profileSchema.parse({ ...ok, email: "" }).email).toBe("");
    expect(profileSchema.parse({ ...ok, email: "   " }).email).toBe("");
  });
});

describe("rulesSchema", () => {
  it("accepts only the API's choices", () => {
    expect(rulesSchema.safeParse({ attendance_mode: "day", school_week: "sun_thu" }).success).toBe(false);
    expect(rulesSchema.parse({ attendance_mode: "period", school_week: "mon_sat" })).toEqual({
      attendance_mode: "period",
      school_week: "mon_sat",
    });
  });
});

describe("settingsMessageKey", () => {
  it("knows the API's own message, and nothing else", () => {
    expect(settingsMessageKey(locked)).toBe("periodLocked");
    expect(settingsMessageKey("toString")).toBeUndefined();
    expect(isSettingsMessageKey("periodLocked")).toBe(true);
    expect(isSettingsMessageKey("Ensure this field has no more than 40 characters.")).toBe(false);
  });

  it("has the same English text as the API, and a Burmese label, for every key", () => {
    for (const key of SETTINGS_MESSAGE_KEYS) {
      expect(settingsMessageKey(en.admin.schoolSettings.errors[key]), key).toBe(key);
      expect(my.admin.schoolSettings.errors[key], key).toBeTruthy();
    }
  });
});

describe("settingsFormErrors", () => {
  it("puts this card's fields on the fields and anything else on the form, as keys when known", () => {
    expect(
      settingsFormErrors(
        new ApiError(400, { phone: ["Ensure this field has no more than 40 characters."], attendance_mode: [locked] }),
        PROFILE_FIELDS,
      ),
    ).toEqual({ fields: { phone: "Ensure this field has no more than 40 characters." }, form: "periodLocked" });
    expect(settingsFormErrors(new ApiError(400, { attendance_mode: [locked] }), RULES_FIELDS)).toEqual({
      fields: { attendance_mode: "periodLocked" },
      form: undefined,
    });
    expect(settingsFormErrors(new ApiError(400, { detail: "Nope." }), RULES_FIELDS)).toEqual({ fields: {}, form: "Nope." });
  });

  it("keeps the first form-level message", () => {
    expect(settingsFormErrors(new ApiError(400, { detail: "First.", name: ["Second."] }), RULES_FIELDS)).toEqual({
      fields: {},
      form: "First.",
    });
  });

  it("gives nothing for a body that isn't a DRF error, or an error that isn't an ApiError", () => {
    expect(settingsFormErrors(new ApiError(502, "<html>"), PROFILE_FIELDS)).toEqual({ fields: {}, form: undefined });
    expect(settingsFormErrors(new Error("x"), PROFILE_FIELDS)).toEqual({ fields: {}, form: undefined });
  });
});
