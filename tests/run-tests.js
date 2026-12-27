#!/usr/bin/env node
/* ============================================================
   PatiLingo - Automated Test Suite (JSDOM + Node.js)
   Tests: npm test / node tests/run-tests.js
   Loads scripts in index.html order via <script> elements.
   ============================================================ */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const SCRIPT_FILES = [
  'js/data.js',
  'js/logic.js',
  'js/storage.js',
  'js/firebase.js',
  'js/icons.js',
  'js/utils.js',
  'js/ai.js',
  'js/exercises.js',
  'js/games.js',
  'js/app.js'
];

const SCRIPT_SOURCES = SCRIPT_FILES.map(f => [f, fs.readFileSync(path.join(ROOT, f), 'utf8')]);

/* ---------- Test Suite Setup Helper ---------- */
function createEnv(options = {}) {
  const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

  const dom = new JSDOM(indexHtml, {
    url: 'https://localhost/',
    runScripts: 'dangerously',
    pretendToBeVisual: true
  });

  const { window } = dom;

  // Prompt Stubs: HTMLCanvasElement.getContext, window.scrollTo, Element.prototype.scrollIntoView, fetch
  window.HTMLCanvasElement.prototype.getContext = () => ({
    fillRect() {}, clearRect() {}, getImageData() {}, putImageData() {},
    createImageData() {}, setTransform() {}, drawImage() {}, save() {},
    fillText() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {},
    closePath() {}, stroke() {}, strokeRect() {}, arc() {}, fill() {}
  });
  // TextEncoder & TextDecoder stubs for jsdom environment
  if (!window.TextEncoder && typeof TextEncoder !== 'undefined') {
    window.TextEncoder = TextEncoder;
  }
  if (!window.TextDecoder && typeof TextDecoder !== 'undefined') {
    window.TextDecoder = TextDecoder;
  }

  window.scrollTo = () => {};
  window.Element.prototype.scrollIntoView = () => {};

  // Crypto subtle stub for jsdom
  if (!window.crypto.subtle && globalThis.crypto && globalThis.crypto.subtle) {
    try {
      Object.defineProperty(window.crypto, 'subtle', {
        value: globalThis.crypto.subtle,
        configurable: true
      });
    } catch (e) {
      window.crypto.subtle = globalThis.crypto.subtle;
    }
  }

  // Audio & Speech Synthesis stubs
  window.speechSynthesis = {
    speak() {}, cancel() {}, pause() {}, resume() {}, getVoices: () => []
  };
  window.SpeechSynthesisUtterance = function() {};
  window.Audio = function() {
    return { play: () => Promise.resolve(), pause() {} };
  };

  // Mock fetch
  if (options.fetch) {
    window.fetch = options.fetch;
  } else {
    window.fetch = () => Promise.resolve(new window.Response('{}', { status: 200 }));
  }

  // Pre-seed localStorage
  if (options.localStorage) {
    for (const [k, v] of Object.entries(options.localStorage)) {
      window.localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
    }
  }

  if (options.corruptLocalStorage) {
    window.localStorage.setItem('a1english_v1', '{bozuk json');
  }

  // Ensure timer unref so test process never hangs
  const origSetInterval = window.setInterval;
  window.setInterval = (fn, ms) => {
    const id = origSetInterval(fn, ms);
    if (id && typeof id.unref === 'function') id.unref();
    return id;
  };

  // Load scripts in index.html order via <script> elements (NO eval)
  for (const [file, code] of SCRIPT_SOURCES) {
    const scriptEl = window.document.createElement('script');
    scriptEl.textContent = code;
    window.document.body.appendChild(scriptEl);
  }

  const run = code => {
    const s = window.document.createElement('script');
    const isExpr = !code.includes(';') && !code.includes('\n');
    s.textContent = `window.__lastRunResult = (() => { ${isExpr ? 'return (' + code + ');' : code} })();`;
    window.document.body.appendChild(s);
    return window.__lastRunResult;
  };

  const runAsync = async code => {
    const s = window.document.createElement('script');
    const isExpr = !code.includes(';') && !code.includes('\n');
    s.textContent = `window.__lastRunPromise = (async () => { ${isExpr ? 'return (' + code + ');' : code} })();`;
    window.document.body.appendChild(s);
    return await window.__lastRunPromise;
  };

  return { dom, window, run, runAsync };
}

/* ---------- Test Assertions ---------- */
const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}
function eq(actual, expected, msg) {
  const a = JSON.stringify(actual), b = JSON.stringify(expected);
  if (a !== b) throw new Error(`${msg || 'eşit değil'}: beklenen ${b}, gelen ${a}`);
}
function ok(cond, msg) {
  if (!cond) throw new Error(msg || 'koşul sağlanmadı');
}

/* ============================================================
   1. Tüm JS Dosyaları Hatasız Yükleniyor
   ============================================================ */
test('1. Tüm JS dosyaları index.html sırasıyla <script> elementleri olarak hatasız yükleniyor', () => {
  const { window } = createEnv();
  ok(window.document, 'DOM penceresi başarıyla oluşturulmalı');
  ok(typeof window.router === 'function', 'app.js router fonksiyonu tanımlı olmalı');
  ok(typeof window.screenHome === 'function', 'screenHome tanımlı olmalı');
  ok(typeof window.screenReview === 'function', 'screenReview tanımlı olmalı');
  ok(typeof window.screenProgress === 'function', 'screenProgress tanımlı olmalı');
});

/* ============================================================
   2. UNITS Bütünlüğü: id'ler benzersiz, vocab boş en/tr yok
   ============================================================ */
test('2. UNITS: id\'ler benzersiz, vocab ünitelerinde boş en/tr yok', () => {
  const { run } = createEnv();
  const units = run('UNITS');
  ok(Array.isArray(units) && units.length === 97, 'Müfredatta toplam 97 ünite olmalı (A1: 27, A2: 25, B1: 22, B2: 23)');

  const ids = units.map(u => u.id);
  eq(new Set(ids).size, ids.length, 'Tüm ünite id\'leri benzersiz olmalı');

  let emptyCount = 0;
  units.filter(u => u.type === 'vocab').forEach(u => {
    ok(Array.isArray(u.words) && u.words.length > 0, `${u.id} ünitesi kelime listesine sahip olmalı`);
    u.words.forEach(w => {
      if (!w.en || !w.tr || !w.en.trim() || !w.tr.trim()) emptyCount++;
    });
  });
  eq(emptyCount, 0, 'Hiçbir vocab kelimesinde boş en/tr olmamalı');
});

/* ============================================================
   3. Soru Üreticileri: buildUnitLesson, Boss & Placement Testleri
   ============================================================ */
test('3. Soru üreticileri: buildUnitLesson, buildPlacementTest, buildA1BossTest, buildA2BossTest, buildReviewLesson', () => {
  const { run } = createEnv();

  // Her ünite için buildUnitLesson doğrulaması
  const units = run('UNITS');
  for (const u of units) {
    const qs = run(`buildUnitLesson(UNITS.find(x => x.id === "${u.id}"))`);
    ok(Array.isArray(qs) && qs.length >= 5, `${u.id} için soru üretilmeli (en az 5 soru)`);

    for (const q of qs) {
      if (q.kind === 'mc') {
        ok(Array.isArray(q.options), `${u.id} mc sorusu options dizisine sahip olmalı`);
        ok(q.options.includes(q.answer), `${u.id} mc cevabı (${q.answer}) options içinde bulunmalı`);
        eq(new Set(q.options).size, q.options.length, `${u.id} mc seçenekleri tekrarsız olmalı`);
      } else if (q.kind === 'order') {
        ok(Array.isArray(q.words) && q.answer, `${u.id} order sorusu words ve answer içermeli`);
        const wordsSorted = [...q.words].sort().join(' ');
        const answerWordsSorted = q.answer.trim().split(/\s+/).sort().join(' ');
        eq(wordsSorted, answerWordsSorted, `${u.id} order kelimeleri cevapla tam uyuşmalı`);
      }
    }
  }

  // buildPlacementTest
  const placement = run('buildPlacementTest()');
  ok(Array.isArray(placement) && placement.length >= 10, 'buildPlacementTest soruları dönmeli');

  // buildA1BossTest & buildA2BossTest
  const boss1 = run('buildA1BossTest()');
  eq(boss1.length, 15, 'buildA1BossTest tam 15 soru üretmeli');

  const boss2 = run('buildA2BossTest()');
  eq(boss2.length, 15, 'buildA2BossTest tam 15 soru üretmeli');

  const bossB1 = run('buildB1BossTest()');
  eq(bossB1.length, 15, 'buildB1BossTest tam 15 soru üretmeli');

  const bossB2 = run('buildB2BossTest()');
  eq(bossB2.length, 15, 'buildB2BossTest tam 15 soru üretmeli');

  // buildReviewLesson
  const reviewQs = run('buildReviewLesson(UNITS[0].words)');
  ok(Array.isArray(reviewQs) && reviewQs.length > 0, 'buildReviewLesson soru listesi üretmeli');
});

/* ============================================================
   4. Rotaların Hatasız Render Edilmesi (HATA 1 Doğrulaması Dahil)
   ============================================================ */
test('4. Rotalar hatasız render oluyor (review ve progress dahil)', () => {
  const { window, run } = createEnv();
  run('state.onboarded = true; state.name = "TestOgrenci";');

  const coreRoutes = [
    'home', 'learn', 'logic', 'leaderboard', 'review', 'cards/u1',
    'ai', 'progress', 'settings', 'placement', 'ai-lesson', 'boss-a1', 'boss-a2', 'boss-b1', 'boss-b2', 'auth', 'locomotive', 'trap-hunter', 'survival'
  ];

  // Temel rotaların testi
  for (const r of coreRoutes) {
    window.location.hash = '#/' + r;
    window.router();
    ok(window.document.body.innerHTML.length > 0, `${r} rotası başarıyla render olmalı`);
  }

  // Tüm 52 ünitenin lesson, cards ve grammar rotaları
  const units = run('UNITS');
  for (const u of units) {
    window.location.hash = '#/lesson/' + u.id;
    window.router();

    window.location.hash = '#/cards/' + u.id;
    window.router();

    if (u.type === 'grammar') {
      window.location.hash = '#/grammar/' + u.id;
      window.router();
    }
  }

  // HATA 1 Regresyon Kontrolü: screenReview ve screenProgress curMascot ile ReferenceError vermemeli
  window.location.hash = '#/review';
  window.router();
  const reviewHtml = window.document.getElementById('view').innerHTML;
  ok(reviewHtml.includes('Zula') || reviewHtml.includes('Tazeleme') || reviewHtml.includes('Güvende'), 'Review sayfası hatasız açılmalı');

  window.location.hash = '#/progress';
  window.router();
  const progressHtml = window.document.getElementById('view').innerHTML;
  ok(progressHtml.includes('İlerlemen') || progressHtml.includes('Analizi'), 'Progress sayfası hatasız açılmalı');

  // Yoldaş Değişimi & Canlı Modal Doğrulaması (Pamuk, Bambu, Fındık)
  run(`
    store.setMascot('cat');
    applyMascotChange('cat');
  `);
  eq(run('mascotService.getActive().id'), 'cat', 'Aktif yoldaş Pamuk (cat) olmalı');
  const catSvg = run('renderMascotStageSVG("cat", "baby", "normal")');
  ok(catSvg.includes('yarn') || catSvg.includes('Yün Yumağı'), 'Kedi SVG tüy/yün yumağı içermeli');

  run(`
    store.setMascot('panda');
    applyMascotChange('panda');
  `);
  eq(run('mascotService.getActive().id'), 'panda', 'Aktif yoldaş Bambu (panda) olmalı');
  const pandaSvg = run('renderMascotStageSVG("panda", "baby", "normal")');
  ok(pandaSvg.includes('bamboo') || pandaSvg.includes('Bambu'), 'Panda SVG bambu filizi içermeli');

  run('openMascotSelectModal()');
  const choiceRows = window.document.querySelectorAll('.mascot-choice-row');
  eq(choiceRows.length, 3, 'Yoldaş seçim modalında 3 hayvan olmalı');
  run('closeModal()');
});

/* ============================================================
   5. ai.js: 200, 429, 403, 404, NO_KEY, Alıştırma Filtreleme, aiChat Rollback
   ============================================================ */
test('5. ai.js (fetch mock): 200, 429, 403, 404 fallback, NO_KEY, json temizleme, aiChat rollback', async () => {
  // 5.1 Anahtarsız -> NO_KEY
  {
    const { runAsync } = createEnv();
    let errCode = null;
    try {
      await runAsync('gemini({ contents: [{ role: "user", parts: [{ text: "hi" }] }] })');
    } catch (e) {
      errCode = e.code;
    }
    eq(errCode, 'NO_KEY', 'Anahtar yokken NO_KEY fırlatılmalı');
  }

  // 5.2 200 Başarılı
  {
    const mockFetch = async () => new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: 'Hello from AI' }] } }]
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });

    const { run, runAsync } = createEnv({ fetch: mockFetch });
    run('state.settings.apiKey = "AIzaSyTestValidKey123"');
    const res = await runAsync('gemini({ contents: [{ role: "user", parts: [{ text: "hi" }] }] })');
    eq(res, 'Hello from AI', '200 başarılı yanıtta AI cevabı dönmeli');
  }

  // 5.3 429 -> RATE_LIMIT
  {
    const mockFetch = async () => new Response(JSON.stringify({
      error: { message: 'Quota exceeded' }
    }), { status: 429, headers: { 'Content-Type': 'application/json' } });

    const { run, runAsync } = createEnv({ fetch: mockFetch });
    run('state.settings.apiKey = "AIzaSyTestValidKey123"');
    let errCode = null;
    try {
      await runAsync('gemini({ contents: [{ role: "user", parts: [{ text: "hi" }] }] })');
    } catch (e) {
      errCode = e.code;
    }
    eq(errCode, 'RATE_LIMIT', '429 durumunda RATE_LIMIT fırlatılmalı');
  }

  // 5.4 403 -> BAD_KEY
  {
    const mockFetch = async () => new Response(JSON.stringify({
      error: { message: 'The provided API key is invalid' }
    }), { status: 403, headers: { 'Content-Type': 'application/json' } });

    const { run, runAsync } = createEnv({ fetch: mockFetch });
    run('state.settings.apiKey = "AIzaSyBadKey123"');
    let errCode = null;
    try {
      await runAsync('gemini({ contents: [{ role: "user", parts: [{ text: "hi" }] }] })');
    } catch (e) {
      errCode = e.code;
    }
    eq(errCode, 'BAD_KEY', '403 durumunda BAD_KEY fırlatılmalı');
  }

  // 5.5 404 -> Yedek modele geçiş
  {
    let triedModels = [];
    const mockFetch = async (url) => {
      const model = url.split('/models/')[1].split(':')[0];
      triedModels.push(model);
      if (model === 'gemini-2.5-flash') {
        return new Response('Not found', { status: 404 });
      }
      return new Response(JSON.stringify({
        candidates: [{ content: { parts: [{ text: 'Fallback model succeeded' }] } }]
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };

    const { run, runAsync } = createEnv({ fetch: mockFetch });
    run('state.settings.apiKey = "AIzaSyKey123"');
    run('state.settings.model = "gemini-2.5-flash"');
    const res = await runAsync('gemini({ contents: [{ role: "user", parts: [{ text: "hi" }] }] })');
    eq(res, 'Fallback model succeeded', '404 sonrası yedek modele geçerek başarılı olmalı');
    ok(triedModels.length >= 2, 'En az iki model denenmiş olmalı');
  }

  // 5.6 aiGenerateExercises bozuk soruları eler ve ```json sarmalını temizler
  {
    const rawAiOutput = '```json\n{\n  "title": "A1 Pratik",\n  "questions": [\n    { "t": "mc", "q": "I ___ a doctor.", "o": ["am", "is", "are"], "a": "am", "h": "to be" },\n    { "t": "mc", "q": "Bozuk soru", "o": ["x", "y"], "a": "z" },\n    { "t": "order", "s": "I like cats", "tr": "Kedileri severim" },\n    { "t": "mc", "q": "She ___ happy.", "o": ["is", "are"], "a": "is" }\n  ]\n}\n```';

    const mockFetch = async () => new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: rawAiOutput }] } }]
    }), { status: 200 });

    const { run, runAsync } = createEnv({ fetch: mockFetch });
    run('state.settings.apiKey = "AIzaSyKey123"');
    const ex = await runAsync('aiGenerateExercises("Selamlaşma")');
    eq(ex.title, 'A1 Pratik');
    eq(ex.questions.length, 3, 'Bozuk soru (cevabı seçeneklerde olmayan) elenmeli, 3 geçerli soru kalmalı');
  }

  // 5.7 aiChat hata verirse geçmişi geri alır (rollback)
  {
    const mockFetch = async () => new Response('Internal error', { status: 500 });
    const { run, runAsync } = createEnv({ fetch: mockFetch });
    run('state.settings.apiKey = "AIzaSyKey123"');
    run('state.chat = [{ role: "user", text: "Önceki mesaj" }]');
    let chatFailed = false;
    try {
      await runAsync('aiChat("Hatalı mesaj")');
    } catch (e) {
      chatFailed = true;
    }
    ok(chatFailed, 'aiChat hata fırlatmalı');
    const chatLen = run('state.chat.length');
    eq(chatLen, 1, 'Hata anında eklenen son kullanıcı mesajı geri alınmalı (rollback)');
  }

  // 5.8 AI Öğretmen Anahtar Kurulumu, Yenileme Sonrası Kalıcılık ve Mevcut Anahtarı Güncelleme (Replace)
  {
    const { window, run } = createEnv();
    run('state.onboarded = true; state.name = "TestOgrenci";');
    window.location.hash = '#/ai';
    window.router();

    // A. İlk kurulum: Anahtarı gir ve kaydet
    const keyIn = window.document.getElementById('keyIn');
    ok(keyIn, 'İlk kurulum ekranında #keyIn inputu bulunmalı');
    keyIn.value = 'AIzaSyFirstSetupKey12345';
    const saveKeyBtn = window.document.getElementById('saveKey');
    ok(saveKeyBtn, '#saveKey butonu bulunmalı');
    saveKeyBtn.click();

    eq(run('getApiKey()'), 'AIzaSyFirstSetupKey12345', 'Kaydedilen anahtar getApiKey() ile dönmeli');
    ok(run('hasAI()'), 'hasAI() true olmalı');

    // B. Sayfa yenilense bile (refresh persistence) anahtar kalıcı olmalı
    const savedLocal = JSON.parse(window.localStorage.getItem('a1english_v2'));
    eq(savedLocal.settings.apiKey, 'AIzaSyFirstSetupKey12345', 'localStorage settings.apiKey kalıcı olmalı');

    // C. Mevcut anahtarı güncelleme (Replace an existing key)
    window.location.hash = '#/ai';
    window.router();
    const updateForm = window.document.getElementById('updateKeyForm');
    ok(updateForm, '#updateKeyForm görünür olmalı');
    const newKeyIn = window.document.getElementById('newKeyIn');
    ok(newKeyIn, '#newKeyIn inputu bulunmalı');
    eq(newKeyIn.value, 'AIzaSyFirstSetupKey12345', 'Mevcut anahtar #newKeyIn inputunda dolu gelmeli');

    newKeyIn.value = 'AIzaSyUpdatedReplacementKey99999';
    const updateKeyBtn = window.document.getElementById('updateKeyBtn');
    ok(updateKeyBtn, '#updateKeyBtn bulunmalı');
    updateKeyBtn.click();

    eq(run('getApiKey()'), 'AIzaSyUpdatedReplacementKey99999', 'Güncellenen anahtar eski anahtarın yerini almalı');
    const updatedLocal = JSON.parse(window.localStorage.getItem('a1english_v2'));
    eq(updatedLocal.settings.apiKey, 'AIzaSyUpdatedReplacementKey99999', 'localStorage yeni anahtarla güncellenmeli');

    // D. Ayarlar sayfasında anahtar güncelleme
    window.location.hash = '#/settings';
    window.router();
    const setKeyInput = window.document.getElementById('setKey');
    ok(setKeyInput, 'Ayarlar sayfasında #setKey inputu bulunmalı');
    setKeyInput.value = 'AIzaSyThirdKeyFromSettings77777';
    const updateKeySettingsBtn = window.document.getElementById('updateKeySettingsBtn');
    ok(updateKeySettingsBtn, 'Ayarlar sayfasında #updateKeySettingsBtn bulunmalı');
    updateKeySettingsBtn.click();
    eq(run('getApiKey()'), 'AIzaSyThirdKeyFromSettings77777', 'Ayarlar üzerinden de anahtar başarıyla güncellenmeli');
  }
});

/* ============================================================
   6. Auth: Doğrulama & Yalnızca Firebase (Ağ/Firebase Hatasında Yerel Hesap Açmaz)
   ============================================================ */
test('6. Auth: Geçersiz e-posta/şifre reddi ve Firebase yokken/ağ hatasında yerel hesap açmama + misafir önerisi', async () => {
  const { run, runAsync } = createEnv();

  // 6.1 Geçersiz e-posta
  let err = null;
  try {
    await runAsync('authService.registerWithEmail("gecersiz-email", "123456")');
  } catch (e) { err = e.message; }
  ok(err && err.includes('geçerli bir e-posta'), 'Geçersiz e-posta reddedilmeli');

  // 6.2 Kısa şifre
  err = null;
  try {
    await runAsync('authService.registerWithEmail("valid@test.com", "12345")');
  } catch (e) { err = e.message; }
  ok(err && err.includes('en az 6 karakter'), '6 karakterden kısa şifre reddedilmeli');

  // 6.3 Boş şifre ile giriş
  err = null;
  try {
    await runAsync('authService.signInWithEmail("valid@test.com", "")');
  } catch (e) { err = e.message; }
  ok(err && err.includes('şifreni gir'), 'Boş şifreyle giriş reddedilmeli');

  // 6.4 Firebase yokken kayıt yerel hesap açmamalı, Türkçe hata ve misafir seçeneği sunmalı
  let regErr = null;
  try {
    await runAsync('authService.registerWithEmail("sena@test.com", "dogruSifre123", "Sena")');
  } catch (e) { regErr = e; }
  ok(regErr && /misafir/i.test(regErr.message), 'Firebase yokken Türkçe hata ve misafir önerisi verilmeli');
  eq(regErr && regErr.canContinueAsGuest, true, 'Hata nesnesi canContinueAsGuest=true taşımalı');
  eq(run('state.auth.isGuest'), true, 'Yerel hesap açılmamalı, kullanıcı misafir kalmalı');
  eq(run('localStorage.getItem("patilingo_local_accounts")'), null, 'patilingo_local_accounts oluşturulmamalı');

  // 6.5 Ağ hatasında giriş yerel hesaba düşmemeli
  run(`
    window.firebase = { apps: [{}], auth: () => ({}) };
    authService.auth = {
      signInWithEmailAndPassword: async () => { const e = new Error('Network'); e.code = 'auth/network-request-failed'; throw e; }
    };
  `);
  let netErr = null;
  try {
    await runAsync('authService.signInWithEmail("sena@test.com", "dogruSifre123")');
  } catch (e) { netErr = e; }
  ok(netErr && /misafir/i.test(netErr.message), 'Ağ hatasında Türkçe hata ve misafir önerisi verilmeli');
  eq(netErr && netErr.canContinueAsGuest, true, 'Ağ hatasında canContinueAsGuest=true olmalı');
  eq(run('state.auth.isGuest'), true, 'Ağ hatasında yerel hesaba düşülmemeli');
});

/* ============================================================
   7. XSS Güvenliği: esc() ve md() Güvenli Çıktı
   ============================================================ */
test('7. XSS: esc() ve md() script/onerror etiketlerini nötralize eder', () => {
  const { run } = createEnv();

  // esc() testleri
  const escapedScript = run('esc("<script>alert(1)</script>")');
  ok(!escapedScript.includes('<script>'), 'esc() script etiketini etkisiz kılmalı');
  ok(escapedScript.includes('&lt;script&gt;'), 'esc() html varlıklarına dönüştürmeli');

  const escapedOnerror = run('esc("<img src=x onerror=alert(1)>")');
  ok(!escapedOnerror.includes('<img'), 'esc() img tagını kaçırmalı');

  // md() testleri
  const mdScript = run('md("<script>alert(\'xss\')</script>")');
  ok(!mdScript.includes('<script>'), 'md() script etiketlerini render etmemeli');

  const mdOnerror = run('md("<img src=x onerror=alert(1)>")');
  ok(!mdOnerror.includes('<img') || !mdOnerror.includes('onerror'), 'md() onerror niteliğini yürütmemeli');

  const mdJsLink = run('md("[zararlı](javascript:alert(1))")');
  ok(!mdJsLink.includes('href="javascript:'), 'md() javascript: link protokolünü filtrelemeli');
});

/* ============================================================
   8. Bozuk LocalStorage: '{bozuk json' İle Çökmeden Açılma
   ============================================================ */
test('8. Bozuk localStorage (\'{bozuk json\') ile uygulama çökmeden varsayılan duruma döner', () => {
  const { window, run } = createEnv({ corruptLocalStorage: true });
  const schema = run('store.state.schemaVersion');
  eq(schema, 1, 'Bozuk localStorage sonrasında schemaVersion 1 olmalı');
  const xp = run('store.state.xp');
  eq(xp, 0, 'Bozuk localStorage sonrasında XP sıfırlanmış varsayılan state olmalı');

  window.location.hash = '#/home';
  window.router();
  ok(window.document.body.innerHTML.includes('PatiLingo'), 'Bozuk veride de arayüz başarıyla açılmalı');
});

/* ============================================================
   9. QA & Güvenlik Güçlendirmesi Doğrulaması (Kıdemli QA Raporu)
   ============================================================ */
test('9. QA & Güvenlik: Lig özyineleme koruması, Stored XSS filtreleme, TDZ göçü, 0/0 NaN önleme, Boss replay kontrolü', () => {
  const { window, run } = createEnv();

  // A. 0/0 Sıfıra bölme ve NaN kontrolü
  const pctZero = run('recordUnitResult("u1", 0, 0)');
  eq(pctZero, 0, '0/0 sonucu 0 dönmeli, NaN olmamalı');
  const u1Stat = run('store.state.units.u1');
  ok(Number.isFinite(u1Stat.best) && !isNaN(u1Stat.best), 'unit.best NaN olmamalı');

  // B. Türk tuzağı sınıflandırıcısı false-positive kontrolü
  const trapName = run('classifyTurkishTrap({ given: "name", correct: "apple", q: "Elma" })');
  ok(trapName.trap !== 'extra_be', '"name" kelimesi n-am-e içinde am geçiyor diye extra_be olmamalı');

  const trapThis = run('classifyTurkishTrap({ given: "this is my car", correct: "this is my car", q: "Bu benim arabam" })');
  ok(trapThis.trap !== 'extra_be', '"this" kelimesi th-is içinde is geçiyor diye extra_be olmamalı');

  // C. Boss replay ödülü koruması
  const initialXP = run('store.state.xp');
  run('store.passA1Boss()');
  const passedXP1 = run('store.state.xp');
  eq(passedXP1, initialXP + 200, 'İlk A1 Boss geçişinde 200 XP verilmeli');

  run('store.passA1Boss()');
  const passedXP2 = run('store.state.xp');
  eq(passedXP2, passedXP1 + 25, 'A1 Boss tekrarında tam 200 XP yerine pratik ödülü (25 XP) verilmeli');

  // D. Stored XSS ve Zararlı Avatar Filtrelemesi
  const maliciousMember = run(`
    return normalizeLeagueMember({
      id: "hacker123",
      name: "<b>Hacker</b><script>alert(1)</script>",
      avatar: "<img src=x onerror=alert('xss')>",
      xp: 999999999
    }, false);
  `);
  ok(!maliciousMember.avatar.includes('<'), 'normalizeLeagueMember zararlı avatar etiketini temizlemeli');
  eq(maliciousMember.avatar, '🧑', 'Zararlı avatar güvenli yedek emojisine dönmeli');
  ok(!maliciousMember.name.includes('<') && !maliciousMember.name.includes('>'), 'normalizeLeagueMember isimdeki HTML taglarını temizlemeli');
  ok(maliciousMember.xp <= 2000000, 'Aşırı yüksek XP üst sınıra indirgenmeli');

  // E. Lig Odasında gainXP Sonsuz Özyineleme (Maximum Call Stack) Koruması
  run(`
    store.state.leagueRoomId = 'test_room_123';
    store.save();
    store.gainXP(10);
  `);
  const currentXP = run('store.state.xp');
  ok(currentXP >= passedXP2 + 10, 'Lig odasında gainXP özyinelemeye girmeden başarıyla çalışmalı');

  // F. Çoklu Ünite Kelime Göçü (TDZ ReferenceError olmadan)
  run(`
    const id1 = UNITS[0].id;
    const id2 = UNITS[2].id;
    const id3 = UNITS[3].id;
    store.state.units[id1] = { done: true, best: 100 };
    store.state.units[id2] = { done: true, best: 85 };
    store.state.units[id3] = { done: true, best: 90 };
    store.save();
    migrateCompletedUnitsWords();
  `);
  const wordKeys = run('Object.keys(store.state.words)');
  ok(wordKeys.length >= 100, 'Tüm tamamlanmış ünitelerin kelimeleri (100+) TDZ takılmadan Kutu 1\'e taşınmalı');
});

/* ============================================================
   10. Yeni Nesil Oyun Modları: Lokomotif, Tuzak Avcısı, Hayatta Kalma
   ============================================================ */
test('10. Oyun Modları: Lokomotif SVO yapbozu, Tuzak Avcısı arcade ve Hayatta Kalma Haritası', () => {
  const { window, run } = createEnv();

  // A. Lokomotif Veritabanı ve Mekaniği
  const locoPuzzles = run('LOCOMOTIVE_PUZZLES');
  ok(Array.isArray(locoPuzzles) && locoPuzzles.length >= 5, 'En az 5 seviye lokomotif bulmacası bulunmalı');
  for (const p of locoPuzzles) {
    ok(p.wagons.length >= 3, 'Her bulmacada en az 3 vagon olmalı (Özne, Yüklem, Nesne)');
    ok(p.correctOrder.length === p.wagons.length, 'Doğru sıra vagon sayısıyla eşleşmeli');
  }

  // B. Tuzak Avcısı Veritabanı
  const traps = run('TRAP_HUNTER_DATABASE');
  ok(Array.isArray(traps) && traps.length >= 8, 'En az 8 adet Türk düşünce tuzağı olmalı');
  for (const t of traps) {
    ok(t.trapIndex >= 0 && t.trapIndex < t.sentence.length, 'Tuzak indeksi cümle uzunluğu içinde olmalı');
    ok(t.tip && t.tip.length > 5, 'Tuzak ipucu ve açıklaması bulunmalı');
  }

  // C. Hayatta Kalma Haritası Görevleri
  const quests = run('SURVIVAL_QUESTS');
  ok(Array.isArray(quests) && quests.length >= 4, 'En az 4 hayatta kalma görevi olmalı');
  for (const q of quests) {
    ok(q.objectives.length >= 2, 'Her görevde en az 2 hedef bulunmalı');
    ok(q.starterMsg && q.starterMsg.length > 10, 'Görev başlangıç mesajı olmalı');
  }

  // D. Ekranların Render Doğrulaması
  run('state.onboarded = true; state.name = "TestOgrenci";');
  window.location.hash = '#/locomotive';
  window.router();
  const locoHtml = window.document.getElementById('view').innerHTML;
  ok(locoHtml.includes('Lokomotif') && locoHtml.includes('Vagon'), 'Lokomotif ekranı başarıyla render edilmeli');

  window.location.hash = '#/trap-hunter';
  window.router();
  const trapHtml = window.document.getElementById('view').innerHTML;
  ok(trapHtml.includes('Arcade') && (trapHtml.includes('Tuzak') || trapHtml.includes('Avcısı')), 'Tuzak Avcısı ekranı başarıyla render edilmeli');

  window.location.hash = '#/survival';
  window.router();
  const survivalHtml = window.document.getElementById('view').innerHTML;
  ok(survivalHtml.includes('Hayatta Kalma') && survivalHtml.includes('Heathrow'), 'Hayatta Kalma Haritası başarıyla render edilmeli');
});


/* ============================================================
   11. E2E User-Flow: Landing Hero Transition & Simulator Example Switching
   ============================================================ */
test('11. User-Flow: Landing hero aksiyonu ve Dil Mantığı simülatör örnek geçişleri', () => {
  const { window, run } = createEnv();

  // Test 1: Enter setup from the landing page hero action
  const state = run('state');
  state.onboarded = false;
  window.location.hash = '#/onboarding';
  window.router();

  const heroSection = window.document.getElementById('landingHeroSection');
  ok(heroSection, 'Landing Hero bölümü (#landingHeroSection) sayfada bulunmalı');
  const heroStartBtn = window.document.getElementById('landingHeroStartBtn');
  ok(heroStartBtn, 'Landing Hero Başlat butonu (#landingHeroStartBtn) bulunmalı');
  const setupCard = window.document.getElementById('onboardSetupCard');
  ok(setupCard, 'Kişiselleştirme kartı (#onboardSetupCard) bulunmalı');

  // Hero başlat aksiyonunu tetikle
  heroStartBtn.click();
  const nameIn = window.document.getElementById('nameIn');
  ok(nameIn, 'İsim input alanı (#nameIn) mevcut olmalı');
  nameIn.value = 'TestKullanici';

  const zeroBtn = window.document.getElementById('zeroBtn');
  ok(zeroBtn, 'Hemen Başla butonu (#zeroBtn) bulunmalı');
  zeroBtn.click();

  ok(state.onboarded === true, 'Kişiselleştirme sonrası onboarded=true olmalı');

  // Test 2: Open another simulator example & switch away from Örnek 3
  window.location.hash = '#/logic?example=3';
  window.router();

  let trText = window.document.getElementById('locoTrText')?.textContent || '';
  let enText = window.document.getElementById('locoEnFull')?.textContent || '';
  ok(trText.includes("Sarah yarın Londra"), 'Örnek 3 Türkçe cümlesi Sarah olmalı: ' + trText);
  ok(enText.includes("Sarah will fly to London"), 'Örnek 3 İngilizce cümlesi Sarah olmalı: ' + enText);

  // Şimdi Örnek 1'e geç (Örnek 3'ten başka bir örneğe geçiş)
  const ex1Btn = window.document.getElementById('loco-example-1');
  ok(ex1Btn, 'Örnek 1 butonu (#loco-example-1) bulunmalı');
  ex1Btn.click();

  trText = window.document.getElementById('locoTrText')?.textContent || '';
  enText = window.document.getElementById('locoEnFull')?.textContent || '';
  ok(!trText.includes("Sarah yarın Londra"), 'Örnek 1 seçilince Sarah cümlesi KALKMALI: ' + trText);
  ok(trText.includes("Ben dün kafede"), 'Örnek 1 cümlesi görünmeli: ' + trText);
  ok(enText.includes("I drank coffee"), 'Örnek 1 İngilizce cümlesi görünmeli: ' + enText);
  ok(ex1Btn.classList.contains('active'), 'Örnek 1 butonu active class almalı');

  // Örnek 2'ye geç
  const ex2Btn = window.document.getElementById('loco-example-2');
  ok(ex2Btn, 'Örnek 2 butonu (#loco-example-2) bulunmalı');
  ex2Btn.click();

  trText = window.document.getElementById('locoTrText')?.textContent || '';
  enText = window.document.getElementById('locoEnFull')?.textContent || '';
  ok(trText.includes("Biz her sabah"), 'Örnek 2 cümlesi görünmeli: ' + trText);
  ok(enText.includes("We run in the park"), 'Örnek 2 İngilizce cümlesi görünmeli: ' + enText);
});

/* ============================================================
   12. Güvenlik Sıkılaştırma: Path Traversal, Prototype Pollution, Account Deletion
   ============================================================ */
test('12. Güvenlik: Lig oda kodu doğrulaması, import/sync sınırları ve hesap silme uyarısı', async () => {
  const { run, runAsync } = createEnv();

  // 12.1 Geçersiz / path traversal içeren lig oda kodları reddedilmeli
  let roomErr = null;
  try {
    await runAsync('joinCloudLeague("../users")');
  } catch (e) {
    roomErr = e.message;
  }
  ok(roomErr && roomErr.includes('Geçersiz lig kodu'), 'Path traversal lig kodu reddedilmeli');

  let badCharErr = null;
  try {
    await runAsync('joinCloudLeague("room_abc$#/")');
  } catch (e) {
    badCharErr = e.message;
  }
  ok(badCharErr && badCharErr.includes('Geçersiz lig kodu'), 'Özel karakterli lig kodu reddedilmeli');

  // 12.2 importState: prototype pollution ve sınır dışı XP koruması
  run(`
    const malicious = JSON.parse('{"xp": -500, "name": "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", "units": {"__proto__": {"polluted": true}, "u1": {"best": 999}}, "daily": {"constructor": 50}}');
    store.importState(malicious);
  `);
  const st = run('state');
  ok(!({}).polluted, 'Object.prototype kirlenmemeli');
  eq(st.xp, 0, 'Negatif XP 0 olarak sınırlandırılmalı');
  ok(st.name.length <= 24, 'İsim 24 karakterle sınırlandırılmalı');
  eq(st.units.u1.best, 100, 'Ünite skoru 100 ile sınırlandırılmalı');

  // 12.3 deleteCurrentAccount: Firebase requires-recent-login hatasını yutmamalı
  let delCode = null;
  try {
    await runAsync(`
      authService.auth = {
        currentUser: {
          uid: 'uid_test_1',
          delete: async () => { const e = new Error('Recent login required'); e.code = 'auth/requires-recent-login'; throw e; }
        },
        signOut: async () => {}
      };
      return authService.deleteCurrentAccount();
    `);
  } catch (e) {
    delCode = e.code || e.message;
  }
  ok(String(delCode).includes('requires-recent-login') || String(delCode).includes('tekrar giriş'), 'requires-recent-login hatası kullanıcıya iletilmeli');
});

/* ============================================================
   13. Sıkı Giriş & 2 Aşamalı Karşılama Kapısı (Misafir Sızıntısı Koruması)
   ============================================================ */
test('13. Giriş Kapısı: 2 aşamalı karşılama, boş alan engeli, misafir sızıntısı ve eski kayıt temizliği', async () => {
  // 13.1 Eski sürümden kalan hatalı misafir kaydı (onboarded:true, name:'Öğrenci', xp:0) otomatik sıfırlanmalı
  {
    const { window, run } = createEnv({
      localStorage: {
        a1english_v1: JSON.stringify({ onboarded: true, name: 'Öğrenci', xp: 0, units: {}, auth: { isGuest: true } })
      }
    });
    window.location.hash = '#/home';
    window.router();
    eq(run('state.onboarded'), false, 'Hatalı eski Öğrenci misafir kaydı otomatik onboarded=false yapılmalı');
    const hero = window.document.getElementById('landingHeroSection');
    const setup = window.document.getElementById('onboardSetupCard');
    ok(hero && hero.style.display !== 'none', 'Adım 1 (Giriş/Misafir seçimi) görünür olmalı');
    ok(setup && setup.style.display === 'none', 'Adım 2 (Profil/Başla) ilk açılışta gizli olmalı');
  }

  // 13.2 onboarded=false iken #/home, #/progress, #/placement doğrudan açılamamalı
  {
    const { window, run } = createEnv();
    for (const blocked of ['home', 'progress', 'learn', 'placement']) {
      window.location.hash = '#/' + blocked;
      window.router();
      ok(window.document.getElementById('landingHeroSection'), blocked + ' rotası onboarding olmadan engellenmeli');
    }

    // 13.3 Giriş modalı boş alan doğrulaması + Misafir Modunda Kal butonu çalışma alanına atmamalı
    await new Promise(r => setTimeout(r, 20));
    window.document.getElementById('onboardAuthBtn').click();
    const modalErr = window.document.getElementById('modalAuthError');
    await window.document.getElementById('modalEmailLoginBtn').onclick();
    ok(modalErr && modalErr.style.display === 'block', 'Boş e-posta ile Giriş Yap kırmızı hata göstermeli');
    await window.document.getElementById('modalEmailRegBtn').onclick();
    ok(modalErr && modalErr.style.display === 'block', 'Boş ad/e-posta ile Kayıt Ol kırmızı hata göstermeli');

    window.document.getElementById('modalGuestBtn').click();
    eq(run('state.onboarded'), false, 'Misafir Modunda Kal onboarded=true yapmamalı');
    const setup = window.document.getElementById('onboardSetupCard');
    ok(setup && setup.style.display !== 'none', 'Misafir Modunda Kal Adım 2 profil ekranını açmalı');

    // 13.4 Adım 2'de boş isimle Sıfırdan Başla ve Seviye Testi engellenmeli
    const nameIn = window.document.getElementById('nameIn');
    const nameErr = window.document.getElementById('onboardNameError');
    nameIn.value = '';
    window.document.getElementById('zeroBtn').click();
    eq(run('state.onboarded'), false, 'Boş isimle Sıfırdan Başla içeri almamalı');
    ok(nameErr && nameErr.style.display === 'block', 'Boş isimde kırmızı uyarı kutusu çıkmalı');

    nameIn.value = '   ';
    window.document.getElementById('placeBtn').click();
    eq(run('state.onboarded'), false, 'Boşluk isimle Seviye Testi başlamamalı');

    // 13.5 Geçerli isimle Seviye Testi açılmalı ve Fındık gizli kalmalı
    nameIn.value = 'Deneme';
    window.document.getElementById('placeBtn').click();
    window.router();
    eq(window.location.hash, '#/placement', 'Geçerli isimle Seviye Testi başlamalı');
    const shRoot = window.document.getElementById('shimeji-root');
    ok(!shRoot || shRoot.style.display === 'none', 'Seviye Testi sırasında maskot gizli olmalı');
  }
});

/* ============================================================
   14. K1: Güncel Gemini modelleri ve Proxy 404 hata mesajı
   ============================================================ */
test('14. K1: Kapanmış 1.5/2.0 modelleri kaldırılmış olmalı ve Proxy 404 API anahtarı istememeli', async () => {
  // 14.1 api/ai.js, js/ai.js, js/storage.js, js/app.js içinde kapanmış 1.5/2.0 modelleri olmamalı ve varsayılan 2.5-flash olmamalı
  const apiAiSrc = fs.readFileSync(path.join(ROOT, 'api/ai.js'), 'utf8');
  const jsAiSrc = fs.readFileSync(path.join(ROOT, 'js/ai.js'), 'utf8');
  const storageSrc = fs.readFileSync(path.join(ROOT, 'js/storage.js'), 'utf8');
  const appSrc = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');

  for (const [fname, content] of [['api/ai.js', apiAiSrc], ['js/ai.js', jsAiSrc], ['js/storage.js', storageSrc], ['js/app.js', appSrc]]) {
    ok(!/gemini-1.5-|gemini-2.0-/.test(content), fname + ' içinde kapanmış gemini-1.5 veya gemini-2.0 modeli kalmamalı');
  }
  ok(!/model:s*'gemini-2.5-flash'/.test(storageSrc), 'js/storage.js varsayılan modeli kapanmış gemini-2.5-flash olmamalı');
  ok(apiAiSrc.includes('gemini-3.5-flash-lite'), 'api/ai.js resmi güncel model gemini-3.5-flash-lite içermeli');

  // 14.2 Proxy 404 döndüğünde hata mesajında API anahtarı istenmemeli
  const mockFetch404 = async () => new Response(JSON.stringify({ error: { message: 'Not Found' } }), { status: 404 });
  const { run, runAsync } = createEnv({ fetch: mockFetch404 });
  run('state.settings.apiKey = ""');
  run('window.PATILINGO_AI_PROXY_URL = "/api/ai"');
  let errMsg = '';
  try {
    await runAsync('gemini({ contents: [{ role: "user", parts: [{ text: "hi" }] }] })');
  } catch (e) {
    errMsg = e.message || '';
  }
  ok(errMsg.length > 0, 'Proxy 404 durumunda hata fırlatılmalı');
  ok(!/api anahtar/i.test(errMsg), 'Proxy 404 hata mesajı kullanıcıdan API anahtarı istememeli, gelen: ' + errMsg);
});

/* ============================================================
   15. K2: Seviye testiyle açılan üniteler yenilemede kilitlenmemeli
   ============================================================ */
test('15. K2: state.placement.reach yenilemede unlockedUpTo değerini korumalı', () => {
  const { run } = createEnv({
    localStorage: {
      a1english_v1: JSON.stringify({
        schemaVersion: 1,
        onboarded: true,
        name: 'SeviyeTesti',
        unlockedUpTo: 20,
        placement: { at: Date.now(), score: 11, pct: 73, reach: 20, total: 15 },
        units: {}
      })
    }
  });
  eq(run('state.unlockedUpTo'), 20, 'Seviye testiyle açılan 20. ünite yenilemede korunmalı');
  eq(run('isUnlocked(20)'), true, '20. ünite yenilemede hâlâ açık olmalı');
});

/* ============================================================
   16. K3: Hesap silme sırası (re-auth -> bulut -> hesap) ve hata halinde yerel veri koruması
   ============================================================ */
test('16. K3: Hesap silme önce re-auth, sonra bulut, sonra hesap silmeli; hata olursa yerel veri silinmemeli', async () => {
  // 16.1 Sıra kontrolü: reauth -> cloud -> delete
  {
    const { run, runAsync } = createEnv();
    run('state.onboarded = true; state.name = "Silinecek"; state.xp = 250; saveState();');
    const order = await runAsync(`
      const log = [];
      window.getFirebaseDatabase = () => ({
        ref: (path) => ({
          remove: async () => { log.push('cloud:' + path); }
        })
      });
      authService.provider = { providerId: 'google.com' };
      authService.auth = {
        currentUser: {
          uid: 'uid_k3_order',
          email: 'k3@test.com',
          providerData: [{ providerId: 'google.com' }],
          reauthenticateWithPopup: async () => { log.push('reauth'); },
          delete: async () => { log.push('delete'); }
        },
        signOut: async () => { log.push('signOut'); }
      };
      await authService.deleteCurrentAccount();
      return log;
    `);
    eq(order[0], 'reauth', 'İlk adım yeniden kimlik doğrulama (reauth) olmalı');
    ok(order[1] && order[1].startsWith('cloud:users/uid_k3_order'), 'İkinci adım bulut verisi silme olmalı');
    eq(order[2], 'delete', 'Üçüncü adım Firebase hesap silme olmalı');
  }

  // 16.2 Bulut silme hatasında hesap silinmemeli ve UI yerel veriyi temizlememeli
  {
    const { window, run } = createEnv();
    run('state.onboarded = true; state.name = "Korunan"; state.xp = 300; saveState();');
    window.confirm = () => true;
    run(`
      authService.deleteCurrentAccount = async () => {
        throw new Error('Bulut silme hatası');
      };
    `);
    window.__patilingoAppStarted = true;
    window.location.hash = '#/settings';
    window.router();
    const delBtn = window.document.getElementById('deleteAccountBtn');
    ok(delBtn, '#deleteAccountBtn mevcut olmalı');
    await delBtn.onclick();
    eq(run('state.xp'), 300, 'Hata olduğunda yerel XP silinmemeli');
    eq(run('state.name'), 'Korunan', 'Hata olduğunda yerel ad silinmemeli');
  }
});

/* ============================================================
   17. Eski Yerel E-posta Hesaplarının Misafir Profiline Güvenli Taşınması (Tekli, Çakışmalı, Çoklu)
   ============================================================ */
test('17. Eski yerel hesap taşıma: misafire taşıma, misafir çakışmasında sorma, çoklu hesapta seçim ve şifre özetlerini sonra temizleme', async () => {
  // 17.1 Tek yerel hesap -> misafir profiline otomatik taşınır, şifre özeti temizlenir, ilk Firebase girişte BİR KEZ aktarılır
  {
    const env1 = createEnv({
      localStorage: {
        patilingo_local_accounts: JSON.stringify({
          'ali@yerel.test': { uid: 'u_ali_1', email: 'ali@yerel.test', displayName: 'Ali', salt: 's1', passHash: 'hash1' }
        }),
        a1english_v1: JSON.stringify({
          schemaVersion: 1,
          onboarded: true,
          name: 'Ali',
          xp: 320,
          units: { greetings: { done: true, best: 100, attempts: 1, correct: 10, total: 10 } },
          auth: { isGuest: false, provider: 'email', user: { uid: 'u_ali_1', email: 'ali@yerel.test', displayName: 'Ali' } }
        })
      }
    });
    eq(env1.run('state.auth.isGuest'), true, 'Eski yerel oturum misafir profiline taşınmış olmalı');
    eq(env1.run('state.xp'), 320, 'Eski yerel hesabın 320 XP ilerlemesi misafirde korunmalı');
    eq(env1.run('Boolean(state.units.greetings && state.units.greetings.done)'), true, 'Ünite ilerlemesi misafire taşınmalı');
    eq(env1.run('localStorage.getItem("patilingo_local_accounts")'), null, 'Taşıma başarılı olunca şifre özetleri temizlenmeli');

    // İlk Firebase girişte hesaba BİR KEZ aktarılmalı; çıkış -> B 0 XP olmalı
    env1.run(`store.setAuth({ uid: 'fb_ali', email: 'ali@fb.test', displayName: 'Ali' }, false, 'firebase');`);
    eq(env1.run('state.xp'), 320, 'Misafirdeki 320 XP ilk Firebase hesabına taşınmalı');
    await env1.runAsync('authService.logout()');
    env1.run(`store.setAuth({ uid: 'fb_b', email: 'b@fb.test', displayName: 'B' }, false, 'firebase');`);
    eq(env1.run('state.xp'), 0, 'İkinci Firebase hesabı 0 XP başlamalı');
  }

  // 17.2 Misafirde zaten ilerleme varsa kullanıcıya sor; iptal ederse şifre özetini temizleme; onaylarsa birleştir ve temizle
  {
    const env2 = createEnv();
    env2.run(`
      localStorage.setItem('a1english_v2_profile_guest', JSON.stringify({
        ...defaultState(), onboarded: true, name: 'Misafir', xp: 120,
        units: { numbers: { done: true, best: 90, attempts: 1, correct: 9, total: 10 } }
      }));
      localStorage.setItem('patilingo_local_accounts', JSON.stringify({
        'eski@yerel.test': { uid: 'u_eski_2', email: 'eski@yerel.test', displayName: 'Eski', salt: 's2', passHash: 'hash2' }
      }));
      localStorage.setItem('a1english_v2_profile_u_eski_2', JSON.stringify({
        ...defaultState(), onboarded: true, name: 'Eski', xp: 250,
        units: { greetings: { done: true, best: 100, attempts: 1, correct: 10, total: 10 } }
      }));
    `);

    const declined = env2.run('authService.migrateLegacyLocalAccounts({ confirmMerge: () => false })');
    eq(declined.migrated, false, 'Kullanıcı birleştirmeyi reddedince taşıma iptal edilmeli');
    ok(Boolean(env2.run('localStorage.getItem("patilingo_local_accounts")')), 'Taşıma iptal edildiyse şifre özetleri henüz silinmemeli');

    const accepted = env2.run('authService.migrateLegacyLocalAccounts({ confirmMerge: () => true })');
    eq(accepted.migrated, true, 'Kullanıcı onaylayınca taşıma başarılı olmalı');
    eq(env2.run('state.xp'), 250, 'Birleştirme sonrası en yüksek XP (250) korunmalı');
    eq(env2.run('Boolean(state.units.greetings && state.units.numbers)'), true, 'Her iki ünite ilerlemesi de korunmalı');
    eq(env2.run('localStorage.getItem("patilingo_local_accounts")'), null, 'Taşıma başarılı olduktan sonra şifre özetleri temizlenmeli');
  }

  // 17.3 Cihazda birden fazla yerel hesap varsa ilerlemeleri karıştırma; hangisinin taşınacağını sor; diğerlerini silme
  {
    const env3 = createEnv();
    env3.run(`
      localStorage.setItem('patilingo_local_accounts', JSON.stringify({
        'hesap1@loc.test': { uid: 'u_multi_1', email: 'hesap1@loc.test', displayName: 'HesapBir', salt: 's1', passHash: 'h1' },
        'hesap2@loc.test': { uid: 'u_multi_2', email: 'hesap2@loc.test', displayName: 'HesapIki', salt: 's2', passHash: 'h2' }
      }));
      localStorage.setItem('a1english_v2_profile_u_multi_1', JSON.stringify({
        ...defaultState(), onboarded: true, name: 'HesapBir', xp: 400,
        units: { greetings: { done: true, best: 100, attempts: 1, correct: 10, total: 10 } }
      }));
      localStorage.setItem('a1english_v2_profile_u_multi_2', JSON.stringify({
        ...defaultState(), onboarded: true, name: 'HesapIki', xp: 190,
        units: { numbers: { done: true, best: 95, attempts: 1, correct: 9, total: 10 } }
      }));
    `);

    // Kullanıcı vazgeçerse hiçbir şey taşınmamalı ve şifre özetleri temizlenmemeli
    const cancelled = env3.run('authService.migrateLegacyLocalAccounts({ chooseAccount: () => null })');
    eq(cancelled.migrated, false, 'Seçim iptal edilirse taşıma yapılmamalı');
    ok(Boolean(env3.run('localStorage.getItem("patilingo_local_accounts")')), 'Seçim iptal edilince şifre özetleri temizlenmemeli');

    // Kullanıcı HesapIki'yi seçer -> yalnızca HesapIki taşınır, HesapBir karışmaz ve silinmez
    const res = env3.run('authService.migrateLegacyLocalAccounts({ chooseAccount: list => list.find(c => c.uid === "u_multi_2") })');
    eq(res.migrated, true, 'Seçilen hesap başarıyla taşınmalı');
    eq(env3.run('state.xp'), 190, 'Yalnızca seçilen HesapIki (190 XP) taşınmalı, HesapBir (400 XP) ile karıştırılmamalı');
    eq(env3.run('Boolean(state.units.numbers)'), true, 'Seçilen hesabın numbers ünitesi taşınmalı');
    eq(env3.run('Boolean(state.units.greetings)'), false, 'Diğer hesabın greetings ünitesi karıştırılmamalı');
    const preservedOther = JSON.parse(env3.run('localStorage.getItem("a1english_v2_profile_u_multi_1")'));
    eq(preservedOther.xp, 400, 'Seçilmeyen diğer hesabın verisi (400 XP) silinmeden korunmalı');
    eq(env3.run('localStorage.getItem("patilingo_local_accounts")'), null, 'Taşıma başarılı olunca şifre özetleri temizlenmeli');
  }
});

/* ============================================================
   18. K5: Android RemoteViews widget layout <View> içermemeli
   ============================================================ */
test('18. K5: widget_patilingo_word.xml RemoteViews uyumsuz <View> etiketi içermemeli', () => {
  const xml = fs.readFileSync(path.join(ROOT, 'android-widget/res/layout/widget_patilingo_word.xml'), 'utf8');
  ok(!/<View/.test(xml), 'widget_patilingo_word.xml içinde RemoteViews tarafından desteklenmeyen <View> olmamalı');
  ok(/<TextView[^>]*android:layout_weight="1"/.test(xml), 'Boşluk ayırıcı olarak android:layout_weight="1" içeren boş TextView kullanılmalı');
});

/* ============================================================
   19. K7: privacy.html Firebase'e gönderilen verileri eksiksiz ve doğru açıklamalı
   ============================================================ */
test('19. K7: privacy.html Firebase verilerini (ad, XP, seri, ünite sayısı, maskot, lig) doğru anlatmalı', () => {
  const html = fs.readFileSync(path.join(ROOT, 'privacy.html'), 'utf8');
  ok(!html.includes('Bu veriler cihazınızdan dışarı aktarılmaz.'), 'privacy.html bulut/lig eşitlemesi varken "dışarı aktarılmaz" iddiası taşımamalı');
  for (const kw of ['ad', 'XP', 'seri', 'ünite sayısı', 'maskot', 'lig']) {
    ok(html.toLowerCase().includes(kw.toLowerCase()), 'privacy.html Firebase verileri arasında "' + kw + '" bilgisini açıklamalı');
  }
});

/* ============================================================
   20. O1: Kilitli Boss sınavları URL ile açılamamalı (A1, A2, B1, B2)
   ============================================================ */
test('20. O1: Kilitli A1, A2, B1, B2 boss rotaları URL ile doğrudan açılamamalı', () => {
  const { window, run } = createEnv();
  run('state.onboarded = true; state.name = "BossTest"; state.units = {}; state.a1BossPassed = false; state.a2Unlocked = false; state.b1Unlocked = false; state.b2Unlocked = false;');
  for (const r of ['boss-a1', 'boss-a2', 'boss-b1', 'boss-b2']) {
    window.location.hash = '#/' + r;
    window.router();
    const html = window.document.getElementById('view').innerHTML;
    ok(!html.includes('bossGateHudWrap'), r + ' kilitliyken boss sınavı başlamamalı');
    eq(window.location.hash, '#/learn', r + ' kilitliyken #/learn rotasına yönlendirmeli');
  }
});

/* ============================================================
   21. O2: Atlanan/dinlenemeyen soru nötr olmalı; boss enerjisi düşmemeli, yerine yeni soru gelmeli ve atlayarak geçilememeli
   ============================================================ */
test('21. O2: Dinleyemiyorum/Geç nötr olmalı, paydaya girmemeli, boss enerjisi düşmemeli ve yerine yeni soru gelmeli', () => {
  const { run } = createEnv();
  run('state.onboarded = true; state.name = "O2Test";');

  // 21.1 Normal derste tüm soruları atlayarak ders geçilememeli (correct=0, total=0, pct=0)
  const skipLesson = run(`
    let meta = null;
    runLesson({
      title: 'Skip Lesson',
      questions: [
        { kind: 'listen', speak: 'hello', prompt: 'Dinle', options: ['hello', 'bye'], answer: 'hello' },
        { kind: 'speak', target: 'coffee', tr: 'kahve' }
      ],
      onFinish: (r, m) => { meta = m; return { xp: m.pct >= 70 ? 20 : 0, exitTo: '#/learn', message: 'ok' }; }
    });
    document.querySelector('#view #cantListenBtn').click();
    document.querySelector('#view #nextBtn').click();
    document.querySelector('#view #skipVoiceBtn').click();
    document.querySelector('#view #nextBtn').click();
    return meta;
  `);
  eq(skipLesson.correct, 0, 'Tüm sorular atlandığında doğru sayısı 0 olmalı');
  eq(skipLesson.total, 0, 'Atlanan sorular başarı yüzdesi paydasına girmemeli (total=0)');
  eq(skipLesson.pct, 0, 'Tüm sorular atlandığında başarı yüzdesi %0 olmalı');

  // 21.2 1 doğru + 1 atlanan soruda payda 1 olmalı (correct=1, total=1, pct=100)
  const mixedLesson = run(`
    let meta = null;
    runLesson({
      title: 'Mixed Lesson',
      questions: [
        { kind: 'mc', prompt: 'Test', options: ['yes', 'no'], answer: 'yes' },
        { kind: 'speak', target: 'coffee', tr: 'kahve' }
      ],
      onFinish: (r, m) => { meta = m; return { xp: 10, exitTo: '#/learn', message: 'ok' }; }
    });
    const optBtn = Array.from(document.querySelectorAll('#view .option')).find(b => b.textContent.includes('yes'));
    optBtn.click();
    document.querySelector('#view #nextBtn').click();
    document.querySelector('#view #skipVoiceBtn').click();
    document.querySelector('#view #nextBtn').click();
    return meta;
  `);
  eq(mixedLesson.correct, 1, '1 doğru + 1 atlanan soruda doğru sayısı 1 olmalı');
  eq(mixedLesson.total, 1, 'Atlanan soru paydaya girmemeli (total=1)');
  eq(mixedLesson.pct, 100, '1/1 doğru ile başarı %100 olmalı');

  // 21.3 Boss sınavında Dinleyemiyorum: enerji düşmemeli, mühür artmamalı, yerine yeni soru gelmeli ve atlayarak geçilememeli
  const bossSkip = run(`
    let meta = null;
    const qs = [{ kind: 'listen', speak: 'hello', prompt: 'Dinle', options: ['hello', 'bye'], answer: 'hello' }];
    runLesson({
      title: 'Test Boss',
      questions: qs,
      isExam: true,
      bossGate: { subtitle: 'Test', sealsTotal: 5, correctPerSeal: 2, maxEnergy: 3 },
      onFinish: (r, m) => { meta = m; return { xp: 0, exitTo: '#/learn', message: 'ok' }; }
    });
    const initialLen = qs.length;
    document.querySelector('#view #cantListenBtn').click();
    const afterSkipLen = qs.length;
    const hudText = (document.getElementById('bossGateHudWrap') || {}).textContent || '';
    document.querySelector('#view #nextBtn').click();
    return { initialLen, afterSkipLen, finishedImmediately: Boolean(meta), hudText };
  `);
  ok(bossSkip.afterSkipLen > bossSkip.initialLen, 'Boss sınavında atlanan sorunun yerine yeni soru eklenmeli');
  eq(bossSkip.finishedImmediately, false, 'Boss sınavı atlama sonrası yeni yedek soruyla devam etmeli');
  ok(bossSkip.hudText.includes('0/5'), 'Boss sınavında atlama mühür kırmamalı (0/5 kalmalı): ' + bossSkip.hudText);
});

/* ============================================================
   22. O3: Koyu temalarda ayar çarkı (.mh-btn) ve misafir bandı "Giriş Yap" (.gwb-btn) okunur olmalı
   ============================================================ */
test('22. O3: Koyu temalarda .mh-btn ve .gwb-btn yüksek kontrastlı koyu tema kurallarına sahip olmalı', () => {
  const css = fs.readFileSync(path.join(ROOT, 'css/style.css'), 'utf8');
  ok(css.includes('[data-theme="cyber"] .mh-btn') && css.includes('[data-theme="midnight"] .mh-btn'), 'Koyu temalar (cyber, midnight) için .mh-btn kontrast kuralı olmalı');
  ok(css.includes('[data-theme="cyber"] .gwb-btn') && css.includes('[data-theme="midnight"] .gwb-btn'), 'Koyu temalar (cyber, midnight) için .gwb-btn (Giriş Yap) kontrast kuralı olmalı');
});

/* ============================================================
   23. O4: index.html eski "Gemini API anahtarı" ve "27 ünite" metinlerini içermemeli
   ============================================================ */
test('23. O4: index.html eski Gemini API anahtarı ve 27 ünite metinlerini içermemeli', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  ok(!/Gemini API anahtar/i.test(html), 'index.html içinde eski "Gemini API anahtarı" metni kalmamalı');
  ok(!/27s*[Üü]nite/i.test(html), 'index.html içinde eski "27 ünite" metni kalmamalı');
  ok(!html.includes('#/cards/u1'), 'index.html içinde geçersiz #/cards/u1 bağlantısı kalmamalı');
});

/* ============================================================
   24. O5: Çıkışta ilerleme başka hesaba karışmamalı ve hiçbir hesap verisi silinmemeli
   ============================================================ */
test('24. O5: Hesap bazında yerel veri ayrımı (çıkışta karışmaz, tekrar girişte geri gelir)', async () => {
  const { run, runAsync } = createEnv();

  // Hesap A giriş yapar ve 450 XP kazanır
  run(`
    store.setAuth({ uid: 'uid_alice', email: 'alice@test.com', displayName: 'Alice' }, false, 'firebase');
    state.onboarded = true;
    state.name = 'Alice';
    state.xp = 450;
    state.units = { greetings: { done: true, best: 100, attempts: 1, correct: 10, total: 10 } };
    saveState();
  `);
  eq(run('state.xp'), 450, 'Alice 450 XP olmalı');

  // Alice çıkış yapar -> misafir/boş moda geçince Alice XP'si görünmemeli
  await runAsync('authService.logout()');
  eq(run('state.xp'), 0, 'Çıkış sonrası Alice XP verisi misafir oturumuna karışmamalı');

  // Hesap B giriş yapar -> kendi sıfır/ayrı ilerlemesiyle başlamalı, 120 XP kazanmalı
  run(`
    store.setAuth({ uid: 'uid_bob', email: 'bob@test.com', displayName: 'Bob' }, false, 'firebase');
    state.onboarded = true;
    state.name = 'Bob';
    state.xp = 120;
    saveState();
  `);
  eq(run('state.xp'), 120, 'Bob kendi 120 XP ilerlemesine sahip olmalı');

  // Bob çıkış yapar, Alice tekrar giriş yapar -> Alice'in 450 XP verisi silinmemiş ve geri gelmiş olmalı
  await runAsync('authService.logout()');
  run(`
    store.setAuth({ uid: 'uid_alice', email: 'alice@test.com', displayName: 'Alice' }, false, 'firebase');
  `);
  eq(run('state.xp'), 450, 'Alice tekrar giriş yapınca 450 XP verisi korunmuş olmalı');
  eq(run('state.units.greetings.done'), true, 'Alice ünite ilerlemesi korunmuş olmalı');

  // Misafir ilerlemesi yeni hesaba taşınmalı (ve mevcut verili hesapta kullanıcıya sorulmalı)
  {
    const env2 = createEnv();
    env2.run(`
      state.onboarded = true;
      state.name = 'MisafirDeneme';
      state.xp = 180;
      state.units = { greetings: { done: true, best: 90, attempts: 1, correct: 9, total: 10 } };
      saveState();
      // 1) Yeni hesaba ilk giriş -> misafir ilerlemesi taşınmalı
      store.setAuth({ uid: 'uid_yeni', email: 'yeni@test.com', displayName: 'Yeni' }, false, 'firebase');
    `);
    eq(env2.run('state.xp'), 180, 'Misafir ilk kez yeni hesaba girince 180 XP taşınmalı');

    // 2) Çıkış yap, misafir olarak 220 XP kazan, sonra 180 XP'li uid_yeni'ye gir -> confirm sorulmalı
    await env2.runAsync('authService.logout()');
    env2.run('state.xp = 220; state.units = { numbers: { done: true, best: 100, attempts: 1, correct: 10, total: 10 } }; saveState();');
    let asked = false;
    env2.window.confirm = () => { asked = true; return true; }; // Birleştirmeyi onayla
    env2.run('store.setAuth({ uid: "uid_yeni", email: "yeni@test.com", displayName: "Yeni" }, false, "firebase");');
    eq(asked, true, 'Hesabın kendi verisi varken kullanıcıya birleştirme sorulmalı');
    eq(env2.run('state.xp'), 220, 'Birleştirme onaylanınca en yüksek XP (220) korunmalı');
    eq(env2.run('Boolean(state.units.greetings && state.units.numbers)'), true, 'Birleştirme sonrası her iki ünite de korunmalı');
  }
});

/* ============================================================
   25. O6: Eşitleme kodu A2, B1, B2 boss ve kilit alanlarını da taşımalı
   ============================================================ */
test('25. O6: generateSyncCode ve mergeSyncCode A2/B1/B2 boss ve kilit alanlarını taşımalı', () => {
  const envA = createEnv();
  const code = envA.run(`
    state.xp = 800;
    state.a1BossPassed = true;
    state.a2Unlocked = true;
    state.a2BossPassed = true;
    state.b1Unlocked = true;
    state.b1BossPassed = true;
    state.b2Unlocked = true;
    state.b2BossPassed = true;
    return generateSyncCode();
  `);

  const envB = createEnv();
  envB.run('mergeSyncCode(' + JSON.stringify(code) + ')');
  eq(envB.run('state.a2Unlocked'), true, 'a2Unlocked eşitleme koduyla taşınmalı');
  eq(envB.run('state.a2BossPassed'), true, 'a2BossPassed eşitleme koduyla taşınmalı');
  eq(envB.run('state.b1Unlocked'), true, 'b1Unlocked eşitleme koduyla taşınmalı');
  eq(envB.run('state.b1BossPassed'), true, 'b1BossPassed eşitleme koduyla taşınmalı');
  eq(envB.run('state.b2Unlocked'), true, 'b2Unlocked eşitleme koduyla taşınmalı');
  eq(envB.run('state.b2BossPassed'), true, 'b2BossPassed eşitleme koduyla taşınmalı');
});

/* ============================================================
   26. O7: Günlük 5 AI sınırı aiAnalyze ve aiGenerateExercises için de geçerli olmalı
   ============================================================ */
test('26. O7: Günlük 5 AI hakkı aiAnalyze ve aiGenerateExercises çağrılarında da sayılmalı ve sınırda engellemeli', async () => {
  const mockFetch = async () => new Response(JSON.stringify({
    candidates: [{ content: { parts: [{ text: JSON.stringify({ title: 'Test', questions: [
      { t: 'mc', q: 'I ___ a student', o: ['am', 'is', 'are'], a: 'am', h: 'to be' },
      { t: 'mc', q: 'She ___ happy', o: ['am', 'is', 'are'], a: 'is', h: 'to be' },
      { t: 'mc', q: 'We ___ friends', o: ['am', 'is', 'are'], a: 'are', h: 'to be' }
    ] }) }] } }]
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });

  const { run, runAsync } = createEnv({ fetch: mockFetch });
  run('state.settings.apiKey = "AIzaSyQuotaTest123"');
  eq(run('getAiQuotaStatus().used'), 0, 'Başlangıçta kullanılan AI hakkı 0 olmalı');

  await runAsync('aiAnalyze()');
  eq(run('getAiQuotaStatus().used'), 1, 'aiAnalyze sonrası kota 1 artmalı');

  await runAsync('aiGenerateExercises("Selam")');
  eq(run('getAiQuotaStatus().used'), 2, 'aiGenerateExercises sonrası kota 2 olmalı');

  // Kotayı 5/5 doldur
  run('incrementAiQuota(); incrementAiQuota(); incrementAiQuota();');
  eq(run('getAiQuotaStatus().locked'), true, '5 kullanımda kota kilitlenmeli');

  let analyzeErr = null;
  try { await runAsync('aiAnalyze()'); } catch (e) { analyzeErr = e.code; }
  eq(analyzeErr, 'QUOTA_EXCEEDED', 'Kota doluyken aiAnalyze QUOTA_EXCEEDED fırlatmalı');

  let genErr = null;
  try { await runAsync('aiGenerateExercises("Selam")'); } catch (e) { genErr = e.code; }
  eq(genErr, 'QUOTA_EXCEEDED', 'Kota doluyken aiGenerateExercises QUOTA_EXCEEDED fırlatmalı');
});

/* ============================================================
   27. O8: database.rules.json taslağı geçerli JSON olmalı ve users/leagues erişimini kısıtlamalı
   ============================================================ */
test('27. O8: database.rules.json taslağı geçerli olmalı, varsayılan okuma/yazmayı kapatmalı ve users/leagues kurallarını içermeli', () => {
  const rulesPath = path.join(ROOT, 'database.rules.json');
  ok(fs.existsSync(rulesPath), 'database.rules.json dosyası proje kökünde bulunmalı');
  const parsed = JSON.parse(fs.readFileSync(rulesPath, 'utf8'));
  ok(parsed && parsed.rules, 'rules anahtarı bulunmalı');
  eq(parsed.rules['.read'], false, 'Kök .read varsayılan olarak false olmalı');
  eq(parsed.rules['.write'], false, 'Kök .write varsayılan olarak false olmalı');
  ok(parsed.rules.users && parsed.rules.users['$uid'], 'users/$uid kuralı tanımlı olmalı');
  ok(parsed.rules.users['$uid'].streak && parsed.rules.users['$uid'].streak.count, 'users/$uid/streak nesne ({count, last}) olarak doğrulanmalı');
  ok(String(parsed.rules.users['$uid']['.write']).includes('auth.uid == $uid'), 'users/$uid yazma yetkisi sadece sahibine açık olmalı');
  ok(parsed.rules.leagues && parsed.rules.leagues['$roomId'], 'leagues/$roomId kuralı tanımlı olmalı');
  ok(String(parsed.rules.leagues['$roomId'].members['$memberId']['.write']).includes("child('authUid').val() == auth.uid"), 'Lig üyesi sahipliği authUid == auth.uid ile korunmalı');
  const { run } = createEnv();
  const member = run('store.setAuth({ uid: "uid_o8_owner", email: "o8@test.com", displayName: "O8" }, false, "firebase"); return normalizeLeagueMember(myLeagueProfile(), true);');
  eq(member.authUid, 'uid_o8_owner', 'normalizeLeagueMember(myLeagueProfile()) authUid alanını taşımalı');
});

/* ============================================================
   28. D1: js/app.js içinde test API anahtarı ve ?seed yükleme kodu bulunmamalı
   ============================================================ */
test('28. D1: js/app.js içinde AIzaSyInitialTestKey_987654321 ve seedExistingKeyBtn kalmamalı', () => {
  const appSrc = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
  ok(!appSrc.includes('AIzaSyInitialTestKey_987654321'), 'js/app.js içinde test API anahtarı bulunmamalı');
  ok(!appSrc.includes('seedExistingKeyBtn'), 'js/app.js içinde seedExistingKeyBtn kodu bulunmamalı');
});

/* ============================================================
   29. D2: Kayıt, giriş ve Google düğmelerinde çift tıklama engellenmeli
   ============================================================ */
test('29. D2: Auth modal kayıt, giriş ve Google butonları işlem sürerken çift tıklamayı engellemeli', async () => {
  const { window, run } = createEnv();
  run('state.onboarded = false;');
  window.location.hash = '#/onboarding';
  window.router();
  await new Promise(r => setTimeout(r, 20));
  window.document.getElementById('onboardAuthBtn').click();

  let googleCalls = 0;
  let regCalls = 0;
  let loginCalls = 0;
  run(`
    let resolveG, resolveR, resolveL;
    window.__d2 = { googleCalls: 0, regCalls: 0, loginCalls: 0, resolveG: null, resolveR: null, resolveL: null };
    authService.signInWithGoogle = () => { window.__d2.googleCalls++; return new Promise(r => { window.__d2.resolveG = r; }); };
    authService.registerWithEmail = () => { window.__d2.regCalls++; return new Promise(r => { window.__d2.resolveR = r; }); };
    authService.signInWithEmail = () => { window.__d2.loginCalls++; return new Promise(r => { window.__d2.resolveL = r; }); };
  `);

  // Çift tıklama: Google
  const gBtn = window.document.getElementById('modalGoogleBtn');
  const pG1 = gBtn.onclick();
  const pG2 = gBtn.onclick();
  eq(run('window.__d2.googleCalls'), 1, 'Google butonuna çift tıklamada yalnızca 1 çağrı yapılmalı');
  run('window.__d2.resolveG(null)');
  await Promise.all([pG1, pG2]);

  // Çift tıklama: Kayıt Ol
  window.document.getElementById('modalNameIn').value = 'Test';
  window.document.getElementById('modalEmailIn').value = 'd2@test.com';
  window.document.getElementById('modalPassIn').value = '123456';
  const rBtn = window.document.getElementById('modalEmailRegBtn');
  const pR1 = rBtn.onclick();
  const pR2 = rBtn.onclick();
  eq(run('window.__d2.regCalls'), 1, 'Kayıt Ol butonuna çift tıklamada yalnızca 1 çağrı yapılmalı');
  run('window.__d2.resolveR(null)');
  await Promise.all([pR1, pR2]);

  // Modal hâlâ açıkken Çift tıklama: Giriş Yap (yeni modal aç)
  window.document.getElementById('onboardAuthBtn')?.click();
  window.document.getElementById('modalEmailIn').value = 'd2@test.com';
  window.document.getElementById('modalPassIn').value = '123456';
  const lBtn = window.document.getElementById('modalEmailLoginBtn');
  const pL1 = lBtn.onclick();
  const pL2 = lBtn.onclick();
  eq(run('window.__d2.loginCalls'), 1, 'Giriş Yap butonuna çift tıklamada yalnızca 1 çağrı yapılmalı');
  run('window.__d2.resolveL(null)');
  await Promise.all([pL1, pL2]);
});

/* ============================================================
   30. D3: Sürüm numaraları package.json, sw.js ve index.html içinde eşit olmalı
   ============================================================ */
test('30. D3: package.json, sw.js ve index.html tüm ?v= sürüm numaraları eşleşmeli', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const swVer = (sw.match(/APP_VERSION = '([\d.]+)'/) || [])[1];
  ok(swVer, 'sw.js içinde APP_VERSION tanımlı olmalı');
  eq(pkg.version, swVer, 'package.json sürümü sw.js APP_VERSION ile eşit olmalı');
  const htmlVers = [...html.matchAll(/\?v=([\d.]+)/g)].map(m => m[1]);
  ok(htmlVers.length > 0, 'index.html içinde ?v= parametreleri bulunmalı');
  for (const v of htmlVers) {
    eq(v, swVer, 'index.html içindeki her ?v= parametresi ' + swVer + ' olmalı');
  }
});

/* ============================================================
   31. D4: Maskot 360px ekranda içeriğin ve alt menünün üstüne binmemeli
   ============================================================ */
test('31. D4: 360px/<=420px mobil ekranlarda maskot alt menünün üstünde güvenli boşlukta olmalı ve içerik alt boşluğu yeterli olmalı', () => {
  const css = fs.readFileSync(path.join(ROOT, 'css/style.css'), 'utf8');
  ok(css.includes('@media (max-width: 420px)') && css.includes('.shimeji-pet'), 'css/style.css içinde <=420px ekranlar için .shimeji-pet konum/boyut kuralı olmalı');
  ok(css.includes('136px'), 'Dar mobil ekranlarda içeriğin maskot ve alt menünün altında kalmaması için #view/.page alt boşluğu (>=136px) olmalı');
});

/* ============================================================
   32. D5: Widget kelime listesi (patilingo_words.json) ALL_WORDS ile birebir eşit olmalı
   ============================================================ */
test('32. D5: android-widget/res/raw/patilingo_words.json uygulamadaki ALL_WORDS ile eşitlenmeli', () => {
  const { run } = createEnv();
  const appWords = run('ALL_WORDS');
  const widgetWords = JSON.parse(fs.readFileSync(path.join(ROOT, 'android-widget/res/raw/patilingo_words.json'), 'utf8'));
  eq(widgetWords.length, appWords.length, 'Widget kelime sayısı ALL_WORDS ile birebir eşit olmalı');
  for (let i = 0; i < appWords.length; i++) {
    eq(widgetWords[i].en, appWords[i].en, 'Kelime ' + i + ' en alanı eşleşmeli');
    eq(widgetWords[i].tr, appWords[i].tr, 'Kelime ' + i + ' tr alanı eşleşmeli');
    eq(widgetWords[i].level, appWords[i].level || 'A1', 'Kelime ' + i + ' level alanı eşleşmeli');
  }
});

/* ============================================================
   33. Madde 1: Misafir ilerlemesi bir hesaba BİR KEZ taşınmalı, yedek anahtarda saklanmalı, çıkışta misafir temiz başlamalı
   ============================================================ */
test('33. Madde 1: misafir -> A -> çıkış -> B akışında misafir ilerlemesi sadece A hesabına taşınır, yedeklenir ve B 0 XP başlar', async () => {
  const { window, run, runAsync } = createEnv();

  // 1. Misafir olarak 180 XP ve bir ünite kazan
  run(`
    state.onboarded = true;
    state.name = 'MisafirBirKez';
    state.xp = 180;
    state.units = { greetings: { done: true, best: 100, attempts: 1, correct: 10, total: 10 } };
    saveState();
  `);
  eq(run('state.xp'), 180, 'Misafir başlangıç XP 180 olmalı');

  // 2. Hesap A'ya giriş -> 180 XP A'ya taşınmalı
  run(`store.setAuth({ uid: 'uid_once_a', email: 'a@once.test', displayName: 'Hesap A' }, false, 'firebase');`);
  eq(run('state.xp'), 180, 'Misafir ilerlemesi Hesap A ya taşınmalı (180 XP)');

  // Taşınan misafir verisi yedek anahtarda saklanmış olmalı
  const backupKeys = Object.keys(window.localStorage).filter(k => k.startsWith('a1english_v2_profile_guest_backup_'));
  ok(backupKeys.length >= 1, 'Taşınan misafir verisi a1english_v2_profile_guest_backup_* yedek anahtarında saklanmalı');
  const backupData = JSON.parse(window.localStorage.getItem(backupKeys[0]));
  eq(backupData.xp, 180, 'Yedek anahtarda taşınan 180 XP korunmalı');

  // 3. Hesap A'dan çıkış -> misafir temiz başlamalı (0 XP)
  await runAsync('authService.logout()');
  eq(run('state.xp'), 0, 'Çıkış sonrası misafir temiz başlamalı (0 XP)');
  eq(run('Object.keys(state.units || {}).length'), 0, 'Çıkış sonrası misafir ünite geçmişi temiz olmalı');

  // 4. Hesap B'ye giriş -> B 0 XP ile başlamalı
  run(`store.setAuth({ uid: 'uid_once_b', email: 'b@once.test', displayName: 'Hesap B' }, false, 'firebase');`);
  eq(run('state.xp'), 0, 'Hesap B 0 XP ile başlamalı (misafir ilerlemesi ikinci kez taşınmamalı)');
});

/* ============================================================
   34. Madde 2: Hesap silme eski (authUid'siz) veya var olmayan lig üyeliği yüzünden kilitlenmemeli
   ============================================================ */
test('34. Madde 2: Hesap silme authUid-siz veya var olmayan lig üyeliğinde strict kuralları gevşetmeden başarılı olmalı', async () => {
  // database.rules.json gevşetilmemiş olmalı
  const rules = JSON.parse(fs.readFileSync(path.join(ROOT, 'database.rules.json'), 'utf8'));
  const memberWriteRule = String(rules.rules.leagues['$roomId'].members['$memberId']['.write']);
  ok(memberWriteRule.includes("data.child('authUid').val() == auth.uid"), 'database.rules.json lig üyesi sahiplik kuralı gevşetilmemeli');

  async function runDeletionScenario(uid, roomId, memberId, existingMemberRecord) {
    const { run, runAsync } = createEnv();
    run(`
      window.__delTrace = { removedPaths: [], userDeleted: false };
      const mockDbStore = {};
      if (${JSON.stringify(existingMemberRecord)} !== null) {
        mockDbStore['leagues/${roomId}/members/${memberId}'] = ${JSON.stringify(existingMemberRecord)};
      }
      mockDbStore['users/${uid}'] = { xp: 100 };

      window.firebase = {
        auth: {
          EmailAuthProvider: { credential: (e, p) => ({ e, p }) }
        }
      };
      window.getFirebaseDatabase = () => ({
        ref: (p) => ({
          once: async () => {
            const val = Object.prototype.hasOwnProperty.call(mockDbStore, p) ? mockDbStore[p] : null;
            return { exists: () => val !== null, val: () => val };
          },
          remove: async () => {
            // Strict database.rules.json simülasyonu: lig üyesi sadece mevcutsa ve authUid === uid ise silinebilir
            if (p.startsWith('leagues/')) {
              const rec = mockDbStore[p];
              if (!rec || rec.authUid !== '${uid}') {
                const err = new Error('PERMISSION_DENIED: Permission denied');
                err.code = 'PERMISSION_DENIED';
                throw err;
              }
            }
            window.__delTrace.removedPaths.push(p);
            delete mockDbStore[p];
          }
        })
      });
      authService.auth = {
        currentUser: {
          uid: '${uid}',
          email: '${uid}@test.com',
          providerData: [{ providerId: 'password' }],
          reauthenticateWithCredential: async () => {},
          delete: async () => { window.__delTrace.userDeleted = true; }
        },
        signOut: async () => {}
      };
      store.setAuth({ uid: '${uid}', email: '${uid}@test.com', displayName: 'SilTest' }, false, 'firebase');
      state.leagueRoomId = '${roomId}';
      state.userId = '${memberId}';
      saveState();
    `);
    await runAsync(`authService.deleteCurrentAccount({ password: 'secret123' })`);
    return run('window.__delTrace');
  }

  // Senaryo A: Eski (authUid'siz) lig üyeliği -> hesap silme kilitlenmemeli
  const traceLegacy = await runDeletionScenario('uid_del_legacy', 'ROOM_LEGACY1', 'legacy_mem_1', { name: 'Eski', xp: 50 });
  eq(traceLegacy.userDeleted, true, 'Eski (authUid-siz) lig üyeliği varken hesap silme tamamlanmalı');
  ok(traceLegacy.removedPaths.includes('users/uid_del_legacy'), 'users/$uid bulut verisi silinmeli');

  // Senaryo B: Var olmayan lig üyeliği -> hesap silme kilitlenmemeli
  const traceMissing = await runDeletionScenario('uid_del_missing', 'ROOM_MISS01', 'ghost_mem_1', null);
  eq(traceMissing.userDeleted, true, 'Var olmayan lig üyeliği varken hesap silme tamamlanmalı');
  ok(traceMissing.removedPaths.includes('users/uid_del_missing'), 'users/$uid bulut verisi silinmeli');

  // Senaryo C: Kendi authUid'sine sahip lig üyeliği -> lig üyeliği DE silinmeli
  const traceOwned = await runDeletionScenario('uid_del_owned', 'ROOM_OWNED1', 'owned_mem_1', { name: 'Sahip', xp: 200, authUid: 'uid_del_owned' });
  eq(traceOwned.userDeleted, true, 'Kendi lig üyeliği varken hesap silme tamamlanmalı');
  ok(traceOwned.removedPaths.includes('leagues/ROOM_OWNED1/members/owned_mem_1'), 'Kendi authUid-li lig üyeliği silinmeli');
});

/* ============================================================
   35. Madde 3 & B: Canlı Lig yalnızca Firebase üyesine açık, çevrimdışı arkadaş kodu paneli kaldırılmış, eski state.friends sıralamada gizli
   ============================================================ */
test('35. Madde 3 & B: Canlı Lig misafire "Giriş Yap" göstermeli, çevrimdışı arkadaş kodu paneli kaldırılmış olmalı ve eski state.friends sıralamada görünmemeli', async () => {
  const { window, run, runAsync } = createEnv();
  run(`
    state.onboarded = true;
    state.name = "MisafirTest";
    state.friends = [{ id: 'f_old', name: 'DonmusArkadas', xp: 999, streak: 5, unitsDone: 4, avatar: '🐱' }];
    window.__patilingoAppStarted = true;
  `);

  // 1. Misafir -> #/leaderboard
  window.location.hash = '#/leaderboard';
  window.router();
  eq(Boolean(window.document.getElementById('createLeagueBtn')), false, 'Misafirde Yeni Canlı Lig Kur butonu görünmemeli');
  eq(Boolean(window.document.getElementById('showJoinModalBtn')), false, 'Misafirde Bir Lige Katıl butonu görünmemeli');
  const guestLoginBtn = window.document.getElementById('leagueLoginBtn');
  ok(Boolean(guestLoginBtn), 'Misafirde Canlı Lig kartında #leagueLoginBtn bulunmalı');
  ok(/Giriş Yap/i.test(guestLoginBtn.textContent), 'Misafirde buton metni "Giriş Yap" içermeli');

  // Çevrimdışı Arkadaş Kodu Paylaşımı paneli ve fonksiyonları kaldırılmış olmalı
  eq(Boolean(window.document.querySelector('.share-card')), false, 'Çevrimdışı Arkadaş Kodu Paylaşımı paneli kaldırılmış olmalı');
  eq(Boolean(window.document.getElementById('myShareCode')), false, '#myShareCode alanı kaldırılmış olmalı');
  eq(run('typeof generateShareCode'), 'undefined', 'generateShareCode kaldırılmış olmalı');
  eq(run('typeof importFriendFromCode'), 'undefined', 'importFriendFromCode kaldırılmış olmalı');

  // Eski state.friends saklanmalı ama sıralamada gösterilmemeli
  eq(run('state.friends.length'), 1, 'Eski state.friends verisi silinmeden saklanmalı');
  const lb = run('getLeaderboardList()');
  eq(lb.length, 1, 'Eski state.friends sıralamada gösterilmemeli');
  eq(lb[0].isMe, true, 'Sıralamada yalnızca kullanıcı görünmeli');

  let guestCreateErr = '';
  try { await runAsync('createCloudLeague()'); } catch (e) { guestCreateErr = e.message; }
  ok(/Giriş yap|Firebase/i.test(guestCreateErr), 'Misafir createCloudLeague çağrısında giriş hatası almalı');

  // 2. Firebase ile giriş yapmış üye (provider: 'firebase') -> #/leaderboard ve Canlı Lig üyeleri etkilenmemeli
  run(`
    store.setAuth({ uid: 'fb_uid_1', email: 'fb@test.com', displayName: 'BulutÜye' }, false, 'firebase');
    state.onboarded = true;
    state.leagueRoomId = 'room_live1';
    state.leagueMembers = {
      u_peer: { id: 'u_peer', name: 'CanliRakip', xp: 500, streak: 3, unitsDone: 6, avatar: '🦊', authUid: 'fb_uid_2' }
    };
    saveState();
  `);
  const liveLb = run('getLeaderboardList()');
  eq(liveLb.some(m => m.name === 'CanliRakip'), true, 'Canlı Lig üyeleri (leagueMembers) etkilenmeden sıralamada görünmeli');

  run('state.leagueRoomId = null; state.leagueMembers = {}; saveState();');
  window.location.hash = '#/leaderboard';
  window.router();
  eq(Boolean(window.document.getElementById('createLeagueBtn')), true, 'Firebase üyesinde Yeni Canlı Lig Kur butonu görünmeli');
  eq(Boolean(window.document.getElementById('showJoinModalBtn')), true, 'Firebase üyesinde Bir Lige Katıl butonu görünmeli');
  eq(Boolean(window.document.getElementById('leagueLoginBtn')), false, 'Firebase üyesinde giriş kilidi görünmemeli');
});

/* ============================================================
   36. Madde 4: Maskot 360px ekranda kaydırma sırasında da içeriği örtmemeli, küçük kenar düğmesine dönüşmeli
   ============================================================ */
test('36. Madde 4: 360px (<=420px) mobilde maskot sağ kenara sabit küçük düğmeye dönüşmeli ve kaydırmada kenara çekilmeli', () => {
  const css = fs.readFileSync(path.join(ROOT, 'css/style.css'), 'utf8');
  const m = css.match(/@media\s*\(max-width:\s*420px\)\s*\{([\s\S]*)\}\s*$/);
  ok(Boolean(m), 'css/style.css içinde @media (max-width: 420px) bloğu bulunmalı');
  const mobileBlock = m[1];
  ok(/left:\s*auto\s*!important/.test(mobileBlock), '360px mobilde .shimeji-pet serbest gezmemeli, left: auto !important ile kenara sabitlenmeli');
  ok(/right:\s*0/.test(mobileBlock), '360px mobilde .shimeji-pet sağ kenara (right: 0) kenar düğmesi olarak yaslanmalı');
  const wMatch = mobileBlock.match(/width:\s*(\d+)px/);
  ok(wMatch && Number(wMatch[1]) <= 38, '360px mobilde maskot kenar düğmesi genişliği <=38px olmalı');
  ok(mobileBlock.includes('.shimeji-pet.is-scrolling'), 'Kaydırma sırasında içeriği örtmemesi için .shimeji-pet.is-scrolling kuralı olmalı');
  ok(mobileBlock.includes('.shimeji-legend-badge'), 'Dar mobilde etiket metninin içeriğe taşmaması için .shimeji-legend-badge gizlenmeli');
  ok(mobileBlock.includes('.shimeji-sprite-wrap svg') && /max-width:\s*100%\s*!important/.test(mobileBlock), '360px kenar düğmesinde maskot SVG kutuya tam sığmalı ve taşmamalı');
});

/* ============================================================
   37. Madde 5: Silme doğrulamasında prompt() yerine type="password" alanlı pencere kullanılmalı
   ============================================================ */
test('37. Madde 5: deleteCurrentAccount prompt() çağırmamalı, type="password" alanlı modal ile doğrulama yapmalı', async () => {
  const fbSrc = fs.readFileSync(path.join(ROOT, 'js/firebase.js'), 'utf8');
  ok(!/\bprompt\s*\(/.test(fbSrc), 'js/firebase.js içinde prompt() çağrısı kalmamalı');

  const { window, run } = createEnv();
  run(`
    window.__reauthLog = { promptCalled: false, receivedPwd: null, deleted: false };
    window.prompt = () => { window.__reauthLog.promptCalled = true; return 'yasak'; };
    window.firebase = {
      auth: {
        EmailAuthProvider: { credential: (email, pwd) => ({ email, pwd }) }
      }
    };
    window.getFirebaseDatabase = () => null;
    authService.auth = {
      currentUser: {
        uid: 'uid_pwd_modal',
        email: 'pwd@test.com',
        providerData: [{ providerId: 'password' }],
        reauthenticateWithCredential: async (cred) => { window.__reauthLog.receivedPwd = cred.pwd; },
        delete: async () => { window.__reauthLog.deleted = true; }
      },
      signOut: async () => {}
    };
    store.setAuth({ uid: 'uid_pwd_modal', email: 'pwd@test.com', displayName: 'PwdTest' }, false, 'firebase');
  `);

  // 1) Şifre modalını aç ve şifre girerek onayla
  await new Promise(r => setTimeout(r, 20));
  const delPromise = run('authService.deleteCurrentAccount()');
  const passIn = window.document.getElementById('reauthPassIn');
  ok(Boolean(passIn), 'Parola doğrulama penceresinde #reauthPassIn alanı bulunmalı');
  eq(passIn.getAttribute('type'), 'password', '#reauthPassIn alanı type="password" olmalı');
  passIn.value = 'gizliSifre99';
  window.document.getElementById('reauthPassConfirmBtn').click();
  await delPromise;

  const log = run('window.__reauthLog');
  eq(log.promptCalled, false, 'prompt() kesinlikle çağrılmamalı');
  eq(log.receivedPwd, 'gizliSifre99', 'Modaldan girilen şifre reauthenticateWithCredential içine aktarılmalı');
  eq(log.deleted, true, 'Doğrulama sonrası hesap silme tamamlanmalı');

  // 2) Vazgeç tıklandığında hesap silinmemeli ve auth/reauth-cancelled dönmeli
  run('window.__reauthLog.deleted = false;');
  let cancelCode = null;
  const cancelPromise = run('authService.deleteCurrentAccount()').catch(e => { cancelCode = e.code; });
  window.document.getElementById('reauthPassCancelBtn').click();
  await cancelPromise;
  eq(cancelCode, 'auth/reauth-cancelled', 'Vazgeçilince auth/reauth-cancelled hatası dönmeli');
  eq(run('window.__reauthLog.deleted'), false, 'Vazgeçilince hesap silinmemeli');
});

/* ============================================================
   38. Madde 1: Her soru ekranında ve cevap geri bildiriminde "Hata bildir" mailto düğmesi
   ============================================================ */
test('38. Madde 1: Soru ekranı ve geri bildirimde privacy.html e-postasına kişisel veri eklemeden Hata bildir mailto açılmalı', () => {
  const { window, run } = createEnv();
  run(`
    state.onboarded = true;
    state.name = 'GizliKullaniciAdi';
    store.setAuth({ uid: 'uid_secret_99', email: 'gizli@kisisel.com', displayName: 'GizliKullaniciAdi' }, false, 'firebase');
    state.onboarded = true;
    state.name = 'GizliKullaniciAdi';
    runLesson({
      title: 'Selamlaşma',
      questions: [{ kind: 'mc', unit: 'Selamlaşma', prompt: '"hello" Türkçede ne demek?', options: ['merhaba', 'hayır'], answer: 'merhaba' }]
    });
  `);

  const qBtn = window.document.getElementById('questionReportBtn');
  ok(Boolean(qBtn), 'Soru ekranında #questionReportBtn bulunmalı');
  const qHref = qBtn.getAttribute('href') || '';
  ok(qHref.startsWith('mailto:senanurcodes@gmail.com?'), 'mailto privacy.html adresine (senanurcodes@gmail.com) gitmeli');
  const decodedQ = decodeURIComponent(qHref);
  ok(decodedQ.includes('Selamlaşma'), 'Konu/gövdede ünite adı yer almalı');
  ok(decodedQ.includes('"hello" Türkçede ne demek?'), 'Gövdede soru metni yer almalı');
  ok(decodedQ.includes('v2.9.67'), 'Gövdede uygulama sürümü yer almalı');
  ok(!decodedQ.includes('GizliKullaniciAdi') && !decodedQ.includes('gizli@kisisel.com') && !decodedQ.includes('uid_secret_99'), 'Kişisel veriler e-postaya otomatik eklenmemeli');

  // Bir şık tıkla -> geri bildirimde de #feedbackReportBtn görünmeli
  const firstOpt = window.document.querySelector('#qarea .choice, #qarea button[data-v]');
  ok(Boolean(firstOpt), 'Seçenek butonu bulunmalı');
  firstOpt.click();
  const fbBtn = window.document.getElementById('feedbackReportBtn');
  ok(Boolean(fbBtn), 'Cevap geri bildiriminde #feedbackReportBtn bulunmalı');
  const fbHref = decodeURIComponent(fbBtn.getAttribute('href') || '');
  ok(fbHref.startsWith('mailto:senanurcodes@gmail.com?'), 'Geri bildirim mailto adresi doğru olmalı');
  ok(fbHref.includes('Selamlaşma') && fbHref.includes('v2.9.67'), 'Geri bildirim mailto ünite ve sürüm içermeli');
  ok(!fbHref.includes('GizliKullaniciAdi') && !fbHref.includes('gizli@kisisel.com'), 'Geri bildirim mailto kişisel veri içermemeli');
});

/* ============================================================
   39. Madde 2: Çalışmayan Seri Koruma / Streak Freeze vaatleri kaldırılmış olmalı
   ============================================================ */
test('39. Madde 2: Uygulama metinlerinde çalışmayan Seri Koruma / Streak Freeze vaadi bulunmamalı', () => {
  for (const rel of ['js/ai.js', 'js/app.js', 'index.html']) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    ok(!/Seri Koruma|Streak Freeze/i.test(src), rel + ' içinde çalışmayan Seri Koruma / Streak Freeze metni kalmamalı');
  }
});

/* ============================================================
   40. Madde 3: Sabit "Fındık" yazıları seçili maskotun adıyla dinamik gösterilmeli
   ============================================================ */
test('40. Madde 3: Başka maskot seçiliyse (Pamuk) ipucu, ders ve tuzak metinlerinde sabit Fındık yerine seçili maskot adı görünmeli', () => {
  const { window, run } = createEnv();
  run(`
    store.setMascot('cat');
    state.onboarded = true;
    state.name = 'MaskotTest';
    runLesson({
      title: 'Genel',
      questions: [{ kind: 'mc', unit: 'Genel', prompt: 'Test sorusu', options: ['a', 'b'], answer: 'a' }]
    });
  `);

  const sqBtn = window.document.getElementById('lessonSquirrelBtn');
  ok(Boolean(sqBtn), 'Ders ipucu butonu bulunmalı');
  sqBtn.click();
  const clueText = window.document.getElementById('lessonSquirrelClueBox')?.textContent || '';
  ok(clueText.includes('Pamuk'), 'İpucu kutusunda seçili maskot (Pamuk) görünmeli: ' + clueText);
  ok(!clueText.includes('Fındık'), 'Kedi seçiliyken ipucu kutusunda sabit Fındık görünmemeli');

  const banner = run('getUnitLogicBanner("Genel")');
  ok(banner.enWay.includes('Pamuk') && !banner.enWay.includes('Fındık'), 'Mantık bannerında seçili maskot (Pamuk) görünmeli');

  const trap = run('classifyTurkishTrap({ q: "test", given: "x", correct: "y" })');
  ok(trap.trapTip.includes('Pamuk') && !trap.trapTip.includes('Fındık'), 'Tuzak ipucunda seçili maskot (Pamuk) görünmeli');
});

/* ============================================================
   41. Madde 4: Harf/karakter ipuçları kaldırılmalı; kademeli ipucu sırası (a) durum -> (b) örnek -> (c) 2 şık eleme ve dinleme gizleme
   ============================================================ */
test('41. Madde 4: İpuçları harf/karakter vermemeli; Selamlaşma için (a) durum -> (b) örnek (maskeleme kuralıyla) -> (c) 2 şık silme çalışmalı', () => {
  const exSrc = fs.readFileSync(path.join(ROOT, 'js/exercises.js'), 'utf8');
  ok(!exSrc.includes('harfiyle başlıyor') && !exSrc.includes('karakter,'), 'js/exercises.js içinde harf/karakter sayısı ipuçları kalmamalı');

  // 41.1 Selamlaşma en->tr (İngilizce görünür -> örnek cümle tam gösterilir): (a) durum -> (b) tam örnek -> (c) 2 yanlış şık sil
  {
    const { window, run } = createEnv();
    run(`
      const w = WORD_BY_KEY['greetings:no'];
      runLesson({ title: 'Selamlaşma', questions: [qEnToTr(w)] });
    `);
    const btn = window.document.getElementById('lessonSquirrelBtn');
    const box = window.document.getElementById('lessonSquirrelClueBox');

    btn.click();
    ok(box.textContent.includes('reddederken'), '1. tık: Türkçe durum görünmeli');
    ok(!box.textContent.includes('No, I am not hungry.'), '1. tıkta örnek cümle henüz çıkmamalı');

    btn.click();
    ok(box.textContent.includes('No, I am not hungry.'), '2. tık: en->tr soruda tam örnek cümle görünmeli');

    btn.click();
    const eliminated = window.document.querySelectorAll('#qarea .option.eliminated');
    eq(eliminated.length, 2, '3. tık: iki yanlış şık silinmeli');
  }

  // 41.2 Selamlaşma tr->en (cevap İngilizce -> hedef kelime ___ ile gizlenir) & fine durumu kontrolü
  {
    const { window, run } = createEnv();
    run(`
      const w = WORD_BY_KEY['greetings:fine'];
      runLesson({ title: 'Selamlaşma', questions: [qTrToEn(w)] });
    `);
    const btn = window.document.getElementById('lessonSquirrelBtn');
    const box = window.document.getElementById('lessonSquirrelClueBox');

    btn.click();
    ok(box.textContent.includes('her şeyin yolunda olduğunu'), 'fine için onaylanan Türkçe durum görünmeli');

    btn.click();
    ok(box.textContent.includes('I am ___, thanks.'), 'tr->en soruda hedef kelime ___ ile gizlenmeli');
    ok(!/\bfine\b/i.test(box.textContent), 'İpucu cevabı doğrudan vermemeli');
  }

  // 41.3 Dinleme sorusu: Türkçe durum gösterilmemeli, örnek cümlede hedef kelime ___ ile gizlenmeli
  {
    const { window, run } = createEnv();
    run(`
      const w = WORD_BY_KEY['greetings:hello'];
      runLesson({ title: 'Selamlaşma', questions: [qListen(w)] });
    `);
    const btn = window.document.getElementById('lessonSquirrelBtn');
    const box = window.document.getElementById('lessonSquirrelClueBox');

    btn.click();
    ok(!box.textContent.includes('genel selamlama'), 'Dinleme sorusunda cevabı ele veren Türkçe açıklama gösterilmemeli');
    ok(box.textContent.includes('___, my name is Ali.'), 'Dinleme sorusunda örnek cümle ___ ile gizli görünmeli');
  }

  // 41.4 Verisi olmayan kelime (Renkler): yalnızca 2 yanlış şık silinmeli (uydurma durum/örnek yok)
  {
    const { window, run } = createEnv();
    run(`
      const w = WORD_BY_KEY['colors:red'];
      runLesson({ title: 'Renkler', questions: [qEnToTr(w)] });
    `);
    const btn = window.document.getElementById('lessonSquirrelBtn');
    btn.click();
    const eliminated = window.document.querySelectorAll('#qarea .option.eliminated');
    eq(eliminated.length, 2, 'Verisi olmayan kelimede doğrudan 2 yanlış şık silinmeli');
  }

  // 41.5 Yazarak cevaplanan (type) soruda harf sayısı / cevabı açma olmamalı
  {
    const { window, run } = createEnv();
    run(`
      const w = WORD_BY_KEY['greetings:hello'];
      runLesson({ title: 'Selamlaşma', questions: [qType(w)] });
    `);
    const hintBtn = window.document.getElementById('hintBtn');
    const hintBox = window.document.getElementById('hintBox');
    hintBtn.click();
    ok(hintBox.textContent.includes('genel selamlama'), 'type 1. ipucu: Türkçe durum');
    hintBtn.click();
    ok(hintBox.textContent.includes('___, my name is Ali.'), 'type 2. ipucu: gizli örnek cümle');
    hintBtn.click();
    ok(!/\bhello\b/i.test(hintBox.textContent), 'type 3. ipucu cevabı doğrudan vermemeli');
  }
});

/* ============================================================
   42. Madde 5: Yanlış cevap açıklaması (kelime EN-TR + örnek cümle, A1 tobe Neden? açıklaması)
   ============================================================ */
test('42. Madde 5: Kelime yanlışında genel tuzak yerine seçilen+doğru EN-TR ve örnek cümle; tobe gramerinde Neden? açıklaması görünmeli', () => {
  // 42.1 Selamlaşma kelimesinde yanlış cevap -> seçilen EN-TR + doğru EN-TR + örnek cümle (tuzak metni yok!)
  {
    const { window, run } = createEnv();
    run(`
      const w = WORD_BY_KEY['greetings:hello'];
      const q = { ...qEnToTr(w), options: ['merhaba', 'hayır', 'evet', 'lütfen'] };
      runLesson({ title: 'Selamlaşma', questions: [q] });
    `);
    const wrongBtn = [...window.document.querySelectorAll('#qarea .option')].find(b => b.dataset.v === 'hayır');
    wrongBtn.click();
    const fb = window.document.getElementById('feedback');
    ok(fb.textContent.includes('no = hayır'), 'Seçilen kelimenin EN-TR karşılığı görünmeli: ' + fb.textContent);
    ok(fb.textContent.includes('hello = merhaba'), 'Doğru kelimenin EN-TR karşılığı görünmeli');
    ok(fb.textContent.includes('Hello, my name is Ali.'), 'Varsa örnek cümle görünmeli');
    ok(!fb.textContent.includes('Küçük Bir Tuzak'), 'Kelime yanlışında genel tuzak metni gösterilmemeli');
  }

  // 42.2 Örnek cümlesi olmayan kelimede (Renkler) uydurma örnek cümle olmamalı
  {
    const { window, run } = createEnv();
    run(`
      const w = WORD_BY_KEY['colors:red'];
      const q = { ...qEnToTr(w), options: ['kırmızı', 'mavi', 'yeşil', 'sarı'] };
      runLesson({ title: 'Renkler', questions: [q] });
    `);
    const wrongBtn = [...window.document.querySelectorAll('#qarea .option')].find(b => b.dataset.v === 'mavi');
    wrongBtn.click();
    const fb = window.document.getElementById('feedback');
    ok(fb.textContent.includes('blue = mavi') && fb.textContent.includes('red = kırmızı'), 'Seçilen ve doğru EN-TR çiftleri görünmeli');
    eq(Boolean(window.document.getElementById('fbExampleLine')), false, 'Örnek cümlesi olmayan kelimede uydurma örnek gösterilmemeli');
  }

  // 42.3 İlk A1 gramer ünitesi (tobe) yanlış cevap -> Neden? açıklaması görünmeli
  {
    const { window, run } = createEnv();
    run(`
      const u = UNIT_BY_ID['tobe'];
      const q = qGrammarMC(u, u.mc[0]);
      runLesson({ title: u.title, questions: [q] });
    `);
    const wrongBtn = [...window.document.querySelectorAll('#qarea .option')].find(b => b.dataset.v !== 'am');
    wrongBtn.click();
    const whyBox = window.document.getElementById('fbWhyBox');
    ok(Boolean(whyBox), 'tobe sorusunda #fbWhyBox görünmeli');
    ok(whyBox.textContent.includes('Neden?') && whyBox.textContent.includes('"I"'), 'Sade Türkçe Neden? açıklaması görünmeli');
    eq(run('UNIT_BY_ID["tobe"].mc[8][2]'), "'My mother' tek kişidir, 'she' gibi düşünülür; bu yüzden 'is' kullanılır.", 'My mother açıklaması istenen metinle birebir eşleşmeli');
  }
});

/* ============================================================
   43. Madde 1 (Yeni): İki yerel hesap olan cihazda sayfa açılınca openLocalAccountMigrationModal otomatik açılmalı
   ============================================================ */
test('43. Sayfa açılışında iki yerel hesap varsa taşıma penceresi otomatik açılmalı ve Şimdilik Vazgeç hiçbir veriyi silmemeli', async () => {
  const { window, run } = createEnv({
    localStorage: {
      patilingo_local_accounts: JSON.stringify({
        'bir@loc.test': { uid: 'u_open_1', email: 'bir@loc.test', displayName: 'Birinci', salt: 's1', passHash: 'h1' },
        'iki@loc.test': { uid: 'u_open_2', email: 'iki@loc.test', displayName: 'Ikinci', salt: 's2', passHash: 'h2' }
      }),
      a1english_v2_profile_u_open_1: JSON.stringify({
        schemaVersion: 1, onboarded: true, name: 'Birinci', xp: 310,
        units: { greetings: { done: true, best: 100, attempts: 1, correct: 10, total: 10 } }
      }),
      a1english_v2_profile_u_open_2: JSON.stringify({
        schemaVersion: 1, onboarded: true, name: 'Ikinci', xp: 140,
        units: { numbers: { done: true, best: 90, attempts: 1, correct: 9, total: 10 } }
      })
    }
  });
  await new Promise(r => setTimeout(r, 30));

  const pickBtns = window.document.querySelectorAll('.legacy-acc-pick-btn');
  eq(pickBtns.length, 2, 'Sayfa açılışında 2 yerel hesap için seçim penceresi otomatik açılmalı');

  const cancelBtn = window.document.getElementById('cancelLegacyPickBtn');
  ok(Boolean(cancelBtn), 'Şimdilik Vazgeç butonu bulunmalı');
  cancelBtn.click();

  ok(Boolean(run('localStorage.getItem("patilingo_local_accounts")')), 'Şimdilik Vazgeç tıklandığında patilingo_local_accounts silinmemeli');
  eq(JSON.parse(run('localStorage.getItem("a1english_v2_profile_u_open_1")')).xp, 310, 'Birinci hesabın verisi silinmemeli');
  eq(JSON.parse(run('localStorage.getItem("a1english_v2_profile_u_open_2")')).xp, 140, 'İkinci hesabın verisi silinmemeli');
});

/* ============================================================
   44. Madde 2 (Yeni): Ders ve sınav sırasında maskot balonu otomatik açılmamalı, ders içi ipucu yalnızca ipucu kutusunda görünmeli
   ============================================================ */
test('44. Ders ve sınav sırasında maskot balonu otomatik açılmamalı; ders içi ipucu yalnızca #lessonSquirrelClueBox içinde görünmeli', () => {
  const { window, run } = createEnv();
  run(`
    state.onboarded = true;
    state.name = 'BalonTest';
    initShimejiCompanion();
    const w = WORD_BY_KEY['greetings:hello'];
    const q = { ...qEnToTr(w), options: ['merhaba', 'hayır', 'evet', 'lütfen'] };
    runLesson({ title: 'Selamlaşma', questions: [q] });
  `);

  const bubble = window.document.getElementById('shimejiBubble');
  ok(Boolean(bubble), '#shimejiBubble DOM içinde olmalı');
  eq(bubble.classList.contains('visible'), false, 'Ders başlarken maskot balonu kapalı olmalı');

  // Ders içi ipucu tıklandığında yalnızca #lessonSquirrelClueBox açılmalı, maskot balonu açılmamalı
  window.document.getElementById('lessonSquirrelBtn').click();
  const clueBox = window.document.getElementById('lessonSquirrelClueBox');
  eq(clueBox.style.display, 'block', 'İpucu yalnızca #lessonSquirrelClueBox içinde görünmeli');
  eq(bubble.classList.contains('visible'), false, 'Ders içi ipucu tıklandığında maskot balonu açılmamalı');

  // Yanlış cevap verildiğinde de maskot balonu otomatik açılmamalı
  const wrongBtn = [...window.document.querySelectorAll('#qarea .option')].find(b => b.dataset.v === 'hayır');
  wrongBtn.click();
  eq(bubble.classList.contains('visible'), false, 'Yanlış cevap sonrası maskot balonu otomatik açılmamalı');
});

/* ============================================================
   45. Madde 3 (Yeni): Boss ve Seviye testinde #hintBtn ve #shimejiHintBtn kapalı olmalı
   ============================================================ */
test('45. Boss ve Seviye testinde yazma sorusundaki #hintBtn ve maskottaki #shimejiHintBtn kapalı olmalı', () => {
  const { window, run } = createEnv();
  run(`
    state.onboarded = true;
    state.name = 'SinavTest';
    initShimejiCompanion();
    const w = WORD_BY_KEY['greetings:hello'];
    runLesson({ title: 'A1 Boss Testi', questions: [qType(w)], bossGate: { maxEnergy: 3, sealsTotal: 5, correctPerSeal: 2 } });
  `);

  eq(Boolean(window.document.getElementById('hintBtn')), false, 'Boss testinde type sorusunda #hintBtn kapalı olmalı');
  const shBtn = window.document.getElementById('shimejiHintBtn');
  ok(Boolean(shBtn) && (shBtn.disabled || shBtn.style.display === 'none'), 'Boss testinde #shimejiHintBtn kapalı olmalı');

  // Seviye Belirleme Testi
  run(`
    const w = WORD_BY_KEY['greetings:hello'];
    runLesson({ title: 'Seviye Belirleme Testi', questions: [qType(w)], isExam: true });
  `);
  eq(Boolean(window.document.getElementById('hintBtn')), false, 'Seviye testinde #hintBtn kapalı olmalı');
  ok(shBtn.disabled && shBtn.style.display === 'none', 'Seviye testinde #shimejiHintBtn kapalı olmalı');
});

/* ============================================================
   46. Mobil <=480px kompakt stiller, ünite sayfası Türkçeleştirme ve telaffuzda ❌/✅ simge koruması
   ============================================================ */
test('46. Mobil <=480px kompakt kurallar (>=14px yazı, >=48px dokunma), ünite sayfası Türkçe/sade ve telaffuzda ❌ yerine 🙅', () => {
  const css = fs.readFileSync(path.join(ROOT, 'css/style.css'), 'utf8');
  const m = css.match(/@media\s*\(max-width:\s*480px\)\s*\{([\s\S]*)\}\s*$/);
  ok(Boolean(m), 'css/style.css içinde @media (max-width: 480px) bloğu bulunmalı');
  ok(m[1].includes('min-height: 48px'), 'Mobil dokunma alanları en az 48px olmalı');
  ok(m[1].includes('font-size: 14px'), 'Mobil gövde yazısı en az 14px olmalı');
  ok(m[1].includes('flex-wrap: nowrap'), 'Mobil ipucu çubuğu tek satır olmalı');

  const { window, run } = createEnv();
  run(`
    state.onboarded = true;
    state.name = 'UniteTest';
    window.__patilingoAppStarted = true;
  `);
  window.location.hash = '#/grammar/tobe';
  window.router();
  const card = window.document.getElementById('chapterProgressionCard');
  ok(Boolean(card), 'Ünite ilerleme kartı render olmalı');
  ok(!/Chapter Progression|\bStatus\b|\bCurrent\b|\bLocked\b|\bCompleted\b|In-Progress/.test(card.textContent), 'Ünite sayfasında İngilizce durum/ilerleme etiketi kalmamalı: ' + card.textContent);
  ok(Boolean(window.document.getElementById('unitStartLessonBtn')), 'Ünite sayfasında Derse Başla düğmesi bulunmalı');
  eq(card.querySelectorAll('.progress').length, 1, 'İlerleme çubuğu ünite kartında yalnızca bir kez gösterilmeli');

  // Telaffuz sorusunda ❌ (no) yerine 🙅 gösterilmeli, data.js değişmemeli
  eq(run('WORD_BY_KEY["greetings:no"].emoji'), '❌', 'data.js ders içeriğine dokunulmamış olmalı');
  run(`
    const w = WORD_BY_KEY['greetings:no'];
    runLesson({ title: 'Selamlaşma', questions: [qSpeak(w)] });
  `);
  const speakEmoji = window.document.querySelector('#qarea .q-emoji')?.textContent || '';
  eq(speakEmoji, '🙅', 'Telaffuz sorusunda ❌ yerine 🙅 gösterilmeli');
});

/* ============================================================
   47. 360px görsel düzeltmeler: üst sayaçlar yan yana, alt menüde Ana Sayfa kesilmez, maskot düğmesi animasyonda bozulmaz
   ============================================================ */
test('47. 360px CSS kuralları: .mh-badge tek satır yan yana, .mobile-nav kesilmesiz ve .shimeji-pet animasyonları kilitli', () => {
  const css = fs.readFileSync(path.join(ROOT, 'css/style.css'), 'utf8');
  ok(css.includes('.mh-badge') && css.includes('flex-direction: row !important') && css.includes('white-space: nowrap !important'), 'Üst sayaçlarda simge ve rakam yan yana (row + nowrap) olmalı');
  ok(css.includes('.mobile-nav .nav-link') && css.includes('text-overflow: clip !important'), 'Alt menüde Ana Sayfa kesilmemeli');
  ok(css.includes('.shimeji-pet[class*="state-"] .shimeji-sprite-wrap svg'), 'Maskot düğmesinde state-* animasyonları mobil kenar düğmesini bozmamalı');
});

/* ============================================================
   Test Çalıştırıcı (Runner)
   ============================================================ */
(async () => {
  let passed = 0;
  let failed = 0;

  for (const t of tests) {
    try {
      await t.fn();
      console.log(`✅ ${t.name}`);
      passed++;
    } catch (err) {
      console.error(`❌ ${t.name}`);
      console.error(`     → ${err.message}`);
      if (err.stack) {
        const stackLines = err.stack.split('\n').slice(1, 4).join('\n');
        console.error(`     ${stackLines}`);
      }
      failed++;
    }
  }

  console.log(`\n${passed}/${passed + failed} test geçti.`);
  process.exit(failed > 0 ? 1 : 0);
})();
