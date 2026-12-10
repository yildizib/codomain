import { DataSource } from "typeorm";
const { Client } = require("pg");

type Generation = {
  client: any;
  dirty: boolean;
  refresh?: Promise<void>;
};

export class SettingsCache {
  value: number | null = null;
  private generation?: Generation;
  private stopped = false;
  private started = false;
  private timer?: NodeJS.Timeout;
  constructor(private readonly db: DataSource) {}

  async start() {
    try {
      await this.connect();
      this.started = true;
    } catch (error) {
      await this.close();
      throw error;
    }
  }

  private retire(generation: Generation) {
    if (this.generation !== generation) return;
    this.generation = undefined;
    this.value = null;
    void generation.client.end().catch(() => {});
    if (this.started && !this.stopped) this.schedule();
  }

  private async connect() {
    if (this.stopped) return;
    const generation: Generation = {
      client: new Client({ connectionString: process.env.DATABASE_URL }),
      dirty: false,
    };
    this.generation = generation;
    const { client } = generation;
    client.on("error", () => this.retire(generation));
    client.on("end", () => this.retire(generation));
    client.on("notification", () => {
      if (this.generation === generation && !this.stopped)
        void this.refresh(generation).catch(() => this.retire(generation));
    });
    try {
      await client.connect();
      await client.query("LISTEN product_settings_changed");
      await this.refresh(generation);
      if (this.generation !== generation || this.stopped)
        throw new Error("Settings listener retired");
    } catch (error) {
      this.retire(generation);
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

  private refresh(generation: Generation): Promise<void> {
    generation.dirty = true;
    if (!generation.refresh) {
      generation.refresh = (async () => {
        while (
          generation.dirty &&
          this.generation === generation &&
          !this.stopped
        ) {
          generation.dirty = false;
          const [row] = await this.db.query(
            "SELECT integer_value FROM product_settings WHERE key='platform_subdomain_allowance'",
          );
          if (!row) throw new Error("Missing product setting");
          if (this.generation === generation && !this.stopped)
            this.value = row.integer_value;
        }
      })().finally(() => {
        generation.refresh = undefined;
      });
    }
    return generation.refresh;
  }

  async close() {
    this.stopped = true;
    this.value = null;
    if (this.timer) clearTimeout(this.timer);
    const generation = this.generation;
    this.generation = undefined;
    if (generation) await generation.client.end().catch(() => {});
  }
}
