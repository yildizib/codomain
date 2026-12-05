# Aday d667b48c441df9ef841ee58d23330a9151caf91b

F-004/T5 · 2026-12-05 · feature/durable-uploads-24. Bağımsız runtime testinin kaynak commit'i 61601909a9555cd23077902659a3e4118e728362; git diff ile nihai d667b48 src, package/lock, Dockerfile ve deploy girdileri eşit; tek değişen test/registration.test.js. Bu yüzden aynı üretim davranışı kanıtı nihai adaya taşındı. Nihai test dosyası git nesnesinden ayrı geçici kopyaya alındı ve npm test 5/5 geçti. Bağımsız test gerçek MCP SDK, iki ayrı MCP süreci, geçici PostgreSQL ve özel karantina ile yerel HTTP kullanır; harici VPS veya public CA testi değildir.

Beklenen: başlangıçta upload/operation/job yok; yetkili siteye dosyalar durable karantinaya aktarılır. Eksik/başarısız işlem job üretmez; aynı anahtar ve canonical manifest aynı işi döndürür, farklı manifest conflict; işlem ve pending job atomik ve restart sonrası tekil kalır, byte hash korunur.

K1 PASS yerel kapsamda: ayrı DB iki hesap/site, üç aktif credential ile başladı; yabancı site start ve yabancı transfer reddedildi. Yanlış byte PUT 400, DB slot ready=false ve job=0; doğru 3-byte ve boş dosya iki farklı instance ile 204, restart sonrası karantina okunup SHA-256/boş dosya manifestle eşleştirildi.

K2 PASS: eksik finalize MCP incomplete ve bağımsız DB job=0. İki slot tamamlandıktan sonra upload_jobs INSERT için test tetikleyicisi hata üretti; finalize MCP error, yeni DB bağlantısı operation=0, job=0, session Open okudu. Tetikleyici kaldırılınca finalize operation döndürdü, ardından DB Accepted, 1 operation ve 1 job okundu.

K3 PASS: aynı sahip için ikinci credential/instance ile aynı dosyalar ters manifest sırasıyla aynı upload ID döndürdü; aynı anahtar değiştirilmiş manifest ile conflict. Yabancı sahip erişemedi. Bu testte aynı key ve farklı site sahibi yetki sınırı ve aynı canonical manifest tekrarı denendi.

K4 PASS: finalize sonrası iki MCP süreci durduruldu, ikinci instance yeniden başlatıldı; aynı finalize orijinal operation ID'yi döndürdü. Bağımsız DB bağlantısı 1 operation/1 job/Accepted; filesystem okuması index bytes SHA-256 ve boş dosya boyutu manifestle aynı. PostgreSQL ve filesystem yeniden başlatılmadı; bunlar ayrı process restart kanıtıdır.

Codex HTTPS entegrasyon kanıtı: Developer d667b48 için /private/tmp/codomain-f004-evidence/d667b48-codex-https-retry.txt dosyasında 1/1 PASS bildirdi. Nihai test kaynak kodunda CODOMAIN_TEST_CODEX=1 dalı Codex Linux app-server aracılığıyla Caddy HTTPS upload_start/finalize, test CA ile ayrı HTTPS PUT ve operation ID kontrolü yapıyor. Bu koşuyu testçi doğrudan çalıştırmadı; developer kanıtı olarak değerlendirildi. Yerel test CA, public ACME değildir; stdout yalnız test adını ve sonucu gösterir, uygulama seviyesinde ayrıntılar test assertion'larından anlaşılır.

Test süreçleri ve geçici DB/karantina cleanup tamamlandı; bağımsız kaynak kopyası silindi. İlk archive hazırlığında checkout'ta yanlışlıkla npm build çalıştırıldı, yalnız ignored build çıktıları etkilenmiş olabilir; developer bilgilendirildi. Checkout'un tracked kaynakları değiştirilmedi ve kullanımı bırakıldı.
