# T-002/T6 inceleme — değişiklik gerekli

Aday `591019f57af3a73e36283a850c7a44ccf9ed7922`, `feature/production-stack-18`; diff `bc0d2c7...591019f`. Dal ve HEAD doğrulandı. ADR kararı `84de69a`; Mimar aynı adayı ve planı inceleyerek aşağıdaki sapmayı doğruladı.

## Engelleyici bulgular

1. `deploy/compose.yml:17`, `:36`, `:67`: Caddy, ClamAV ve Web ortak egress ağında. Bu, ihtiyaç duyulmayan servisler arası erişim oluşturuyor ve ADR-0004'ün ağ üyeliği sınırlarını karşılamıyor. Mimar her servisin gereken dış erişimi için ayrı egress ağı, ClamAV–Worker için internal scanning ve Caddy/Web/MCP için internal ingress öneriyor. Ayrı istemciyle ingress ve sağlıklı ClamAV çalışma zamanı doğrulaması gerekir.
2. Adayın değişen çalıştırılabilir üretim satırlarında yürütülen/toplam sayı ve yüzdesi kanıtlanmadı. En az %80 eşiği yuvarlamadan doğrulanana kadar inceleme açık.

## Diğer kontroller

Önceki Worker süreç ömrü, Caddy MCP rotası ve volume yazma yetkisi konuları aday kaynakta ele alınmış: heartbeat, `/mcp*` yönlendirmesi ve UID 1000 altında yazma ön kontrolü eklenmiş. Ana ajan gerçek dağıtım kanıtı bulunduğunu bildirdi, ayrıntısı bu incelemeye iletilmedi. `npm run lint`, `npm run format:check`, `npm run build` ve `git diff --check bc0d2c7 591019f` geçti; TypeScript kullanılmayan yerel ve parametre denetimleri açık. Test bazlı çıktı ve aday bazlı bağlantı kanıtı bu incelemeye iletilmedi. Son kabul Product Owner sorumluluğunda.

Kaynak değiştirilmedi; worktree kullanımı bırakıldı.
