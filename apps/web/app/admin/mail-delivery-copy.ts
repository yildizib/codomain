import type { SubmittedMailTemplate } from "@codomain/contracts/mail-delivery";

export const mailTemplates = {
  "verify-email": { en: "Email verification", tr: "E-posta doğrulama" },
  "reset-password": { en: "Password reset", tr: "Parola sıfırlama" },
  "customer-sign-in-code": {
    en: "Customer sign-in code",
    tr: "Müşteri giriş kodu",
  },
  "owner-privacy-code": {
    en: "Privacy action code",
    tr: "Gizlilik işlemi kodu",
  },
  "customer-sign-in-alert": {
    en: "Customer sign-in alert",
    tr: "Müşteri giriş uyarısı",
  },
  "account-suspension": { en: "Account suspension", tr: "Hesap askıya alma" },
  "site-suspension": { en: "Site suspension", tr: "Site askıya alma" },
  "support-started": {
    en: "Support session started",
    tr: "Destek oturumu başladı",
  },
  "administrative-notice": {
    en: "Administrative action",
    tr: "Yönetici işlemi",
  },
  "owner-export-ready": {
    en: "Data export ready",
    tr: "Veri dışa aktarımı hazır",
  },
  "upload-blocked": { en: "Upload blocked", tr: "Yükleme engellendi" },
  "operator-alert": { en: "Operator alert", tr: "Sistem uyarısı" },
  "smtp-test": { en: "SMTP test", tr: "SMTP sınaması" },
  "admin-sign-in-code": {
    en: "Administrator sign-in code",
    tr: "Yönetici giriş kodu",
  },
  "admin-support-code": {
    en: "Support session code",
    tr: "Destek oturumu kodu",
  },
  "admin-action-code": {
    en: "Administrative action code",
    tr: "Yönetici işlemi kodu",
  },
} satisfies Record<SubmittedMailTemplate, { en: string; tr: string }>;

export const mailDeliveryCopy = {
  en: {
    title: "Email delivery",
    refresh: "Refresh email delivery",
    policy: "Retry and retention settings",
    retries: "Retry intervals in minutes",
    retryHelp:
      "Enter up to 10 comma-separated intervals (1–1440 minutes). Leave blank to turn off automatic retries for quota email.",
    retention: "Months to retain completed delivery records",
    save: "Save email policy",
    saved: "Email policy saved.",
    invalid: "Check the retry intervals and retention period.",
    policyFailed: "Email policy could not be loaded or saved.",
    history: "Recent email delivery attempts",
    historyFailed: "Email delivery history could not be loaded.",
    empty: "No delivery attempts recorded.",
    recipient: "Recipient",
    template: "Email type",
    language: "Language",
    status: "Status",
    started: "Started",
    finished: "Finished",
    retryCount: "Retries",
    nextAttempt: "Next attempt",
    smtp: "SMTP result",
    messageId: "Message ID",
    select: "Select for resend",
    resend: "Queue selected resends",
    resendHelp:
      "Select up to 50 failed quota emails. The server rechecks whether each email is still relevant and audits each request.",
    resendFailed: "Resends could not be queued.",
    resendResult: (queued: number, rejected: number) =>
      `Queued: ${queued}. No longer eligible: ${rejected}.`,
    quotaWarning: "Quota warning",
    quotaExhausted: "Quota exhausted",
    states: {
      processing: "Processing",
      sent: "Sent",
      failed: "Failed",
      retrying: "Retrying",
    },
    errors: {
      "smtp-rejected": "Rejected",
      "smtp-temporary": "Temporary failure",
      "smtp-unknown": "Submission unconfirmed",
    },
    languages: { en: "English", tr: "Turkish" },
  },
  tr: {
    title: "E-posta teslimatı",
    refresh: "E-posta teslimatını yenile",
    policy: "Yeniden deneme ve saklama ayarları",
    retries: "Dakika cinsinden yeniden deneme aralıkları",
    retryHelp:
      "Virgülle ayırarak en fazla 10 aralık girin (1–1440 dakika). Kota e-postalarının otomatik yeniden denenmesini kapatmak için boş bırakın.",
    retention: "Tamamlanan teslimat kayıtlarının saklanacağı ay sayısı",
    save: "E-posta ayarlarını kaydet",
    saved: "E-posta ayarları kaydedildi.",
    invalid: "Yeniden deneme aralıklarını ve saklama süresini kontrol edin.",
    policyFailed: "E-posta ayarları yüklenemedi veya kaydedilemedi.",
    history: "Son e-posta teslimat denemeleri",
    historyFailed: "E-posta teslimat geçmişi yüklenemedi.",
    empty: "Kayıtlı teslimat denemesi yok.",
    recipient: "Alıcı",
    template: "E-posta türü",
    language: "Dil",
    status: "Durum",
    started: "Başlangıç",
    finished: "Bitiş",
    retryCount: "Yeniden deneme",
    nextAttempt: "Sonraki deneme",
    smtp: "SMTP sonucu",
    messageId: "İleti kimliği",
    select: "Yeniden göndermek için seç",
    resend: "Seçilen e-postaları yeniden gönder",
    resendHelp:
      "En fazla 50 başarısız kota e-postası seçin. Sunucu her e-postanın hâlâ geçerli olup olmadığını denetler ve isteği kaydeder.",
    resendFailed: "Yeniden gönderimler kuyruğa alınamadı.",
    resendResult: (queued: number, rejected: number) =>
      `Kuyruğa alınan: ${queued}. Artık uygun olmayan: ${rejected}.`,
    quotaWarning: "Kota uyarısı",
    quotaExhausted: "Kota doldu",
    states: {
      processing: "İşleniyor",
      sent: "Gönderildi",
      failed: "Başarısız",
      retrying: "Yeniden denenecek",
    },
    errors: {
      "smtp-rejected": "Reddedildi",
      "smtp-temporary": "Geçici hata",
      "smtp-unknown": "Gönderim doğrulanamadı",
    },
    languages: { en: "İngilizce", tr: "Türkçe" },
  },
};
