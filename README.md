# Kule — AR masa üstü jenga

Kameranı ve elini kullanarak oynanan artırılmış gerçeklik masa üstü jenga oyunu. Web kamerası görüntüsü aynalanmış arka plana akar, 54 bloklu ahşap kule onun üzerine üç boyutlu katman olarak çizilir; bloğu başparmağın ve işaret parmağınla kıstırır, kendine doğru çeker, kulenin tepesindeki boş yuvaya bırakırsın. Sıra iki oyuncu arasında geçer, kuleyi deviren turu kaybeder.

Kamera yoksa ya da elini göstermek istemiyorsan oyun tamamen fareyle de oynanabilir: fareyle sürüklenen **örnek el** (iskelet) ya da doğrudan **Fare** modu. Üç giriş yolu da aynı kıstırma / çekme / taşıma / bırakma hattını besler.

---

## Hızlı başlangıç

1. Masaüstündeki **Kule AR** kısayoluna çift tıkla (ya da bu klasördeki `baslat.bat` dosyasını aç).
2. İlk açılışta bağımlılıklar kurulu değilse otomatik kurulur, oyun derlenir ve tarayıcı `http://localhost:5173/` adresinde açılır. 5173 doluysa sunucu sıradaki boş portu kullanır.
3. Karşılama kartından **Kamerayı aç** (gerçek el takibi) ya da **Kamera olmadan oyna** (örnek el, fareyle) seçilir.
4. Tarayıcı kamera izni isterse **İzin ver**'i seç. Küçük sunucu penceresini kapatmak oyunu durdurur.

Gereksinimler: Windows 10/11, güncel Edge veya Chrome, isteğe bağlı web kamerası. Kaynaktan derlemek için Node.js 20 veya üzeri.

Komut satırından:

```powershell
npm install        # yalnızca ilk seferde
npm start          # derle + sunucuyu başlat + tarayıcıyı aç
npm run build      # yalnızca derle (dist/)
npm run serve      # dist/ klasörünü sun (derlemeden)
```

---

## Nasıl oynanır

Her tur sırayla şu üç adımdan oluşur:

1. **Tut** — Bir bloğu başparmağınla işaret parmağını birleştirip kıstır (Fare modunda bloktan basılı tut). İşaretçi daima işaret parmağının ucudur. Kamerada kıstırma iki şekilde tutar: açık elle bloğun üstüne gelip kıstır ya da önce kıstırıp kapalı elle bloğun üstüne gel. Parmakların birleşmeye yaklaştıkça işaretçi halkasının çevresindeki kehribar yay dolar; yay dolunca blok tutulur. El titremesi için seçim, bloğun çevresinde küçük bir toleransla yapılır: işaret parmağın bloğun tam üstünden birkaç piksel kaysa bile seçili blok (çerçeveli blok) tutulur.
2. **Çek** — Bloğu kendi uzun ekseninde yavaşça dışarı kaydır. İpucu çubuğundaki ölçer ilerlemeyi gösterir; yeterince çıkınca (ölçerin işaret çizgisi) blok otomatik olarak "taşıma"ya geçer. Erken bırakırsan blok olduğu yerde kalır ("Blok yerinde kaldı" uyarısı çıkar) ve hamle sayılmaz.
3. **Yerleştir** — Bloğu kulenin üstündeki kehribar **hayalet yuvaya** götür ve bırak. Hayalet geçerliyken ipucu "Bırakınca buraya oturur · Kat N · ön/orta/arka yuva" diye yazar. Bırakınca blok yuvaya oturur, sıra diğer oyuncuya geçer.

Kurallar ve ayrıntılar:

- Kule 18 kat × 3 blok = **54 bloktur**; katlar 90° dönüşümlü dizilir. Blok ölçüsü gerçek jenga ölçüsüdür: 7,5 × 2,5 × 1,5 cm (oyunda 1 birim = 10 cm).
- Yeni bloklar önce yarım kalan en üst katı tamamlar, orası dolunca bir üst katı açar.
- Kule tamamen fizikle çalışır: ağır katları çekmek üstteki katları kaydırır, yanlış blok ya da aceleci çekme kuleyi devirebilir. Çekme sırasında tutulan blok hedefine kinematik olarak sürüklenir, üstündeki katlar serbest kalır.
- Kule devrilirse **son dokunan oyuncu** turu kaybeder, diğer oyuncu kazanır. Kule kendiliğinden devrilirse son hamleyi yapan sorumlu tutulur.
- Blok kule dışına düşerse veya elden kaçarsa onu tekrar tutup (kule dışındaki bir blok doğrudan taşıma modunda tutulur) üstteki yuvaya koyabilirsin. Uygun olmayan bir yerde bırakılan blok düşer, hamle sayılmaz; bu sırada kule devrilirse sorumluluk son dokunan oyuncudadır.
- Oyun sonu ekranında **Yeni kule kur** sıfırdan başlatır, **Tahtaya bak** devrilmiş kuleyi incelerken yeni blok tutulamaz.

Kısayollar:

| Tuş | İşlev |
| --- | --- |
| `R` | Kuleyi yeniden kur (skorlar sıfırlanır) |
| `M` | El modu ↔ Fare modu |
| `C` | Kamerayı aç / kapat |
| `S` | Ses aç / kapat |
| `F` | Tam ekran |
| `?` veya `H` | Nasıl oynanır penceresi |
| `Esc` | Açık pencereyi kapatır; oyun sırasında kıstırmayı / tutuşu bırakır |

---

## Modlar

| Mod | Ne yapar |
| --- | --- |
| **El · kamera açık** | Web kamerası aynalanmış ve hafif karartılmış arka plana akar; zemin gizlenir, kule ve el iskeleti görüntünün üzerine çizilir. MediaPipe el modeli (WASM, yerel dosyalardan) kare başına 21 nokta çıkarır. Kıstırma oranı = başparmak ucu (4) ile işaret ucu (8) arasındaki uzaklık ÷ avuç boyu (en/boy düzeltmeli; yan kıstırmada başparmağın işaret parmağının son boğumuna uzaklığı da hesaba katılır). Oran 0.5'in altına üst üste 2 karede inince tutar, 0.8'in üstüne üst üste 3 karede çıkınca bırakır (histerezis). İşaretçi ışını bloğu tam ıskalarsa ekranda işaretçiye en yakın blok (ekran kısa kenarının ~%4.5'i kadar, 26–52 px) seçilir. El kaybolunca işaretçi beklemeye döner. |
| **El · kamera kapalı** | Stüdyo görünümü (opak zemin, döner ahşap tabla). Örnek el iskeleti fareyi takip eder; basılı tutunca kıstırır. Kamera kullanmadan el modunun tamamını dener. |
| **Fare** | İşaretçi doğrudan imleçtir; bloktan basılı tutup sürükleyerek çıkarır, hayalet yuvaya bırakırsın. İskelet çizilmez. |

Mod (El / Fare) ve ses tercihleri tarayıcıda (`localStorage`: `kule-ar-mode`, `kule-ar-sound`) saklanır ve sonraki açılışta geri yüklenir. Kamera her açılışta kapalı başlar; "Kamera olmadan oyna" seçilince El modu örnek elle çalışır.

### Gizlilik

Kamera görüntüsü ve el noktaları hiçbir yere gönderilmez. MediaPipe WASM ikilisi ve `hand_landmarker.task` modeli uygulamayla birlikte `dist/mediapipe/` içinden yerel olarak yüklenir; sunucu yalnızca `127.0.0.1` üzerinde dinler.

---

## Teknoloji ve dosya düzeni

- [Three.js](https://threejs.org/) 0.188 — WebGL sahnesi, gölgeler, bloğun altı yüzüne ayrı ahşap dokusu (canvas ile üretilir), hayalet yuva ve seçim vurgusu.
- [cannon-es](https://github.com/pmndrs/cannon-es) 0.20 — kule fiziği (360 Hz sabit adım, yüksek çözünürlüklü temaslar, sürtünme, sönümleme, uyku).
- [MediaPipe Tasks Vision](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker) 1.5 — `HandLandmarker` (GPU, olmazsa CPU).
- [esbuild](https://esbuild.github.io/) — tek paket derleme; [Playwright](https://playwright.dev/) — uçtan uca testler.
- Yazı tipleri: Fraunces, Instrument Sans, JetBrains Mono (yerel `woff2`, @fontsource).

```
Kule-AR/
├─ baslat.bat            Masaüstü kısayolunun çalıştırdığı başlatıcı
├─ index.html            Arayüz iskeleti (Türkçe)
├─ src/
│  ├─ config.js          Ölçüler, sabitler, oyuncu adları
│  ├─ game.js            Fizik dünyası, kurallar, çekme / taşıma / yerleştirme, sıra
│  ├─ stage.js           Three.js sahnesi, kamera, ışık, seçme / izdüşüm yardımcıları
│  ├─ hand.js            Kamera + MediaPipe el takibi, kıstırma mantığı, iskelet çizimi
│  ├─ textures.js        Ahşap, tabla ve zemin dokuları (canvas)
│  ├─ audio.js           WebAudio ile sentezlenen ses efektleri (dosya yok)
│  ├─ styles.css         Tasarım sistemi ve bileşen stilleri
│  └─ main.js            Oyun döngüsü, işaretçi hattı, HUD, kısayollar
├─ public/
│  ├─ favicon.svg, kule.ico
│  └─ mediapipe/         wasm/ ve hand_landmarker.task (yerel)
├─ scripts/make-icon.mjs favicon → kule.ico üretimi
├─ tests/
│  ├─ physics.test.mjs   Fizik ve kural testleri (Node)
│  ├─ e2e.mjs            Tarayıcı uçtan uca testi: arayüz, modlar, hamleler, oyun sonu
│  ├─ e2e-camera.mjs     Sahte kamera cihazıyla AR + MediaPipe + el hattı testi
│  ├─ viewports.mjs      Farklı pencere boyutlarında taşma / çakışma kontrolü
│  └─ out/               Testlerin ürettiği ekran görüntüleri
├─ build.mjs             Derleme (dist/)
└─ server.mjs            Yerel statik sunucu (dist/)
```

Test kancası: sayfa `window.__jenga` nesnesini yayınlar (`game`, `stage`, `tracker`, `state()`, `blockScreen()`, `pickAt()`, `ghostScreen()`, `reset()`, `nudge()` …). Bu yalnızca testler ve hata ayıklama içindir.

---

## Testler

```powershell
npm test               # fizik + kural testleri (Node, tarayıcısız)
npm run test:e2e       # tarayıcı uçtan uca testi (Edge headless, 1440×900)
npm run test:camera    # sahte kamera cihazıyla AR + MediaPipe testi
npm run test:viewports # 5 pencere boyutunda yerleşim kontrolü + ekran görüntüleri
```

Son doğrulama sonuçları (Edge headless, Windows):

| Test | Sonuç | Kapsam |
| --- | --- | --- |
| `npm test` | 46 / 46 | Yeni kule dengesi (30 sn sallanmadan ayakta), çekme / taşıma / bırakma, hatalı bırakma, sıra geçişi, kule devrilince kaybedenin belirlenmesi, sıfırlama, düşen bloğun kurtarılması |
| `npm run test:e2e` | 93 / 93 | Karşılama, izin verilmeyen kamera hatası, örnek elle tam hamle (tut → eksende çek → taşı → hayalet yuva → bırak), kısmi çekip bırakma, `R` sıfırlama, Fare modunda iki ardışık hamle, yardım, ses tercihi, kule devrilmesi ve oyun sonu, ikinci çöküş, konsol temizliği |
| `npm run test:camera` | 40 / 40 | Edge'in sahte kamera cihazıyla gerçek kamera akışı ve gerçek MediaPipe modeli (GPU yetkilisi), AR sınıfları / saydam tuval / gizli zemin, kamera aç-kapa, el iskeleti, kıstırma → çekme → hayalet yuva → bırakma, **kıstırma dayanıklılığı** (bloktan kayan işaretçide toleranslı seçim ve tutma, 0.45/0.62/0.93 oranlarıyla eşik ve histerezis, kapalı kıstırmayı bloğun üstüne götürünce tutma), el kaybolunca bekleme, mod geçişleri |
| `npm run test:viewports` | 5 / 5 | 1280×720, 1920×1080, 1024×768, 820×1180, 390×844: yatay / dikey taşma yok, HUD panelleri ve ipucu / araç çubuğu birbiriyle ve kuleyle çakışmıyor |

Ekran görüntüleri `tests/out/` klasöründedir (`01…12` stüdyo ve fare modu, `20…24` AR modu, `30…31` pencere boyutları).

### Dürüst sınırlar

- **Otomatik testler sahte kamera ve enjekte el pozlarıyla çalışır**; gerçek el ise ayrıca canlı denendi: oyun Opera GX'te gerçek web kamerası ve gerçek bir elle açıldığında MediaPipe (GPU) yüklendi, durum çipi "El algılanıyor" oldu, el iskeleti çizildi ve bir blok kıstırılıp kuleden dışarı çekildi. Gerçek elle kıstırma → çekme → taşıma → yuvaya bırakma akışının tamamı ve farklı ışık / mesafe / arka plan koşullarında algılama güvenilirliği sistematik olarak ölçülmedi. Bu canlı deneme, kıstırma eşikleri ve toleranslı seçim eklenmeden önce yapıldı.
- Otomatik testler **Edge** ile yapıldı (makinede Chrome kurulu değil); hedef Chromium 110+. Oyun ayrıca **Opera GX**'te canlı denendi: sayfa ve WebGL2 (ANGLE, NVIDIA) sorunsuz çalıştı, kamera ve el algılama gerçek profilde de çalıştı. Opera GX'te ilk açılışta sekme bir süre boş kaldıysa sayfayı yenilemek (`F5`) yeterli oldu.
- Kıstırma eşikleri (aç 0.5 / kapa 0.8) sabit değerlerdir; çok küçük veya çok büyük ellerde, eldivenle ya da ters ışıkta algılama zorlaşabilir. Bu eşikler, toleranslı seçim ve "önce kıstır, sonra bloğa gel" davranışı enjekte edilen 21 noktalı el pozlarıyla doğrulandı; gerçek parmaklarla farklı ışık ve mesafelerde sistematik olarak ölçülmedi. Gerçek elinle denemede kıstırma hâlâ zor tutuyorsa işaretçi halkasındaki kehribar yayın dolup dolmadığına bak (dolmuyorsa başparmağını işaret ucuna daha da yaklaştır); olmazsa Fare modu aynı oyunu eksiksiz oynatır.
- Masaüstü bir oyundur; küçük dokunmatik ekranlar için tasarlanmadı (390 px genişlikte arayüz taşmaz ama kule küçük kalır, dokunmatik sürükleme ayrı ele alınmadı).
- Fizik deterministik değildir: aynı blokları çekmek her seferinde birebir aynı sonucu vermez, zaten amaçlanan da budur.

---

## Sorun giderme

- **"Kamera izni verilmedi" / kamera hiç açılmıyor** — Tarayıcının adres çubuğundaki kamera simgesinden `http://localhost:5173` için izni aç; kamerayı başka bir uygulama (Teams, Zoom vb.) kullanıyorsa kapat. İzin veremiyorsan "Kamera olmadan oyna" seçeneği oyunun tamamını açar.
- **"Kamera bulunamadı" mesajı** — Cihazda algılanan web kamerası yok; benzer şekilde örnek elle devam edebilirsin.
- **El iskeleti çizilmiyor / durum çipi "El bekleniyor" diyor** — Elini kadrajın içine, avuç ve parmaklar görünecek şekilde getir; iyi aydınlatılmış, sabit bir arka plan algılamayı belirgin biçimde iyileştirir.
- **İlk açılışta kamera birkaç saniye sürer** — Düğme "Kamera açılıyor…" yazarken MediaPipe WASM ikilisi ve el modeli yüklenir (test makinesinde yaklaşık 5 sn); sonraki açılışlar daha hızlıdır. Model hiç yüklenemezse "El takibi modeli yüklenemedi" mesajı çıkar; sayfayı yenileyip tekrar dene.
- **Opera GX'te sekme boş, koyu bir sayfada kalırsa** — Sunucu çalışıyor olsa bile tarayıcının ilk açılışı uzun sürebilir; sekmeyi yenile (`F5`) ya da adres çubuğuna `http://localhost:5173/` yazıp Enter'a bas. Kamera izni sorulduğunda el ile oynamak için "Bu seferlik izin ver" ya da "Siteyi ziyaret ederken izin ver" seçilebilir.
- **Port 5173 kullanımda** — Sunucu kendiliğinden 5174, 5175… portlarına geçer; küçük sunucu penceresindeki adresi kullan ya da pencereyi kapatıp yeniden aç.
- **Kısayol simgesi eski görünüyor** — Windows simge önbelleği yenilenene kadar birkaç saniye sürebilir; `baslat.bat` dosyasını doğrudan çalıştırmak da aynı oyunu açar.

---

## Üçüncü taraf bileşenleri

Three.js (MIT), cannon-es (MIT), MediaPipe Tasks Vision (Apache-2.0), esbuild (MIT), Playwright (Apache-2.0), Fraunces / Instrument Sans / JetBrains Mono (SIL OFL 1.1). Tümü `node_modules` ve `dist/` içinde yerel olarak bulunur; oyun çevrimdışı çalışır.
