import {
  accountLink,
  accountLinkDelivery,
  passwordAccount,
} from "./infrastructure/account-schema.js";
import { PasswordAccounts1765756801000 } from "./infrastructure/migrations/1765756801000-password-accounts.js";

export {
  createAccountLinkCipher,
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

export const identityPersistence = {
  entities: [passwordAccount, accountLink, accountLinkDelivery],
  migrations: [PasswordAccounts1765756801000],
};
