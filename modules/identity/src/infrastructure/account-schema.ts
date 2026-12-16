import { EntitySchema } from "typeorm";
import type {
  LoginChallenge,
  OwnerActionPurpose,
} from "../application/login-challenges.js";
import type {
  AccountLanguage,
  AccountLinkPurpose,
} from "../domain/password-account.js";

export interface PasswordAccountRow {
  id: string;
  email: string;
  passwordHash: string | null;
  language: AccountLanguage;
  termsVersion: string;
  privacyVersion: string;
  acceptedAt: Date;
  verifiedAt: Date | null;
  sessionVersion: number;
  deletionDueAt: Date | null;
  deletionStartedAt: Date | null;
  administratorDeletion?: boolean;
  passwordRenewalRequired?: boolean;
  suspendedAt?: Date | null;
  suspensionEndsAt?: Date | null;
  suspensionCleanupPending?: boolean;
  loginOtpEnabled: boolean;
  onboardingStep:
    "intro" | "site" | "credential" | "connection" | "prompt" | "publish";
  onboardingStatus: "active" | "skipped" | "complete";
}

export interface AccountLinkRow {
  accountId: string;
  purpose: AccountLinkPurpose;
  digest: string;
  expiresAt: Date;
  consumedAt: Date | null;
}

export interface AccountLinkDeliveryRow {
  id: string;
  accountId: string;
  purpose: AccountLinkPurpose;
  digest: string;
  sealedToken: string;
  createdAt: Date;
}

export interface GoogleCredentialRow {
  accountId: string;
  subject: string;
}

export const passwordAccount = new EntitySchema<PasswordAccountRow>({
  name: "PasswordAccount",
  tableName: "identity_account",
  columns: {
    id: { type: "uuid", primary: true },
    email: { type: "varchar", length: 254 },
    passwordHash: { name: "password_hash", type: "varchar", nullable: true },
    language: { type: "varchar", length: 2 },
    termsVersion: { name: "terms_version", type: "varchar" },
    privacyVersion: { name: "privacy_version", type: "varchar" },
    acceptedAt: { name: "accepted_at", type: "timestamptz" },
    verifiedAt: { name: "verified_at", type: "timestamptz", nullable: true },
    sessionVersion: { name: "session_version", type: "integer" },
    deletionDueAt: {
      name: "deletion_due_at",
      type: "timestamptz",
      nullable: true,
    },
    deletionStartedAt: {
      name: "deletion_started_at",
      type: "timestamptz",
      nullable: true,
    },
    administratorDeletion: {
      name: "administrator_deletion",
      type: "boolean",
      default: false,
    },
    passwordRenewalRequired: {
      name: "password_renewal_required",
      type: "boolean",
      default: false,
    },
    suspendedAt: { name: "suspended_at", type: "timestamptz", nullable: true },
    suspensionEndsAt: {
      name: "suspension_ends_at",
      type: "timestamptz",
      nullable: true,
    },
    suspensionCleanupPending: {
      name: "suspension_cleanup_pending",
      type: "boolean",
      default: false,
    },
    loginOtpEnabled: {
      name: "login_otp_enabled",
      type: "boolean",
      default: false,
    },
    onboardingStep: {
      name: "onboarding_step",
      type: "varchar",
      default: "'intro'",
    },
    onboardingStatus: {
      name: "onboarding_status",
      type: "varchar",
      default: "'active'",
    },
  },
  uniques: [{ name: "uq_identity_account_email", columns: ["email"] }],
});

export interface LoginChallengeRow {
  id: string;
  accountId: string;
  state: LoginChallenge;
  expiresAt: Date;
  purpose: "login" | OwnerActionPurpose;
}

export interface LoginCodeDeliveryRow {
  id: string;
  challengeId: string;
  codeDigest: string;
  sealedCode: string;
}

export const loginChallenge = new EntitySchema<LoginChallengeRow>({
  name: "LoginChallenge",
  tableName: "identity_login_challenge",
  columns: {
    id: { type: "uuid", primary: true },
    accountId: { name: "account_id", type: "uuid" },
    state: { type: "jsonb" },
    expiresAt: { name: "expires_at", type: "timestamptz" },
    purpose: { type: "varchar", default: "'login'" },
  },
});

export const loginCodeDelivery = new EntitySchema<LoginCodeDeliveryRow>({
  name: "LoginCodeDelivery",
  tableName: "identity_login_code_delivery",
  columns: {
    id: { type: "uuid", primary: true },
    challengeId: { name: "challenge_id", type: "uuid" },
    codeDigest: { name: "code_digest", type: "varchar", length: 64 },
    sealedCode: { name: "sealed_code", type: "varchar" },
  },
});

export type SecurityAlertKind = "new-device" | "password-failures";

export interface SignInActivityRow {
  id: string;
  accountId: string | null;
  method: "password" | "google";
  outcome: "success" | "incorrect-password" | "incorrect-otp";
  recordedAt: Date;
  ip: string;
  device: string;
  browser: string;
  deviceKey: string;
}

export interface SignInAlertRow {
  id: string;
  accountId: string;
  activityId: string;
  kind: SecurityAlertKind;
  recordedAt: Date;
}

export const signInActivity = new EntitySchema<SignInActivityRow>({
  name: "SignInActivity",
  tableName: "identity_sign_in_activity",
  columns: {
    id: { type: "uuid", primary: true },
    accountId: { name: "account_id", type: "uuid", nullable: true },
    method: { type: "varchar" },
    outcome: { type: "varchar" },
    recordedAt: { name: "recorded_at", type: "timestamptz" },
    ip: { type: "varchar", length: 45 },
    device: { type: "varchar", length: 32 },
    browser: { type: "varchar", length: 256 },
    deviceKey: { name: "device_key", type: "varchar", length: 64 },
  },
});

export const signInAlert = new EntitySchema<SignInAlertRow>({
  name: "SignInAlert",
  tableName: "identity_sign_in_alert",
  columns: {
    id: { type: "uuid", primary: true },
    accountId: { name: "account_id", type: "uuid" },
    activityId: { name: "activity_id", type: "uuid" },
    kind: { type: "varchar" },
    recordedAt: { name: "recorded_at", type: "timestamptz" },
  },
});

export const googleCredential = new EntitySchema<GoogleCredentialRow>({
  name: "GoogleCredential",
  tableName: "identity_google_credential",
  columns: {
    accountId: { name: "account_id", type: "uuid", primary: true },
    subject: { type: "varchar", length: 255 },
  },
  uniques: [{ name: "uq_identity_google_subject", columns: ["subject"] }],
});

export const accountLink = new EntitySchema<AccountLinkRow>({
  name: "AccountLink",
  tableName: "identity_link",
  columns: {
    accountId: { name: "account_id", type: "uuid", primary: true },
    purpose: { type: "varchar", primary: true },
    digest: { type: "varchar", length: 64 },
    expiresAt: { name: "expires_at", type: "timestamptz" },
    consumedAt: { name: "consumed_at", type: "timestamptz", nullable: true },
  },
  uniques: [{ name: "uq_identity_link_digest", columns: ["digest"] }],
});

export const accountLinkDelivery = new EntitySchema<AccountLinkDeliveryRow>({
  name: "AccountLinkDelivery",
  tableName: "identity_link_delivery",
  columns: {
    id: { type: "uuid", primary: true },
    accountId: { name: "account_id", type: "uuid" },
    purpose: { type: "varchar" },
    digest: { type: "varchar", length: 64 },
    sealedToken: { name: "sealed_token", type: "varchar" },
    createdAt: { name: "created_at", type: "timestamptz" },
  },
});
