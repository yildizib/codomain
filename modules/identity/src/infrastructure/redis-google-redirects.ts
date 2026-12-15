import { createHash } from "node:crypto";
import type { Redis } from "ioredis";
import { z } from "zod";
import type {
  GoogleRedirect,
  GoogleRedirects,
} from "../application/google-sign-in.js";

const lifetimeSeconds = 10 * 60;
const tokenPattern = /^[a-zA-Z0-9_-]{43}$/;
const token = z.string().regex(tokenPattern);
const redirect = z.strictObject({
  verifier: token,
  nonce: token,
  intent: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("login"), remember: z.boolean() }),
    z.strictObject({
      kind: z.literal("register"),
      remember: z.boolean(),
      registration: z.strictObject({
        language: z.enum(["tr", "en"]),
        policies: z.strictObject({
          terms: z.string().min(1),
          privacy: z.string().min(1),
        }),
      }),
    }),
    z.strictObject({
      kind: z.literal("link"),
      ownerId: z.uuid(),
      credentialVersion: z.int().nonnegative(),
    }),
  ]),
});

function redirectKey(state: string, browser: string) {
  const digest = createHash("sha256")
    .update(`${state}\0${browser}`)
    .digest("hex");
  return `identity:google-redirect:${digest}`;
}

export class RedisGoogleRedirects implements GoogleRedirects {
  constructor(private readonly redis: Redis) {}

  async remember(
    state: string,
    browser: string,
    value: GoogleRedirect,
  ): Promise<void> {
    const result = await this.redis.set(
      redirectKey(state, browser),
      JSON.stringify(value),
      "EX",
      lifetimeSeconds,
      "NX",
    );
    if (result !== "OK") throw new Error("Unable to reserve Google redirect.");
  }

  async take(
    state: string,
    browser: string,
  ): Promise<GoogleRedirect | undefined> {
    if (!tokenPattern.test(state) || !tokenPattern.test(browser))
      return undefined;
    const value = await this.redis.getdel(redirectKey(state, browser));
    if (value === null) return undefined;
    return redirect.parse(JSON.parse(value) as unknown);
  }
}
