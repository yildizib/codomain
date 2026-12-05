# F-004/T6 inceleme — d667b48

Aday `d667b48c441df9ef841ee58d23330a9151caf91b`, `feature/durable-uploads-24`, temel `9ce08ad`. Dal ve HEAD doğrulandı; worktree'de aday dışı değişmiş görev kayıtları ve untracked coverage korundu. F-004 K1–K4 ve ADR 0003/0007 incelendi.

## Bulgular ve açık kanıt

Kod incelemesinde kabulü engelleyen bağımsız bulgu saptanmadı. Yetki, sahiplik ve güncel credential her işlemde tekrar denetleniyor; dosya boyutu/hash doğrulanıp sync edilerek değiştirilemez slot kurulduktan sonra ready kaydı yazılıyor. İşlem, job ve history aynı DB transaction'ında; aynı input tekrarında aynı işlem, değişik manifestte conflict var. Negatif ve rollback testleri uygun davranışları kapsıyor.

Mimar exact d667b48 adayını ADR 0003/0007 ile uyumlu buldu: immutable ve sync edilmiş bytes, atomik operation/job/history ve sahiplik kontrolü. `/private/tmp/codomain-f004-evidence/d667b48-codex-https-retry.txt` adlı test çıktısı 1/1 PASS; ana ajan fixture'ın gerçek Codex Linux app-server, güvenilen yerel CA/Caddy ve credential-aware Node PUT kullandığını bildirdi. Bağımsız Tester bu kanıtı ve ayrı DB/FS/yarış sonuçlarını değerlendiriyor; nihai kabul PO'ya aittir.

## Kontroller

- Exact aday `npm run lint`, `npm run format:check`, `npm run build`, `git diff --check 9ce08ad d667b48`: PASS; TypeScript kullanılmayan yerel/parametre denetimleri açık.
- Exact aday `npm test` bağımsız tekrar: 5/5 PASS; adlar: `registration, consent evidence, verification and both statuses`; `transactional shared subdomain allocation, authorization and history`; `TLS permission only allows active platform records for a single label`; `durable slots reject mismatches and interrupted streams without replacing files`; `upload coordinator retries, authorization and atomic acceptance in PostgreSQL`.
- `/private/tmp/codomain-f004-evidence/d667b48-coverage.json` ile aday diff eşlemesi: database 16/16, MCP 111/118, upload-storage 83/83, uploads 193/193; toplam **403/410 (%98,29)**. Boş, yorum ve yalnız noktalama satırları paydadan çıkarıldı. Yuvarlamasız %80 eşiği aşıldı.
- 7 değişen Markdown belgesinde 111 göreli bağlantı ve anchor PASS.

Kaynak değiştirilmedi; worktree kullanımı bırakıldı. Son kabul PO'ya aittir.
