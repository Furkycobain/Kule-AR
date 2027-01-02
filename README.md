# Kule — AR masa üstü jenga

Kameranı ve elini kullanarak oynanan artırılmış gerçeklik masa üstü jenga oyunu. Web kamerası görüntüsü aynalanmış arka plana akar, 54 bloklu ahşap kule onun üzerine üç boyutlu katman olarak çizilir; bloğu başparmağın ve işaret parmağınla kıstırır, kendine doğru çeker, kulenin tepesindeki boş yuvaya bırakırsın. Çektiğin bloğu yere bırakırsan da hamle sayılır ve sıra otomatik olarak diğer oyuncuya geçer. Açık avucunu ekrana gösterip sağa ya da sola yatırarak kuleyi 360°'ye kadar döndürebilirsin. İki elini birlikte kullanabilirsin: bir elinle bloğu tutarken ya da çekerken diğer açık avucunla kuleyi aynı anda döndürürsün. Sıra iki oyuncu arasında geçer, kuleyi deviren turu kaybeder.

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

Her tur sırayla şu adımlardan oluşur:

1. **Tut** — Bir bloğu başparmağınla işaret parmağını birleştirip kıstır (Fare modunda bloktan basılı tut). İşaretçi daima işaret parmağının ucudur. Kamerada kıstırma iki şekilde tutar: açık elle bloğun üstüne gelip kıstır ya da önce kıstırıp kapalı elle bloğun üstüne gel. Parmakların birleşmeye yaklaştıkça işaretçi halkasının çevresindeki kehribar yay dolar; yay dolunca blok tutulur. El titremesi için seçim, bloğun çevresinde küçük bir toleransla yapılır: işaret parmağın bloğun tam üstünden birkaç piksel kaysa bile seçili blok (çerçeveli blok) tutulur.
2. **Çek** — Bloğu kendi uzun ekseninde yavaşça dışarı kaydır. İpucu çubuğundaki ölçer ilerlemeyi gösterir; yeterince çıkınca (ölçerin işaret çizgisi) blok otomatik olarak "taşıma"ya geçer. Blok yarıdan fazla çıktıktan sonra elini eksenden yana (sağa/sola) kaydırırsan blok kalan yolu kendiliğinden tamamlar ve elini izlemeye başlar; böylece çapraz ya da yana doğru çekişlerde de blok elinle birlikte gelir ve onu istediğin yere (masanın sağına, soluna, önüne) götürüp bırakabilirsin. Erken bırakırsan blok olduğu yerde kalır ("Blok yerinde kaldı" uyarısı çıkar) ve hamle sayılmaz.
3. **Yerleştir ya da yere bırak** — Bloğu kulenin üstündeki kehribar **hayalet yuvaya** götür ve bırak. Hayalet geçerliyken ipucu "Bırakınca buraya oturur · Kat N · ön/orta/arka yuva" diye yazar. Bırakınca blok yuvaya oturur, sıra diğer oyuncuya geçer. Alternatif olarak çektiğin bloğu kulenin dışına, yere/masaya bırakabilirsin: blok masada kalır, bu da bir hamle sayılır ve sıra otomatik olarak diğer oyuncuya geçer ("Oyuncu 1 bloğu yere bıraktı. Sıra Oyuncu 2'de.").
4. **Döndür (kamera)** — Kameradayken avucunu ekrana aç ve sağa ya da sola yatır: kule elinle birlikte döner. Dönme miktarı elin yatışıyla orantılıdır (1° yatış = 2° dönüş); ±90° yatış tam bir 360° tur eder. Elini düzeltip yeniden yatırarak turu sürdürebilir, kuleyi her açıdan inceleyebilirsin. **İki el:** bir elinle bloğu tutarken ya da çekerken diğer elinin açık avucuyla kuleyi aynı anda döndürebilirsin; blok tutan el kuleyi döndürmez, el kapalıyken (kıstırma/yumruk) kule dönmez. Döndürme yalnızca kamerada ve El modunda çalışır (farede iki el yoktur).

Kurallar ve ayrıntılar:

- Kule 18 kat × 3 blok = **54 bloktur**; katlar 90° dönüşümlü dizilir. Blok ölçüsü gerçek jenga ölçüsüdür: 7,5 × 2,5 × 1,5 cm (oyunda 1 birim = 10 cm).
- Yeni bloklar önce yarım kalan en üst katı tamamlar, orası dolunca bir üst katı açar.
- Kule tamamen fizikle çalışır: ağır katları çekmek üstteki katları kaydırır, yanlış blok ya da aceleci çekme kuleyi devirebilir. Çekme sırasında tutulan blok hedefine kinematik olarak sürüklenir, üstündeki katlar serbest kalır. Blok henüz yuvasındayken yalnızca kendi uzun ekseninde kayabilir (yuvasından yana çıkamaz); blok yarıdan fazla çıktıktan sonra (|s| ≥ 0,5) el eksenden yana 44 pikselden fazla kayarsa kalan çıkış kendiliğinden tamamlanır (3,2 birim/sn) ve blok serbest taşımaya geçer. Tamamen düz eksen çekişi eskisi gibi ölçer dolana kadar elle sürer.
- Kule devrilirse **son dokunan oyuncu** turu kaybeder, diğer oyuncu kazanır. Kule kendiliğinden devrilirse son hamleyi yapan sorumlu tutulur.
- **Yere bırakma:** Kuleden çektiğin bloğu hayalet yuva dışında bir yere bırakırsan blok serbest düşer, masada gevşek blok olarak kalır; hamle sana yazılır ve sıra otomatik olarak diğer oyuncuya geçer. Sırası gelen oyuncu isterse masadaki gevşek bloğu alıp (kule dışındaki bir blok doğrudan taşıma modunda tutulur) üstteki yuvaya koyabilir; bu da onun hamlesi sayılır. Daha önce düşmüş gevşek bir bloğu alıp tekrar yere bırakmak sırayı değiştirmez. Bu sırada kule devrilirse sorumluluk son dokunan oyuncudadır.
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
| **El · kamera açık** | Web kamerası aynalanmış ve hafif karartılmış arka plana akar; zemin gizlenir, kule ve el iskeleti (en çok iki el) görüntünün üzerine çizilir. MediaPipe el modeli (WASM, yerel dosyalardan, `numHands: 2`) her el için kare başına 21 nokta çıkarır. **İki el:** her el avuç merkezinin önceki kareye yakınlığıyla ayrı izlenir (kimlikleri karışmaz); kıstıran el işaretçi/tutan el olur (tutma sürerken başka ele geçmez; tutan el kaybolursa blok bırakılır), kuleyi ise açık avuçlu, kıstırmayan el döndürür — tutan elin dışında ikinci bir açık avuç varsa tutma/çekme/taşıma sırasında da kule döner. Döndüren el değişince yatış yeniden dayanak alır (kule zıplamaz); işaretçi kuralı tek eldeki gibidir. Kıstırma oranı = başparmak ucu (4) ile işaret ucu (8) arasındaki uzaklık ÷ avuç boyu (en/boy düzeltmeli; yan kıstırmada başparmağın işaret parmağının son boğumuna uzaklığı da hesaba katılır). Oran 0.5'in altına üst üste 2 karede inince tutar, 0.8'in üstüne üst üste 3 karede çıkınca bırakır (histerezis). İşaretçi ışını bloğu tam ıskalarsa ekranda işaretçiye en yakın blok (ekran kısa kenarının ~%4.5'i kadar, 26–52 px) seçilir. El kaybolunca işaretçi beklemeye döner. **Kule döndürme:** dört parmaktan en az üçü uzatılmış ve kıstırma yoksa avuç "açık" sayılır; bilek (0) → orta parmak kökü (9) vektörünün dikeyden sapması (yatış) izlenir, yatış değişimi × 2 yörünge açısına eklenir (ölü bölge ~1,5°, kare başına ~34°'yi aşan takip sıçramaları atılır, kamera hedefe yumuşakça yaklaşır). Kule yalnızca oyun sırasında ve açık avuçla döner: tek elde el boştayken, iki elde tutma/çekme/taşıma sürerken bile ikinci açık avuç döndürür (blok tutan el asla döndürmez); 3B seçim, hayalet yuva ve taşıma hesapları dönen kamerayla çalışır. **Serbest çekiş:** blok yarıdan fazla çıkınca (|s| ≥ 0,5) el eksenden yana 44 pikselden fazla kayarsa blok kalan yolu kendiliğinden tamamlar ve taşımaya geçer; taşımada blok işaretçiyi 1:1 izler, masanın herhangi bir yerine (sağa, sola, öne) ya da üstteki yuvaya bırakılabilir. |
| **El · kamera kapalı** | Stüdyo görünümü (opak zemin, döner ahşap tabla). Örnek el iskeleti fareyi takip eder; basılı tutunca kıstırır. Kamera kullanmadan el modunun tamamını dener. |
| **Fare** | İşaretçi doğrudan imleçtir; bloktan basılı tutup sürükleyerek çıkarır, hayalet yuvaya bırakırsın. İskelet çizilmez. Aynı serbest çekiş kuralı burada da geçerlidir. |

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
│  ├─ stage.js           Three.js sahnesi, yörüngeli kamera (kule döndürme), ışık, seçme / izdüşüm yardımcıları
│  ├─ hand.js            Kamera + MediaPipe iki-el takibi (ayrı izler), kıstırma ve açık avuç (yatış) mantığı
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
| `npm test` | 52 / 52 | Yeni kule dengesi (30 sn sallanmadan ayakta), çekme / taşıma / bırakma, hatalı bırakma, sıra geçişi, **yere bırakma = otomatik sıra geçişi** (kuleden çekilen blok yere bırakılınca hamle sayılır ve sıra diğer oyuncuya geçer; iki oyuncu arasında ileri taşınır; gevşek bloğu tekrar yere bırakmak sırayı değiştirmez), gevşek bloğun kurtarılması, kule devrilince kaybedenin belirlenmesi, sıfırlama |
| `npm run test:e2e` | 113 / 113 | Karşılama, izin verilmeyen kamera hatası, örnek elle tam hamle (tut → eksende çek → taşı → hayalet yuva → bırak), kısmi çekip bırakma, `R` sıfırlama, Fare modunda iki ardışık hamle, **yere bırakma → sıra otomatik geçer** (gerçek fare olaylarıyla: blok çekilir, kulenin uzağında bırakılır; hamle, sıra, DOM, ipucu ve geri bildirim kontrol edilir), **çapraz çekiş** (gerçek fare olaylarıyla: blok eksende %62 çekilir, el yana 90 px kayar; blok kendiliğinden çıkar, taşımaya geçer, eksenden yana da kayar ve sol alta, eksen hattının uzağına bırakılır; hamle/sıra kontrol edilir), yardım, ses tercihi, kule devrilmesi ve oyun sonu, ikinci çöküş, konsol temizliği |
| `npm run test:camera` | 76 / 76 | Edge'in sahte kamera cihazıyla gerçek kamera akışı ve gerçek MediaPipe modeli (GPU yetkilisi), AR sınıfları / saydam tuval / gizli zemin, kamera aç-kapa, el iskeleti, kıstırma → çekme → hayalet yuva → bırakma, **kıstırma dayanıklılığı** (bloktan kayan işaretçide toleranslı seçim ve tutma, 0.45/0.62/0.93 oranlarıyla eşik ve histerezis, kapalı kıstırmayı bloğun üstüne götürünce tutma), **çapraz çekiş (kamera)** (enjekte el pozlarıyla: eksende %70 çekme, eli dik yönde 90 px kaydırma → blok kendiliğinden çıkar, taşımaya geçer, yana kayar; sol altta bırakılınca hamle P1’e yazılır, sıra P2’ye geçer, blok eksen hattının uzağına düşer), **açık avuçla kule döndürme** (açık avuç algılama ve ipucu, ölü bölge, yatışın 2 katı dönüş, kamera yörüngesinin hedefe yaklaşması, dönen kuleyle ışınla seçim, −90°’den +90°’ye 360°’yi aşan dönüş, tek karelik takip sıçramasının atılması, kıstırırken dönmeme, sıfırlamada görünümün 0’a dönmesi), **iki el (kamera)** (iki enjekte el pozu: #1 el #44’ü kıstırıp çekerken #2 açık avuç kuleyi −0.90 rad döndürür; blok #1 elinde kalır, dönen eksende çekilip taşımaya geçer; taşırken #2 el ters yöne yatırılıp kule +0.60 rad’a döndürülür, blok yine #1 elinde kalır ve işaretçisinin altındadır; #1 eli bırakınca blok düşer, hamle P1’e yazılır, sıra P2’ye geçer; tutma bitince döndürme eli #1’in açık avucuna zıplamadan geçer), el kaybolunca bekleme, mod geçişleri |
| `npm run test:viewports` | 5 / 5 | 1280×720, 1920×1080, 1024×768, 820×1180, 390×844: yatay / dikey taşma yok, HUD panelleri ve ipucu / araç çubuğu birbiriyle ve kuleyle çakışmıyor |

Ekran görüntüleri `tests/out/` klasöründedir (`01…12` stüdyo ve fare modu, `13-drop-pass.png` yere bırakma sonrası sıra geçişi, `14-angled-pull.png` çapraz çekişte yana gelmiş blok, `20…24` AR modu, `25-ar-rotated.png` ve `26-ar-360.png` açık avuçla döndürülmüş kule, `27-ar-angled-pull.png` kamerada çapraz çekiş, `28-ar-two-hands-pull.png` bir el bloğu tutarken ikinci açık avuçla döndürülmüş kule, `29-ar-two-hands-carry.png` taşıma sırasında ikinci elle döndürme, `30…31` pencere boyutları).

### Dürüst sınırlar

- **Otomatik testler sahte kamera ve enjekte el pozlarıyla çalışır**; gerçek el ise ayrıca canlı denendi: oyun Opera GX'te gerçek web kamerası ve gerçek bir elle açıldığında MediaPipe (GPU) yüklendi, durum çipi "El algılanıyor" oldu, el iskeleti çizildi ve bir blok kıstırılıp kuleden dışarı çekildi. Gerçek elle kıstırma → çekme → taşıma → yuvaya bırakma akışının tamamı ve farklı ışık / mesafe / arka plan koşullarında algılama güvenilirliği sistematik olarak ölçülmedi. Bu canlı deneme, kıstırma eşikleri ve toleranslı seçim eklenmeden önce yapıldı.
- Otomatik testler **Edge** ile yapıldı (makinede Chrome kurulu değil); hedef Chromium 110+. Oyun ayrıca **Opera GX**'te canlı denendi: sayfa ve WebGL2 (ANGLE, NVIDIA) sorunsuz çalıştı, kamera ve el algılama gerçek profilde de çalıştı. Opera GX'te ilk açılışta sekme bir süre boş kaldıysa sayfayı yenilemek (`F5`) yeterli oldu.
- Kıstırma eşikleri (aç 0.5 / kapa 0.8) sabit değerlerdir; çok küçük veya çok büyük ellerde, eldivenle ya da ters ışıkta algılama zorlaşabilir. Bu eşikler, toleranslı seçim ve "önce kıstır, sonra bloğa gel" davranışı enjekte edilen 21 noktalı el pozlarıyla doğrulandı; gerçek parmaklarla farklı ışık ve mesafelerde sistematik olarak ölçülmedi. Gerçek elinle denemede kıstırma hâlâ zor tutuyorsa işaretçi halkasındaki kehribar yayın dolup dolmadığına bak (dolmuyorsa başparmağını işaret ucuna daha da yaklaştır); olmazsa Fare modu aynı oyunu eksiksiz oynatır.
- **Açık avuçla kule döndürme** yalnızca enjekte edilen 21 noktalı avuç pozları döndürülerek (Edge sahte kamera) test edildi; gerçek bir el ile canlı denenmedi. Eşikler sabittir (ölü bölge ~1,5°, kare başına ~34°'yi aşan yatış sıçraması atılır, 2× kazanç). Gerçek kullanımda avucu tam açmayan ya da elini çok hızlı savuran kullanıcıda dönüş kesilebilir veya gecikebilir; MediaPipe'ın el açısını kaçırdığı karelerde kule yerinde kalır (birikim sıfırlanmaz, yeni açıdan devam eder). Döndürme yalnızca El modu + kamera açıkken çalışır; Fare modunda ve kamera kapalıyken kule döndürülemez (kuleyi farklı açıdan görmenin fare/örnek el karşılığı yoktur).
- **İki elle oynama** (bir el bloğu tutarken/taşırken diğer açık avucun kuleyi döndürmesi) yalnızca Edge sahte kamerasında iki enjekte el pozunu aynı karede `detectForVideo`dan döndürerek test edildi; gerçek iki el ve gerçek MediaPipe iki-el çıktısıyla canlı denenmedi (iki elin `numHands: 2` ile aynı karede algılanması ve sırayla eşleştirilmesi MediaPipe'ın kendi çok-el çıktısına dayanır; elleri hızlı çaprazlarken iz kimliği karışabilir — bu durumda el yeni iz sayılır, blok bırakılır ve döndürme yeniden dayanak alır). Blok tutan el döndürme yapamaz; ikinci el açık avuç değilse (yumruk/kıstırma) kule dönmez. Bu özellik yalnızca El modu + kamera açıkken çalışır; Fare modunda ve kamera kapalıyken tek işaretçi vardır, kule döndürülemez.
- **Yere bırakma kuralı** (kuleden çekilen bloğu masaya bırakınca hamle sayılması ve sıranın otomatik geçmesi) hem Node fizik testleriyle hem Edge'de gerçek fare olaylarıyla doğrulandı; gerçek bir el ile canlı denenmedi (el hattı aynı bırakma kodunu kullanır).
- **Serbest çekiş** (blok yarıdan fazla çıkınca yana kayan elin bloku kendiliğinden çıkarıp taşımaya geçirmesi) Edge'de gerçek fare olaylarıyla (Fare modu) ve enjekte el pozlarıyla (sahte kamera) doğrulandı; gerçek bir el ile canlı denenmedi. Blok yuvasındayken yana hareket fiziksel olarak mümkün olmadığından (komşu blokların arasından geçemez) yana kayma yalnızca blok yarıdan fazla çıktıktan sonra devreye girer; bu eşikten önce elin yana kayması yok sayılır. Eşikler sabittir (|s| ≥ 0,5 ve ekranda 44 px dik kayma); çok yavaş ya da eksene çok yakın çekişlerde blok yine ölçer dolana kadar (|s| ≥ 0,8) elle çekilir.
- Masaüstü bir oyundur; küçük dokunmatik ekranlar için tasarlanmadı (390 px genişlikte arayüz taşmaz ama kule küçük kalır, dokunmatik sürükleme ayrı ele alınmadı).
- Fizik deterministik değildir: aynı blokları çekmek her seferinde birebir aynı sonucu vermez, zaten amaçlanan da budur.

---

## Sorun giderme

- **"Kamera izni verilmedi" / kamera hiç açılmıyor** — Tarayıcının adres çubuğundaki kamera simgesinden `http://localhost:5173` için izni aç; kamerayı başka bir uygulama (Teams, Zoom vb.) kullanıyorsa kapat. İzin veremiyorsan "Kamera olmadan oyna" seçeneği oyunun tamamını açar.
- **"Kamera bulunamadı" mesajı** — Cihazda algılanan web kamerası yok; benzer şekilde örnek elle devam edebilirsin.
- **El iskeleti çizilmiyor / durum çipi "El bekleniyor" diyor** — Elini kadrajın içine, avuç ve parmaklar görünecek şekilde getir; iyi aydınlatılmış, sabit bir arka plan algılamayı belirgin biçimde iyileştirir.
- **İlk açılışta kamera birkaç saniye sürer** — Düğme "Kamera açılıyor…" yazarken MediaPipe WASM ikilisi ve el modeli yüklenir (test makinesinde yaklaşık 5 sn); sonraki açılışlar daha hızlıdır. Model hiç yüklenemezse "El takibi modeli yüklenemedi" mesajı çıkar; sayfayı yenileyip tekrar dene.
- **Opera GX'te sekme boş, koyu bir sayfada kalırsa** — Sunucu çalışıyor olsa bile tarayıcının ilk açılışı uzun sürebilir; sekmeyi yenile (`F5`) ya da adres çubuğuna `http://localhost:5173/` yazıp Enter'a bas. Kamera izni sorulduğunda el ile oynamak için "Bu seferlik izin ver" ya da "Siteyi ziyaret ederken izin ver" seçilebilir.
- **Kule açık avuçla dönmüyor** — Avucun tamamen açık ve kameraya dönük olmalı (parmaklar bitişik yumruk değil) ve kıstırma yapmamalı; ipucu çubuğu "Avucunu sağa ya da sola yatırarak kuleyi döndür" yazıyorsa döndürme etkindir. Elini çok hızlı savurmak takip sıçraması sayılır ve o kare atlanır; elini düzeltip yeniden yatırmak yeterlidir. Bu özellik yalnızca kamera açıkken El modunda çalışır.
- **Bir elimle bloğu tutarken diğer elimle kuleyi döndüremiyorum** — Blok tutan el kuleyi döndürmez (kıstırma sırasında avuç "açık" sayılmaz); döndürecek elin avucu tamamen açık, kıstırma yapmıyor ve kadrajda olmalı. İki el de görünürken ipucu çubuğu "… · diğer elinle döndür" diye hatırlatır ve döndüren elin iskeleti adaçayı tonuna döner. Tutma sürerken blok tutan elin kaybolması bloğu bırakır (başka el ortada devralmaz). Yalnızca El modu + kamera açıkken, en çok iki el izlenir.
- **Çektiğim blok yana gelmiyor / hep aynı yere düşüyor** — Blok yuvasındayken yalnızca kendi uzun ekseninde kayabilir; yana hareket için önce bloğu ölçer yarıyı geçecek kadar (|s| ≥ 0,5) ekseninde çek, sonra elini eksenden yana belirgin biçimde (ekranda ~44 px) kaydır: blok kalanını kendiliğinden çıkarır ve elini izlemeye başlar. Tamamen çıktıktan sonra (ölçer dolunca, |s| ≥ 0,8) zaten serbesttir; elini nereye götürürsen blok da oraya gelir ve bıraktığın yere düşer. Çok küçük yan hareketler (44 px altı) yok sayılır.
- **Port 5173 kullanımda** — Sunucu kendiliğinden 5174, 5175… portlarına geçer; küçük sunucu penceresindeki adresi kullan ya da pencereyi kapatıp yeniden aç.
- **Kısayol simgesi eski görünüyor** — Windows simge önbelleği yenilenene kadar birkaç saniye sürebilir; `baslat.bat` dosyasını doğrudan çalıştırmak da aynı oyunu açar.

---

## Üçüncü taraf bileşenleri

Three.js (MIT), cannon-es (MIT), MediaPipe Tasks Vision (Apache-2.0), esbuild (MIT), Playwright (Apache-2.0), Fraunces / Instrument Sans / JetBrains Mono (SIL OFL 1.1). Tümü `node_modules` ve `dist/` içinde yerel olarak bulunur; oyun çevrimdışı çalışır.
