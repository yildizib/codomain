import { createHash, randomBytes } from "node:crypto";
import { createRemoteJWKSet, customFetch, errors, jwtVerify } from "jose";
import type { GoogleIdentity } from "../application/google-accounts.js";
import { normalizeAccountEmail } from "../domain/password-account.js";

const issuer = "https://accounts.google.com";
const authorizationEndpoint = `${issuer}/o/oauth2/v2/auth`;
const tokenEndpoint = "https://oauth2.googleapis.com/token";
const keyEndpoint = "https://www.googleapis.com/oauth2/v3/certs";

interface GoogleOpenIdConfiguration {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

function secret() {
  return randomBytes(32).toString("base64url");
}

export class GoogleOpenId {
  private readonly keys: ReturnType<typeof createRemoteJWKSet>;

  constructor(
    private readonly config: GoogleOpenIdConfiguration,
    private readonly fetcher: typeof fetch = fetch,
  ) {
    this.keys = createRemoteJWKSet(new URL(keyEndpoint), {
      [customFetch]: (input, init) => this.fetcher(input, init),
      timeoutDuration: 5000,
    });
  }

  start() {
    const state = secret();
    const nonce = secret();
    const verifier = secret();
    const url = new URL(authorizationEndpoint);
    url.search = new URLSearchParams({
      client_id: this.config.clientId,
      redirect_uri: this.config.redirectUri,
      response_type: "code",
      scope: "openid email",
      state,
      nonce,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
    }).toString();
    return { state, nonce, verifier, url: url.href };
  }

  async exchange(
    code: string,
    verifier: string,
    nonce: string,
  ): Promise<GoogleIdentity | undefined> {
    const response = await this.fetcher(tokenEndpoint, {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: this.config.clientId,
        client_secret: this.config.clientSecret,
        redirect_uri: this.config.redirectUri,
        code,
        code_verifier: verifier,
      }),
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (response.status === 400) return undefined;
    if (!response.ok) throw new Error("Google sign-in token exchange failed.");
    const tokens: unknown = await response.json();
    if (
      !tokens ||
      typeof tokens !== "object" ||
      !("id_token" in tokens) ||
      typeof tokens.id_token !== "string"
    ) {
      return undefined;
    }
    try {
      const { payload } = await jwtVerify(tokens.id_token, this.keys, {
        algorithms: ["RS256"],
        issuer: [issuer, "accounts.google.com"],
        audience: this.config.clientId,
        requiredClaims: [
          "exp",
          "iat",
          "sub",
          "nonce",
          "email",
          "email_verified",
        ],
        maxTokenAge: "10 minutes",
      });
      if (
        payload.nonce !== nonce ||
        (payload.azp !== undefined && payload.azp !== this.config.clientId) ||
        (Array.isArray(payload.aud) &&
          payload.aud.length > 1 &&
          payload.azp !== this.config.clientId) ||
        payload.email_verified !== true ||
        typeof payload.email !== "string" ||
        typeof payload.sub !== "string" ||
        !payload.sub ||
        payload.sub.length > 255
      )
        return undefined;
      const email = normalizeAccountEmail(payload.email);
      if (email) return { subject: payload.sub, email };
    } catch (error) {
      if (
        error instanceof errors.JWTExpired ||
        error instanceof errors.JWTClaimValidationFailed ||
        error instanceof errors.JWTInvalid ||
        error instanceof errors.JWSInvalid ||
        error instanceof errors.JWSSignatureVerificationFailed ||
        error instanceof errors.JOSEAlgNotAllowed ||
        error instanceof errors.JWKSNoMatchingKey
      )
        return undefined;
      throw error;
    }
  }
}
