import {
  createHash,
  randomBytes,
  scrypt,
  scryptSync,
  timingSafeEqual,
} from "crypto";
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

export function passwordMatches(password: string, stored: string) {
  const [salt, hash] = stored.split(":");
  const expected = Buffer.from(hash, "hex");
  const actual = scryptSync(password, salt, 64);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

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

  async enroll(
    sessionHash: string,
    email: string,
    password: string,
  ): Promise<"forbidden" | "delivery-failed" | "sent"> {
    const [candidate] = await this.db.query(
      "SELECT a.id,a.password_hash FROM sessions s JOIN accounts a ON a.id=s.account_id WHERE s.token_hash=$1 AND s.expires_at>clock_timestamp() AND a.email=$2 AND a.verified_at IS NOT NULL AND a.recovery_recipient IS NULL",
      [sessionHash, email.toLowerCase()],
    );
    if (!candidate || !passwordMatches(password, candidate.password_hash))
      return "forbidden";
    const raw = randomBytes(32).toString("hex");
    const admitted = await this.db.transaction(async (manager) => {
      const [account] = await manager.query(
        "SELECT id FROM accounts WHERE id=$1 AND email=$2 AND password_hash=$3 AND verified_at IS NOT NULL AND recovery_recipient IS NULL FOR UPDATE",
        [candidate.id, email.toLowerCase(), candidate.password_hash],
      );
      if (!account) return false;
      const [session] = await manager.query(
        "SELECT account_id FROM sessions WHERE token_hash=$1 AND account_id=$2 AND expires_at>clock_timestamp() FOR UPDATE",
        [sessionHash, account.id],
      );
      if (!session) return false;
      await manager.query(
        "UPDATE accounts SET verification_hash=$1,verification_expires_at=clock_timestamp()+interval '24 hours',verification_recipient=$2 WHERE id=$3",
        [digest(raw), email, account.id],
      );
      return true;
    });
    if (!admitted) return "forbidden";
    try {
      await this.transport.sendMail({
        from: this.sender,
        to: email,
        subject: "Verify your recovery mailbox",
        text: `Verify your recovery mailbox: ${this.origin}/recovery/confirm?token=${raw}`,
      });
    } catch {
      return "delivery-failed";
    }
    return "sent";
  }

  async confirmEnrollment(raw: string) {
    const hash = digest(raw);
    return this.db.transaction(async (manager) => {
      const [candidate] = await manager.query(
        "SELECT id FROM accounts WHERE verification_hash=$1 AND verified_at IS NOT NULL AND recovery_recipient IS NULL",
        [hash],
      );
      if (!candidate) return false;
      const [account] = await manager.query(
        "SELECT id FROM accounts WHERE id=$1 FOR UPDATE",
        [candidate.id],
      );
      if (!account) return false;
      const rows = await manager.query(
        "WITH changed AS (UPDATE accounts SET recovery_recipient=verification_recipient,verification_recipient=NULL,verification_hash=NULL,verification_expires_at=NULL WHERE id=$1 AND verified_at IS NOT NULL AND recovery_recipient IS NULL AND verification_recipient IS NOT NULL AND verification_hash=$2 AND verification_expires_at>clock_timestamp() RETURNING id) SELECT id FROM changed",
        [account.id, hash],
      );
      if (rows.length)
        await manager.query(
          "INSERT INTO customer_activity_observations(account_id,action,source,outcome) VALUES ($1,'recovery_mailbox_confirm','dashboard','success')",
          [account.id],
        );
      return rows.length > 0;
    });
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
      await manager.query(
        "INSERT INTO customer_activity_observations(account_id,action,source,outcome) VALUES ($1,'password_reset','dashboard','success')",
        [account.id],
      );
      return true;
    });
  }
}
