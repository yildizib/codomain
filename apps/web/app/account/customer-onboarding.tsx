"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { OnboardingProgress } from "@codomain/contracts/account";
import { createPanelApi } from "../../src/api-client";

const api = createPanelApi();
const route = "/api/v1/account/onboarding";
const steps = [
  "intro",
  "site",
  "credential",
  "connection",
  "prompt",
  "publish",
] as const;
const copy = {
  en: {
    title: "Get your first site online",
    loading: "Loading your guide…",
    failed: "Could not load your progress.",
    saveFailed: "Could not save your progress. Try again.",
    retry: "Retry",
    next: "Next",
    back: "Back",
    skip: "Skip guide",
    resume: "Resume guide",
    restart: "Restart guide",
    finish: "Finish guide",
    complete: "You’ve completed the guide.",
    skipped: "The guide is paused.",
    step: (current: number, total: number) => `Step ${current} of ${total}`,
    intro: [
      "How Codomain works",
      "Your assistant edits a draft. You can check a private preview before publishing a version.",
    ],
    site: [
      "Create your first site",
      "Choose a name and address. You can see the address under Manage sites.",
    ],
    credential: [
      "Create an assistant credential",
      "Select your assistant, create a credential and copy the setup prompt shown when it is issued.",
    ],
    connection: [
      "Verify the connection",
      "Paste the setup prompt into your assistant. Ask it to list your sites and check that your new site appears. You can review assistant activity in Codomain.",
    ],
    prompt: [
      "Try a starter prompt",
      "Create a simple home page in my site's draft, then give me a private preview link. Wait for me to approve publication.",
    ],
    publish: [
      "Preview and publish",
      "Open the preview and ask your assistant to make any changes. When you’re ready, ask it to publish. Check the public address in your browser.",
    ],
    create: "Create a site",
    assistants: "Open assistant settings",
    manage: "Manage sites",
  },
  tr: {
    title: "İlk siteni yayına al",
    loading: "Rehberin yükleniyor…",
    failed: "İlerlemen yüklenemedi.",
    saveFailed: "İlerlemen kaydedilemedi. Tekrar dene.",
    retry: "Tekrar dene",
    next: "İleri",
    back: "Geri",
    skip: "Rehberi atla",
    resume: "Rehbere devam et",
    restart: "Rehberi yeniden başlat",
    finish: "Rehberi bitir",
    complete: "Rehberi tamamladın.",
    skipped: "Rehber duraklatıldı.",
    step: (current: number, total: number) => `${current}. adım / ${total}`,
    intro: [
      "Codomain nasıl çalışır?",
      "Asistanın bir taslağı düzenler. Bir sürümü yayınlamadan önce özel önizlemeyi inceleyebilirsin.",
    ],
    site: [
      "İlk siteni oluştur",
      "Bir ad ve adres seç. Adresi Siteleri yönet bölümünde görebilirsin.",
    ],
    credential: [
      "Asistan erişim anahtarı oluştur",
      "Asistanını seç, bir erişim anahtarı oluştur ve gösterilen kurulum metnini kopyala.",
    ],
    connection: [
      "Bağlantıyı doğrula",
      "Kurulum metnini asistanına yapıştır. Sitelerini listelemesini iste ve yeni sitenin listede olduğunu kontrol et. Asistan etkinliğini Codomain'de görebilirsin.",
    ],
    prompt: [
      "Bir örnek istem dene",
      "Sitemin taslağına basit bir ana sayfa ekle ve özel bir önizleme bağlantısı ver. Yayınlamadan önce onayımı bekle.",
    ],
    publish: [
      "Önizle ve yayınla",
      "Önizlemeyi aç ve gerekiyorsa asistanından değişiklik iste. Hazır olduğunda yayınlamasını iste. Herkese açık adresi tarayıcında kontrol et.",
    ],
    create: "Site oluştur",
    assistants: "Asistan ayarlarını aç",
    manage: "Siteleri yönet",
  },
} as const;

export function CustomerOnboarding({
  language,
  csrfToken,
}: {
  language: keyof typeof copy;
  csrfToken: string;
}) {
  const text = copy[language];
  const [progress, setProgress] = useState<OnboardingProgress | null>();
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);

  useEffect(() => {
    const request = new AbortController();
    function receive(value: OnboardingProgress | null) {
      if (!request.signal.aborted) setProgress(value);
    }
    void api.GET(route, { signal: request.signal }).then(
      ({ data }) => receive(data ?? null),
      () => receive(null),
    );
    return () => request.abort();
  }, [reload]);

  async function save(update: OnboardingProgress) {
    setBusy(true);
    setSaveFailed(false);
    try {
      const { data } = await api.POST(route, {
        body: update,
        headers: { "X-CSRF-Token": csrfToken },
      });
      if (data) setProgress(data);
      else setSaveFailed(true);
    } catch {
      setSaveFailed(true);
    } finally {
      setBusy(false);
    }
  }

  const index = progress ? steps.indexOf(progress.step) : 0;
  const previous = steps[index - 1];
  const next = steps[index + 1];
  return (
    <section
      className="customer-onboarding"
      aria-labelledby="customer-onboarding"
    >
      <h2 id="customer-onboarding">{text.title}</h2>
      {progress === undefined && <p role="status">{text.loading}</p>}
      {progress === null && (
        <>
          <p role="status">{text.failed}</p>
          <button
            type="button"
            onClick={() => {
              setProgress(undefined);
              setReload(reload + 1);
            }}
          >
            {text.retry}
          </button>
        </>
      )}
      {saveFailed && <p role="alert">{text.saveFailed}</p>}
      {progress?.status === "active" && (
        <>
          <div aria-live="polite">
            <p>{text.step(index + 1, steps.length)}</p>
            <h3>{text[progress.step][0]}</h3>
            <p>{text[progress.step][1]}</p>
            {progress.step === "site" && (
              <Link href="/sites">{text.create}</Link>
            )}
            {(progress.step === "credential" ||
              progress.step === "connection") && (
              <Link href="/account/assistants">{text.assistants}</Link>
            )}
            {progress.step === "publish" && (
              <Link href="/sites/manage">{text.manage}</Link>
            )}
          </div>
          {previous && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void save({ step: previous, status: "active" })}
            >
              {text.back}
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void save(
                next
                  ? { step: next, status: "active" }
                  : { ...progress, status: "complete" },
              )
            }
          >
            {next ? text.next : text.finish}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void save({ ...progress, status: "skipped" })}
          >
            {text.skip}
          </button>
        </>
      )}
      {progress?.status === "skipped" && (
        <>
          <p>{text.skipped}</p>
          <button
            type="button"
            disabled={busy}
            onClick={() => void save({ ...progress, status: "active" })}
          >
            {text.resume}
          </button>
        </>
      )}
      {progress?.status === "complete" && <p>{text.complete}</p>}
      {progress &&
        (progress.step !== "intro" || progress.status !== "active") && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void save({ step: "intro", status: "active" })}
          >
            {text.restart}
          </button>
        )}
    </section>
  );
}
