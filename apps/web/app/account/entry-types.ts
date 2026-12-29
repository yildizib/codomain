import type { FormEvent } from "react";

export type Mode =
  | "register"
  | "login"
  | "resend"
  | "reset-request"
  | "verify-email"
  | "reset-password";
export type Policies = { terms: string; privacy: string };

/** What every signed-out form receives from the page. */
export type EntryFormProps = {
  busy: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onMode: (mode: Mode) => void;
};

/** Google has its own action, so Enter always submits the email fields. */
export type GoogleEntryProps = { onGoogle: (form: HTMLFormElement) => void };
