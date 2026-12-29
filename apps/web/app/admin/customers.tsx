"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  adminCustomersSchema,
  type AdminCustomersQuery,
} from "@codomain/contracts/admin";
import { createPanelApi } from "../../src/api-client";
import { useLanguageValue } from "../../src/customer-language";
import { Button } from "../../src/components/ui/button";
import { EmptyState } from "../../src/components/ui/empty-state";
import { Field } from "../../src/components/ui/field";
import { Input } from "../../src/components/ui/input";
import { List, ListRow } from "../../src/components/ui/list";
import { Notice } from "../../src/components/ui/notice";
import { PageHeader } from "../../src/components/ui/page-header";
import { Select } from "../../src/components/ui/select";
import { StatusMark } from "../../src/components/ui/status-mark";
import { fill, useAdminText } from "./use-admin-text";

const api = createPanelApi();
const pageSize = 25;
type Customers = ReturnType<typeof adminCustomersSchema.parse>;
type State = NonNullable<AdminCustomersQuery["state"]>;
const states: State[] = [
  "active",
  "suspended",
  "pending-deletion",
  "unverified",
];

/** The customer list: search, state filter and cursor paging. */
export function CustomerList() {
  const language = useLanguageValue();
  const text = useAdminText("customers");
  const [filter, setFilter] = useState<{ search: string; state: State | "" }>({
    search: "",
    state: "",
  });
  const [customers, setCustomers] = useState<Customers["customers"]>();
  const [cursor, setCursor] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);

  const latest = useRef(0);

  // Only the newest request may change the list.
  const load = useCallback(
    async (next: string | undefined, replace: boolean) => {
      const turn = ++latest.current;
      setBusy(true);
      setFailed(false);
      if (replace) setCursor(null);
      try {
        const query: {
          limit: number;
          search?: string;
          state?: State;
          cursor?: string;
        } = {
          limit: pageSize,
          ...(filter.search && { search: filter.search }),
          ...(filter.state && { state: filter.state }),
          ...(next && { cursor: next }),
        };
        const { data } = await api.GET("/api/v1/admin/customers", {
          params: { query },
        });
        if (turn !== latest.current) return;
        const parsed = adminCustomersSchema.safeParse(data);
        if (!parsed.success) {
          setFailed(true);
          return;
        }
        setCustomers((current) =>
          replace || !current
            ? parsed.data.customers
            : [...current, ...parsed.data.customers],
        );
        setCursor(parsed.data.nextCursor);
      } catch {
        if (turn === latest.current) setFailed(true);
      } finally {
        if (turn === latest.current) setBusy(false);
      }
    },
    [filter],
  );
  useEffect(() => {
    void load(undefined, true);
  }, [load]);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const state = String(fields.get("state") ?? "");
    setFilter({
      search: String(fields.get("search") ?? "").trim(),
      state: states.find((value) => value === state) ?? "",
    });
  }
  const date = new Intl.DateTimeFormat(language, { dateStyle: "medium" });

  return (
    <>
      <PageHeader title={text.title} description={text.description} />
      <form
        className="grid gap-3 desk:grid-cols-[1fr_220px_auto] desk:items-end"
        onSubmit={search}
      >
        <Field label={text.search}>
          <Input name="search" type="search" autoComplete="off" />
        </Field>
        <Field label={text.state}>
          <Select name="state" defaultValue="">
            <option value="">{text.all}</option>
            {states.map((state) => (
              <option key={state} value={state}>
                {text.states[state]}
              </option>
            ))}
          </Select>
        </Field>
        <Button type="submit" variant="primary">
          {text.submit}
        </Button>
      </form>
      {failed && (
        <Notice
          tone="danger"
          action={
            <Button onClick={() => void load(undefined, true)}>
              {text.retry}
            </Button>
          }
        >
          {text.failed}
        </Notice>
      )}
      {customers && customers.length > 0 && (
        <List aria-label={text.list}>
          {customers.map((customer) => (
            <ListRow key={customer.id} asChild>
              <Link href={`/admin/customers/${customer.id}`}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">
                    {customer.email}
                  </span>
                  <span className="block text-small text-muted">
                    {fill(text.since, {
                      date: date.format(new Date(customer.createdAt)),
                    })}
                  </span>
                </span>
                <span className="w-16 shrink-0 text-right text-small text-muted desk:w-24">
                  {fill(customer.siteCount === 1 ? text.site : text.sites, {
                    count: customer.siteCount,
                  })}
                </span>
                <StatusMark
                  className="w-32 shrink-0 desk:w-44"
                  kind={
                    customer.state === "active"
                      ? "active"
                      : customer.state === "unverified"
                        ? "inactive"
                        : customer.state === "suspended"
                          ? "preview"
                          : "draft"
                  }
                >
                  {text.states[customer.state]}
                </StatusMark>
              </Link>
            </ListRow>
          ))}
        </List>
      )}
      {customers?.length === 0 && !busy && (
        <EmptyState
          title={
            filter.search || filter.state ? text.emptyFiltered : text.empty
          }
        />
      )}
      {busy && <p role="status">{text.loading}</p>}
      {cursor && !busy && (
        <Button onClick={() => void load(cursor, false)}>{text.more}</Button>
      )}
    </>
  );
}
