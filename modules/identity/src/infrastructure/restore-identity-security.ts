import { LessThan, type EntityManager } from "typeorm";
import {
  accountLink,
  accountLinkDelivery,
  loginChallenge,
  loginCodeDelivery,
  passwordAccount,
} from "./account-schema.js";
import { adminActionChallenge } from "./admin-action-challenge.js";
import { adminLoginChallenge, adminRecoveryCode } from "./admin-schema.js";
import { mcpCredentials } from "./mcp-credential.js";
import { administratorRecoveryCodeId } from "./postgres-admin-access.js";

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

export async function reconcileRestoredIdentity(
  manager: EntityManager,
  records: readonly { name: string; data: Readonly<Record<string, unknown>> }[],
) {
  const consumedCodes: { administratorId: string; codeId: string }[] = [];
  const sessionChanges: {
    accountId: string;
    sessionVersion: number;
    passwordRenewalRequired: boolean;
  }[] = [];

  const tokenChanges = new Map<
    string,
    {
      at: number;
      sequence: bigint;
      state: "active" | "inactive" | "revoked";
    }
  >();
  for (const { name, data } of records) {
    if (data.kind === "mcp-token") {
      const { sequence, state, tokenId } = data;
      const at = typeof data.at === "string" ? Date.parse(data.at) : NaN;
      if (
        typeof sequence !== "string" ||
        !/^[1-9]\d{0,18}$/.test(sequence) ||
        typeof tokenId !== "string" ||
        !uuid.test(tokenId) ||
        !Number.isFinite(at) ||
        (state !== "active" && state !== "inactive" && state !== "revoked")
      ) {
        throw new Error("Invalid protected MCP token state.");
      }
      const order = BigInt(sequence);
      const prior = tokenChanges.get(tokenId);
      if (
        prior?.at === at &&
        prior.sequence === order &&
        prior.state !== state
      ) {
        throw new Error("Conflicting protected MCP token state.");
      }
      if (
        !prior ||
        state === "revoked" ||
        (prior.state !== "revoked" &&
          (prior.at < at || (prior.at === at && prior.sequence < order)))
      ) {
        tokenChanges.set(tokenId, { at, sequence: order, state });
      }
    }
    if (data.kind === "administrator-recovery-code-use") {
      const { administratorId, codeId } = data;
      if (
        typeof administratorId !== "string" ||
        !uuid.test(administratorId) ||
        typeof codeId !== "string" ||
        !uuid.test(codeId) ||
        name !== `administrator-recovery-code-use-${codeId}.json`
      ) {
        throw new Error("Invalid protected recovery-code use.");
      }
      consumedCodes.push({ administratorId, codeId });
    }
    if (data.kind === "customer-session-revocation") {
      const { accountId, sessionVersion, passwordRenewalRequired } = data;
      if (
        typeof accountId !== "string" ||
        !uuid.test(accountId) ||
        data.siteId !== null ||
        typeof sessionVersion !== "number" ||
        !Number.isInteger(sessionVersion) ||
        sessionVersion < 1 ||
        sessionVersion > 2_147_483_647 ||
        typeof passwordRenewalRequired !== "boolean"
      ) {
        throw new Error("Invalid protected customer-session revocation.");
      }
      sessionChanges.push({
        accountId,
        sessionVersion,
        passwordRenewalRequired,
      });
    }
  }

  const codes = manager.getRepository(adminRecoveryCode);
  for (const { administratorId, codeId } of consumedCodes) {
    const candidates = await codes.findBy({ adminId: administratorId });
    for (const { digest } of candidates) {
      if (administratorRecoveryCodeId(digest) === codeId) {
        await codes.delete({ adminId: administratorId, digest });
      }
    }
  }

  const accounts = manager.getRepository(passwordAccount);
  sessionChanges.sort(
    (left, right) => left.sessionVersion - right.sessionVersion,
  );
  for (const {
    accountId,
    sessionVersion,
    passwordRenewalRequired,
  } of sessionChanges) {
    await accounts.update(
      { id: accountId, sessionVersion: LessThan(sessionVersion) },
      {
        sessionVersion,
        ...(passwordRenewalRequired && { passwordRenewalRequired: true }),
      },
    );
  }

  const tokens = manager.getRepository(mcpCredentials);
  for (const [id, { state }] of tokenChanges) {
    if (state === "revoked") await tokens.update({ id }, { state });
    if (state === "inactive")
      await tokens.update({ id, state: "active" }, { state });
  }
  await manager.deleteAll(loginCodeDelivery);
  await manager.deleteAll(loginChallenge);
  await manager.deleteAll(accountLinkDelivery);
  await manager.deleteAll(accountLink);
  await manager.deleteAll(adminLoginChallenge);
  await manager.deleteAll(adminActionChallenge);
}
