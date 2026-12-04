# F-001/T6 inceleme — değişiklik gerekli

Aday `591019f57af3a73e36283a850c7a44ccf9ed7922`, `feature/production-stack-18`; F-001 kapsamı `cb04507...bc0d2c7` ve adayda sonraki ilgili değişiklikler. Dal ve HEAD doğrulandı. ADR kararı `84de69a`; Mimar aynı adayı ve planı inceleyerek aşağıdaki sapmaları doğruladı.

## Engelleyici bulgular

1. `src/main.ts:170`: Doğrulama `verified_at` değişikliğini geçmiş kaydı olmadan yapıyor. Doğrulama başarılı olduğunda geçiş F-011 geçmişinden kayboluyor; F-001 planı ve ADR-0006 hesap değişikliklerinde geçmişi şart koşuyor. Koşullu UPDATE ile Unverified→Verified geçmiş kaydını aynı transaction içinde yapın ve yinelenen linkte tek kayıt oluştuğunu test edin.
2. `src/database.ts:6` ve `:12`: accounts ve account_history bağımsız identity dizileri kullanıyor; farklı tablolarda aynı ID oluşması ADR-0001 global benzersizlik kararını ihlal ediyor. Mimar, mevcut veriyi koruyan append-only migration ile iki tabloyu ortak sequence'e taşımayı; çakışmalı mevcut veri, referansların korunması ve yeni ID ayrıklığını test etmeyi önerdi.
3. Değişen üretim satırlarının çalıştırılan/toplam sayısı ve yüzdesi için aday bazlı kanıt yok. Yuvarlamasız en az %80 doğrulanana kadar inceleme açık.

## Diğer kontroller

591019f üzerinde `npm run lint`, `npm run format:check`, `npm run build` ve `git diff --check cb04507 591019f` geçti. TypeScript kullanılmayan yerel ve parametre denetimleri açık. Ana ajan developer'ın aday bazlı test kanıtı bulunduğunu bildirdi; test adı ve çıktısı bu incelemeye iletilmedi. Kullanıcı akışı testinin içeriği consent, verification ve iki durumu kapsıyor. Bağlantılar için aday bazlı kanıt iletilmedi. Bağımsız Tester ve son kabul Product Owner sorumluluğunda.

Kaynak değiştirilmedi; worktree kullanımı bırakıldı.
