import {
  EntitySchema,
  LessThanOrEqual,
  type DataSource,
  type EntityManager,
} from "typeorm";

interface SiteMutationReceiptRow {
  accountId: string;
  key: string;
  fingerprint: string;
  result: string | null;
  expiresAt: Date;
}

export const siteMutationReceipt = new EntitySchema<SiteMutationReceiptRow>({
  name: "SiteMutationReceipt",
  tableName: "operations_site_mutation_receipt",
  columns: {
    accountId: { name: "account_id", type: "uuid", primary: true },
    key: { name: "request_key", type: "uuid", primary: true },
    fingerprint: { type: "varchar", length: 64 },
    result: { type: "text", nullable: true },
    expiresAt: { name: "expires_at", type: "timestamptz" },
  },
  indices: [
    { name: "ix_site_mutation_receipt_expiry", columns: ["expiresAt"] },
  ],
});

export function runSiteMutation<Result>(
  database: DataSource,
  accountId: string,
  key: string,
  fingerprint: string,
  run: (manager: EntityManager) => Promise<Result>,
  read: (result: unknown) => Result,
  replay?: {
    authorize: (manager: EntityManager) => Promise<boolean>;
    denied: Result;
  },
): Promise<{ status: "result"; result: Result } | { status: "conflict" }> {
  return database.transaction(async (manager) => {
    const receipts = manager.getRepository(siteMutationReceipt);
    const selector = { accountId, key };
    const expiry = () => new Date(Date.now() + 86_400_000);
    await receipts
      .createQueryBuilder()
      .insert()
      .values({ ...selector, fingerprint, expiresAt: expiry() })
      .orIgnore()
      .execute();
    const receipt = await receipts.findOneOrFail({
      where: selector,
      lock: { mode: "pessimistic_write" },
    });
    if (receipt.expiresAt.getTime() > Date.now()) {
      if (
        receipt.result !== null &&
        replay &&
        !(await replay.authorize(manager))
      )
        return { status: "result", result: replay.denied };
      if (receipt.fingerprint !== fingerprint) return { status: "conflict" };
      if (receipt.result !== null)
        return {
          status: "result",
          result: read(JSON.parse(receipt.result) as unknown),
        };
    }
    const result = await run(manager);
    await receipts.update(selector, {
      fingerprint,
      result: JSON.stringify(result),
      expiresAt: expiry(),
    });
    return { status: "result", result };
  });
}

export async function pruneSiteMutationReceipts(
  database: DataSource,
  now: Date,
) {
  await database
    .getRepository(siteMutationReceipt)
    .delete({ expiresAt: LessThanOrEqual(now) });
}
