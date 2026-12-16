import {
  mailDeliveryPolicySchema,
  type MailDeliveryPolicy,
} from "@codomain/contracts/mail-delivery";
import { EntitySchema, type EntityManager } from "typeorm";

export const defaultMailDeliveryPolicy: MailDeliveryPolicy = {
  retryMinutes: [1, 5, 15, 30, 60],
  retentionMonths: 6,
};

export const mailDeliveryPolicy = new EntitySchema<{
  id: number;
  settings: MailDeliveryPolicy;
}>({
  name: "MailDeliveryPolicy",
  tableName: "communications_mail_delivery_policy",
  columns: {
    id: { type: "integer", primary: true },
    settings: { type: "jsonb" },
  },
});

export async function readMailDeliveryPolicy(manager: EntityManager) {
  const stored = await manager
    .getRepository(mailDeliveryPolicy)
    .findOneBy({ id: 1 });
  return stored
    ? mailDeliveryPolicySchema.parse(stored.settings)
    : defaultMailDeliveryPolicy;
}

export async function saveMailDeliveryPolicy(
  manager: EntityManager,
  settings: MailDeliveryPolicy,
) {
  await manager
    .getRepository(mailDeliveryPolicy)
    .upsert({ id: 1, settings }, ["id"]);
}
