// Loaded by the normal Worker entry point in the drain fixture. Observe the
// process and real DB calls while PostgreSQL and the scanner control progress.
const { DataSource } = require("typeorm");
const jobs = require("../../build/jobs");

process.on("SIGTERM", () => {
  setImmediate(() => process.send({ event: "signal" }));
});

for (const event of ["reconcileScanAttempts", "claimJob"]) {
  const run = jobs[event];
  jobs[event] = (...args) => {
    process.send({ event });
    return run(...args);
  };
}

let renewalPending = false;
const { renewJob, completeJob } = jobs;
jobs.renewJob = async (...args) => {
  renewalPending = true;
  try {
    return await renewJob(...args);
  } finally {
    renewalPending = false;
  }
};
jobs.completeJob = async (...args) => {
  const completed = await completeJob(...args);
  setImmediate(() => process.send({ event: "completion", completed }));
  return completed;
};

const { destroy } = DataSource.prototype;
DataSource.prototype.destroy = function () {
  process.send({ event: "database-close", renewalPending });
  return destroy.call(this);
};
