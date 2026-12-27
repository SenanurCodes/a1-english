/* ============================================================
   Alıştırma üreticileri + ders oynatıcı (lesson runner)
   ============================================================ */

/* ---------- Soru üreticileri ---------- */
function distractorWords(word, n = 3) {
  const unit = UNIT_BY_ID[word.unitId];
  let pool = unit.words.filter(w => w.en !== word.en && w.tr !== word.tr);
  if (pool.length < n) pool = ALL_WORDS.filter(w => w.en !== word.en && w.tr !== word.tr);
  return sample(pool, n);
}

function qEnToTr(w) {
  return {
    kind: 'mc', qType: 'vocab', isEnVisible: true, wordEn: w.en, wordTr: w.tr,
    prompt: `<span class="en-word">${esc(w.en)}</span> ne demek?`, speak: w.en,
    options: shuffle([w.tr, ...distractorWords(w).map(d => d.tr)]), answer: w.tr, wordKey: w.key, unit: UNIT_BY_ID[w.unitId].en
  };
}
function qTrToEn(w) {
  return {
    kind: 'mc', qType: 'vocab', isEnVisible: false, wordEn: w.en, wordTr: w.tr,
    emoji: w.emoji, prompt: `<b>"${esc(w.tr)}"</b> İngilizcede hangisi?`, speakAfter: w.en,
    options: shuffle([w.en, ...distractorWords(w).map(d => d.en)]), answer: w.en, wordKey: w.key, unit: UNIT_BY_ID[w.unitId].en
  };
}
function qListen(w) {
  return {
    kind: 'listen', qType: 'vocab', isEnVisible: false, wordEn: w.en, wordTr: w.tr,
    speak: w.en, options: shuffle([w.en, ...distractorWords(w).map(d => d.en)]),
    answer: w.en, wordKey: w.key, unit: UNIT_BY_ID[w.unitId].en
  };
}
function qType(w) {
  return {
    kind: 'type', qType: 'vocab', isEnVisible: false, wordEn: w.en, wordTr: w.tr,
    emoji: w.emoji, prompt: `<b>"${esc(w.tr)}"</b> İngilizce nasıl yazılır?`, answer: w.en, speakAfter: w.en, wordKey: w.key, unit: UNIT_BY_ID[w.unitId].en
  };
}
function qSpeak(w) {
  return { kind: 'speak', emoji: w.emoji, target: w.en, tr: w.tr, answer: w.en, speakAfter: w.en, wordKey: w.key, unit: UNIT_BY_ID[w.unitId].en };
}
function qMatch(words) {
  return { kind: 'match', pairs: words.map(w => ({ left: w.en, right: w.tr, key: w.key })), unit: UNIT_BY_ID[words[0].unitId].en };
}
function qGrammarMC(unit, [q, opts, why]) {
  const answer = opts[0];
  return {
    kind: 'mc', qType: 'grammar', prompt: esc(q).replace('___', '<span class="blank">___</span>'), options: shuffle(opts), answer,
    speakAfter: q.replace(/\s*\(.*?\)\s*/g, ' ').replace('___', answer).trim(), unit: unit.en, rawQ: q, why: why || ''
  };
}
function qOrder(unit, [s, tr, why]) {
  return { kind: 'order', qType: 'grammar', tr, answer: s, words: shuffle(s.split(' ')), unit: unit ? unit.en : '', why: why || '' };
}

function buildVocabLesson(unit) {
  const w = sample(unit.words, Math.min(8, unit.words.length));
  const makers = [qEnToTr, qEnToTr, qTrToEn, qListen, qEnToTr, qType, qTrToEn, qListen];
  const qs = shuffle(w.map((word, i) => makers[i % makers.length](word)));
  qs.splice(3, 0, qMatch(sample(w, 4)));
  qs.push(qSpeak(sample(w, 1)[0])); // Konuşma ve telaffuz sorusu ekle
  return qs;
}

function buildGrammarLesson(unit) {
  const mcs = sample(unit.mc, 7).map(m => qGrammarMC(unit, m));
  const orders = sample(unit.order, 3).map(o => qOrder(unit, o));
  const qs = [...mcs];
  qs.splice(3, 0, orders[0]);
  qs.splice(7, 0, orders[1]);
  qs.push(orders[2]);
  return qs.filter(Boolean);
}

function buildUnitLesson(unit) {
  return unit.type === 'vocab' ? buildVocabLesson(unit) : buildGrammarLesson(unit);
}

function buildReviewLesson(words) {
  const makers = [qEnToTr, qTrToEn, qListen, qType];
  return shuffle(words).slice(0, 10).map(w => makers[Math.floor(Math.random() * makers.length)](w));
}

function buildPlacementTest() {
  // 97 ünite yerine tüm müfredatı (A1, A2, B1, B2) dengeli temsil eden 15 soruluk pratik seviye testi
  const count = 15;
  const step = (UNITS.length - 1) / (count - 1);
  const selectedUnits = [];
  for (let i = 0; i < count; i++) {
    const idx = Math.round(i * step);
    selectedUnits.push(UNITS[idx]);
  }
  return selectedUnits.map(u => {
    const q = u.type === 'vocab' ? qTrToEn(sample(u.words, 1)[0]) : qGrammarMC(u, sample(u.mc, 1)[0]);
    q.unitIndex = u.index;
    delete q.wordKey; // seviye testi kelime istatistiğini etkilemesin
    return q;
  });
}

function buildA1BossTest() {
  const vocabUnits = UNITS.filter(u => u.type === 'vocab' && u.level === 'A1');
  const grammarUnits = UNITS.filter(u => u.type === 'grammar' && u.level === 'A1');
  const vocabQuestions = sample(vocabUnits, 8).map(u => {
    const w = sample(u.words, 1)[0];
    const maker = pickOne([qEnToTr, qTrToEn, qListen, qType]);
    const q = maker(w);
    delete q.wordKey;
    return q;
  });
  const grammarQuestions = sample(grammarUnits, 7).map(u => {
    return qGrammarMC(u, sample(u.mc, 1)[0]);
  });
  return shuffle([...vocabQuestions, ...grammarQuestions]);
}

function buildA2BossTest() {
  const vocabUnits = UNITS.filter(u => u.type === 'vocab' && u.level === 'A2');
  const grammarUnits = UNITS.filter(u => u.type === 'grammar' && u.level === 'A2');
  const vocabQuestions = sample(vocabUnits, 8).map(u => {
    const w = sample(u.words, 1)[0];
    const maker = pickOne([qEnToTr, qTrToEn, qListen, qType]);
    const q = maker(w);
    delete q.wordKey;
    return q;
  });
  const grammarQuestions = sample(grammarUnits, 7).map(u => {
    return qGrammarMC(u, sample(u.mc, 1)[0]);
  });
  return shuffle([...vocabQuestions, ...grammarQuestions]);
}

function buildB1BossTest() {
  const vocabUnits = UNITS.filter(u => u.type === 'vocab' && u.level === 'B1');
  const grammarUnits = UNITS.filter(u => u.type === 'grammar' && u.level === 'B1');
  const vocabQuestions = sample(vocabUnits, 8).map(u => {
    const w = sample(u.words, 1)[0];
    const maker = pickOne([qEnToTr, qTrToEn, qListen, qType]);
    const q = maker(w);
    delete q.wordKey;
    return q;
  });
  const grammarQuestions = sample(grammarUnits, 7).map(u => {
    return qGrammarMC(u, sample(u.mc, 1)[0]);
  });
  return shuffle([...vocabQuestions, ...grammarQuestions]);
}

function buildB2BossTest() {
  const vocabUnits = UNITS.filter(u => u.type === 'vocab' && u.level === 'B2');
  const grammarUnits = UNITS.filter(u => u.type === 'grammar' && u.level === 'B2');
  const vocabQuestions = sample(vocabUnits, 8).map(u => {
    const w = sample(u.words, 1)[0];
    const maker = pickOne([qEnToTr, qTrToEn, qListen, qType]);
    const q = maker(w);
    delete q.wordKey;
    return q;
  });
  const grammarQuestions = sample(grammarUnits, 7).map(u => {
    return qGrammarMC(u, sample(u.mc, 1)[0]);
  });
  return shuffle([...vocabQuestions, ...grammarQuestions]);
}


const SUPPORT_REPORT_EMAIL = 'senanurcodes@gmail.com';
const REPORT_APP_VERSION = '2.9.67';

function buildQuestionReportMailto(unitTitle, q) {
  const unitLabel = String((q && q.unit) || unitTitle || 'Bilinmeyen Ünite').trim().slice(0, 120);
  const rawPrompt = q
    ? stripTags(q.rawQ || q.prompt || q.target || q.tr || q.speak || (Array.isArray(q.pairs) ? q.pairs.map(p => (Array.isArray(p) ? p[0] : p.left)).join(', ') : ''))
    : '';
  const questionText = String(rawPrompt || 'Soru metni yok').replace(/\s+/g, ' ').trim().slice(0, 240);
  const ver = (typeof APP_VERSION === 'string' && APP_VERSION) ? APP_VERSION : REPORT_APP_VERSION;
  const subject = `PatiLingo Hata Bildirimi — ${unitLabel}`;
  const body = [
    'Merhaba,',
    '',
    'Aşağıdaki soruda bir hata fark ettim:',
    `- Ünite: ${unitLabel}`,
    `- Soru: ${questionText}`,
    `- Uygulama Sürümü: v${ver}`,
    '',
    'Açıklama:'
  ].join('\n');
  return `mailto:${SUPPORT_REPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

function buildVocabWrongFeedbackHtml(q, given, correct) {
  const lines = [];
  const all = (typeof ALL_WORDS !== 'undefined' && Array.isArray(ALL_WORDS)) ? ALL_WORDS : [];
  const findWord = (val) => {
    const clean = String(val || '').trim().toLowerCase();
    if (!clean || clean === '(bilmiyorum)') return null;
    return all.find(w => w.en.toLowerCase() === clean || w.tr.toLowerCase() === clean) || null;
  };
  const chosenWord = findWord(given);
  const correctWord = (q.wordKey && typeof WORD_BY_KEY !== 'undefined' && WORD_BY_KEY[q.wordKey])
    ? WORD_BY_KEY[q.wordKey]
    : (q.wordEn && q.wordTr ? { en: q.wordEn, tr: q.wordTr } : findWord(correct));

  if (chosenWord) {
    lines.push(`<div class="fb-explain" id="fbChosenPair">Seçtiğin: <b>${esc(chosenWord.en)}</b> = ${esc(chosenWord.tr)}</div>`);
  }
  if (correctWord) {
    lines.push(`<div class="fb-explain" id="fbCorrectPair">Doğrusu: <b>${esc(correctWord.en)}</b> = ${esc(correctWord.tr)}</div>`);
  }
  const meta = getWordMetaForQuestion(q);
  if (meta && meta.example) {
    lines.push(`<div class="fb-explain" id="fbExampleLine">💬 <b>Örnek:</b> ${esc(meta.example)}</div>`);
  }
  return lines.join('');
}

/* ---------- Ders oynatıcı ---------- */
let lessonKeyHandler = null;
document.addEventListener('keydown', e => { if (lessonKeyHandler) lessonKeyHandler(e); });

function getWordMetaForQuestion(q) {
  if (!q) return null;
  if (q.wordKey && typeof WORD_BY_KEY !== 'undefined' && WORD_BY_KEY[q.wordKey]) {
    const w = WORD_BY_KEY[q.wordKey];
    if (w.situation || w.example) return { situation: w.situation || '', example: w.example || '', en: w.en, tr: w.tr };
  }
  if (q.wordEn && typeof ALL_WORDS !== 'undefined') {
    const found = ALL_WORDS.find(w => w.en.toLowerCase() === String(q.wordEn).toLowerCase() && (w.situation || w.example));
    if (found) return { situation: found.situation || '', example: found.example || '', en: found.en, tr: found.tr };
  }
  return null;
}

function maskTargetInExample(example, targetEn) {
  if (!example || !targetEn) return example || '';
  const escaped = String(targetEn).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`\\b${escaped}\\b`, 'gi');
  return String(example).replace(re, '___');
}

function eliminateWrongOptions(area, correctAnswer) {
  if (!area) return 0;
  const allOpts = [...area.querySelectorAll('.option')];
  const wrongVisible = allOpts.filter(b => b.dataset.v !== correctAnswer && !b.disabled && !b.classList.contains('eliminated'));
  if (!wrongVisible.length) return 0;
  const targetRemove = allOpts.length >= 4 ? Math.min(2, wrongVisible.length) : Math.min(1, wrongVisible.length);
  const toHide = shuffle(wrongVisible).slice(0, targetRemove);
  toHide.forEach(b => {
    b.disabled = true;
    b.classList.add('eliminated');
    b.style.opacity = '0.28';
    b.style.pointerEvents = 'none';
    b.style.textDecoration = 'line-through';
  });
  return toHide.length;
}

function getProgressiveHintSteps(q) {
  if (!q) return [];
  const meta = getWordMetaForQuestion(q);
  const steps = [];

  if (q.kind === 'listen') {
    // Dinleme sorusunda cevabı ele veren Türkçe durum açıklaması gösterilmez!
    if (meta && meta.example) {
      const masked = maskTargetInExample(meta.example, q.wordEn || q.answer);
      steps.push({ type: 'example', html: `💬 <b>Örnek cümle:</b> "${esc(masked)}"` });
    }
    if (Array.isArray(q.options) && q.options.length >= 3) {
      steps.push({ type: 'eliminate' });
    }
    return steps;
  }

  if (q.qType === 'vocab' || q.wordKey || q.wordEn) {
    if (meta && meta.situation) {
      steps.push({ type: 'situation', html: `📍 <b>Kullanıldığı durum:</b> ${esc(meta.situation)}` });
    }
    if (meta && meta.example) {
      const exText = q.isEnVisible ? meta.example : maskTargetInExample(meta.example, q.wordEn || q.answer);
      steps.push({ type: 'example', html: `💬 <b>Örnek cümle:</b> "${esc(exText)}"` });
    }
    if (q.kind === 'mc' && Array.isArray(q.options) && q.options.length >= 3) {
      steps.push({ type: 'eliminate' });
    }
    return steps;
  }

  if (q.kind === 'order') {
    steps.push({
      type: 'rule',
      html: 'İngilizce cümlede önce <b>Özne + Fiil</b> gelir; soru cümlesinde yardımcı fiil özneden önce yer alır.'
    });
    return steps;
  }

  if (q.kind === 'match') {
    steps.push({
      type: 'rule',
      html: 'Aynı anlama gelen İngilizce ve Türkçe çiftleri sırayla eşleştir.'
    });
    return steps;
  }

  // Gramer MC soruları (harf/cevap vermeden kurala yönlendirme + yanlış şık eleme)
  const promptText = stripTags(q.prompt || '');
  if (promptText.includes('___')) {
    if (/^\s*___/.test(promptText) || promptText.includes('?')) {
      steps.push({ type: 'rule', html: 'Soru cümlesinde yardımcı fiil özneden önce gelir; öznenin tekil mi çoğul mu olduğuna bak.' });
    } else if (/\b(She|He|It|My mother|My father|The dog|Ayşe)\b/i.test(promptText)) {
      steps.push({ type: 'rule', html: 'Cümlede tekil özne (<b>He / She / It</b>) var; buna uygun tekil biçimi seç.' });
    } else if (/\b(They|We|You)\b/i.test(promptText)) {
      steps.push({ type: 'rule', html: 'Cümlede çoğul veya <b>You / We / They</b> öznesi var; buna uygun biçimi seç.' });
    } else {
      steps.push({ type: 'rule', html: 'Cümledeki özneye ve zaman ipucuna odaklanarak uygun yapıyı seç.' });
    }
  }
  if (q.kind === 'mc' && Array.isArray(q.options) && q.options.length >= 3) {
    steps.push({ type: 'eliminate' });
  }
  return steps;
}

function getSquirrelQuestionClue(q) {
  if (!q) return 'Soruyu dikkatlice oku, özne ve zaman ipuçlarına bak!';
  if (q.explain) return q.explain;
  const steps = getProgressiveHintSteps(q);
  const firstText = steps.find(s => s.html);
  if (firstText) return firstText.html;
  const m = (typeof mascotService !== 'undefined' && mascotService.getActive) ? mascotService.getActive() : { name: 'Yoldaş', icon: '🐾' };
  return `Sesli dinleme (🔊) ile tekrar dinleyebilir veya şıkları eleyebilirsin. ${esc(m.name)} sana güveniyor! ${esc(m.icon || '🐾')}`;
}

function getUnitLogicBanner(title = '') {
  const t = String(title || '').toLowerCase();
  const m = (typeof mascotService !== 'undefined' && mascotService.getActive) ? mascotService.getActive() : { name: 'Yoldaş', itemIcon: '🐾' };
  let badge = '🧠 Türk Beyni için İngilizce İpucu';
  let trWay = 'Türkçeden kelime kelime çeviri yapmak ("I am agree" gibi) en büyük tuzaktır.';
  let enWay = `Her yeni kelimeyi ${m.name} ile birlikte biriktirdiğin bir hazine (${m.itemIcon || '🐾'}) gibi düşün; cümle kurarken önce 🚂 Kim? + 🚃 Ne yapıyor? sırasını izle!`;

  if (t.includes('be') || t.includes('tanışma') || t.includes('selam') || t.includes('aile') || t.includes('meslek')) {
    badge = '🧠 Türk Beyni vs İngilizce Mantığı';
    trWay = 'Türkçede "Ben öğrenciyim" derken fiil kullanmayız, ismin sonuna "-yim" eki takarız.';
    enWay = 'İngilizcede ise cümle fiilsiz olmaz! Lokomotifin (I/You/He) hemen arkasına "am / is / are" bağlanır: "I am a student."';
  } else if (t.includes('geniş') || t.includes('rutin') || t.includes('fiil') || t.includes('zaman')) {
    badge = '🚂 Lokomotif Kuralı · Söz Dizimi';
    trWay = 'Türkçede yüklemi en sona saklarız: "Ben her sabah kahve içerim."';
    enWay = 'İngilizcede eylem (fiil) bekletilmez! Özne (🚂 I) + Eylem (🚃 drink) hemen birleşir: "I drink coffee every morning."';
  }

  return {
    badge,
    title: badge,
    trWay,
    enWay,
    body: `${trWay} ${enWay}`
  };
}

function runLesson({ title, questions, color = '#5C7CFA', exitTo = '#/home', onFinish, retry, isExam: isExamProp, bossGate = null }) {
  const view = $('#view');
  document.body.classList.add('focus-mode');
  if (typeof window !== 'undefined') window.currentActiveLessonIsExam = false;
  if (typeof shimejiController !== 'undefined' && shimejiController && typeof shimejiController.closeBubble === 'function') {
    shimejiController.closeBubble();
  }
  let idx = 0;
  const results = [];
  const isExam = Boolean(isExamProp || bossGate || (title && (title.includes('Test') || title.includes('Boss') || title.includes('Sınav') || title.includes('Seviye'))));
  if (typeof window !== 'undefined') window.currentActiveLessonIsExam = isExam;
  const syncExamShimejiHintBtn = (locked) => {
    const shBtn = $('#shimejiHintBtn');
    if (shBtn) {
      shBtn.style.display = locked ? 'none' : '';
      shBtn.disabled = Boolean(locked);
    }
  };
  syncExamShimejiHintBtn(isExam);
  const activeMascot = (typeof mascotService !== 'undefined') ? mascotService.getActive() : { id: 'squirrel', name: 'Yoldaş', icon: '🐾', itemIcon: '🌰' };
  const energyIconMap = { squirrel: '🌰', cat: '🐟', panda: '🎋', dog: '🦴', owl: '🪶' };
  const bossEnergyIcon = energyIconMap[activeMascot.id] || activeMascot.itemIcon || '🐾';
  const bossMaxEnergy = bossGate?.maxEnergy || 3;
  const bossTotalSeals = bossGate?.sealsTotal || 5;
  const bossCorrectPerSeal = bossGate?.correctPerSeal || 2;
  let bossEnergy = bossMaxEnergy;
  let bossCorrectCount = 0;
  let bossStreak = 0;
  const logicInfo = getUnitLogicBanner(title);

  const renderBossHudHtml = () => {
    if (!bossGate) return '';
    const sealsBroken = Math.min(bossTotalSeals, Math.floor(bossCorrectCount / bossCorrectPerSeal));
    const energyHtml = Array.from({ length: bossMaxEnergy }, (_, i) =>
      `<span class="bg-energy ${i < bossEnergy ? 'alive' : 'spent'}" aria-hidden="true">${bossEnergyIcon}</span>`
    ).join('');
    const sealsHtml = Array.from({ length: bossTotalSeals }, (_, i) =>
      `<span class="bg-seal ${i < sealsBroken ? 'open' : 'locked'}" aria-hidden="true">${i < sealsBroken ? '🔓' : '🔒'}</span>`
    ).join('');
    return `
      <div class="boss-gate-hud" id="bossGateHud">
        ${bossGate.subtitle ? `<div class="bgh-sub">${esc(bossGate.subtitle)}</div>` : ''}
        <div class="bgh-row">
          <div class="bgh-group" title="${esc(activeMascot.name || 'Yoldaş')} Enerjisi (3 üst üste doğru = +1 enerji)">
            <span class="bgh-lbl">${esc(activeMascot.icon || '🐾')} Enerji</span>
            <div class="bgh-icons">${energyHtml}</div>
          </div>
          ${bossStreak > 0 && bossEnergy < bossMaxEnergy ? `<span class="bgh-combo">🔥 ${bossStreak}/3</span>` : ''}
          <div class="bgh-group" title="Dünya Kapısı Mühürleri">
            <span class="bgh-lbl">Kapı (${sealsBroken}/${bossTotalSeals})</span>
            <div class="bgh-icons">${sealsHtml}</div>
          </div>
        </div>
      </div>`;
  };

  view.innerHTML = `
    <div class="lesson" style="--accent:${color}">
      <div class="lesson-top">
        <button class="icon-btn" id="quit" aria-label="Dersten çık" title="Çık">✕</button>
        <div class="progress"><div class="bar" id="pbar"></div></div>
        <div class="lesson-count" id="lcount"></div>
      </div>
      <div class="lesson-title">${esc(title)}</div>
      ${bossGate ? `<div id="bossGateHudWrap">${renderBossHudHtml()}</div>` : ''}
      ${!isExam ? `
      <div class="lesson-squirrel-bar" id="lessonSquirrelHelper" style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 12px;margin-bottom:12px;border-radius:12px;background:color-mix(in srgb, var(--primary, #4F46E5) 8%, var(--card-bg, #fff));border:1px dashed var(--border, #e2e8f0);flex-wrap:nowrap;">
        <div style="display:flex;align-items:center;gap:8px;font-size:0.88rem;min-width:0;">
          <span style="font-size:1.15rem;flex-shrink:0;">${esc(activeMascot.icon || '🐾')}</span>
          <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;"><b>${esc(activeMascot.name || 'Yoldaş')}:</b> İpucu ister misin?</span>
        </div>
        <button type="button" class="btn btn-ghost sm" id="lessonSquirrelBtn" aria-label="${esc(activeMascot.name || 'Yoldaş')}'tan soru ipucu al" style="font-weight:800;white-space:nowrap;flex-shrink:0;">💡 İpucu Al</button>
      </div>
      <div id="lessonSquirrelClueBox" style="display:none;padding:10px 14px;margin-bottom:14px;border-radius:12px;background:color-mix(in srgb, #F59E0B 12%, var(--card-bg, #fff));border:1px solid rgba(245, 158, 11, 0.35);font-size:0.88rem;line-height:1.45;"></div>
      ` : ''}
      <div class="q-area" id="qarea"></div>
      <div class="q-report-row" style="display:flex;justify-content:flex-end;margin-top:6px;">
        <a class="btn btn-ghost sm report-issue-btn" id="questionReportBtn" href="mailto:${SUPPORT_REPORT_EMAIL}" style="font-size:0.78rem;opacity:0.8;" aria-label="Bu soruda hata bildir">🚩 Hata bildir</a>
      </div>
      <div class="feedback" id="feedback"></div>
    </div>`;

  $('#quit').onclick = () => {
    if (idx === 0 || confirm('Dersten çıkmak istiyor musun? İlerleme kaydedilmeyecek.')) {
      lessonKeyHandler = null;
      if (typeof window !== 'undefined') {
        window.currentActiveLessonQuestion = null;
        window.currentActiveLessonIsExam = false;
      }
      syncExamShimejiHintBtn(false);
      location.hash = exitTo;
    }
  };

  function updateProgress() {
    $('#pbar').style.width = `${(idx / questions.length) * 100}%`;
    $('#lcount').textContent = `${Math.min(idx + 1, questions.length)}/${questions.length}`;
    const logicBannerEl = $('#lessonLogicBanner');
    if (logicBannerEl) {
      logicBannerEl.style.display = idx === 0 ? 'block' : 'none';
    }
  }

  function show() {
    updateProgress();
    const q = questions[idx];
    if (typeof window !== 'undefined') window.currentActiveLessonQuestion = q;
    const area = $('#qarea');
    const fb = $('#feedback');
    const clueBox = $('#lessonSquirrelClueBox');
    if (clueBox) { clueBox.style.display = 'none'; clueBox.innerHTML = ''; }
    const sqBtn = $('#lessonSquirrelBtn');
    let hintStepIdx = 0;
    const revealedHints = [];
    if (sqBtn) {
      sqBtn.onclick = () => {
        if (!clueBox) return;
        const steps = getProgressiveHintSteps(q);
        let msgHtml = '';
        if (hintStepIdx < steps.length) {
          const cur = steps[hintStepIdx];
          hintStepIdx++;
          if (cur.type === 'eliminate') {
            const removed = eliminateWrongOptions(area, q.answer);
            msgHtml = removed > 0
              ? `✂️ <b>${removed} yanlış şık elendi!</b>${q.speak ? ' İstersen 🔊 ile tekrar dinleyebilirsin.' : ''}`
              : '✂️ Yanlış şıklar zaten elendi.';
          } else {
            msgHtml = cur.html;
          }
          if (msgHtml && !revealedHints.includes(msgHtml)) revealedHints.push(msgHtml);
        } else if (revealedHints.length === 0) {
          const fallbackMsg = q.speak
            ? '🔊 Sesli dinleme butonuna basarak telaffuzu tekrar dinleyebilirsin.'
            : `${esc(activeMascot.name || 'Yoldaş')} sana güveniyor! Soruyu dikkatlice okuyup tekrar dene.`;
          revealedHints.push(fallbackMsg);
        }
        clueBox.style.display = 'block';
        clueBox.innerHTML = `${esc(activeMascot.icon || '🐾')} <b>${esc(activeMascot.name || 'Yoldaş')} — İpucu:</b><div style="margin-top:4px;display:flex;flex-direction:column;gap:4px;">${revealedHints.map(h => `<div>${h}</div>`).join('')}</div>`;
        if (q.speak) {
          speak(String(q.speak), 'en');
        }
      };
    }
    const reportBtn = $('#questionReportBtn');
    if (reportBtn) {
      reportBtn.setAttribute('href', buildQuestionReportMailto(title, q));
    }
    fb.className = 'feedback'; fb.innerHTML = '';
    area.innerHTML = '';
    area.classList.remove('pop'); void area.offsetWidth; area.classList.add('pop');
    lessonKeyHandler = null;
    RENDERERS[q.kind](q, area, (ok, info = {}) => finish(q, ok, info));
  }

  let bossReplacementCount = 0;
  function buildBossReplacementQuestion() {
    if (typeof ALL_WORDS !== 'undefined' && Array.isArray(ALL_WORDS) && ALL_WORDS.length >= 4 && typeof qEnToTr === 'function') {
      const w = pickOne(ALL_WORDS);
      return qEnToTr(w, ALL_WORDS);
    }
    return { kind: 'mc', prompt: '"hello" Türkçede ne demek?', options: ['merhaba', 'hoşça kal', 'teşekkürler'], answer: 'merhaba' };
  }

  function finish(q, ok, { given = '', correct = q.answer || '', skipped = false } = {}) {
    const effectiveOk = Boolean(ok && !skipped);
    let trapMeta = null;
    if (!effectiveOk && !skipped && q.kind !== 'match') {
      const mistakeObj = { q: q.rawQ || stripTags(q.prompt || q.tr || q.speak || ''), given, correct, unit: q.unit || title, kind: q.kind };
      if (typeof classifyTurkishTrap === 'function') {
        trapMeta = classifyTurkishTrap(mistakeObj);
      }
      recordMistake(mistakeObj);
    }
    results.push({ q, ok: effectiveOk, given, correct, skipped, trapMeta });
    if (q.wordKey && !skipped) recordWord(q.wordKey, effectiveOk);
    if (!skipped) {
      effectiveOk ? sfx.good() : sfx.bad();
    }
    if (!skipped && typeof window !== 'undefined' && typeof window.shimejiOnLessonAnswer === 'function') {
      window.shimejiOnLessonAnswer(effectiveOk, q);
    }
    if (q.speakAfter) setTimeout(() => speak(q.speakAfter), 250);

    if (bossGate) {
      if (skipped) {
        // Nötr atlama: enerji düşmez, mühür/kombo artmaz, yerine yeni yazılı soru eklenir
        if (bossReplacementCount < 10) {
          bossReplacementCount++;
          questions.push(buildBossReplacementQuestion());
        }
      } else if (effectiveOk) {
        bossCorrectCount++;
        bossStreak++;
        if (bossStreak >= 3 && bossEnergy < bossMaxEnergy) {
          bossEnergy++;
          bossStreak = 0;
          if (typeof toast === 'function') toast(`✨ 3 Kombo! +1 ${bossEnergyIcon} Yoldaş enerjisi geri kazanıldı!`);
        }
      } else {
        bossStreak = 0;
        bossEnergy = Math.max(0, bossEnergy - 1);
      }
      const hudWrap = $('#bossGateHudWrap');
      if (hudWrap) hudWrap.innerHTML = renderBossHudHtml();
    }

    const fb = $('#feedback');
    const fbReportHref = buildQuestionReportMailto(title, q);
    const isVocabQ = Boolean(q.qType === 'vocab' || q.wordKey || q.wordEn);
    const vocabWrongHtml = (!effectiveOk && !skipped && isVocabQ) ? buildVocabWrongFeedbackHtml(q, given, correct) : '';
    const grammarWhyHtml = (!effectiveOk && !skipped && !isVocabQ && q.why)
      ? `<div class="fb-explain" id="fbWhyBox" style="margin-top:4px;"><b>Neden?</b> ${esc(q.why)}</div>`
      : '';
    const showLegacyTrap = Boolean(!effectiveOk && !skipped && !isVocabQ && !grammarWhyHtml && trapMeta);
    fb.className = `feedback show ${skipped ? 'neutral' : (effectiveOk ? 'ok' : 'bad')}`;
    fb.innerHTML = `
      <div class="fb-inner">
        <div class="fb-text">
          <div class="fb-title">${skipped ? 'Soru Atlandı (Nötr) ⏩' : (effectiveOk ? pickOne(['Harika! ⭐', 'Süper! ⭐', 'Doğru! ✅', 'Mükemmel! 🌟', 'Aferin! 👏']) : (isVocabQ || grammarWhyHtml ? 'Tekrar Bakalım' : 'Küçük Bir Tuzak! 🪤'))}</div>
          ${skipped ? `<div class="muted small" style="font-weight:700;margin-top:2px;">${bossGate ? 'Sesli soru atlandı; enerjin düşmedi ve yerine yeni soru eklendi.' : 'Sesli soru atlandı; puan ve başarı oranına dahil edilmedi.'} Doğrusu: <b>${esc(correct)}</b></div>` : (!effectiveOk && correct && !vocabWrongHtml ? `<div class="fb-correct">Doğru cevap: <b>${esc(correct)}</b></div>` : '')}
          ${vocabWrongHtml}
          ${grammarWhyHtml}
          ${showLegacyTrap ? `<div class="fb-explain" style="margin-top:4px;"><b>${esc(trapMeta.trapTitle)}:</b> ${esc(trapMeta.trapTip)}</div>` : ''}
          ${q.explain ? `<div class="fb-explain">💡 ${esc(q.explain)}</div>` : ''}
          <div style="margin-top:6px;"><a class="btn btn-ghost sm report-issue-btn" id="feedbackReportBtn" href="${esc(fbReportHref)}" style="font-size:0.76rem;padding:4px 8px;opacity:0.85;" aria-label="Bu soruda hata bildir">🚩 Hata bildir</a></div>
        </div>
        <button class="btn btn-big ${skipped ? 'btn-secondary' : (effectiveOk ? 'btn-green' : 'btn-red')}" id="nextBtn">Devam →</button>
      </div>`;
    const sealsBrokenNow = bossGate ? Math.min(bossTotalSeals, Math.floor(bossCorrectCount / bossCorrectPerSeal)) : 0;
    const bossGateWon = Boolean(bossGate && sealsBrokenNow >= bossTotalSeals);
    const bossEnergyOut = Boolean(bossGate && bossEnergy <= 0 && !bossGateWon);
    const next = () => {
      if (bossGateWon) return end({ bossWon: true, sealsBroken: sealsBrokenNow, energyLeft: bossEnergy });
      if (bossEnergyOut) return end({ bossWon: false, energyDepleted: true, sealsBroken: sealsBrokenNow, energyLeft: 0 });
      idx++;
      idx < questions.length ? show() : end({ bossWon: sealsBrokenNow >= bossTotalSeals, sealsBroken: sealsBrokenNow, energyLeft: bossEnergy });
    };
    $('#nextBtn').onclick = next;
    $('#nextBtn').focus();
    lessonKeyHandler = e => { if (e.key === 'Enter') { e.preventDefault(); next(); } };
  }

  function end(bossOutcome = {}) {
    lessonKeyHandler = null;
    saveState();
    const answeredResults = results.filter(r => !r.skipped);
    const correct = answeredResults.filter(r => r.ok).length;
    const totalCount = answeredResults.length;
    const pct = totalCount > 0 ? Math.round((correct / totalCount) * 100) : 0;
    const out = onFinish ? onFinish(results, { correct, total: totalCount, pct, skippedCount: results.length - totalCount, ...bossOutcome }) || {} : {};
    const xp = out.xp ?? 0;
    if (bossOutcome.bossWon || (!bossOutcome.energyDepleted && totalCount > 0 && pct >= 70)) { sfx.win(); confetti(); }
    const wrong = results.filter(r => !r.ok && !r.skipped && r.q.kind !== 'match');
    $('#view').innerHTML = `
      <div class="lesson-end" style="--accent:${color}">
        <div class="end-emoji">${pct === 100 ? '🏆' : pct >= 70 ? '🎉' : '🌱'}</div>
        <h1>${pct === 100 ? 'Kusursuz! Hepsi Tamam!' : pct >= 70 ? 'Ders tamamlandı!' : `${esc(activeMascot.name || 'Yoldaş')} seninle! Birlikte pekiştirelim`}</h1>
        ${out.message ? `<p class="end-msg">${out.message}</p>` : ''}
        <div class="end-stats">
          <div class="stat-pill" style="--c:#51CF66"><span>Doğru</span><b>${correct}/${totalCount}</b></div>
          <div class="stat-pill" style="--c:#339AF0"><span>Başarı</span><b>%${pct}</b></div>
          <div class="stat-pill" style="--c:#FCC419"><span>🌰 Palamut (XP)</span><b>+${xp}</b></div>
        </div>
        ${wrong.length ? `<div class="card end-wrong"><h3>🪤 Dikkat Edeceğimiz Türk Tuzakları</h3>
          ${wrong.map(r => `<div class="wrong-row" style="flex-direction:column;align-items:flex-start;gap:4px;">
            <div style="display:flex;justify-content:space-between;width:100%;gap:8px;">
              <span>${esc(r.q.rawQ || stripTags(r.q.prompt || r.q.tr || r.q.speak || ''))} <i class="muted">(sen: ${esc(r.given || '—')})</i></span>
              <b>${esc(r.correct)}</b>
            </div>
            ${r.trapMeta ? `<div class="muted small">💡 ${esc(r.trapMeta.trapTitle)}</div>` : ''}
          </div>`).join('')}</div>` : ''}
        <div class="end-actions">
          ${retry ? '<button class="btn btn-ghost" id="retryBtn">🔁 Tekrar Dene</button>' : ''}
          <button class="btn btn-big btn-primary" id="doneBtn">Devam →</button>
        </div>
      </div>`;
    document.body.classList.remove('focus-mode');
    if (typeof window !== 'undefined') {
      window.currentActiveLessonQuestion = null;
      window.currentActiveLessonIsExam = false;
    }
    syncExamShimejiHintBtn(false);
    $('#doneBtn').onclick = () => { location.hash = out.exitTo || exitTo; };
    if (retry) $('#retryBtn').onclick = retry;
  }

  show();
}

function stripTags(s) {
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const d = document.createElement('div');
    d.innerHTML = s;
    return d.textContent;
  }
  return String(s || '').replace(/<[^>]*>/g, '');
}
function pickOne(a) { return a[Math.floor(Math.random() * a.length)]; }
function same(a, b) { return normalize(a).replace(/[-\s]/g, '') === normalize(b).replace(/[-\s]/g, ''); }

/* ---------- Soru tipleri ---------- */
const RENDERERS = {
  mc(q, area, done) {
    area.innerHTML = `
      <div class="q-head">
        ${q.emoji ? `<div class="q-emoji">${q.emoji}</div>` : ''}
        <div class="q-prompt">${q.prompt}</div>
        ${q.speak ? `<button class="speak-btn" id="spk" aria-label="Sesli dinle" title="Dinle">🔊</button>` : ''}
      </div>
      <div class="options">${q.options.map((o, i) => `<button class="option" data-v="${esc(o)}"><span class="key">${i + 1}</span>${esc(o)}</button>`).join('')}</div>`;
    if (q.speak) { $('#spk').onclick = () => speak(q.speak); setTimeout(() => speak(q.speak), 300); }
    bindOptions(area, q, done);
  },

  listen(q, area, done) {
    let answered = false;
    area.innerHTML = `
      <div class="q-head">
        <div class="q-prompt">Dinle ve duyduğunu seç 🎧</div>
        <div class="listen-audio-row">
          <button class="speak-btn big" id="spk" aria-label="Sesli dinle" title="Dinle">🔊</button>
          <button class="speak-btn slow" id="spkSlow" title="Yavaş" aria-label="Yavaş sesli dinle">🐢</button>
        </div>
      </div>
      <div class="options">${q.options.map((o, i) => `<button class="option" data-v="${esc(o)}"><span class="key">${i + 1}</span>${esc(o)}</button>`).join('')}</div>
      <div style="text-align:center;margin-top:14px;">
        <button type="button" class="btn btn-ghost sm cant-listen-btn" id="cantListenBtn" style="color:var(--muted);font-weight:700;">🔇 Şu an dinleyemiyorum</button>
      </div>`;
    $('#spk').onclick = () => speak(q.speak);
    $('#spkSlow').onclick = () => { const r = state.settings.rate; state.settings.rate = 0.5; speak(q.speak); state.settings.rate = r; };
    setTimeout(() => speak(q.speak), 300);
    bindOptions(area, q, (ok, meta) => {
      answered = true;
      done(ok, meta);
    });

    const cantListenBtn = $('#cantListenBtn');
    if (cantListenBtn) {
      cantListenBtn.onclick = () => {
        if (answered) return;
        answered = true;
        done(false, { given: '(Şu an dinleyemiyorum)', correct: q.answer, skipped: true, cantListen: true });
      };
    }
  },

  type(q, area, done) {
    const hideHintInExam = typeof window !== 'undefined' && Boolean(window.currentActiveLessonIsExam);
    area.innerHTML = `
      <div class="q-head">
        ${q.emoji ? `<div class="q-emoji">${q.emoji}</div>` : ''}
        <div class="q-prompt">${q.prompt}</div>
      </div>
      <div class="type-row">
        <input id="typeIn" class="type-input" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Buraya yaz..." />
        <button class="btn btn-primary" id="checkBtn">Kontrol Et</button>
      </div>
      <div class="type-actions-row">
        ${hideHintInExam ? '' : '<button type="button" class="hint-btn" id="hintBtn">💡 İpucu Al</button>'}
        <button type="button" class="btn btn-ghost sm" id="dontKnowBtn">❓ Bilmiyorum (Cevabı Gör)</button>
      </div>
      <div id="hintBox" class="hint-box" style="display:none;"></div>
      <div id="typeWarn" class="type-warn-msg" style="display:none;"></div>`;

    const inp = $('#typeIn');
    inp.focus();
    let answered = false;
    let hintLevel = 0;
    const hintBtn = $('#hintBtn');
    const hintBox = $('#hintBox');
    const warnBox = $('#typeWarn');

    const check = () => {
      if (answered) return;
      const val = inp.value.trim();
      if (!val) {
        // BOŞ BIRAKILDIĞINDA KULLANICIYI BİLGİLENDİR & TİTRE:
        inp.classList.remove('shake');
        void inp.offsetWidth;
        inp.classList.add('shake');
        inp.focus();
        warnBox.style.display = 'flex';
        warnBox.innerHTML = `⚠️ <b>Henüz bir şey yazmadın!</b> Bilmiyorsan 💡 İpucu alabilir veya <b>"Bilmiyorum"</b> butonuna basabilirsin.`;
        return;
      }
      answered = true;
      const ok = same(val, q.answer);
      inp.classList.add(ok ? 'ok' : 'bad');
      inp.disabled = true;
      done(ok, { given: val, correct: q.answer });
    };

    $('#checkBtn').onclick = check;
    inp.oninput = () => { warnBox.style.display = 'none'; };

    let dontKnowStep = 0;
    const dontKnowBtn = $('#dontKnowBtn');
    if (dontKnowBtn) {
      dontKnowBtn.onclick = () => {
        if (answered) return;
        if (dontKnowStep === 0) {
          dontKnowStep = 1;
          dontKnowBtn.textContent = '👀 Emin misin? Doğru cevabı aç';
          dontKnowBtn.style.color = '#e03131';
          hintBox.style.display = 'block';
          warnBox.style.display = 'none';
          hintBox.innerHTML = `❓ <b>Emin misin?</b> Bir kez daha deneyebilir ya da doğru cevabı görmek için tekrar <b>"Bilmiyorum"</b> butonuna basabilirsin.`;
          inp.focus();
        } else {
          answered = true;
          inp.classList.add('bad');
          inp.disabled = true;
          done(false, { given: '(Bilmiyorum)', correct: q.answer });
        }
      };
    };

    const typeSteps = getProgressiveHintSteps(q).filter(s => s.type !== 'eliminate');
    if (hintBtn) {
      hintBtn.onclick = () => {
        hintBox.style.display = 'block';
        warnBox.style.display = 'none';
        if (hintLevel < typeSteps.length) {
          hintBox.innerHTML = `💡 ${typeSteps[hintLevel].html}`;
          hintLevel++;
        } else {
          hintBox.innerHTML = `🔊 Telaffuzu dinleyip yazmayı dene; bilemezsen <b>"Bilmiyorum"</b> ile doğru cevabı görebilirsin.`;
          if (q.speak || q.speakAfter || q.answer) speak(String(q.speak || q.speakAfter || q.answer), 'en');
        }
        inp.focus();
      };
    }

    lessonKeyHandler = e => { if (e.key === 'Enter') { e.preventDefault(); check(); } };
  },

  speak(q, area, done) {
    const SPEAK_SAFE_EMOJI = { '❌': '🙅', '✅': '👍', '✖️': '🙅', '✔️': '👍', '❎': '🙅', '🚫': '🙅' };
    const safeEmoji = q.emoji ? (SPEAK_SAFE_EMOJI[q.emoji] || q.emoji) : '';
    area.innerHTML = `
      <div class="speak-hero-container">
        <div class="q-head">
          ${safeEmoji ? `<div class="q-emoji">${safeEmoji}</div>` : ''}
          <div class="q-prompt">Telaffuz Pratiği 🎙️</div>
        </div>

        <div class="card speak-hero-card">
          <div class="speak-target-row">
            <span class="target-word">${esc(q.target)}</span>
            <button class="speak-btn sm" id="listenTargetBtn" title="Doğru telaffuzu dinle" aria-label="Doğru telaffuzu dinle">🔊</button>
          </div>
          <div class="speak-tr-text">${esc(q.tr)}</div>

          <!-- Ergonomik Mikrofon Alanı -->
          <div class="voice-action-zone">
            <button class="mic-pill-btn" id="micBtn" aria-label="Mikrofonu aç ve seslendir">
              <span class="mic-pill-icon">🎙️</span>
              <span class="mic-pill-label" id="micBtnLabel">Mikrofona Bas ve Konuş</span>
            </button>
            <div class="voice-status-text" id="voiceStatus">Kelimeyi sesli söyle, telaffuzunu kontrol edelim</div>
            <div class="heard-text-box" id="heardText"></div>
          </div>
        </div>

        <!-- Alternatifler: Yazarak Cevapla veya Geç -->
        <div class="speak-alt-options">
          <button class="btn btn-ghost sm" id="switchToTypeBtn" aria-label="Yazarak cevapla" title="Yazarak tam puan al">⌨️ Yazarak Cevapla</button>
          <button class="btn btn-ghost sm" id="skipVoiceBtn" aria-label="Bu soruyu atla" title="Bu soruyu atla">⏩ Bu Soruyu Atla</button>
        </div>

        <!-- Yazarak Cevaplama Paneli -->
        <div class="card speak-type-fallback" id="speakTypeFallback" style="display:none;margin-top:14px;">
          <div class="muted small" style="margin-bottom:8px;font-weight:700;">⌨️ Kelimeyi yazarak tam puanını al:</div>
          <div class="type-row">
            <input id="speakFallbackIn" class="type-input" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="İngilizce karşılığını yaz..." />
            <button class="btn btn-primary" id="checkFallbackBtn" aria-label="Yazılı cevabı kontrol et">Kontrol Et</button>
          </div>
          <div id="fallbackWarn" class="type-warn-msg" style="display:none;"></div>
        </div>
      </div>`;

    const mic = $('#micBtn');
    const micLabel = $('#micBtnLabel');
    const status = $('#voiceStatus');
    const heard = $('#heardText');
    $('#listenTargetBtn').onclick = () => speak(q.target);

    let isListening = false;
    let answered = false;

    // GEÇ BUTONU: Soru doğru sayılmaz (puan eklenmez), doğru telaffuz gösterilir
    $('#skipVoiceBtn').onclick = () => {
      if (answered) return;
      answered = true;
      stopListening();
      done(false, { given: '(Geçildi)', correct: q.target, skipped: true });
    };

    // YAZARAK CEVAPLAMA BUTONU:
    const fallbackBox = $('#speakTypeFallback');
    const fallbackIn = $('#speakFallbackIn');
    const fallbackBtn = $('#checkFallbackBtn');
    const fallbackWarn = $('#fallbackWarn');

    $('#switchToTypeBtn').onclick = () => {
      fallbackBox.style.display = fallbackBox.style.display === 'none' ? 'block' : 'none';
      if (fallbackBox.style.display === 'block') {
        fallbackIn.focus();
      }
    };

    const checkFallback = () => {
      if (answered) return;
      const val = fallbackIn.value.trim();
      if (!val) {
        fallbackIn.classList.remove('shake');
        void fallbackIn.offsetWidth;
        fallbackIn.classList.add('shake');
        fallbackIn.focus();
        fallbackWarn.style.display = 'flex';
        fallbackWarn.innerHTML = '⚠️ Lütfen kelimenin İngilizcesini yazın!';
        return;
      }
      answered = true;
      const ok = same(val, q.target);
      fallbackIn.classList.add(ok ? 'ok' : 'bad');
      fallbackIn.disabled = true;
      done(ok, { given: val, correct: q.target });
    };
    fallbackBtn.onclick = checkFallback;
    fallbackIn.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); checkFallback(); } };
    fallbackIn.oninput = () => { fallbackWarn.style.display = 'none'; };

    // MİKROFON BUTONU:
    mic.onclick = () => {
      if (answered) return;
      if (isListening) {
        stopListening();
        mic.classList.remove('listening');
        micLabel.textContent = 'Mikrofona Bas ve Konuş';
        status.textContent = 'Durduruldu. Tekrar dene.';
        isListening = false;
        return;
      }

      isListening = true;
      mic.classList.add('listening');
      micLabel.textContent = 'Dinleniyor... Konuşabilirsin 🎧';
      status.textContent = 'Telaffuzunu bekliyoruz...';
      heard.textContent = '';

      listenSpeech({
        lang: 'en-US',
        onResult: (text) => {
          isListening = false;
          mic.classList.remove('listening');
          micLabel.textContent = 'Tamamlandı ✅';
          heard.textContent = `Duyulan: "${text}"`;
          const ok = same(text, q.target) || normalize(text).includes(normalize(q.target));
          answered = true;
          done(ok, { given: text, correct: q.target });
        },
        onError: (err) => {
          isListening = false;
          mic.classList.remove('listening');
          micLabel.textContent = 'Mikrofona Bas ve Konuş';
          status.textContent = err || 'Ses algılanamadı, tekrar deneyebilir veya "Geç" diyebilirsin.';
        },
        onEnd: () => {
          if (!answered) {
            isListening = false;
            mic.classList.remove('listening');
            micLabel.textContent = 'Mikrofona Bas ve Konuş';
            status.textContent = 'Ses kesildi. Tekrar basarak dene.';
          }
        }
      });
    };
  },

  match(q, area, done) {
    const left = shuffle(q.pairs), right = shuffle(q.pairs);
    area.innerHTML = `
      <div class="q-head"><div class="q-prompt">Eşleştir 🔗</div></div>
      <div class="match">
        <div class="match-col">${left.map(p => `<button class="option m-left" data-k="${p.key}">${esc(p.left)}</button>`).join('')}</div>
        <div class="match-col">${right.map(p => `<button class="option m-right" data-k="${p.key}">${esc(p.right)}</button>`).join('')}</div>
      </div>`;
    let sel = null, mistakes = 0, matched = 0;
    const wrongKeys = new Set();
    $$('.m-left', area).forEach(b => b.onclick = () => {
      if (b.classList.contains('matched')) return;
      $$('.m-left', area).forEach(x => x.classList.remove('selected'));
      b.classList.add('selected'); sel = b;
      speak(b.textContent);
    });
    $$('.m-right', area).forEach(b => b.onclick = () => {
      if (!sel || b.classList.contains('matched')) return;
      if (b.dataset.k === sel.dataset.k) {
        b.classList.add('matched'); sel.classList.add('matched'); sel.classList.remove('selected');
        sel = null; matched++;
        tone([700], 0.06);
        if (matched === q.pairs.length) {
          q.pairs.forEach(p => recordWord(p.key, !wrongKeys.has(p.key)));
          done(mistakes <= 1, { correct: mistakes <= 1 ? '' : `${mistakes} hata yaptın` });
        }
      } else {
        mistakes++; wrongKeys.add(sel.dataset.k);
        b.classList.add('wrong'); sel.classList.add('wrong');
        const s = sel;
        setTimeout(() => { b.classList.remove('wrong'); s.classList.remove('wrong'); }, 450);
        sfx.bad();
      }
    });
  },

  order(q, area, done) {
    area.innerHTML = `
      <div class="q-head">
        <div class="q-prompt">🚂 Cümle Trenini Kur (Lokomotif Kuralı) ✍️
          <div class="q-sub">🇹🇷 "${esc(q.tr)}"</div>
          <div class="muted small" style="margin-top:4px;font-size:0.78rem;">İpucu: <b>1. Vagon = 🚂 Özne (Lokomotif)</b> · <b>2. Vagon = 🚃 Eylem (Fiil)</b> · Sonraki Vagonlar = Nesne/Yer/Zaman</div>
        </div>
      </div>
      <div class="order-answer loco-order-track" id="oAns" data-empty-hint="Vagonları sırasıyla buraya diz (🚂 Özne ➔ 🚃 Fiil ➔ 🚋 Nesne)..."></div>
      <div class="order-bank" id="oBank">${q.words.map((w, i) => `<button class="chip wagon-chip" data-i="${i}" data-word="${esc(w)}">${esc(w)}</button>`).join('')}</div>
      <div class="center"><button class="btn btn-primary" id="checkBtn" disabled>🚂 Treni Hareket Ettir (Kontrol Et)</button></div>`;
    const ans = $('#oAns'), bank = $('#oBank'), btn = $('#checkBtn');
    let answered = false;
    const updateWagonBadges = () => {
      $$('.chip', ans).forEach((c, idx) => {
        c.setAttribute('data-wagon-role', idx === 0 ? '🚂 Özne' : idx === 1 ? '🚃 Fiil' : `🚋 Vagon ${idx + 1}`);
        c.classList.toggle('wagon-loco', idx === 0);
        c.classList.toggle('wagon-verb', idx === 1);
      });
      $$('.chip', bank).forEach(c => {
        c.removeAttribute('data-wagon-role');
        c.classList.remove('wagon-loco', 'wagon-verb');
      });
      btn.disabled = ans.children.length === 0;
    };
    area.addEventListener('click', e => {
      const chip = e.target.closest('.chip');
      if (!chip || answered) return;
      (chip.parentElement === bank ? ans : bank).appendChild(chip);
      updateWagonBadges();
    });
    const check = () => {
      if (answered || btn.disabled) return;
      answered = true;
      const given = $$('.chip', ans).map(c => c.dataset.word || c.textContent).join(' ');
      const ok = normalize(given) === normalize(q.answer);
      ans.classList.add(ok ? 'ok' : 'bad');
      if (ok) ans.classList.add('train-depart');
      q.speakAfter = q.answer;
      done(ok, { given, correct: q.answer });
    };
    btn.onclick = check;
    lessonKeyHandler = e => { if (e.key === 'Enter') { e.preventDefault(); check(); } };
  }
};

function bindOptions(area, q, done) {
  const btns = $$('.option', area);
  let answered = false;
  const choose = b => {
    if (answered) return;
    answered = true;
    const v = b.dataset.v;
    const ok = v === q.answer;
    btns.forEach(x => { x.disabled = true; if (x.dataset.v === q.answer) x.classList.add('correct'); });
    if (!ok) b.classList.add('wrong');
    done(ok, { given: v, correct: q.answer });
  };
  btns.forEach(b => b.onclick = () => choose(b));
  lessonKeyHandler = e => {
    const n = parseInt(e.key, 10);
    if (n >= 1 && n <= btns.length) choose(btns[n - 1]);
  };
}
