// Observe the compiled Web entry point without replacing its dashboard or DB.
const { Server } = require("node:http");
const { DataSource } = require("typeorm");
const { SettingsCache } = require("../../build/settings-cache");
const report = (event) => process.send({ event });

let gate;
let release;
process.on("message", (message) => {
  if (message === "hold-dashboard-transaction") {
    gate = new Promise((resolve) => (release = resolve));
    report("dashboard-gate-armed");
  } else if (message === "release-dashboard-transaction") {
    release();
  }
});
process.channel.unref();

const { listen } = Server.prototype;
Server.prototype.listen = function (...args) {
  this.on("request", (req, res) => {
    if (req.method === "POST" && req.url === "/subdomains/allocate")
      res.once("close", () => {
        if (!res.writableFinished) report("dashboard-disconnected");
      });
  });
  return listen.apply(this, args);
};

const { query, transaction } = DataSource.prototype;
DataSource.prototype.query = async function (sql, ...args) {
  const result = await query.call(this, sql, ...args);
  if (sql === "SELECT id,name FROM sites WHERE account_id=$1 ORDER BY id")
    report("dashboard-form-read");
  return result;
};
DataSource.prototype.transaction = async function (...args) {
  if (gate) {
    const admitted = gate;
    gate = undefined;
    report("dashboard-before-checkout");
    await admitted;
  }
  report("dashboard-transaction");
  const result = await transaction.apply(this, args);
  report("dashboard-transaction-settled");
  return result;
};

const { close } = SettingsCache.prototype;
SettingsCache.prototype.close = function () {
  report("settings-close");
  return close.call(this);
};
