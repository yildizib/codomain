import { DataSource } from "typeorm";
const { Client } = require("pg");

export class SettingsCache {
  value: number | null = null;
  private client: any;
  private stopped = false;
  private timer?: NodeJS.Timeout;
  private dirty = false;
  private refreshing = false;
  constructor(private readonly db: DataSource) {}
  async start() {
    await this.connect();
  }
  private async connect() {
    if (this.stopped) return;
    const client = new Client({ connectionString: process.env.DATABASE_URL });
    this.client = client;
    const failed = () => {
      if (this.client !== client || this.stopped) return;
      this.value = null;
      this.client = undefined;
      void client.end().catch(() => {});
      this.schedule();
    };
    client.on("error", failed);
    client.on("end", failed);
    client.on("notification", () => {
      if (this.client === client) {
        this.dirty = true;
        void this.refresh(client);
      }
    });
    try {
      await client.connect();
      await client.query("LISTEN product_settings_changed");
      this.dirty = true;
      await this.refresh(client);
      if (this.value === null) throw new Error("Settings unavailable");
    } catch (error) {
      failed();
      throw error;
    }
  }
  private schedule() {
    if (!this.stopped && !this.timer)
      this.timer = setTimeout(() => {
        this.timer = undefined;
        void this.connect().catch(() => {});
      }, 1000);
  }
  private async refresh(client: any) {
    if (this.refreshing) return;
    this.refreshing = true;
    try {
      while (this.dirty && this.client === client && !this.stopped) {
        this.dirty = false;
        const [row] = await this.db.query(
          "SELECT integer_value FROM product_settings WHERE key='platform_subdomain_allowance'",
        );
        if (!row) throw new Error("Missing product setting");
        if (this.client === client && !this.stopped)
          this.value = row.integer_value;
      }
    } catch {
      if (this.client === client) {
        this.value = null;
        this.client = undefined;
        void client.end().catch(() => {});
        this.schedule();
      }
    } finally {
      this.refreshing = false;
      if (this.dirty && this.client && this.client !== client)
        void this.refresh(this.client);
    }
  }
  async close() {
    this.stopped = true;
    this.value = null;
    if (this.timer) clearTimeout(this.timer);
    const client = this.client;
    this.client = undefined;
    if (client) await client.end();
  }
}
