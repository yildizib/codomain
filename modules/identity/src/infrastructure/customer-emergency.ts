import { IsNull, Not, type EntityManager } from "typeorm";
import { passwordAccount, type PasswordAccountRow } from "./account-schema.js";

export async function lockEmergencyCustomers(
  manager: EntityManager,
  accountId?: string,
) {
  const accounts = manager.getRepository(passwordAccount);
  const where = { verifiedAt: Not(IsNull()), deletionStartedAt: IsNull() };
  const candidates = accountId
    ? [{ id: accountId }]
    : await accounts.find({
        where,
        select: { id: true },
        order: { id: "ASC" },
      });
  const owners = [];
  for (const { id } of candidates) {
    const owner = await accounts.findOne({
      where: { ...where, id },
      select: {
        id: true,
        sessionVersion: true,
        passwordHash: true,
        passwordRenewalRequired: true,
      },
      lock: { mode: "pessimistic_write" },
    });
    if (owner) owners.push(owner);
  }
  return owners;
}

export async function endCustomerSessions(
  manager: EntityManager,
  owner: Pick<
    PasswordAccountRow,
    "id" | "sessionVersion" | "passwordHash" | "passwordRenewalRequired"
  >,
  requirePasswordRenewal: boolean,
) {
  const sessionVersion = owner.sessionVersion + 1;
  const passwordRenewalRequired = Boolean(
    owner.passwordRenewalRequired ||
    (requirePasswordRenewal && owner.passwordHash),
  );
  await manager
    .getRepository(passwordAccount)
    .update(owner.id, { sessionVersion, passwordRenewalRequired });
  return { sessionVersion, passwordRenewalRequired };
}
