import { usageRefreshIntervalMs } from "@codomain/usage/composition";

export class UsageReportSweep {
  private timer: NodeJS.Timeout | undefined;
  private pending: Promise<void> | undefined;
  private stopped = false;
  constructor(
    private readonly refreshReports: (now: Date) => Promise<boolean>,
  ) {}

  onModuleInit() {
    this.schedule(0);
  }

  private schedule(delay: number) {
    if (this.stopped) return;
    this.timer = setTimeout(() => {
      this.pending = this.refresh();
    }, delay);
  }

  private async refresh() {
    let delay: number;
    try {
      await this.refreshReports(new Date());
      delay = usageRefreshIntervalMs - (Date.now() % usageRefreshIntervalMs);
    } catch {
      console.error("Customer usage report refresh failed.");
      delay = 10_000;
    }
    this.schedule(delay);
  }

  async onModuleDestroy() {
    this.stopped = true;
    clearTimeout(this.timer);
    await this.pending;
  }
}
