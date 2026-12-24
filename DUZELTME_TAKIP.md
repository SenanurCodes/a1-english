# PatiLingo 20 Maddelik Düzeltme Takip Listesi

| Madde | Kategori | Açıklama | Durum | Commit | Test / Kanıt |
|---|---|---|---|---|---|
| K1 | Kritik | Gemini modellerini resmi listeden güncelle, proxy 404 mesajını düzelt, gerçek istekle doğrula | YAPILDI | `9c7cae1` | Test 14 + Canlı `POST https://patilingo.vercel.app/api/ai` HTTP 200 (`gemini-3.5-flash-lite`) |
| K2 | Kritik | `js/storage.js`: seviye testiyle açılan üniteler yenilemede kilitlenmesin (`state.placement.reach`) | YAPILDI | `c399a5a` | Test 15 (15/15, 51/51, 10/10) |
| K3 | Kritik | Hesap silmede önce re-auth, sonra bulut verisi, sonra hesap; hata olursa yerel veriyi silme | YAPILDI | `51d5eff` | Test 16 (16/16, 51/51, 10/10) |
| K4 | Kritik | `js/firebase.js`: yerel e-posta oturumu (`provider: 'email'`) yenilemede misafire düşmesin | YAPILDI | `f8c6b8c` | Test 17 (17/17, 51/51, 10/10) |
| K5 | Kritik | `widget_patilingo_word.xml`: `<View>` yerine boş `<TextView>` kullan | YAPILDI | `21af94e` | Test 18 (18/18, 51/51, 10/10) |
| K6 | Kritik | `.well-known/assetlinks.json` + Android hedef API 36 (paket adı & SHA-256 kullanıcıdan istenecek) | BENDEN BİLGİ BEKLİYOR | - | Paket adı alındı: `io.github.senanurcodes.patilingo` (hedef API 36); SHA-256 parmak izi bekleniyor |
| K7 | Kritik | `privacy.html`: Firebase'e gönderilen verileri (ad, XP, seri, ünite sayısı, maskot, lig) doğru anlat | YAPILDI | `2ecf4f5` | Test 19 (19/19, 51/51, 10/10) |
| O1 | Orta | `js/app.js`: kilitli boss'lar URL ile açılamasın (A1, A2, B1, B2) | YAPILDI | `0e440dd` | Test 20 (20/20, 51/51, 10/10) |
| O2 | Orta | `js/exercises.js`: "Dinleyemiyorum/Geç" nötr olsun, paydaya girmesin, boss enerjisi düşmesin ve yerine yeni soru gelsin | YAPILDI | `063d61f` | Test 21 (23/23, 51/51, 10/10) |
| O3 | Orta | `css/style.css`: koyu temalarda ayar çarkı ve misafir bandındaki "Giriş Yap" okunur olsun | YAPILDI | `5b063f7` | Test 22 (22/22, 51/51, 10/10) + elle doğrulama: Cyber/Midnight temada üst ayar çarkı ve Giriş Yap |
| O4 | Orta | `index.html`: eski "Gemini API anahtarı" ve "27 ünite" içeriğini kaldır | YAPILDI | `4466205` | Test 23 (23/23, 51/51, 10/10) |
| O5 | Orta | Çıkışta ilerleme başka hesaba karışmasın: yerel veriyi hesap bazında ayır, veri silme | YAPILDI | `b173e53`, `d413bde` | Test 24 (misafir taşıma + çakışmada kullanıcıya sorma, 27/27) |
| O6 | Orta | `js/storage.js` eşitleme kodu: A2, B1, B2 boss ve kilit alanlarını da taşı | YAPILDI | `8abe5b1` | Test 25 (25/25, 51/51, 10/10) |
| O7 | Orta | `api/ai.js` & `js/ai.js`: proxy kötüye kullanım çözümü öner; günlük 5 sınırı analiz & alıştırmada sayılsın | YAPILDI | `2078389` | Test 26 (26/26, 51/51, 10/10) + Origin koruması eklendi + dağıtık limit önerisi sunuldu |
| O8 | Orta | `users` ve `leagues` için `database.rules.json` taslağı yaz (yayınlama, göster) | YAPILDI (Emulator: YAPILAMADI - firebase CLI kurulu değil) | `d5d57fc`, `adceedc` | Test 27 (`streak` nesnesi + `authUid` sahipliği, yayınlanmadı) |
| D1 | Düşük | `js/app.js`: test API anahtarını ve onu yükleyen kodu kaldır | YAPILDI | `f64ff66` | Test 28 (28/28, 51/51, 10/10) |
| D2 | Düşük | `js/app.js`: kayıt, giriş ve Google düğmelerinde çift tıklamayı engelle | YAPILDI | `8e95c2f` | Test 29 (29/29, 51/51, 10/10) |
| D3 | Düşük | Sürüm numaralarını eşitle; `js/core` modülleri kullanılıyor mu raporla, silme | YAPILDI | `f79f11e` | Test 30 (30/30, 51/51, 10/10) + `2.9.67` eşitlendi + `js/core` raporu hazır |
| D4 | Düşük | Maskot 360px ekranda içeriğin ve alt menünün üstüne binmesin | YAPILDI | `7984fc3` | Test 31 (31/31, 51/51, 10/10) + elle doğrulama: 360px mobilde alt menü ve içerik kontrolü |
| D5 | Düşük | Widget kelime listesini uygulamayla eşitle; boş örnek cümleleri uydurmadan raporla | YAPILDI | D5 commit | Test 32 (32/32, 51/51, 10/10) + 719/719 kelime eşitlendi, 719/719 örnek cümle boş raporlandı |
