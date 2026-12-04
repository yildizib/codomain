# Test edilen aday: 84de69a4bb0923f1f5a15dc0a37dd6ec4de92beb

T-001 / T-001-T5 · Bağımsız belge kabulü · 2026-12-04
Ortam: yerel `.worktrees/t-001`, `chore/architecture-contracts-15`; HEAD atamayla aynı, çalışma ağacı temizdi. Bu çalışma metin sözleşmelerinin senaryo yürüyüşüdür; çalışan ürün, gerçek istek, kalıcı kayıt veya CI testi değildir.

## Beklenen sonuç ve kriterler

- K1 PASS: `architecture/README.md` ve ADR 0001/0004 Web, MCP, Worker, ortak TypeORM/PostgreSQL, Caddy 80/443 ve dört kalıcı harici volume sınırını haritalıyor.
- K2 PASS: ADR 0002 hostname'in site ve hesap üyeliğini, ortak site sürümünü, bağımsız offline durumunu ve durum/geçmişin aynı işlemde yazılmasını tanımlıyor. ADR 0007, hedef kümesi değişirse yeniden onay gerektiriyor.
- K3 PASS: plan PO seçimini kaydediyor; ADR 0007 MCP başlangıç/bitiş ve bearer ile HTTPS aktarımını, müşteri/site/artifact/digest/eylem/hedef/süre bağını ve dashboard insan onayını; ADR 0008 platform hostname ACME kararını ve kapalı hata davranışını tanımlıyor.
- K4 PASS: aşağıdaki iki bağımsız masa başı yürüyüşte gerekli sonuç sözleşmeden çıkıyor. Bu sonuç uygulamanın sözleşmeye uyduğunu kanıtlamaz.

## Senaryo 1: başarılı yükleme ve yayın

Beklenen: S sitesi, H çevrimiçi adresi ve eski canlı V0 ile yeni M manifestinin bytes'ları doğrulanır, yalnızca incelenen A/H açıkça onaylandığında bir kez yayınlanır; yeniden deneme ikinci etki yaratmaz.

Adımlar ve gözlenen sözleşme: MCP S, anahtar ve yol/boyut/SHA-256 M ile başlatır; tokenlı HTTPS üzerinden dosyalar aktarılır; boyut ve özet denetlenir; karantina kalıcı olduktan sonra U ve iş birlikte commit edilir. Aynı finalize tekrarı U döndürür. Worker tüm dosyaları tarar, temiz A'yı mühürler ve izole, süreli/iptal edilebilir önizleme verir. MCP bekleyen karar ve dashboard URL'si verir; doğrulanmış etkin müşteri A, eylem ve H'yi görüp açıkça onaylar. İşlem zamanında geçerli kimlik/aidiyet ve bağ/hedef kontrol edilir, onay sürüm/yayın geçişleriyle tüketilir. ADR 0002 ve 0006 durum ile geçmişin aynı işlemde yazılmasını, başarısız uygulamada V0'ın korunmasını şart koşar. Sözleşmeye göre beklenen karşılanıyor; fiziksel veritabanı okuması veya dosya dayanıklılığı doğrulanmadı.

## Senaryo 2: onaydan sonra içerik veya hedef değişikliği

Beklenen: A/H onaylandıktan sonra B/H veya A/{H,J} için aynı onay yeni yayın üretmez; V0 korunur ve yeni onay gerekir.

Adımlar ve gözlenen sözleşme: A/H için dashboard kararını kaydet; uygulama isteğinde B artifact/digest veya güncel hedef kümesini {H,J} yap. ADR 0007 işlem içi bağ ve güncel hedef karşılaştırmasında uyuşmazlığı reddeder, taze onay ister ve başarısız uygulamada eski canlı sürümü korur. Aynı istek tekrarı ancak mevcut sonucu kurtarabilir; ikinci etki yapamaz. Süresi geçmiş, reddedilmiş veya tüketilmiş onay da yeni etki oluşturamaz. Bu bir sözleşme çıkarımıdır; hata yanıtının biçimi ve fiili kalıcı son durum ürünle test edilmedi.

## Sınırlar ve açık kararlar

- T-001/T4 ve teslim kaydı adayda hâlâ Pending/UNKNOWN. Sabit SHA bu test için atanmış olsa da mimarın sabitleme/değerlendirme ve PO kabul kayıtları ayrıca tamamlanmalı; bu, testin tamamlanmasını değil teslimin kapanmasını ilgilendirir.
- `architecture/README.md` F-009 için eski canlı sürümün 50 sınırında sayılması/silinmesi, F-011–F-013 için geçmiş saklama, disk hesabı, hostname yeniden kullanımı ve kota azaltma; F-014–F-016 için sağlayıcı ve wildcard; T-005 için yedek hedefi/saklama/RPO/RTO kararlarını açık ve sahipli kaydeder. Bunlar bu iki kabul yürüyüşünü belirlemiyor, ilgili uygulama kapılarında çözülmeli.
- Gerçek Codex/HTTPS aktarımı, dosya dayanıklılığı, tarama, dashboard onayı, eşzamanlı uygulama ve TLS uygulaması F-004/F-006 ve ilgili altyapı işlerinde gerçek aday üzerinde doğrulanmalı. Belge örnekleri uygulama kanıtı değildir.

Sonuç: K1–K4 belge düzeyinde PASS; nihai kabul ve bağımsız reviewer kararı bu raporun kapsamı dışındadır. Test tamamlandı; worktree kullanımı bırakıldı.
