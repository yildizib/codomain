import { createHash, randomBytes, scrypt } from "crypto";
import { DataSource } from "typeorm";
import { Transporter } from "nodemailer";

const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const hashPassword = (password: string) => {
  const salt = randomBytes(16).toString("hex");
  return new Promise<string>((resolve, reject) => {
    scrypt(password, salt, 64, (error, key) => {
      if (error) reject(error);
      else resolve(`${salt}:${key.toString("hex")}`);
    });
  });
};

export class Recovery {
  constructor(
    private readonly db: DataSource,
    private readonly transport: Transporter,
    private readonly sender: string,
    private readonly origin: string,
    private readonly hash: (password: string) => Promise<string> = hashPassword,
  ) {}

  schedule(email: unknown) {
    if (typeof email !== "string" || email.length > 254) return;
    setImmediate(() => {
      void this.issue(email).catch(() => {
        // A later request may retry; do not expose account or delivery details.
      });
    });
  }

  private async issue(email: string) {
    const raw = randomBytes(32).toString("hex");
    const hash = digest(raw);
    const rows = await this.db.query(
      "WITH changed AS (UPDATE accounts SET recovery_hash=$1,recovery_expires_at=clock_timestamp()+interval '1 hour',recovery_requested_at=clock_timestamp() WHERE email=$2 AND verified_at IS NOT NULL AND recovery_recipient IS NOT NULL AND (recovery_requested_at IS NULL OR recovery_requested_at<=clock_timestamp()-interval '1 minute') RETURNING id,recovery_recipient) SELECT id,recovery_recipient FROM changed",
      [hash, email.toLowerCase()],
    );
    if (!rows.length) return;
    try {
      await this.transport.sendMail({
        from: this.sender,
        to: rows[0].recovery_recipient,
        subject: "Reset your password",
        text: `Reset your password: ${this.origin}/reset?token=${raw}`,
      });
    } catch {
      await this.db.query(
        "UPDATE accounts SET recovery_hash=NULL,recovery_expires_at=NULL WHERE id=$1 AND recovery_hash=$2",
        [rows[0].id, hash],
      );
    }
  }

  async redeem(raw: string, password: string) {
    const digestValue = digest(raw);
    const [candidate] = await this.db.query(
      "SELECT id FROM accounts WHERE recovery_hash=$1 AND recovery_expires_at>clock_timestamp() AND verified_at IS NOT NULL",
      [digestValue],
    );
    if (!candidate) return false;
    const next = await this.hash(password);
    return this.db.transaction(async (manager) => {
      const [account] = await manager.query(
        "SELECT id FROM accounts WHERE id=$1 FOR UPDATE",
        [candidate.id],
      );
      if (!account) return false;
      const rows = await manager.query(
        "WITH changed AS (UPDATE accounts SET password_hash=$1,recovery_hash=NULL,recovery_expires_at=NULL WHERE id=$2 AND verified_at IS NOT NULL AND recovery_hash=$3 AND recovery_expires_at>clock_timestamp() RETURNING id) SELECT id FROM changed",
        [next, account.id, digestValue],
      );
      if (!rows.length) return false;
      await manager.query("DELETE FROM sessions WHERE account_id=$1", [
        account.id,
      ]);
      return true;
    });
  }
}
