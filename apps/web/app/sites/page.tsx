"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { createPanelApi } from "../../src/api-client";
import { useCustomerLanguage } from "../../src/customer-language";

const api = createPanelApi();
const copy = {
  en: {
    title: "Create a site",
    account: "Account",
    manage: "Manage sites",
    name: "Site name",
    label: "Platform subdomain",
    description: "Description (optional)",
    submit: "Create site",
    created: "Site created offline",
    signIn: "Sign in with a verified email to create a site.",
    failed: "The site could not be created. Try again.",
    capacity: "Your site limit has been reached",
    "invalid-name": "Enter a site name of up to 100 characters.",
    "invalid-address": "Use 3–32 letters, digits or single internal hyphens.",
    "invalid-description": "Use up to 500 characters for the description.",
    "name-unavailable": "You already have a site with this name.",
    "address-unavailable":
      "That address is unavailable. Choose an alternative.",
  },
  tr: {
    title: "Site oluştur",
    account: "Hesap",
    manage: "Siteleri yönet",
    name: "Site adı",
    label: "Platform alt alan adı",
    description: "Açıklama (isteğe bağlı)",
    submit: "Site oluştur",
    created: "Site çevrimdışı olarak oluşturuldu",
    signIn: "Site oluşturmak için doğrulanmış e-postanızla giriş yapın.",
    failed: "Site oluşturulamadı. Yeniden deneyin.",
    capacity: "Site sınırınıza ulaştınız",
    "invalid-name": "En fazla 100 karakterden oluşan bir site adı girin.",
    "invalid-address":
      "3–32 harf, rakam veya aralarda tek kısa çizgi kullanın.",
    "invalid-description":
      "En fazla 500 karakterden oluşan bir açıklama girin.",
    "name-unavailable": "Bu adla bir siteniz zaten var.",
    "address-unavailable": "Bu adres kullanılamıyor. Bir alternatif seçin.",
  },
};

type ErrorStatus = Exclude<
  keyof typeof copy.en,
  | "title"
  | "account"
  | "manage"
  | "name"
  | "label"
  | "description"
  | "submit"
  | "created"
>;

export default function CreateSitePage() {
  const [language, setLanguage] = useCustomerLanguage();
  const [label, setLabel] = useState("");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [hostname, setHostname] = useState("");
  const [limit, setLimit] = useState("");
  const [error, setError] = useState<ErrorStatus>();
  const [busy, setBusy] = useState(false);
  const pending = useRef<{ input: string; key: string } | undefined>(undefined);
  const text = copy[language];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(undefined);
    setHostname("");
    setLimit("");
    setSuggestions([]);
    try {
      const { data: session } = await api.GET("/api/v1/account/session");
      if (!session?.verified) {
        setError("signIn");
        return;
      }
      const description = String(form.get("description") ?? "");
      const body = {
        name: String(form.get("name") ?? ""),
        label: String(form.get("label") ?? ""),
        ...(description ? { description } : {}),
      };
      const input = JSON.stringify(body);
      if (pending.current?.input !== input)
        pending.current = { input, key: crypto.randomUUID() };
      const { data, response } = await api.POST("/api/v1/sites", {
        params: { header: { "Idempotency-Key": pending.current.key } },
        headers: { "X-CSRF-Token": session.csrfToken },
        body,
      });
      if (data || response.status < 500) pending.current = undefined;
      if (!data) setError("failed");
      else if (data.status === "created") setHostname(data.hostname);
      else {
        setError(data.status);
        if (data.status === "address-unavailable")
          setSuggestions(data.suggestions);
        if (data.status === "capacity") setLimit(`${data.inUse}/${data.limit}`);
      }
    } catch {
      setError("failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="legacy" lang={language}>
      <Link href="/account">{text.account}</Link>
      <nav aria-label={text.manage}>
        <Link href="/sites/manage">{text.manage}</Link>
      </nav>
      <h1>{text.title}</h1>
      <select
        aria-label="Language / Dil"
        value={language}
        onChange={(event) =>
          setLanguage(event.target.value === "tr" ? "tr" : "en")
        }
      >
        <option value="en">English</option>
        <option value="tr">Türkçe</option>
      </select>
      {error && (
        <p role="alert">
          {text[error]}
          {limit && ` (${limit})`}
        </p>
      )}
      {hostname && (
        <p role="status">
          {text.created}: {hostname}
        </p>
      )}
      <form onSubmit={submit}>
        <fieldset disabled={busy}>
          <label>
            {text.name}
            <input name="name" required />
          </label>
          <label>
            {text.label}
            <input
              name="label"
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              required
            />
          </label>
          <label>
            {text.description}
            <textarea name="description" />
          </label>
          <button>{text.submit}</button>
          {suggestions.length > 0 && (
            <ul>
              {suggestions.map((candidate) => (
                <li key={candidate}>
                  <button
                    type="button"
                    onClick={() => {
                      setLabel(candidate);
                      setSuggestions([]);
                    }}
                  >
                    {candidate}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </fieldset>
      </form>
    </div>
  );
}
