# F-005/T6 inceleme — 5496aa7

Aday `5496aa7f63c1be1688a5f0ff2c76a71caedc80b4`, `feature/scanning-preview-26`, temel `5e18a27`. Dal ve HEAD doğrulandı; aday dışı görev kayıtları ve coverage korundu. F-005 K1–K4 ve ADR 0003/0004 incelendi.

## Bulgular ve mimari

Önceki iki kod bulgusu giderilmiş; yeni engelleyici bağımsız kod bulgusu saptanmadı. `worker-src 'none'` CSP'ye eklendi. Scan attempt anahtarı dosya yazımından önce DB'de kaydediliyor; uzlaştırıcı aynı job kilidi altında güncel lease ve referansı yeniden kontrol edip yalnız stale ve referanssız UUID dizinini kaldırıyor. Belirsiz commit, geç yazan worker ve crash senaryoları testlerde ele alınmış.

Mimar exact aday için uyumlu görüş verdi: attempt kaydı, fenced completion ve bounded reconciliation referanslı sonucu ve belirsiz commit'i koruyor; service worker CSP engeli eklendi. Bağımsız Tester exact adayda K1–K4 PASS bildirdi: gerçek PostgreSQL, ClamAV ve uyarlanmış Caddy ile dashboard issue/revoke, varlık bazında expiry/revoke, stale cleanup ve kontrollü kayıp commit cevabı sonrası winner korunumu doğrulandı. Headless Chrome worker-src engelini gösterdi; Chrome yerel sertifika hatalarını yok saydı, güvenilen CA doğrulaması ayrı Node istemcisinde yapıldı. Bu kanıt gerçek ağ kopması, public DNS/ACME veya dış VPS testi değildir. Kanıt: `/private/tmp/codomain-f005-test-5496aa7.md`.

## Kontroller

- Exact aday `npm run lint`, `npm run format:check`, `npm run build`, `git diff --check 5e18a27 5496aa7`: PASS; TypeScript kullanılmayan yerel/parametre denetimleri açık.
- Developer `/private/tmp/codomain-f005-evidence/5496aa7-test.txt`: normal `npm test` 11/11 named test PASS. Yeni `crashed scan attempt is reclaimed and only its namespace removed` ve diğer lease/preview/scan testleri olağan komutta çalıştı.
- `/private/tmp/codomain-f005-evidence/5496aa7-coverage.json` ile aday diff eşlemesi: **701/743 (%94,35)** yürütülebilir değişen üretim satırı. Boş, yorum ve yalnız noktalama satırları hariç; yuvarlamasız %80 üzerinde.
- `c0a9421...5496aa7` belgeleri değiştirmiyor; önceki adayda aynı 6 değişen Markdown dosyasında 102 göreli bağlantı ve anchor PASS.

Kaynak değiştirilmedi; worktree kullanımı bırakıldı. Nihai kabul PO'ya aittir.
