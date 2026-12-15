import { createHash } from "node:crypto";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { expect, it, vi } from "vitest";
import { GoogleOpenId } from "../src/infrastructure/google-openid";

const clientId = "customer-app";
const redirectUri = "https://panel.example.test/api/v1/account/google/callback";
const issuer = "https://accounts.google.com";

it("uses code flow with PKCE and verifies Google signature, audience, expiry, nonce and verified email", async () => {
  const key = await generateKeyPair("RS256");
  const jwk = await exportJWK(key.publicKey);
  const fetcher = vi.fn<typeof fetch>();
  let idToken: string;
  fetcher.mockImplementation(async (input) => {
    if (String(input) === "https://www.googleapis.com/oauth2/v3/certs") {
      return Response.json({ keys: [{ ...jwk, kid: "fixture-google" }] });
    }
    return Response.json({ id_token: idToken });
  });
  const google = new GoogleOpenId(
    { clientId, clientSecret: "fixture-secret", redirectUri },
    fetcher,
  );
  const { nonce, verifier, state, url } = google.start();
  const authorization = new URL(url);
  expect(authorization.origin).toBe(issuer);
  expect(authorization.searchParams.get("response_type")).toBe("code");
  expect(authorization.searchParams.get("scope")).toBe("openid email");
  expect(authorization.searchParams.get("state")).toBe(state);
  expect(authorization.searchParams.get("nonce")).toBe(nonce);
  expect(authorization.searchParams.get("code_challenge_method")).toBe("S256");
  expect(authorization.searchParams.get("code_challenge")).toBe(
    createHash("sha256").update(verifier).digest("base64url"),
  );
  expect(url).not.toContain(verifier);

  async function sign(
    claims: Record<string, unknown> = {},
    audience = clientId,
    expiry = "5m",
  ) {
    idToken = await new SignJWT({
      nonce,
      email: "Customer@example.test",
      email_verified: true,
      ...claims,
    })
      .setProtectedHeader({ alg: "RS256", kid: "fixture-google" })
      .setSubject("google-customer")
      .setIssuer(issuer)
      .setAudience(audience)
      .setIssuedAt()
      .setExpirationTime(expiry)
      .sign(key.privateKey);
  }
  await sign();
  await expect(
    google.exchange("fixture-code", verifier, nonce),
  ).resolves.toEqual({
    subject: "google-customer",
    email: "customer@example.test",
  });
  const [endpoint, request] = fetcher.mock.calls[0] ?? [];
  expect(endpoint).toBe("https://oauth2.googleapis.com/token");
  expect(request?.redirect).toBe("error");
  expect(request?.body).toBeInstanceOf(URLSearchParams);
  expect((request?.body as URLSearchParams).get("code_verifier")).toBe(
    verifier,
  );
  expect((request?.body as URLSearchParams).get("redirect_uri")).toBe(
    redirectUri,
  );

  await expect(
    google.exchange("fixture-code", verifier, "other-nonce"),
  ).resolves.toBeUndefined();
  await sign({ email_verified: false });
  await expect(
    google.exchange("fixture-code", verifier, nonce),
  ).resolves.toBeUndefined();
  await sign({ azp: "another-client" });
  await expect(
    google.exchange("fixture-code", verifier, nonce),
  ).resolves.toBeUndefined();
  await sign({}, "wrong-audience");
  await expect(
    google.exchange("fixture-code", verifier, nonce),
  ).resolves.toBeUndefined();
  await sign({}, clientId, "-1s");
  await expect(
    google.exchange("fixture-code", verifier, nonce),
  ).resolves.toBeUndefined();
  idToken = "not-a-jwt";
  await expect(
    google.exchange("fixture-code", verifier, nonce),
  ).resolves.toBeUndefined();

  fetcher.mockResolvedValueOnce(new Response(null, { status: 400 }));
  await expect(
    google.exchange("invalid-code", verifier, nonce),
  ).resolves.toBeUndefined();
  fetcher.mockResolvedValueOnce(new Response(null, { status: 503 }));
  await expect(
    google.exchange("fixture-code", verifier, nonce),
  ).rejects.toThrow("token exchange failed");
});
