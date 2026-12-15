import { expect, it } from "vitest";
import { resolveNotificationPreference } from "../modules/communications/src/domain/notification-preferences";

it("requires both channels for exhausted quotas regardless of overrides", () => {
  for (const channel of ["dashboard", "email"] as const) {
    expect(
      resolveNotificationPreference("quota-exhausted", channel, false),
    ).toEqual({
      required: true,
      enabled: true,
    });
  }
});

it("resolves each optional channel independently from its default", () => {
  expect(
    resolveNotificationPreference("quota-warning", "email", false),
  ).toEqual({
    required: false,
    enabled: false,
  });
  expect(
    resolveNotificationPreference("quota-warning", "dashboard").enabled,
  ).toBe(true);
  expect(resolveNotificationPreference("publication", "email").enabled).toBe(
    false,
  );
  expect(
    resolveNotificationPreference("publication", "email", true).enabled,
  ).toBe(true);
});
