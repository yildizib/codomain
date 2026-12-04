# F-003/T6 inceleme — 06105cd

Aday `06105cd9b5714559357851a999c333b121ada522`, `feature/platform-subdomains-22`, temel `fd73d28`. Dal ve HEAD doğrulandı; K1–K4, ADR 0001/0002/0006/0008 ve `020f5ee` bulguları incelendi.

## Bulgular

Önceki dashboard bulgusu giderildi: sahip olunan mevcut site seçilebilir veya yeni site oluşturulabilir. Sunucu yalnız hesabın sitelerini listeler, allocator işlem içinde sahipliği yeniden doğrular. Test mevcut site için yeni site oluşmadığını, yeni site bağlantısını, yabancı/geçersiz site ile süresi dolmuş oturum reddini ve kota yarışını doğruluyor. Engelleyici yeni kod bulgusu saptanmadı.

Tester 06105cd üzerinde K1–K4 PASS bildirdi; iki kanaldan aynı hostname ve son kota yarışlarını, dashboard site seçimini ve rollback sonucunu bağımsız doğruladı. Gerçek Caddy/local CA allow/deny handshake 020f5ee üzerinde çalıştırıldı. TLS, allocator, MCP, DB ve deployment kaynakları sonraki adayda aynı; değişen Web handler ayrıca sınandı. Bu önceki TLS kanıtı kaynak eşdeğerliğiyle ilişkilidir, 06105cd üzerinde yeniden çalıştırılmış değildir. Public DNS/ACME ve üretim ağı kapsam dışındadır. Kanıt: /private/tmp/codomain-f003-test-06105cd.md.

## Mimari ve kontroller

Mimar aynı aday için uyumlu görüş verdi: sahiplik kapsamlı site sorgusu, boş/yeni site ile geçerli ID ayrımı, seçim korunumu ve işlem içinde tekrar sahiplik kontrolü uygun. Schema, allocator ve TLS kodu önceki adaydan değişmedi; ADR-0008 kaynak uyumlu.

- Exact HEAD `npm run lint`, `npm run format:check`, `npm run build`, `git diff --check fd73d28 06105cd`: PASS; kullanılmayan yerel/parametre denetimleri açık.
- Exact HEAD `npm test`: `registration, consent evidence, verification and both statuses`; `transactional shared subdomain allocation, authorization and history`; `TLS permission only allows active platform records for a single label`: PASS 3/3. Olağan komut yeni site seçimi regresyonunu çalıştırdı.
- `/private/tmp/codomain-f003-evidence/38635b9-coverage-final.json` ve aday diff eşlemesi: 330/332 (%99,40) yürütülebilir değişen satır; boş, yorum ve yalnız noktalama satırları hariç. `38635b9...06105cd` yalnız doküman değişikliği olduğundan kaynak ölçümü adayla eşdeğer. Developer farklı sayımla 411/414 bildirdi; iki sonuç da %80 üzerinde.
- 8 değişen Markdown belgesinde 101 göreli bağlantı ve anchor PASS.

Kaynak değiştirilmedi; worktree kullanımı bırakıldı. Son kabul PO'ya aittir.
