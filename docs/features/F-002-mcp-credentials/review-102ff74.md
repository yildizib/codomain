# F-002/T6 inceleme — değişiklik gerekli

Aday `102ff7447e8d91201c3b0b719d6cdb6acb0721e2`, `feature/mcp-credentials-20`, temel `dd5cc9a`. Dal ve HEAD doğrulandı; F-002 K1–K4 ve ADR 0001, 0002, 0006, 0007 incelendi. Mimar'a bu aday, diff, plan ve ADR'ler iletildi.

## Kabulü engelleyen bulgu

`src/mcp.ts:29`–32: Geçerli bearer ile gelen her HTTP transport isteği, SDK işlemeden önce başarılı bağlantı olarak yazılıyor. Initialize, bildirim, listeleme ve araç çağrıları aynı bağlantı için tekrar kayıt üretir; geçersiz protokol mesajı da başarı diye görünür. Bu F-002 bağlantı kaydı ve ADR-0006 activity doğruluğunu bozar. Başarılı initialize başına tek bağlantı olayı ve geçersiz istek için sıfır olay sağlayın; site_read olayını ayrı tutun. Tekrarlanan mesaj ve geçersiz istek için regresyon testi ekleyin.

Mimar aynı aday için bu sapmayı doğruladı. Global sequence, atomik credential history, session/bearer ayrımı ve her korumalı istekte güncel hesap/token ve kaynak sahipliği kontrolü kaynak düzeyinde uyumlu. Üretim Caddy HTTPS ve Codex istemcisi için bu incelemede gerçek çalışma zamanı kanıtı yok; bağımsız Tester kapsamındadır.

## Kontroller ve eksik kanıt

- `npm run lint`, `npm run format:check`, `npm run build`, `git diff --check dd5cc9a 102ff74` geçti; TypeScript kullanılmayan yerel ve parametre denetimleri açık.
- `npm test`: `registration, consent evidence, verification and both statuses` PASS 1/1; test pending token, başka hesap sitesi, inactive hesap, revoke ve credential history rollback senaryolarını içerir. Çalıştırma yerel PostgreSQL/SMTP soketleri için yetkili ortamda yapıldı.
- Değişen 10 Markdown belgesinde 144 göreli bağlantı ve anchor PASS.
- Değişen satır kapsamı için 208/208 sonucu bildirildi; ham aday ölçüm kanıtı bu incelemeye ulaşmadı. Kanıt doğrulanana kadar kapsam kontrolü açık; yeni adayda tekrar ölçülmeli.
- Kod ve test davranışı üzerinden token digest saklama, pending/active/revoked geçişleri, yabancı kaynak reddi ve başarısız işlemde history ile atomiklik incelendi. Nihai kullanıcı akışı ve kabul kararını Tester ve Product Owner verir.

Kaynak değiştirilmedi; worktree kullanımı bırakıldı.
