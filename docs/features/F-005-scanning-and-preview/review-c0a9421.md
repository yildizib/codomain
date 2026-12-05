# F-005/T6 inceleme — değişiklik gerekli

Aday `c0a9421ff8d168a2a680e100c047939a079f4766`, `feature/scanning-preview-26`, temel `5e18a27`. Dal ve HEAD doğrulandı; F-005 K1–K4 ve ADR 0003/0004 incelendi. Untracked coverage korunmuştur.

## Kabulü engelleyen bulgular

1. `src/worker.ts:62`: `scanAndSeal` kalıcı UUID dizini oluşturduktan sonra `completeJob` lease kaybı nedeniyle false dönebilir; dönüş değeri dikkate alınmadığından dizin erişilemez biçimde kalır. Tekrarlar kalıcı depolamayı doldurabilir. Hatalı veya belirsiz commit sonucunda referans verilmiş içeriği körlemesine silmek de veri kaybına yol açar. Mimar, kesin stale/rollback ile belirsiz commit'i ayıran, işlem anahtarını koruyan ve DB kilidi/referans kontrolüyle güvenli uzlaştırma; process crash ve belirsiz commit dahil test önerdi.
2. `src/preview.ts:140`: CSP `script-src 'self'` altında JavaScript'e izin verirken `worker-src` sınırlamıyor. Güvenilmeyen içerik service worker kurup önizleme kaynaklarını cache'den sunabilir; böylece sonraki expiry/revoke sonrasında sunucu başına varlık yetkilendirmesi atlanır. `worker-src 'none'` ile engelleyin ve tarayıcı seviyesinde kurulumun reddi ile expiry/revoke kontrolünü doğrulayın.

Mimar aynı aday için iki sapmayı doğruladı; aksi halde ayrı preview domain, read-only mount, per-asset yetki ve Caddy tasarımını kaynakta uyumlu buldu. Gerçek Caddy/ClamAV bağımsız Tester kanıtı beklenir.

## Kontroller

- `npm run lint`, `npm run format:check`, `npm run build`, `git diff --check 5e18a27 c0a9421`: PASS; TypeScript kullanılmayan yerel/parametre kontrolleri açık.
- Developer `/private/tmp/codomain-f005-evidence/c0a9421-test.txt`: 10/10 named test PASS; lease fencing, preview expiry/revocation, clean/incomplete scan ve gerçek ClamAV testleri dahil. Dashboard issue/revoke HTTP controller satırları kapsamda yürütülmemiş; bağımsız kullanıcı akışı doğrulaması gerekli.
- `/private/tmp/codomain-f005-evidence/c0a9421-coverage.json` ve aday diff ile bağımsız değişen satır eşlemesi: **629/671 (%93,74)**. Boş/yorum/yalnız noktalama satırları hariç; yuvarlamasız %80 üzerinde.
- 6 değişen Markdown dosyasında 102 göreli bağlantı ve anchor PASS.

Kaynak değiştirilmedi; worktree kullanımı bırakıldı. Nihai kabul PO'ya aittir.
