# F-003/T6 inceleme — değişiklik gerekli

Aday `020f5eee4b8973290e4df84566ee59c7940213ad`, `feature/platform-subdomains-22`, temel `fd73d28`. Dal ve HEAD doğrulandı; F-003 K1–K4 ve ADR 0001, 0002, 0006, 0008 incelendi.

## Engelleyici bulgular ve açık kanıt

1. `src/main.ts:61` ve `:445`: Dashboard formu mevcut site seçimi sunmuyor ve allocator'a site ID iletmiyor; her tahsiste yeni site oluşuyor. MCP mevcut siteye bağlayabilirken dashboard müşterisi var olan sitesine başka hostname bağlayamıyor. PO planın iki kanalda da mevcut sahip olunan site veya yeni site seçeneği anlamına geldiğini doğruladı. En küçük düzeltme: dashboard'da sahip olunan site seçeneği ve işlemde güvenli site ID aktarımı, yabancı site reddi ve yeni site seçimi testleri.
2. Planın zorunlu gerçek Caddy + local CA allow/deny handshake kanıtı bu incelemede yok. Doğrudan permission endpoint ve genel MCP proxy testleri production-equivalent Caddy TLS bağlantısını ispatlamaz. Exact aday üzerinde Tester kanıtını bekleyin.

## Mimari değerlendirme

Mimar `020f5ee` için schema ve allocator'ı uyumlu buldu: hesap ve kimlik kilitleri, PostgreSQL hostname uniqueness, kota, composite site/account FK ve site/domain/history tek transaction. ADR-0008 private peer, exact hostname lookup, fail-closed ve yayınlanmamış 404 kaynakta uyumlu. Mimar gerçek local CA kanıtını açık bıraktı. Dashboard eksikliği PO'nun yukarıdaki açıklamasıyla kabul kapsamına giriyor.

## Kontroller

- `npm run lint`, `npm run format:check`, `npm run build`, `git diff --check fd73d28 020f5ee`: PASS. TypeScript kullanılmayan yerel ve parametre denetimleri açık.
- Developer'ın `/private/tmp/codomain-f003-evidence/020f5ee-test-output.txt` aday çıktısında `registration, consent evidence, verification and both statuses`, `transactional shared subdomain allocation, authorization and history`, `TLS permission only allows active platform records for a single label`: PASS 3/3. Testler quota ve isim yarışları, rollback, sahiplik ve TLS reddini sınar; gerçek iki kanallı aynı isim yarışı ve local CA ayrıca Tester kanıtına bağlıdır.
- `/private/tmp/codomain-f003-evidence/020f5ee-coverage-final.json` ile aday diff'inin boş/yorum/yalnız noktalama dışındaki yürütülebilir üretim satırları bağımsız eşlendi: database 16/16, main 45/59, mcp 44/44, subdomains 139/140, TLS 49/49; toplam 293/308 (%95,13), yuvarlamasız %80 üzerinde.
- 6 değişen Markdown belgesinde 100 göreli bağlantı ve anchor PASS.

Kaynak değiştirilmedi; worktree kullanımı bırakıldı. Nihai kabul PO'ya aittir.
