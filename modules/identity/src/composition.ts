import {
  accountLink,
  accountLinkDelivery,
  googleCredential,
  loginChallenge,
  loginCodeDelivery,
  passwordAccount,
  signInActivity,
  signInAlert,
} from "./infrastructure/account-schema.js";
import { PasswordAccounts1765756801000 } from "./infrastructure/migrations/1765756801000-password-accounts.js";
import { GoogleCredentials1765756802000 } from "./infrastructure/migrations/1765756802000-google-credentials.js";
import { LoginChallenges1765756803000 } from "./infrastructure/migrations/1765756803000-login-challenges.js";
import { SignInActivity1765756804000 } from "./infrastructure/migrations/1765756804000-sign-in-activity.js";

export {
  createAccountLinkCipher,
  createLoginOtpCipher,
  passwordIdentitySecurity,
  verifyPassword,
} from "./infrastructure/password-crypto.js";
export { PostgresPasswordAccounts } from "./infrastructure/postgres-password-accounts.js";
export {
  RedisAccountLinkLimiter,
  type AccountLinkLimits,
} from "./infrastructure/redis-account-link-limiter.js";
export {
  panelRevocationsChannel,
  panelSessionLifetimeSeconds,
  RedisPanelSessions,
} from "./infrastructure/redis-panel-sessions.js";
export { RedisPasswordAttempts } from "./infrastructure/redis-password-attempts.js";
export { AccountLinkDeliveries } from "./infrastructure/account-link-deliveries.js";
export { readIdentityRuntime } from "./infrastructure/deployment.js";
export { GoogleOpenId } from "./infrastructure/google-openid.js";
export { RedisGoogleRedirects } from "./infrastructure/redis-google-redirects.js";
export { loginOtpSecurity } from "./infrastructure/login-otp-security.js";
export { RedisLoginAdmissions } from "./infrastructure/redis-login-admissions.js";
export { PostgresLoginChallenges } from "./infrastructure/postgres-login-challenges.js";
export { PostgresSignInActivity } from "./infrastructure/postgres-sign-in-activity.js";

export const identityPersistence = {
  entities: [
    passwordAccount,
    accountLink,
    accountLinkDelivery,
    googleCredential,
    loginChallenge,
    loginCodeDelivery,
    signInActivity,
    signInAlert,
  ],
  migrations: [
    PasswordAccounts1765756801000,
    GoogleCredentials1765756802000,
    LoginChallenges1765756803000,
    SignInActivity1765756804000,
  ],
};
