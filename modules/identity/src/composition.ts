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
import {
  adminAccount,
  adminLoginChallenge,
  adminRecoveryCode,
  adminSetup,
} from "./infrastructure/admin-schema.js";
import { PasswordAccounts1765756801000 } from "./infrastructure/migrations/1765756801000-password-accounts.js";
import { GoogleCredentials1765756802000 } from "./infrastructure/migrations/1765756802000-google-credentials.js";
import { LoginChallenges1765756803000 } from "./infrastructure/migrations/1765756803000-login-challenges.js";
import { SignInActivity1765756804000 } from "./infrastructure/migrations/1765756804000-sign-in-activity.js";
import { AdminBootstrap1765756805000 } from "./infrastructure/migrations/1765756805000-admin-bootstrap.js";
import { AdminLifecycle1765756806860 } from "./infrastructure/migrations/1765756806860-admin-lifecycle.js";
import { AdminSupport1765756806880 } from "./infrastructure/migrations/1765756806880-admin-support.js";
import { AccountSuspension1765756806900 } from "./infrastructure/migrations/1765756806900-account-suspension.js";
import { adminSupportGrants } from "./infrastructure/admin-support-schema.js";
import { adminActionChallenge } from "./infrastructure/admin-action-challenge.js";
import { AdminActionChallenge1765756806940 } from "./infrastructure/migrations/1765756806940-admin-action-challenge.js";
import { AdministratorDeletion1765756806950 } from "./infrastructure/migrations/1765756806950-administrator-deletion.js";
import { PasswordRenewal1765756806990 } from "./infrastructure/migrations/1765756806990-password-renewal.js";
import { panelSessionLimits } from "./infrastructure/panel-session-limit.js";
import { PanelSessionLimit1765756807010 } from "./infrastructure/migrations/1765756807010-panel-session-limit.js";
export { reconcileRestoredIdentity } from "./infrastructure/restore-identity-security.js";
export {
  insertScopedRestoreAccount,
  readScopedRestoreAccount,
  replaceScopedRestoreAccount,
} from "./infrastructure/restore-account.js";
export {
  listAdminCustomers,
  readAdminCustomer,
  readAdminEmails,
  type AdminCustomerCursor,
  type AdminCustomerState,
  type AdminCustomerSummary,
} from "./infrastructure/admin-customers.js";
export {
  readPanelSessionLimit,
  savePanelSessionLimit,
} from "./infrastructure/panel-session-limit.js";
export {
  endCustomerSessions,
  lockEmergencyCustomers,
} from "./infrastructure/customer-emergency.js";
export { PostgresAdminActionChallenges } from "./infrastructure/admin-action-challenge.js";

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
export {
  isOwnerSuspended,
  lockVerifiedOwnerForSuspension,
  existsVerifiedOwner,
  saveOwnerSuspension,
  pendingOwnerSuspensionCleanup,
  finishOwnerSuspensionCleanup,
  lockVerifiedSiteOwner,
  lockSiteOwnerAccess,
} from "./infrastructure/site-owner.js";
export {
  changeOwnerDeletion,
  purgeOwnerIdentity,
  restoreOwnerDeletionState,
  readOwnerExportProfile,
  startDueOwnerDeletions,
} from "./infrastructure/owner-deletion.js";
export { GoogleOpenId } from "./infrastructure/google-openid.js";
export { RedisGoogleRedirects } from "./infrastructure/redis-google-redirects.js";
export { loginOtpSecurity } from "./infrastructure/login-otp-security.js";
export { RedisLoginAdmissions } from "./infrastructure/redis-login-admissions.js";
export { PostgresLoginChallenges } from "./infrastructure/postgres-login-challenges.js";
export { PostgresSignInActivity } from "./infrastructure/postgres-sign-in-activity.js";
export { PostgresAdminBootstrap } from "./infrastructure/postgres-admin-bootstrap.js";
export {
  lockActiveAdmin,
  readOperatorAlertRecipients,
  PostgresAdminAccess,
} from "./infrastructure/postgres-admin-access.js";
export { PostgresAdminManagement } from "./infrastructure/postgres-admin-management.js";
export { PostgresAdminSupport } from "./infrastructure/postgres-admin-support.js";
export {
  adminSessionDigest,
  adminSessionLifetimeSeconds,
  RedisAdminSessions,
} from "./infrastructure/redis-admin-sessions.js";

import { McpCredentials1765756806530 } from "./infrastructure/migrations/1765756806530-mcp-credentials.js";
import { CustomerOnboarding1765756806700 } from "./infrastructure/migrations/1765756806700-customer-onboarding.js";
import { OwnerDeletionDeadline1765756806780 } from "./infrastructure/migrations/1765756806780-owner-deletion-deadline.js";
import { PermanentOwnerDeletion1765756806800 } from "./infrastructure/migrations/1765756806800-permanent-owner-deletion.js";
import { OwnerActionOtp1765756806820 } from "./infrastructure/migrations/1765756806820-owner-action-otp.js";
import {
  mcpCredentialLimits,
  mcpCredentials,
} from "./infrastructure/mcp-credential.js";
export {
  deactivateOwnedMcpCredentials,
  revokeOwnedMcpCredentials,
  saveMcpCredentialLimit,
  lockActiveMcpCredential,
  PostgresMcpCredentials,
} from "./infrastructure/mcp-credential.js";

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
    adminSetup,
    adminAccount,
    adminRecoveryCode,
    adminLoginChallenge,
    adminSupportGrants,
    adminActionChallenge,
    panelSessionLimits,
    mcpCredentials,
    mcpCredentialLimits,
  ],
  migrations: [
    PasswordAccounts1765756801000,
    GoogleCredentials1765756802000,
    LoginChallenges1765756803000,
    SignInActivity1765756804000,
    AdminBootstrap1765756805000,
    McpCredentials1765756806530,
    CustomerOnboarding1765756806700,
    OwnerDeletionDeadline1765756806780,
    PermanentOwnerDeletion1765756806800,
    OwnerActionOtp1765756806820,
    AdminLifecycle1765756806860,
    AdminSupport1765756806880,
    AccountSuspension1765756806900,
    AdminActionChallenge1765756806940,
    AdministratorDeletion1765756806950,
    PasswordRenewal1765756806990,
    PanelSessionLimit1765756807010,
  ],
};
export { readCustomerAlertRecipient } from "./infrastructure/postgres-password-accounts.js";
export {
  listAnnouncementCandidates,
  lastAnnouncementSignIn,
} from "./infrastructure/announcement-recipients.js";
