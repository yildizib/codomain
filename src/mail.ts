import nodemailer from "nodemailer";
import SMTPTransport from "nodemailer/lib/smtp-transport";

export function mailTransports(options: SMTPTransport.Options) {
  return {
    verification: nodemailer.createTransport(options),
    recovery: nodemailer.createTransport({
      ...options,
      connectionTimeout: 5000,
      greetingTimeout: 5000,
      socketTimeout: 5000,
    }),
  };
}
