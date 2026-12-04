# Aday 020f5eee4b8973290e4df84566ee59c7940213ad

F-003/T5 · 2026-12-04 · feature/platform-subdomains-22, .worktrees/f-003; HEAD eşleşti. Ayrı geçici yerel PostgreSQL, ayrı Web/MCP süreçleri ve gerçek MCP SDK; TLS için gerçek Caddy 2.10.2, test iç CA, loopback ve PostgreSQL'e bağlı gerçek ask servisi. npm run build ve npm test: 3/3 PASS. Test yerel DNS/CA uyarlamasıdır; public DNS/ACME veya dış VPS kanıtı değildir.

Beklenen: iki kanaldan seçilen/önerilen canonical hostname sahip olunan site/hesaba bağlanır; öneri rezervasyon yapmaz; son kota ve aynı isim yarışında birer başarı olur ve reddedilen istek site/domain/history bırakmaz. Aktif platform adı sertifika alabilir, olmayan/inaktif isim alamaz; yayın yoksa 404, servis HTTPS çalışır.

K1 PASS kısıtlı kapsamda: ayrılmış fixture'da domain.site_id ile site.account_id ve domain.account_id eşleşti; canonical `same.example.test` tek domain ve bir history; foreign site_id MCP isteği reddedildi ve domain oluşmadı. Ancak dashboard mevcut siteyi seçemiyor: aşağıdaki K3 FAIL uygulanmış genel akışın sınırıdır.

K2 PASS: 4 domain/site/history seed sonrası Dashboard ve MCP client aynı hesabın son slotuna Promise.all ile ayrı istekler gönderdi. Dashboard 201, MCP quota reddi; bağımsız yeni DB bağlantısıyla 5 domain, 5 site, 5 history, fazladan kısmi satır yok. Bir denemedir, stres/güç kesintisi testi değildir.

K3 FAIL: dashboard ve MCP suggestion başarılı; öneri öncesi/sonrası bağımsız DB domain/site/history sayısı değişmedi. MCP availability `MiXeD` için `mixed.example.test` döndürdü; inactive account dashboard 403, DB allocation yok; MCP foreign site reddi ve DB domain yok. Buna karşın dashboard formunda site_id seçici yok: başka hesap için fixture mevcut site id 30 yaratıldı, dashboard allocate isteğine site_id=30 gönderildi, yanıt 201, bağımsız DB hostname'in yeni site id 31'e bağlandığını gösterdi. Planın mimari kararı mevcut owned site kullanma veya yeni site yaratma seçimini her iki kanalın ortak allocator'ı üzerinden gerektiriyor; dashboard müşterisi mevcut siteye ekleyemiyor. UI mevcut siteyi seçebilmeli ve gönderilen hedef doğrulanmalı.

K4 PASS: İki hesap aynı anda Dashboard `SaMe` ve MCP `same` istedi. Dashboard 201, MCP unavailable; bağımsız DB sadece `same.example.test`, tek domain/tek site/tek history ve doğru sahiplik gösterdi; kaybedende kısmi site yok. Son slot yarışı K2'de. Her yarış birer kez yürütüldü.

ADR-0008 yerel TLS: canlı PostgreSQL ask aktif hostname 200, unknown/çoklu etiket ve inactive 403. Teste uyarlanmış Caddy config iç CA ile service hostname'i gerçek Web'e proxy etti: HTTPS 200 öncesi/sonrası. Aktif site hostname TLS tamamladı ve mevcut yayın olmadığından 404; unknown ve önceden inactive hostname TLS handshake reddi. Caddy sertifika dizininde yalnız service ve active site sertifikası bulundu, unknown/inactive sertifikası yoktu. Sonradan inactive yapılan ancak sertifikası önceden cache'lenen site yine 404, yayın sızıntısı gözlenmedi. Ask test listener yalnız testte 0.0.0.0'a taşındı ve trusted peer doğrulandı; gerçek production Compose özel ağ yalıtımı bu testte çalıştırılmadı. Public ACME, public DNS ve yayın uygulaması henüz test edilmedi.

Göreve ait Caddy container, PostgreSQL cluster, Web/MCP süreçleri, geçici config ve script temizlendi; test portları boş ve worktree temiz doğrulandı; worktree kullanımı bırakıldı. K3 FAIL mimara ve teslim sahibine bildirildi.
