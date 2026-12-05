const { test } = require("node:test");
const assert = require("node:assert/strict");
const { mailTransports } = require("../build/mail");

test("recovery delivery limits leave verification SMTP configuration unchanged", () => {
  const options = {
    host: "localhost",
    port: 2525,
    secure: false,
    auth: { user: "fixture", pass: "fixture" },
  };
  const transports = mailTransports(options);
  for (const key of ["host", "port", "secure"]) {
    assert.deepEqual(transports.verification.options[key], options[key]);
    assert.deepEqual(transports.recovery.options[key], options[key]);
  }
  assert.ok(transports.verification.options.auth === options.auth);
  assert.ok(transports.recovery.options.auth === options.auth);
  for (const key of ["connectionTimeout", "greetingTimeout", "socketTimeout"]) {
    assert.equal(transports.verification.options[key], undefined);
    assert.equal(transports.recovery.options[key], 5000);
  }
});
