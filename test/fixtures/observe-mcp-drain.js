// Gate benign fixture operations without replacing their database or HTTP work.
const { Server } = require("node:net");
const files = require("node:fs/promises");
const { dirname } = require("node:path");
const { McpServer } = require("@modelcontextprotocol/sdk/server/mcp.js");
const {
  StreamableHTTPServerTransport,
} = require("@modelcontextprotocol/sdk/server/streamableHttp.js");
const { DataSource } = require("typeorm");
const activity = require("../../build/activity");
const uploads = require("../../build/uploads");
const { SettingsCache } = require("../../build/settings-cache");

const gates = new Set(JSON.parse(process.env.MCP_FIXTURE_GATES));
const report = (event) => process.send({ event });
async function gate(name) {
  if (!gates.delete(name)) return;
  const command = await new Promise((resolve) => {
    function release(message) {
      if (message.release !== name) return;
      process.off("message", release);
      resolve(message);
    }
    process.on("message", release);
    report(`waiting:${name}`);
  });
  if (command.fail) throw new Error("Synthetic fixture failure");
}

process.on("SIGTERM", () => setImmediate(() => report("signal")));
const { listen } = Server.prototype;
Server.prototype.listen = function (...args) {
  this.prependListener("request", (_req, res) => {
    res.once("close", () => setImmediate(() => report("response-close")));
  });
  this.once("listening", () =>
    process.send({ event: "listen", port: this.address().port }),
  );
  return listen.apply(this, args);
};
const { query, destroy } = DataSource.prototype;
DataSource.prototype.query = async function (sql, ...args) {
  if (sql.startsWith("SELECT c.id,c.account_id FROM mcp_credentials"))
    await gate("authenticate");
  return query.call(this, sql, ...args);
};
DataSource.prototype.destroy = function () {
  report("database-close");
  return destroy.call(this);
};
const { close } = SettingsCache.prototype;
SettingsCache.prototype.close = async function () {
  report("settings-close");
  await close.call(this);
  await gate("settings-close");
};
const transportClose = StreamableHTTPServerTransport.prototype.close;
StreamableHTTPServerTransport.prototype.close = function () {
  report("transport-close");
  return transportClose.call(this);
};
const { validateToolInput } = McpServer.prototype;
McpServer.prototype.validateToolInput = async function (tool, args, name) {
  if (name === "upload_start") await gate(`validate:${args.request_key}`);
  return validateToolInput.call(this, tool, args, name);
};
const { connect, close: serverClose } = McpServer.prototype;
McpServer.prototype.connect = async function (transport) {
  await gate("server-connect");
  await connect.call(this, transport);
  report("server-connected");
};
McpServer.prototype.close = async function () {
  report("server-close-start");
  try {
    await gate("server-close");
    await serverClose.call(this);
    report("server-close-settled");
  } catch (error) {
    report("server-close-rejected");
    throw error;
  }
};
const { startUpload } = uploads;
uploads.startUpload = async function (db, auth, input) {
  await gate(`tool:${input.requestKey}`);
  const result = await startUpload(db, auth, input);
  report(`committed:${input.requestKey}`);
  return result;
};
const { markUploadSlotReady } = uploads;
uploads.markUploadSlotReady = async function (...args) {
  await gate("mark-slot-ready");
  return markUploadSlotReady(...args);
};
const { unlink } = files;
files.unlink = async function (path) {
  if (
    typeof path === "string" &&
    dirname(path) === process.env.QUARANTINE_ROOT &&
    path.endsWith(".tmp")
  )
    await gate("unlink-temporary");
  return unlink(path);
};
const { observeActivity } = activity;
activity.observeActivity = async function (
  db,
  account,
  source,
  action,
  outcome,
  ...args
) {
  await gate(`audit:${action}:${outcome}`);
  return observeActivity(db, account, source, action, outcome, ...args);
};
