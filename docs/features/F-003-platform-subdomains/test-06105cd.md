# Aday 06105cd9b5714559357851a999c333b121ada522

F-003/T5 · 2026-12-04 · feature/platform-subdomains-22, .worktrees/f-003; dal ve HEAD eşleşti, çalışma ağacı temiz. İzole yerel PostgreSQL, Web/MCP süreçleri ve gerçek MCP SDK; npm run build ve npm test 3/3 geçti. Beklenen: seçilen owned site veya yeni site için tahsis, yabancı site ve hatalı history işleminde yarım kayıt olmaması, kanal yarışlarında tek başarı.

K1 PASS: Dashboard formu yalnız sahibinin sitesini ve yeni site seçeneğini gösterdi. Seçilen site ile allocate 201; bağımsız yeni PostgreSQL bağlantısında domain.site_id seçilen owned site ile eşleşti. Yeni site seçeneğiyle 201, farklı yeni site aynı hesapla eşleşti. Yabancı site seçimi 400; tüm site/domain/history sayıları değişmedi. History INSERT tetikleyiciyle hata verdirtildi, dashboard 500 ve bağımsız DB okumasında site/domain/history sayıları öncekiyle aynı kaldı.

K2 PASS: Hesapta dört domain varken Dashboard ve gerçek MCP SDK son slot için eşzamanlı istek yaptı; yalnız biri başarılı, ayrı DB okumasında beş domain ve beş domain history var. Bir yarış denemesidir.

K3 PASS: 020f5ee'deki dashboard mevcut site seçimi FAIL'i aynı akışla tekrarlandı ve düzeltildi: formda owned site seçili, site_id gönderildiğinde yeni site açmak yerine doğru site bağlandı. Availability check ve suggestion yanıtları seçilen siteyi korudu; MCP `MiXeD` sorgusu canonical `mixed.example.test` döndürdü. Önceki bağımsız 020f5ee kanıtı dashboard/MCP önerinin domain/site/history yaratmadığını ve inactive hesabın reddini gösterdi; değişen dashboard kodu UI işlemlerinde çalıştırılarak doğrulandı.

K4 PASS: İki ayrı hesabın eşzamanlı Dashboard `SaMe` ve MCP `same` isteklerinde bir başarı, canonical tek domain ve account/site sahibi eşleşmesi bağımsız DB okumasıyla görüldü. Son kota yarışı K2'dedir. Birer denemedir.

ADR-0008 önceki aday 020f5ee yerel gerçek Caddy/iç CA kanıtı geçerli kapsamıyla taşındı: git diff src/tls-permission.ts, src/subdomains.ts, src/mcp.ts, src/database.ts, deploy/Caddyfile, deploy/compose.yml, Dockerfile ve package-lock.json için boş; Web diff sadece subdomain form/handler akışında, TLS listener ve Web startup değişmedi. Önceki test gerçek PostgreSQL ask aktif 200/unknown ve inactive 403; active TLS sertifikası ve 404, unknown ve inactive için TLS handshake ret/sertifika yokluğu, cached inactive 404 ve gerçek Web service HTTPS 200 gösterdi. Yeni committe bu TLS senaryosu tekrar çalıştırılmadı; production private ağ, public DNS/ACME ve yayın uygulaması kanıtı yoktur.

Test DB cluster ve Web/MCP süreçleri kapatıldı, geçici script silindi, portlar boş ve worktree temiz; worktree kullanımı bırakıldı.
