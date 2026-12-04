# Test adayı 41dc7d6ab8b438cac45449606868313d6e2454c0

F-002/T5 · 2026-12-04 · feature/mcp-credentials-20, .worktrees/f-002; dal/HEAD atamayla eşleşti. İzole geçici PostgreSQL, yerel Web/MCP, gerçek Caddy 2.10.2 reverse proxy ve MCP SDK Streamable HTTP client. Loopback HTTP; üretim TLS/dış ağ test edilmedi. npm run build ve npm test geçti (1 test).

Beklenen: açıkça etkinleştirilen hesap token'ı yalnız sahibinin site verisine erişir; pending, revoked, inactive ve yabancı hedef reddedilir. Raw token yalnız issuance yanıtında görünür. Tek başarılı MCP client initialize bir connection/success kaydeder; normal sonraki mesajlar ve başarısız initialize yeni success yaratmaz.

K1 PASS: ayrı DB'de başlangıç credential sayısı 0; issue 201 Pending/raw verdi, bağımsız bağlantı digest ve hesap sahibini okudu. Dashboard ham değeri sonraki listede göstermedi. Activate 302/Active, revoke 302/Revoked; tekrar activation ve revoke 403, DB history NULL→Pending→Active→Revoked tam birer kez, customer/dashboard.

K2 PASS: pending Caddy POST 401, diğer hesabın aktivasyonu 403 ve Pending değişmedi. Gerçek SDK ile own site_read başarılı, yabancı site_read isError ve bağımsız DB okumasında yabancı site korundu. Mevcut SDK client üzerinde hesap inaktif yapıldığında çağrı reddedildi; hesap aktive edilip credential revoke edildiğinde tekrar çağrı reddedildi.

K3 PASS: dashboard sayfası Streamable HTTP, /mcp, Bearer yönergesi ve issue/activate/revoke kontrolleri içeriyordu. Bu testte dashboard doğrudan yerel Web'e, SDK Caddy'ye bağlandı.

K4 PASS: 102ff74'teki bağımsız FAIL bu adayda yeniden yürütüldü. Tek SDK connect() sonrası farklı PostgreSQL bağlantısından connection/success sayısı 1; listTools ve own site_read sonrası hâlâ 1. Geçerli bearer ile `{}` HTTP 400 ve sayı 1; eksik parametreli initialize HTTP 200 SSE içinde JSON-RPC error ve sayı yine 1. Connection ve site_read success/denied activity mevcut; sorgulanan credential/history/activity içinde raw token yok. Eski aday aynı adımlarda sırasıyla 3, 4, 5 ve hatalı istekte 6 üretmişti. Test tekrarları yeni fixture üzerinde yapıldı.

Önceki 102ff74 raporunda ek SMTP ve F-001 kapsamı bulunabilir; bu rapor yalnız F-002 sonuçlarını yeni adayda tekrarlamıştır. DB hesabı/site fixture doğrudan oluşturuldu; işlem readback yeni bağlantılarla yapıldı. Test container, PostgreSQL ve Web/MCP süreçleri kapatıldı, portlar boş ve worktree temiz doğrulandı; geçici test scriptleri silindi. Worktree kullanımı bırakıldı.
