// Observe the normal Web entry point, keeping its timer, database and Caddy
// protocol intact. Route the local TLS check to the fixture's unprivileged port.
const net = require("node:net");
const tls = require("node:tls");
const { DataSource } = require("typeorm");
const certificateInstall = require("../../build/certificate-install");

const report = (event, details = {}) => process.send({ event, ...details });
process.on("SIGTERM", () => setImmediate(() => report("signal")));

const { listen } = net.Server.prototype;
net.Server.prototype.listen = function (...args) {
  this.once("listening", () => report("listen", { port: this.address().port }));
  return listen.apply(this, args);
};

const { connect } = tls;
tls.connect = (options, ...args) => {
  if (options.host === "127.0.0.1" && options.port === 443)
    return connect(
      { ...options, port: Number(process.env.FIXTURE_INGRESS_PORT) },
      ...args,
    );
  return connect(options, ...args);
};

const { reconcileCertificateInstalls } = certificateInstall;
certificateInstall.reconcileCertificateInstalls = async (...args) => {
  report("pass");
  try {
    await reconcileCertificateInstalls(...args);
    report("settled", { ok: true });
  } catch (error) {
    report("settled", { ok: false });
    throw error;
  }
};

const { destroy } = DataSource.prototype;
DataSource.prototype.destroy = function () {
  report("database-close");
  return destroy.call(this);
};
