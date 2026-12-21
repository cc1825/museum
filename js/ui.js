// ui.js — 도슨트 모달 · 관찰 퍼즐 · 이야기 녹음 · 스토리북 · 소원 분수대 · 코스 · 포털 · 토스트/배너
// 도슨트의 "읽어주기"는 브라우저 음성(speechSynthesis, ko-KR)으로 문장을 이어 읽는다.
// 도슨트 패널의 그림은 언제나 원본 정지 명화(art.image)다 (벽면 액자만 living 영상으로 바뀔 수 있음).
export function createUI({ layout, artworks, progress, living, goToArt, goToZone, actions }) {
  const $ = (s) => document.querySelector(s);
  const modal = $('#modal');
  const body = modal.querySelector('.modal-body');
  const sheet = modal.querySelector('.modal-sheet');
  const banner = $('#banner');
  const toastEl = $('#toast');
  const sitCard = $('#sit-card');
  let toastTimer = null;
  let bannerTimer = null;
  const speech = createSpeech();
  let currentDocent = null;     // { art, zoneName, zoneId }
  let recorder = null;          // 활성 녹음 세션
  let recCleanup = null;        // 받아쓰기(음성인식) 정리용
  let sheetWishCache = null;    // data/wishes.json — Google 시트 '소원' 탭 스냅샷
  let sheetWishPromise = null;

  // 시트 '소원' 탭 기록은 data/wishes.json 스냅샷으로 받아 둔다 (living/manifest.json 과 같은 방식)
  function loadSheetWishes() {
    if (sheetWishPromise) return sheetWishPromise;
    sheetWishPromise = fetch('data/wishes.json', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { wishes: [] }))
      .then((j) => {
        const list = Array.isArray(j) ? j : (j.wishes || []);
        sheetWishCache = list.filter((w) => w && w.text).map((w) => {
          const ts = w.ts ? new Date(w.ts).getTime() : 0;
          return {
            id: String(w.id || `sheet-${ts}-${w.text}`),
            text: String(w.text), gems: Number(w.gems) || 0,
            ts: Number.isFinite(ts) ? ts : 0, source: 'sheet'
          };
        });
        return sheetWishCache;
      })
      .catch(() => { sheetWishPromise = null; return []; });
    return sheetWishPromise;
  }
  const HALL_NAMES = {
    sapphire: { name: '사파이어', color: '#3d6fe6', icon: '💎' },
    ruby: { name: '루비', color: '#d63b58', icon: '💎' },
    emerald: { name: '에메랄드', color: '#2b9a6b', icon: '💎' },
    amethyst: { name: '자수정', color: '#8a4fd3', icon: '💎' },
    topaz: { name: '토파즈', color: '#d99a1f', icon: '💎' }
  };

  function stopRecorder() {
    if (recCleanup) { try { recCleanup(); } catch (e) { /* noop */ } recCleanup = null; }
    if (!recorder) return;
    try { if (recorder.mediaRecorder && recorder.mediaRecorder.state !== 'inactive') recorder.mediaRecorder.stop(); } catch (e) { /* noop */ }
    try { if (recorder.stream) recorder.stream.getTracks().forEach((t) => t.stop()); } catch (e) { /* noop */ }
    clearInterval(recorder.timer);
    recorder = null;
  }

  function open(html, opts = {}) {
    releasePointerLock();
    speech.stop();
    stopRecorder();
    body.innerHTML = html;
    sheet.classList.toggle('doc', !!opts.doc);
    modal.classList.remove('hidden');
    body.scrollTop = 0;
    if (opts.doc) {
      const root = body.querySelector('.docent');
      const btn = body.querySelector('.panel-toggle');
      if (root && btn) {
        btn.addEventListener('click', () => {
          const collapsed = root.classList.toggle('collapsed');
          btn.textContent = collapsed ? '⟨ 해설' : '그림만 ⟩';
          btn.setAttribute('aria-expanded', String(!collapsed));
        });
      }
    }
  }
  function close() { speech.stop(); stopRecorder(); modal.classList.add('hidden'); sheet.classList.remove('doc'); body.innerHTML = ''; currentDocent = null; }

  modal.querySelector('.modal-backdrop').addEventListener('click', close);
  modal.querySelector('.modal-close').addEventListener('click', close);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });

  function showBanner(title, sub) {
    banner.querySelector('b').textContent = title;
    banner.querySelector('span').textContent = sub || '';
    banner.classList.remove('hidden');
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => banner.classList.add('hidden'), 5200);
  }

  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2800);
  }

  const STAMP_COLORS = ['#e2472f', '#3b74e8', '#1fa26a', '#e0a020', '#8a4fd3'];

  function bumpCount(el, newVal) {
    if (!el) return;
    const prev = el.dataset.count;
    el.dataset.count = String(newVal);
    if (prev != null && newVal > Number(prev)) {
      el.classList.remove('hc-bump');
      void el.offsetWidth;          // 애니메이션 다시 시작
      el.classList.add('hc-bump');
      clearTimeout(el._hcBumpT);
      el._hcBumpT = setTimeout(() => el.classList.remove('hc-bump'), 700);
    }
  }

  function updateHud() {
    const st = progress.state;
    const nGems = progress.totalGems();
    const nAvail = progress.availableGemsTotal();
    const nStories = (st.stories || []).length + ((living && living.stories) ? living.stories.length : 0);
    const gc = $('#gem-count'); if (gc) gc.textContent = String(nGems);
    const sc = $('#stamp-count'); if (sc) sc.textContent = String(nStories);
    const sb = $('#btn-story');
    if (sb) {
      const cnt = sb.querySelector('.hc-count');
      if (cnt) cnt.textContent = String(nStories);
      sb.classList.toggle('has-stamps', nStories > 0);
      const lit = Math.min(4, nStories);
      sb.querySelectorAll('.sb-stamp').forEach((d, i) => d.classList.toggle('on', i < lit));
      bumpCount(sb, nStories);
      sb.setAttribute('aria-label', `이야기 스탬프북 · 모은 도장 ${nStories}개`);
    }
    const wb = $('#btn-wish');
    if (wb) {
      const cnt = wb.querySelector('.hc-count');
      if (cnt) cnt.textContent = String(nAvail);
      wb.classList.toggle('has-gems', nAvail > 0);
      bumpCount(wb, nAvail);
      wb.setAttribute('aria-label', `소원보석 수집북 · 던질 수 있는 보석 ${nAvail}개`);
    }
    const mb = $('#btn-mode');
    if (mb) {
      const free = st.mode === 'free';
      mb.textContent = free ? '🖼 자유 관람 모드' : '🗝️ 방탈출 모드';
      mb.setAttribute('aria-pressed', String(!free));
      mb.classList.toggle('on', !free);
    }
    const fb = $('#btn-friend');
    if (fb) {
      const on = st.friendOn !== false;
      fb.textContent = on ? '✨ 별빛 친구 ON' : '✨ 별빛 친구 OFF';
      fb.setAttribute('aria-pressed', String(on));
      fb.classList.toggle('on', on);
    }
    const lb = $('#btn-living');
    if (lb) {
      const on = st.livingOn !== false;
      lb.textContent = on ? '🎞 움직이는 그림 ON' : '🎞 움직이는 그림 OFF';
      lb.setAttribute('aria-pressed', String(on));
      lb.classList.toggle('on', on);
    }
  }

  function setMode(mode) {
    progress.setMode(mode);
    updateHud();
    if (actions.onModeChanged) actions.onModeChanged(progress.state.mode);
  }

  function puzzleHtml(art) {
    if (!art.puzzle) return '';
    const solved = progress.isSolved(art.id);
    const hall = HALL_NAMES[art.hallKey] || HALL_NAMES.sapphire;
    if (solved) {
      return `<div class="puzzle-card solved" data-puzzle="${art.id}">
        <div class="pz-head"><b>🔍 관찰 퍼즐</b><span class="pz-badge">✅ 해결 · ${hall.icon} ${hall.name} 보석 획득</span></div>
        <div class="pz-q">${escapeHtml(art.puzzle.q)}</div>
        <div class="pz-solved-msg">${hall.icon} ${hall.name} 보석을 소원보석 수집북에 담았어요!</div>
      </div>`;
    }
    return `<div class="puzzle-card" data-puzzle="${art.id}">
      <div class="pz-head"><b>🔍 관찰 퍼즐</b><span class="pz-reward">정답을 맞히면 ${hall.icon} ${hall.name} 보석 +1</span></div>
      <div class="pz-q">${escapeHtml(art.puzzle.q)}</div>
      <div class="pz-options">
        ${art.puzzle.options.map((o, i) => `<button type="button" class="pz-opt" data-idx="${i}">${escapeHtml(o)}</button>`).join('')}
      </div>
      <div class="pz-hint" hidden>💡 ${escapeHtml(art.puzzle.hint || '')}</div>
    </div>`;
  }

  function bindPuzzle(art) {
    const card = body.querySelector('.puzzle-card');
    if (!card || progress.isSolved(art.id)) return;
    const hint = card.querySelector('.pz-hint');
    card.querySelectorAll('.pz-opt').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (progress.isSolved(art.id)) return;
        const idx = Number(btn.dataset.idx);
        if (idx === art.puzzle.answer) {
          card.querySelectorAll('.pz-opt').forEach((b) => { b.disabled = true; if (Number(b.dataset.idx) === idx) b.classList.add('correct'); });
          card.classList.add('solved-now');
          if (actions.onSolved) actions.onSolved(art.id);
          // 카드 내용을 해결 상태로 교체
          setTimeout(() => {
            const wrap = body.querySelector('.puzzle-card');
            if (wrap && wrap.dataset.puzzle === art.id) {
              const tmp = document.createElement('div');
              tmp.innerHTML = puzzleHtml(art);
              wrap.replaceWith(tmp.firstElementChild);
            }
          }, 420);
        } else {
          btn.classList.add('wrong');
          btn.disabled = true;
          if (hint) hint.hidden = false;
          card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake');
        }
      });
    });
  }

  function storyCountFor(artId) {
    return (progress.state.stories || []).filter((st) => st.artId === artId).length;
  }

  function localStoriesFor(artId) {
    return (progress.state.stories || []).filter((st) => st.artId === artId);
  }

  /* ── 이 작품에 저장한 이야기 (라디오로 골라 벽 액자 영상 바꾸기) ── */
  function storyPickerHtml(art) {
    const sheet = (living && living.storiesFor) ? living.storiesFor(art.id) : [];
    const mine = localStoriesFor(art.id);
    const sel = (living && living.selected) ? (living.selected.get(art.id) || '') : '';
    const head = `<div class="sp-head"><b>🎬 이 작품에 저장한 이야기</b><span>라디오를 고르면 벽 액자에서 그 이야기의 그림이 움직여요</span></div>`;
    if (!sheet.length && !mine.length) {
      return `<div class="story-pick" data-art="${art.id}">${head}<div class="sp-empty">아직 없어요 · 🎙️ 이야기 녹음으로 첫 이야기를 남겨 보세요</div></div>`;
    }
    const items = [];
    const hasDefault = !!(living && living.fileSet && living.fileSet.has(art.id));
    items.push(`<label class="sp-item"><input type="radio" name="sp-${art.id}" value="" ${sel === '' ? 'checked' : ''}><span class="sp-body"><b>원래 그림</b><i>${hasDefault ? '작품 기본 그림 (기본 움직이는 그림)' : '움직이지 않는 명화'}</i></span></label>`);
    for (const s of sheet) {
      const lines = [];
      if (s.transcript) lines.push(`<i class="sp-trans">🗣 “${escapeHtml(s.transcript)}”</i>`);
      if (s.memo && s.memo !== s.transcript) lines.push(`<i>${escapeHtml(s.memo)}</i>`);
      items.push(`<label class="sp-item"><input type="radio" name="sp-${art.id}" value="${escapeAttr(s.id)}" ${sel === s.id ? 'checked' : ''}>
        <span class="sp-body"><b>${escapeHtml(s.title)}</b>${lines.join('')}
        <em class="sp-tag">${escapeHtml(s.source || '이야기')}${s.video ? ' · 🎞 벽에서 움직여요' : ''}</em></span></label>`);
    }
    for (const s of mine) {
      items.push(`<label class="sp-item"><input type="radio" name="sp-${art.id}" value="${escapeAttr(s.id)}" ${sel === s.id ? 'checked' : ''}>
        <span class="sp-body"><b>${escapeHtml(s.title)}</b>${s.transcript ? `<i class="sp-trans">“${escapeHtml(s.transcript)}”</i>` : (s.memo ? `<i>${escapeHtml(s.memo)}</i>` : '')}
        <em class="sp-tag">내가 남긴 이야기${s.audio ? ' · 녹음' : ''}</em></span></label>`);
    }
    return `<div class="story-pick" data-art="${art.id}">${head}${items.join('')}</div>`;
  }

  function bindStoryPicker(art) {
    const box = body.querySelector('.story-pick');
    if (!box) return;
    const refreshAudio = (inp) => {
      box.querySelectorAll('audio').forEach((a) => a.remove());
      if (!inp.value) return;
      const st = localStoriesFor(art.id).find((s) => s.id === inp.value);
      if (st && st.audio) {
        const au = document.createElement('audio');
        au.controls = true; au.src = st.audio; au.style.width = '100%';
        inp.closest('.sp-item').appendChild(au);
      }
    };
    box.querySelectorAll('input[type=radio]').forEach((inp) => {
      inp.addEventListener('change', () => {
        if (!inp.checked) return;
        if (actions.onStorySelect) actions.onStorySelect(art.id, inp.value || null);
        refreshAudio(inp);
      });
    });
  }

  function recorderHtml(art) {
    const n = storyCountFor(art.id);
    return `<div class="recorder" hidden data-recorder="${art.id}">
      <div class="rec-head"><b>🎙️ 이야기 녹음</b><span>녹음하거나 메모를 남기면 <b>📖 이야기 스탬프 도장</b>을 받아요 · 여러 이야기를 계속 남길 수 있어요</span><span class="rec-count">이 작품에 저장한 이야기 <b>${n}</b>개</span></div>
      <label class="rec-row"><span>이야기 제목</span><input class="rec-title" type="text" maxlength="80" placeholder="예: 모나리자가 웃는 비밀" value="${escapeAttr(art.title)} 이야기"></label>
      <label class="rec-row"><span>메모 (선택)</span><textarea class="rec-memo" rows="2" maxlength="400" placeholder="은서가 지어낸 이야기를 적어 두세요"></textarea></label>
      <div class="rec-live" hidden><b>🗣 받아쓰기</b><span class="rec-transcript"></span></div>
      <div class="rec-controls">
        <button type="button" class="rec-btn rec-start">⏺ 녹음 시작</button>
        <button type="button" class="rec-btn rec-stop" disabled>⏹ 녹음 끝</button>
        <span class="rec-timer">0:00</span>
      </div>
      <audio class="rec-audio" controls hidden></audio>
      <div class="rec-status">🎤 마이크를 쓰려면 허용을 눌러 주세요. 마이크가 없어도 메모만으로 저장할 수 있어요.</div>
      <button type="button" class="rec-save">📖 이야기 스탬프북에 저장하고 도장 받기</button>
    </div>`;
  }

  function bindRecorder(art) {
    const box = body.querySelector('.recorder');
    if (!box) return;
    let chunks = [], mediaRecorder = null, stream = null, recordedAudio = null, timerInt = null, t0 = 0, recording = false;
    const btnStart = box.querySelector('.rec-start');
    const btnStop = box.querySelector('.rec-stop');
    const timerEl = box.querySelector('.rec-timer');
    const audioEl = box.querySelector('.rec-audio');
    const statusEl = box.querySelector('.rec-status');
    const btnSave = box.querySelector('.rec-save');
    const liveBox = box.querySelector('.rec-live');
    const transcriptEl = box.querySelector('.rec-transcript');
    const memoEl0 = box.querySelector('.rec-memo');
    // 🗣 받아쓰기(브라우저 음성인식, ko-KR) — 녹음과 동시에 전사문을 모아 메모·시트에 함께 저장한다
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    let recognition = null, liveText = '';

    function startRecognition() {
      liveText = '';
      if (!SR) {
        if (liveBox) { liveBox.hidden = false; transcriptEl.textContent = '이 브라우저는 받아쓰기를 지원하지 않아요 · 메모로 남길 수 있어요'; }
        return;
      }
      try {
        recognition = new SR();
        recognition.lang = 'ko-KR';
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.onresult = (e) => {
          let fin = '', inter = '';
          for (let i = e.resultIndex; i < e.results.length; i++) {
            const r = e.results[i];
            if (r.isFinal) fin += r[0].transcript; else inter += r[0].transcript;
          }
          if (fin.trim()) liveText = (liveText + ' ' + fin.trim()).trim();
          const shown = (liveText + ' ' + inter).trim();
          if (liveBox) liveBox.hidden = false;
          transcriptEl.textContent = shown || '…';
          // 메모 칸이 비어 있으면 받아쓴 말을 그대로 채워 준다
          if (memoEl0 && !memoEl0.dataset.touched && !memoEl0.value.trim()) memoEl0.value = shown.slice(0, 400);
        };
        recognition.onerror = () => { };
        recognition.onend = () => { if (recording && recognition) { try { recognition.start(); } catch (e) { /* noop */ } } };
        recognition.start();
      } catch (e) { recognition = null; }
    }
    function stopRecognition() {
      try { if (recognition) recognition.stop(); } catch (e) { /* noop */ }
      recognition = null;
    }
    if (memoEl0) memoEl0.addEventListener('input', () => { memoEl0.dataset.touched = '1'; });
    recCleanup = stopRecognition;

    const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

    btnStart.addEventListener('click', async () => {
      if (recording) return;
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
          throw new Error('mic unsupported');
        }
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const mime = MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
        mediaRecorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
        chunks = [];
        mediaRecorder.addEventListener('dataavailable', (e) => { if (e.data && e.data.size) chunks.push(e.data); });
        mediaRecorder.addEventListener('stop', () => {
          try {
            const blob = new Blob(chunks, { type: mediaRecorder.mimeType || 'audio/webm' });
            const fr = new FileReader();
            fr.onload = () => {
              // 너무 길면 저장 용량을 위해 2.5MB 로 제한
              recordedAudio = typeof fr.result === 'string' && fr.result.length < 3500000 ? fr.result : null;
              if (recordedAudio) { audioEl.src = recordedAudio; audioEl.hidden = false; statusEl.textContent = '✅ 녹음 완료! 들어보고 저장해요'; }
              else statusEl.textContent = '녹음이 너무 길어요. 메모와 함께 짧게 다시 녹음해 주세요.';
            };
            fr.readAsDataURL(blob);
          } catch (e) { statusEl.textContent = '녹음을 저장하지 못했어요. 메모로 저장할 수 있어요.'; }
          try { stream.getTracks().forEach((t) => t.stop()); } catch (e) { /* noop */ }
        });
        mediaRecorder.start();
        recording = true;
        recorder = { mediaRecorder, stream, timer: timerInt };
        startRecognition();
        t0 = Date.now();
        btnStart.disabled = true; btnStop.disabled = false; btnStart.classList.add('recording');
        statusEl.textContent = '🎙️ 녹음 중… 이야기를 들려주세요!';
        timerInt = setInterval(() => {
          timerEl.textContent = fmt((Date.now() - t0) / 1000);
        }, 200);
        recorder.timer = timerInt;
      } catch (e) {
        statusEl.textContent = '🎤 마이크를 쓸 수 없어요 — 괜찮아요, 메모만으로도 이야기 스탬프 도장을 받을 수 있어요!';
        btnStart.disabled = false; btnStop.disabled = true;
      }
    });

    btnStop.addEventListener('click', () => {
      if (!recording) return;
      recording = false;
      clearInterval(timerInt);
      stopRecognition();
      try { mediaRecorder.stop(); } catch (e) { /* noop */ }
      btnStart.disabled = false; btnStop.disabled = true; btnStart.classList.remove('recording');
      recorder = null;
    });

    btnSave.addEventListener('click', () => {
      const titleEl = box.querySelector('.rec-title');
      const memoEl = box.querySelector('.rec-memo');
      const title = titleEl.value.trim();
      const memo = memoEl.value.trim();
      const transcript = (liveText || '').trim() || (SR ? transcriptEl.textContent.trim() === '…' ? '' : transcriptEl.textContent.trim() : '');
      if (!title && !memo && !recordedAudio && !transcript) {
        statusEl.textContent = '제목이나 메모, 또는 녹음을 남겨 주세요!';
        return;
      }
      // 녹음 중이면 저장 시점에 멈춘다
      if (recording) {
        recording = false;
        clearInterval(timerInt);
        stopRecognition();
        try { mediaRecorder.stop(); } catch (e) { /* noop */ }
        btnStart.disabled = false; btnStop.disabled = true; btnStart.classList.remove('recording');
        recorder = null;
      }
      const st = progress.addStory({ artId: art.id, title: title || `${art.title} 이야기`, memo, audio: recordedAudio, transcript });
      if (actions.onStorySaved) actions.onStorySaved(st);
      updateHud();
      box.classList.add('saved');
      // 여러 개의 이야기를 계속 저장할 수 있도록: 저장 버튼은 그대로 살려 두고 폼만 비운다.
      const cnt = storyCountFor(art.id);
      const cntEl = box.querySelector('.rec-count b');
      if (cntEl) cntEl.textContent = String(cnt);
      const recBtnEl = body.querySelector('.rec-toggle');
      if (recBtnEl) recBtnEl.textContent = `🎙️ 이야기 녹음 (${cnt})`;
      titleEl.value = '';
      memoEl.value = '';
      recordedAudio = null;
      liveText = '';
      if (liveBox) liveBox.hidden = true;
      if (memoEl0) delete memoEl0.dataset.touched;
      // 이 작품의 이야기 목록(라디오)을 새 이야기로 다시 그린다
      const pick = body.querySelector('.story-pick');
      if (pick) {
        const tmp = document.createElement('div');
        tmp.innerHTML = storyPickerHtml(art);
        pick.replaceWith(tmp.firstElementChild);
        bindStoryPicker(art);
      }
      audioEl.hidden = true;
      audioEl.removeAttribute('src');
      audioEl.load?.();
      timerEl.textContent = '0:00';
      btnSave.disabled = false;
      statusEl.textContent = `📖 이야기 스탬프 도장 획득! (이 작품에 저장한 이야기 ${cnt}개) 또 다른 이야기를 이어서 녹음하거나 적어 저장할 수 있어요.`;
      toast('📖 이야기 스탬프 도장 획득!');
    });
  }

  function showDocent(art, zoneName, zoneId) {
    if (!art) return;
    currentDocent = { art, zoneName, zoneId };
    const kid = art.kid || { q: '', play: '' };
    const img = art.image
      ? `<img src="${art.image}" alt="${escapeAttr(art.title)}" draggable="false">`
      : `<div class="no-image">${escapeHtml(art.title)}<br><span>3D 오브제로 전시 중</span></div>`;
    open(`
      <div class="docent">
        <button class="panel-toggle" type="button" aria-expanded="true">그림만 ⟩</button>
        <div class="viewer" tabindex="0">
          ${img}
        </div>
        <aside class="info">
          <div class="info-head">
            <div class="kicker">${escapeHtml(zoneName || '')}</div>
            <h2>${escapeHtml(art.title)}</h2>
            <div class="sub">${escapeHtml(art.titleEn || '')}</div>
            <div class="info-actions">
              <button class="speak-btn" type="button" aria-pressed="false">🔊 읽어주기</button>
              <button class="rec-toggle" type="button" aria-pressed="false">🎙️ 이야기 녹음${storyCountFor(art.id) ? ` (${storyCountFor(art.id)})` : ''}</button>
            </div>
            <div class="meta">
              <span>${escapeHtml(art.artist || '')}</span>
              <span>${escapeHtml(art.year || '')}</span>
              <span>${escapeHtml(art.museum || '')}</span>
              ${art.medium ? `<span>${escapeHtml(art.medium)}</span>` : ''}
            </div>
          </div>
          <div class="info-body">
            <div class="tabs">
              <button type="button" data-tab="kid" class="on">🧸 은서랑 이야기 질문<br><i style="font-style:normal;opacity:.7">30초 놀이</i></button>
              <button type="button" data-tab="adult">🏛 어른용 미술사 해설</button>
            </div>
            <div class="tab-body" data-body="kid">
              <p class="q">${escapeHtml(kid.q || '')}</p>
              <div class="play">${escapeHtml(kid.play || '')}</div>
              <div class="kid-note">정답은 없어요. 그림을 보며 나눈 이야기가 오늘의 감상이 됩니다.</div>
            </div>
            <div class="tab-body" data-body="adult" style="display:none">
              <p style="margin:0">${escapeHtml(art.adult || '')}</p>
            </div>
            <div class="puzzle-slot">${puzzleHtml(art)}</div>
            <div class="story-slot">${storyPickerHtml(art)}</div>
            <div class="recorder-slot">${recorderHtml(art)}</div>
          </div>
          <div class="info-foot">${art.image ? '그림을 누르면 확대 · 드래그로 이동' : '3D 오브제로 전시 중'} · 퍼즐을 맞히면 보석 💎</div>
        </aside>
      </div>
    `, { doc: true });

    const spk = body.querySelector('.speak-btn');
    if (spk) {
      speech.bind(spk);
      spk.addEventListener('click', () => {
        if (speech.on) { speech.stop(); return; }
        const ok = speech.speak(docentText(art, zoneName));
        if (!ok) {
          spk.disabled = true;
          spk.textContent = '🔇 이 브라우저에서는 읽어주기를 쓸 수 없어요';
        }
      });
    }

    const recBtn = body.querySelector('.rec-toggle');
    const recBox = body.querySelector('.recorder');
    if (recBtn && recBox) {
      recBtn.addEventListener('click', () => {
        const show = recBox.hidden;
        recBox.hidden = !show;
        recBtn.setAttribute('aria-pressed', String(show));
        recBtn.classList.toggle('on', show);
        if (show) recBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    }

    const tabs = body.querySelectorAll('.tabs button');
    tabs.forEach((b) => b.addEventListener('click', () => {
      tabs.forEach((x) => x.classList.remove('on'));
      b.classList.add('on');
      const which = b.dataset.tab;
      body.querySelectorAll('.tab-body').forEach((el) => {
        el.style.display = el.dataset.body === which ? '' : 'none';
      });
    }));

    bindPuzzle(art);
    bindStoryPicker(art);
    bindRecorder(art);

    const viewer = body.querySelector('.viewer');
    const im = viewer.querySelector('img');
    if (im) {
      let zoomed = false, dragging = false, sx = 0, sy = 0, tx = 0, ty = 0, ox = 0, oy = 0;
      im.addEventListener('click', () => {
        if (dragging) return;
        zoomed = !zoomed;
        tx = ty = 0;
        im.style.transform = zoomed ? 'scale(1.9)' : 'none';
        im.style.cursor = zoomed ? 'grab' : 'zoom-in';
      });
      im.addEventListener('pointerdown', (e) => {
        if (!zoomed) return;
        dragging = false;
        sx = e.clientX; sy = e.clientY; ox = tx; oy = ty;
        im.setPointerCapture(e.pointerId);
        im.style.cursor = 'grabbing';
      });
      im.addEventListener('pointermove', (e) => {
        if (!zoomed || !im.hasPointerCapture(e.pointerId)) return;
        const dx = e.clientX - sx, dy = e.clientY - sy;
        if (Math.abs(dx) + Math.abs(dy) > 6) dragging = true;
        tx = ox + dx; ty = oy + dy;
        im.style.transform = `scale(1.9) translate(${tx / 1.9}px, ${ty / 1.9}px)`;
      });
      im.addEventListener('pointerup', () => {
        im.style.cursor = zoomed ? 'grab' : 'zoom-in';
        setTimeout(() => { dragging = false; }, 60);
      });
      im.addEventListener('error', () => {
        im.replaceWith(Object.assign(document.createElement('div'), {
          className: 'no-image',
          innerHTML: `${escapeHtml(art.title)}<br><span>이미지를 불러오지 못했습니다</span>`
        }));
      });
    }
  }

  // 퍼즐이 solved 로 바뀐 뒤 카드만 다시 그린다
  function refreshPuzzle(artId, isNew) {
    if (!currentDocent || currentDocent.art.id !== artId) return;
    const art = currentDocent.art;
    const wrap = body.querySelector('.puzzle-card');
    if (!wrap) return;
    const tmp = document.createElement('div');
    tmp.innerHTML = puzzleHtml(art);
    wrap.replaceWith(tmp.firstElementChild);
  }

  /* ── 관·방 좌표 · 보석/스탬프 도우미 ───────────────────── */
  const HALL_ORDER = ['sapphire', 'ruby', 'emerald', 'amethyst', 'topaz'];

  function hallSlot(hallKey) {
    return (layout.slots || []).find((s) => (s.gem || s.id) === hallKey) || null;
  }

  // 작품 → 방(관·방 이름·이동용 zoneId)
  function artRooms() {
    const map = {};
    for (const slot of layout.slots || []) {
      const r = slot.room || {};
      const hallKey = slot.gem || slot.id;
      const front = slot.front || {};
      const back = slot.back || {};
      if (r.frontDepth) {
        (r.artworks || []).forEach((x) => { if (artworks[x.art]) map[x.art] = { zoneId: slot.id, roomName: front.name || slot.name, hallKey }; });
        (r.backArtworks || []).forEach((x) => { if (artworks[x.art]) map[x.art] = { zoneId: `${slot.id}-b`, roomName: back.name || `${slot.name} 2`, hallKey }; });
      } else if (HALL_ORDER.includes(hallKey)) {
        const ids = [];
        (r.artworks || []).forEach((x) => ids.push(x.art));
        (r.tables || []).forEach((x) => x.art && ids.push(x.art));
        (r.sculptures || []).forEach((x) => x.art && ids.push(x.art));
        ids.forEach((id) => { if (artworks[id]) map[id] = { zoneId: slot.id, roomName: front.name || slot.name, hallKey }; });
      }
    }
    return map;
  }

  function gemDefs() {
    return `<svg class="gb-defs" width="0" height="0" aria-hidden="true"><defs>${
      HALL_ORDER.map((k) => {
        const c = (HALL_NAMES[k] || {}).color || '#8a9bb5';
        return `<linearGradient id="gbg-${k}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity=".72"/><stop offset=".24" stop-color="${c}"/><stop offset=".82" stop-color="${c}"/><stop offset="1" stop-color="#000000" stop-opacity=".3"/></linearGradient>`;
      }).join('')
    }</defs></svg>`;
  }

  function gemSvg(hallKey, lit = true) {
    const id = HALL_ORDER.includes(hallKey) ? hallKey : 'sapphire';
    return `<svg class="gb-gem${lit ? '' : ' off'}" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7.4 3.4h9.2l4 6.1L12 20.6 3.4 9.5z" fill="${lit ? `url(#gbg-${id})` : '#2b3038'}" stroke="${lit ? 'rgba(255,255,255,.7)' : 'rgba(255,255,255,.25)'}" stroke-width=".9" stroke-linejoin="round"/>
      <path d="M7.4 3.4 8.9 9.5h6.2l1.5-6.1M3.4 9.5h17.2M8.9 9.5 12 20.6l3.1-11.1" fill="none" stroke="${lit ? 'rgba(255,255,255,.62)' : 'rgba(255,255,255,.18)'}" stroke-width=".8" stroke-linejoin="round"/>
      <circle cx="9.4" cy="6.4" r="1" fill="#fff" opacity="${lit ? .85 : .14}"/>
    </svg>`;
  }

  function fmtDate(ts) {
    if (!ts) return '';
    const d = new Date(ts);
    if (isNaN(d)) return '';
    return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
  }

  function fmtDateTime(ts) {
    if (!ts) return '';
    const d = new Date(ts);
    if (isNaN(d)) return '';
    return `${fmtDate(ts)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  /* ── 내가 빈 소원 내역 (기기 저장 + 구글 시트 '소원' 탭) ───────── */
  function wishEntries() {
    const out = [];
    const seen = new Set();
    (progress.state.wishes || []).forEach((w) => {
      if (!w || !w.text) return;
      out.push({ id: String(w.id || `local-${w.ts}`), text: String(w.text), gems: Number(w.gems) || 0, ts: Number(w.ts) || 0, source: 'local' });
      seen.add(String(w.id || `local-${w.ts}`));
    });
    (sheetWishCache || []).forEach((w) => {
      if (seen.has(w.id)) return;
      out.push(w); seen.add(w.id);
    });
    return out.sort((a, b) => (b.ts || 0) - (a.ts || 0));
  }

  function wishCardHtml(w, i, total) {
    const gemKey = HALL_ORDER[i % HALL_ORDER.length];
    return `<li class="gw-card" data-wish="${escapeAttr(w.id)}" data-source="${w.source}">
      <span class="gw-no" aria-hidden="true">${total - i}</span>
      <div class="gw-card-main">
        <p class="gw-text">${escapeHtml(w.text)}</p>
        <span class="gw-meta"><i>${fmtDateTime(w.ts)}</i>${w.source === 'local' ? '<em class="gw-tag">이 기기</em>' : ''}</span>
      </div>
      <span class="gw-gems" title="분수대에 던진 보석 ${w.gems}개">${gemSvg(gemKey, true)}<b>${w.gems}</b><i>개</i></span>
    </li>`;
  }

  function gemWishesHtml() {
    const wishes = wishEntries();
    const gemsTotal = wishes.reduce((a, w) => a + (w.gems || 0), 0);
    return `<section class="gb-wishes" aria-label="내가 빈 소원 내역">
      <div class="gw-head">
        <div class="gw-title"><span class="gw-dove" aria-hidden="true">🕊</span><h3>내가 빈 소원 내역</h3></div>
        <span class="gw-sum">소원 <b>${wishes.length}</b>번 · 바친 보석 <b>${gemsTotal}</b>개</span>
      </div>
      ${wishes.length
        ? `<ol class="gw-list">${wishes.map((w, i) => wishCardHtml(w, i, wishes.length)).join('')}</ol>`
        : '<p class="gw-empty">아직 빈 소원이 없어요. 정원 소원 분수대에 보석을 던지고 첫 소원을 빌어 보세요! 🕊</p>'}
    </section>`;
  }

  /* ── 소원보석 수집북 ─────────────────────────────────── */
  function gemBookHtml() {
    const byHall = progress.gemsByHall();
    const thrown = progress.state.thrown || {};
    const totalGot = progress.totalGems();
    const totalAvail = progress.availableGemsTotal();
    const totalArts = Object.values(artworks).filter((a) => a && a.puzzle).length;
    const inWater = (progress.state.fountainGems || []).length;
    const chips = HALL_ORDER.map((k) => {
      const h = HALL_NAMES[k];
      const slot = hallSlot(k);
      const ids = slot ? [...((slot.room && slot.room.artworks) || []), ...((slot.room && slot.room.backArtworks) || [])].map((x) => x.art).filter((id) => artworks[id]) : [];
      return `<span class="gb-chip" style="--gem:${h.color}">${gemSvg(k, (byHall[k] || 0) > 0)}<b>${h.name}</b><i>${byHall[k] || 0}/${ids.length}</i></span>`;
    }).join('');

    const sections = HALL_ORDER.map((k) => {
      const h = HALL_NAMES[k];
      const slot = hallSlot(k);
      if (!slot) return '';
      const r = slot.room || {};
      const frontIds = (r.artworks || []).map((x) => x.art).filter((id) => artworks[id]);
      const backIds = (r.backArtworks || []).map((x) => x.art).filter((id) => artworks[id]);
      const allIds = [...frontIds, ...backIds];
      const got = byHall[k] || 0;
      const dots = allIds.map((id) => `<span class="gb-dot${progress.isSolved(id) ? ' on' : ''}">${gemSvg(k, progress.isSolved(id))}</span>`).join('');
      const artCard = (id, zoneId) => {
        const art = artworks[id];
        const solved = progress.isSolved(id);
        const when = solved && progress.state.solved[id] && progress.state.solved[id].ts ? fmtDate(progress.state.solved[id].ts) : '';
        const hint = art.puzzle && art.puzzle.hint ? art.puzzle.hint : '';
        return `<div class="gb-art${solved ? ' got' : ''}" data-art="${escapeAttr(id)}">
          <span class="gb-art-gem">${gemSvg(k, solved)}</span>
          <div class="gb-art-main">
            <b>${escapeHtml(art.title)}</b>
            <span class="gb-art-state">${solved ? `✓ 모은 보석${when ? ` · ${when}` : ''}` : '아직 못 모은 보석'}</span>
            ${solved || !hint ? '' : `<button class="gb-hint-btn" type="button" aria-expanded="false">💡 힌트 보기</button><p class="gb-hint" hidden>${escapeHtml(hint)}</p>`}
          </div>
          <button class="gb-go" type="button" data-zone="${escapeAttr(zoneId)}" data-art="${escapeAttr(id)}">보러 가기 →</button>
        </div>`;
      };
      const frontName = (slot.front && slot.front.name) || slot.name;
      const backName = (slot.back && slot.back.name) || `${slot.name} 2`;
      const roomBlock = (name, ids, zoneId) => ids.length ? `<div class="gb-room">
        <div class="gb-room-head"><b>${escapeHtml(name)}</b><span>${ids.filter((id) => progress.isSolved(id)).length}/${ids.length}개</span></div>
        <div class="gb-arts">${ids.map((id) => artCard(id, zoneId)).join('')}</div>
      </div>` : '';
      return `<section class="gb-hall" data-hall="${k}" style="--gem:${h.color}">
        <div class="gb-hall-head">
          <span class="gb-hall-gem">${gemSvg(k, got > 0)}</span>
          <div class="gb-hall-title">
            <b>${h.icon} ${h.name} 관</b>
            <span>${escapeHtml(slot.name)} · 모은 보석 <b>${got}</b>/${allIds.length}${(thrown[k] || 0) ? ` · 분수대에 던진 보석 ${thrown[k]}개` : ''}</span>
          </div>
          <span class="gb-hall-count">${got}/${allIds.length}</span>
        </div>
        <div class="gb-dots" aria-hidden="true">${dots}</div>
        ${roomBlock(frontName, frontIds, slot.id)}
        ${roomBlock(backName, backIds, `${slot.id}-b`)}
      </section>`;
    }).join('');

    return `
      <div class="gembook" data-wishes-loaded="${sheetWishCache ? '1' : '0'}">
        ${gemDefs()}
        <div class="gb-hero">
          <div class="gb-hero-badge"><span class="gb-hero-count"><b>${totalGot}</b><i>/${totalArts}</i></span><span class="gb-hero-cap">모은 보석</span></div>
          <div class="gb-hero-txt">
            <h2>💎 소원보석 수집북</h2>
            <p class="lead">그림마다 숨은 관찰 퍼즐을 풀면 그 관의 보석이 하나씩 이 수집북에 차곡차곡 모여요. 모은 보석은 정원 소원 분수대에 던져 소원을 빌 수 있어요.</p>
            <div class="gb-totals">
              <span>💎 모은 보석 <b>${totalGot}</b>개</span>
              <span>🎒 지금 던질 수 있는 보석 <b>${totalAvail}</b>개</span>
              <span>⛲ 분수대 물속에 <b>${inWater}</b>개</span>
            </div>
          </div>
        </div>
        <div class="gb-chips">${chips}</div>
        ${sections}
        ${gemWishesHtml()}
        <div class="gb-foot">
          <span>모은 보석 5개(또는 10개)를 정원 분수대에 던지고 소원을 빌어 보세요.</span>
          <button type="button" class="gb-garden">🌳 정원으로 가기</button>
        </div>
        <div class="slot">보석은 이 기기(localStorage)에 저장됩니다 · '보러 가기 →'를 누르면 그 그림 앞으로 걸어가요.</div>
      </div>`;
  }

  function showGemBook() {
    open(gemBookHtml());
    body.querySelectorAll('.gb-hint-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const hint = btn.parentElement.querySelector('.gb-hint');
        if (!hint) return;
        hint.hidden = !hint.hidden;
        btn.setAttribute('aria-expanded', String(!hint.hidden));
        btn.textContent = hint.hidden ? '💡 힌트 보기' : '💡 힌트 숨기기';
      });
    });
    body.querySelectorAll('.gb-go').forEach((btn) => {
      btn.addEventListener('click', () => {
        const { zone, art } = btn.dataset;
        close();
        goToArt(zone, art);
      });
    });
    const gb = body.querySelector('.gb-garden');
    if (gb) gb.addEventListener('click', () => { close(); goToZone('garden', true); });
    // 시트 '소원' 탭 스냅샷이 처음 도착하면 수집북을 한 번 다시 그린다
    if (!sheetWishCache) {
      loadSheetWishes().then((list) => {
        const root = body.querySelector('.gembook');
        if (root && root.dataset.wishesLoaded !== '1' && Array.isArray(list) && list.length) showGemBook();
      }).catch(() => {});
    }
  }

  /* ── 이야기 스탬프북 ─────────────────────────────────── */
  function storyEntries() {
    const rooms = artRooms();
    const local = (progress.state.stories || []).map((st, i) => {
      const art = st.artId ? artworks[st.artId] : null;
      const hallKey = art && art.hallKey;
      return {
        id: st.id, artId: st.artId || null, title: st.title || '이야기', memo: st.memo || '', transcript: st.transcript || '',
        audio: st.audio || null, ts: st.ts, kind: 'local', art,
        color: (hallKey && HALL_NAMES[hallKey] && HALL_NAMES[hallKey].color) || STAMP_COLORS[i % STAMP_COLORS.length],
        room: st.artId ? rooms[st.artId] || null : null, video: null, source: ''
      };
    });
    const sheet = ((living && living.stories) || []).map((s, i) => {
      const art = s.art ? artworks[s.art] : null;
      const hallKey = art && art.hallKey;
      return {
        id: s.id, artId: s.art || null, title: s.title || '이야기', memo: s.memo || '', transcript: s.transcript || '',
        audio: null, ts: s.ts, kind: 'sheet', art,
        color: (hallKey && HALL_NAMES[hallKey] && HALL_NAMES[hallKey].color) || STAMP_COLORS[i % STAMP_COLORS.length],
        room: s.art ? rooms[s.art] || null : null, video: s.video || null, source: s.source || '미술관 이야기'
      };
    });
    return { local, sheet, all: [...local, ...sheet] };
  }

  function storyCardHtml(s) {
    const art = s.art;
    const date = fmtDate(s.ts);
    const sayText = [s.title, s.transcript || s.memo].filter(Boolean).join('. ');
    const rm = s.room;
    const tags = [];
    tags.push(s.kind === 'local' ? '<em class="sb-tag mine">🎙 내가 남긴 이야기</em>' : `<em class="sb-tag sheet">${escapeHtml(s.source || '미술관 이야기')}</em>`);
    if (rm) tags.push(`<em class="sb-tag room">${escapeHtml(rm.roomName)}</em>`);
    if (s.video) tags.push('<em class="sb-tag movie">🎞 움직이는 그림</em>');
    return `<article class="story-card sb-card" data-story="${escapeAttr(s.id)}" data-kind="${s.kind}">
      <div class="story-stamp" style="--st:${s.color}" title="이야기 스탬프 도장"><i>★</i></div>
      <div class="story-main">
        <div class="story-head"><b>${escapeHtml(s.title)}</b><span>${art ? `《${escapeHtml(art.title)}》 · ` : ''}${date}</span></div>
        <div class="story-tags">${tags.join('')}</div>
        ${s.transcript ? `<div class="story-trans">🗣 “${escapeHtml(s.transcript)}”</div>` : ''}
        ${s.memo && s.memo !== s.transcript ? `<div class="story-memo">${escapeHtml(s.memo)}</div>` : ''}
        ${s.audio ? `<audio controls src="${s.audio}"></audio>` : ''}
        <div class="sb-actions">
          <button class="sb-say" type="button" data-label-idle="🔊 들려주기" data-say="${escapeAttr(sayText)}">🔊 들려주기</button>
          ${s.video && rm ? `<button class="sb-wall" type="button" data-art="${escapeAttr(s.artId)}" data-story="${escapeAttr(s.id)}" data-zone="${escapeAttr(rm.zoneId)}">🎬 벽에서 보기</button>` : ''}
          ${rm ? `<button class="sb-go" type="button" data-zone="${escapeAttr(rm.zoneId)}" data-art="${escapeAttr(s.artId)}">🖼 그림 보러 가기</button>` : ''}
        </div>
      </div>
      ${s.kind === 'local' ? `<button class="story-del" type="button" title="이 도장 지우기">✕</button>` : ''}
    </article>`;
  }

  function storybookHtml() {
    const { local, sheet, all } = storyEntries();
    const artSet = new Set(all.map((s) => s.artId).filter(Boolean));
    const moving = sheet.filter((s) => s.video).length;
    const stamps = all.map((s, i) => `<span class="sa-stamp sb-sa" style="--st:${s.color};transform:rotate(${(i % 2 ? 5 : -6) + ((i * 3) % 5 - 2)}deg)" title="${escapeAttr(s.title)}"><i>★</i></span>`).join('');
    const blanks = Array.from({ length: Math.max(3, (4 - (all.length % 4)) % 4) }, () => '<span class="sa-blank" title="다음 이야기 도장 자리">+</span>').join('');
    return `
      <div class="storybook sb-book">
        <div class="sb-hero">
          <div class="sb-cover">
            <span class="sb-cover-stamp"><i>★</i></span>
            <span class="sb-cover-count"><b>${all.length}</b>개</span>
            <span class="sb-cover-label">모은 이야기 도장</span>
          </div>
          <div class="sb-hero-txt">
            <h2>📖 이야기 스탬프북</h2>
            <p class="lead">그림 앞에서 은서가 지은 이야기를 도장처럼 콕콕 찍어 모으는 책이에요. 도장을 누르면 그 이야기를 다시 들려주고, 그림 앞으로 걸어갈 수도 있어요.</p>
            <div class="sb-stats">
              <span>🎨 이야기가 담긴 작품 <b>${artSet.size}</b>점</span>
              <span>📌 모은 이야기 도장 <b>${all.length}</b>개</span>
              <span>🎞 움직이는 그림 이야기 <b>${moving}</b>개</span>
            </div>
          </div>
        </div>
        <div class="stamp-album sb-album">${stamps}${blanks}</div>
        <div class="sb-sec-head"><h3>🖋 은서가 지은 이야기</h3><span>이 기기에 남긴 이야기 <b>${local.length}</b>개</span></div>
        ${local.length ? local.map(storyCardHtml).join('') : `<div class="empty-note">아직 이 기기에 남긴 이야기가 없어요. 그림을 열어 🎙️ 이야기 녹음으로 첫 도장을 찍어 보세요!</div>`}
        <div class="sb-sec-head"><h3>🎬 미술관에 올라온 이야기</h3><span>시트에 모인 이야기 <b>${sheet.length}</b>개</span></div>
        ${sheet.length ? sheet.map(storyCardHtml).join('') : `<div class="empty-note">아직 미술관에 올라온 이야기가 없어요.</div>`}
        <div class="slot">내가 남긴 이야기는 이 기기(localStorage)에, 시트 이야기는 미술관에 모여요 · 빈 소원 내역은 💎 소원보석 수집북에서 볼 수 있어요.</div>
      </div>`;
  }

  function bindStorybook() {
    const root = body.querySelector('.storybook');
    if (!root) return;
    root.querySelectorAll('.story-del').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.closest('.story-card').dataset.story;
        progress.removeStory(id);
        updateHud();
        showStorybook();
      });
    });
    root.querySelectorAll('.sb-say').forEach((btn) => {
      btn.addEventListener('click', () => {
        speech.bind(btn);
        if (speech.on) { speech.stop(); return; }
        const ok = speech.speak(btn.dataset.say || '');
        if (!ok) { btn.disabled = true; btn.textContent = '🔇 이 브라우저에서는 들려주기를 쓸 수 없어요'; }
      });
    });
    root.querySelectorAll('.sb-go').forEach((btn) => {
      btn.addEventListener('click', () => { close(); goToArt(btn.dataset.zone, btn.dataset.art); });
    });
    root.querySelectorAll('.sb-wall').forEach((btn) => {
      btn.addEventListener('click', () => {
        const { art, story, zone } = btn.dataset;
        close();
        if (actions.onStorySelect) actions.onStorySelect(art, story);
        goToArt(zone, art);
      });
    });
  }

  function showStorybook() {
    open(storybookHtml());
    bindStorybook();
    // 시트 이야기 목록(manifest)이 늦게 도착하면 한 번 다시 그린다
    if (living && living.loadManifest) {
      const before = ((living.stories) || []).length;
      living.loadManifest().then(() => {
        const after = ((living.stories) || []).length;
        updateHud();
        if (after !== before && body.querySelector('.storybook')) showStorybook();
      }).catch(() => {});
    }
  }

  /* ── 소원 분수대 ───────────────────────────────────── */
  function fountainHtml() {
    const avail = progress.availableGems();
    const total = Object.values(avail).reduce((a, b) => a + b, 0);
    const inWater = (progress.state.fountainGems || []).length;
    const chips = Object.entries(HALL_NAMES).map(([k, h]) =>
      `<span class="gem-chip" style="--gem:${h.color}">${h.icon} ${h.name} <b>${avail[k] || 0}</b></span>`).join('');
    return `
      <div class="fountain">
        <h2>🕊 소원 분수대</h2>
        <p class="lead">그림 퍼즐로 모은 보석을 분수대에 던지면 물속에서 반짝여요. 보석을 5개(또는 10개) 던지고 소원을 빌면 비둘기가 소원을 물고 하늘로 날아올라요!</p>
        <div class="gem-pocket">
          <div class="gem-pocket-head">내 주머니 보석 <b>${total}</b>개 <i>· 분수대 물속에 <b>${inWater}</b>개 반짝이는 중</i></div>
          <div class="gem-chips">${chips}</div>
        </div>
        <div class="throw-row">
          <button type="button" class="throw-btn" data-n="5" ${total < 5 ? 'disabled' : ''}>💎 보석 5개 던지기</button>
          <button type="button" class="throw-btn" data-n="10" ${total < 10 ? 'disabled' : ''}>💎💎 보석 10개 던지기</button>
        </div>
        <div class="wish-box">
          <label for="wish-input">🕊 소원 적기</label>
          <textarea id="wish-input" rows="2" maxlength="200" placeholder="은서의 소원을 적어 주세요 (예: 우리 가족이 매일 웃으며 지내게 해 주세요)"></textarea>
          <button type="button" class="wish-btn" ${inWater < 5 ? 'disabled' : ''}>🕊 소원 빌기</button>
          <span class="wish-note">${inWater < 5 ? '먼저 분수대에 보석을 5개 이상 던져 주세요.' : '준비 완료! 소원을 적고 빌어 보세요.'}</span>
        </div>
        <div class="fountain-msg" hidden></div>
        <div class="slot">소원은 기기에 저장되고, Google 시트(Apps Script)를 연결하면 한 시트에 차곡차곡 모입니다.</div>
      </div>`;
  }

  function showFountain() {
    open(fountainHtml());
    const bind = () => {
      body.querySelectorAll('.throw-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const n = Number(btn.dataset.n);
          const added = progress.throwGems(n);
          if (added.length < n) { toast(`보석이 ${n}개 필요해요 (현재 ${progress.availableGemsTotal()}개)`); return; }
          if (actions.onFountainThrow) actions.onFountainThrow(added);
          updateHud();
          toast(`💎 보석 ${added.length}개를 분수대에 던졌어요!`);
          const msg = body.querySelector('.fountain-msg');
          if (msg) { msg.hidden = false; msg.textContent = `💎 보석 ${added.length}개가 물속에서 반짝이고 있어요! 이제 소원을 적어 빌어 보세요.`; }
          // 위시 버튼 활성화 등을 위해 패널 갱신
          setTimeout(() => {
            const html = fountainHtml();
            body.innerHTML = html;
            bind();
            const msg2 = body.querySelector('.fountain-msg');
            if (msg2) { msg2.hidden = false; msg2.textContent = `💎 방금 던진 보석이 물속에서 반짝여요! 이제 소원을 적어 빌어 보세요.`; }
          }, 500);
        });
      });
      const wishBtn = body.querySelector('.wish-btn');
      const input = body.querySelector('#wish-input');
      if (wishBtn && input) {
        wishBtn.addEventListener('click', () => {
          if (wishBtn.disabled) return;
          const text = input.value.trim();
          if (!text) { toast('소원을 적어 주세요!'); input.focus(); return; }
          const inWater = (progress.state.fountainGems || []).length;
          let w = null;
          if (actions.onWishMade) w = actions.onWishMade(text, inWater);
          // 확인 문구를 잠깐 보여 주고 닫아 3D 비둘기 비행을 보여 준다
          const msg = body.querySelector('.fountain-msg');
          if (msg) { msg.hidden = false; msg.textContent = '🕊 소원을 빌었어요! 비둘기가 소원을 물고 날아올라요!'; }
          setTimeout(() => { close(); }, 350);
        });
      }
    };
    bind();
  }

  function showCourses() {
    const courses = (layout.rotunda.kiosk.courses || []);
    open(`
      <div class="courses">
        <h2>🧭 관람 코스</h2>
        <p class="lead">코스를 고르거나, 아래 작품 이름을 눌러 그 자리로 걸어가세요.</p>
        ${courses.map((c) => `
          <div class="course" data-course="${c.id}">
            <div class="ct"><b>${c.icon} ${escapeHtml(c.title)}</b><i>약 ${c.minutes}분</i></div>
            <div class="cs">${escapeHtml(c.subtitle)}</div>
            <div class="stops">
              ${c.stops.map((s, i) => `<span data-zone="${s.zone}" data-art="${s.art}">${i + 1}. ${escapeHtml(s.note)}</span>`).join('')}
            </div>
          </div>
        `).join('')}
      </div>
    `);
    body.querySelectorAll('.stops span').forEach((el) => {
      el.addEventListener('click', () => {
        close();
        goToArt(el.dataset.zone, el.dataset.art);
      });
    });
    body.querySelectorAll('.course').forEach((el) => {
      el.addEventListener('click', (e) => {
        if (e.target.closest('.stops span')) return;
        const c = courses.find((x) => x.id === el.dataset.course);
        if (c && c.stops.length) {
          close();
          toast(`${c.icon} ${c.title} · ${c.stops.length}곳을 안내합니다`);
          goToArt(c.stops[0].zone, c.stops[0].art);
        }
      });
    });
  }

  const PORTAL_URL = 'https://kaylakang2323.github.io/La-Galerie-de-Candy/';
  function showPortal(portal, zoneName) {
    const url = (portal && portal.url) || PORTAL_URL;
    open(`
      <div class="simple portal">
        <div class="kicker" style="font-size:10px;letter-spacing:.16em;color:var(--gold)">${escapeHtml(zoneName || '정원')} · 포털</div>
        <h2>${escapeHtml(portal.title)}</h2>
        <div class="tag">${escapeHtml(portal.tagline)}</div>
        <p>${escapeHtml(portal.note)}</p>
        <div class="portal-actions">
          <a class="portal-go" href="${escapeHtml(url)}" target="_blank" rel="noopener">🚪 개인전 보러 가기 →</a>
          <a class="portal-same" href="${escapeHtml(url)}">같은 창에서 열기</a>
        </div>
      </div>
    `);
  }

  function showHelp() {
    open(`
      <div class="simple">
        <h2>이용 안내</h2>
        <p style="margin-top:14px"><b style="color:var(--gold)">둘러보기 · 데스크톱</b></p>
        <ul class="help-list">
          <li><b>시선 고정</b><span>화면을 한 번 클릭하면 마우스를 누르지 않고 움직이기만 해도 둘러봅니다. ESC 로 해제.</span></li>
          <li><b>드래그</b><span>클릭해서 끌어도 둘러보기 (시선 고정 없이 쓰는 방식)</span></li>
          <li><b>확대</b><span>마우스 휠을 굴려 그림을 당겨 보기 · R 키나 더블클릭으로 초기화</span></li>
          <li><b>이동</b><span>W A S D 로 걷기 (별빛 타고 날 때는 Shift 로 더 빠르게 날기)</span></li>
          <li><b>시점</b><span>방향키 ← → 좌우 · ↑ ↓ 상하, 또는 마우스로 둘러보기</span></li>
        </ul>
        <p><b style="color:var(--gold)">방탈출 · 보석 · 별빛 친구</b></p>
        <ul class="help-list">
          <li><b>관찰 퍼즐</b><span>그림을 누르면 도슨트가 열려요. 🔍 관찰 퍼즐을 맞히면 해당 관의 💎 보석을 1개 받아요.</span></li>
          <li><b>비밀 문</b><span>앞방 그림 5개의 퍼즐을 모두 풀면 정면 한쪽 옆의 컨셉 비밀 문이 열려 뒤쪽 방으로 걸어 들어가요. 5관 꽃 온실은 가운데 가벽 양옆의 유리문 두 곳이 열려요. 🖼 자유 관람 모드에서는 문을 누르면 바로 열려요.</span></li>
          <li><b>소원보석 수집북</b><span>그림 퍼즐로 모은 보석은 관별로 💎 소원보석 수집북에 모여요. 내가 빈 소원 내역도 이 수집북 맨 아래에 차곡차곡 모여요. 보석 5개(또는 10개)를 가지고 정원 분수대에 가서 던지고 소원을 빌면 비둘기가 날아올라요.</span></li>
          <li><b>이야기 녹음</b><span>도슨트의 🎙️ 이야기 녹음으로 제목·메모·목소리를 남기면 📖 이야기 스탬프 도장을 받아요. 📖 이야기 스탬프북 버튼에서 모아 듣고 그림으로 걸어갈 수 있어요.</span></li>
          <li><b>움직이는 그림</b><span>living/작품ID.mp4 가 있는 그림은 벽면 액자에서 움직여요. 도슨트 화면은 언제나 원본 정지 명화예요.</span></li>
          <li><b>별빛 친구</b><span>화면 오른쪽 위에서 날개를 팔랑이며 따라와요. 방에 들어가거나 그림 근처를 지나가면 호기심 질문을 던져요. ✨ 버튼으로 켜고 끌 수 있어요.</span></li>
        </ul>
        <div class="slot">1차 10실(5관 × 2실, 50점) · 이어서 X-3, X-4 로 계속 확장합니다.</div>
      </div>
    `);
  }

  function showSitCard(label, view) {
    releasePointerLock();
    sitCard.querySelector('b').textContent = label || '벤치';
    sitCard.querySelector('span').textContent = view || '';
    sitCard.classList.remove('hidden');
  }
  function hideSitCard() { sitCard.classList.add('hidden'); }

  const loadingEl = $('#loading');
  function setLoading(p, msg) {
    loadingEl.querySelector('.load-bar i').style.width = `${Math.round(p * 100)}%`;
    if (msg) loadingEl.querySelector('.load-msg').textContent = msg;
  }
  function hideLoading() {
    loadingEl.classList.add('done');
    setTimeout(() => { loadingEl.style.display = 'none'; }, 700);
  }

  return {
    showDocent, showCourses, showPortal, showHelp, showBanner, toast, showSitCard, hideSitCard,
    setLoading, hideLoading, close, updateHud, setMode, refreshPuzzle, showStorybook, showFountain, showGemBook
  };
}

function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function escapeAttr(s) { return escapeHtml(s); }

function releasePointerLock() {
  if (document.pointerLockElement) {
    try { document.exitPointerLock(); } catch (e) { /* noop */ }
  }
}

/* ── 읽어주기 (브라우저 음성) ──────────────────────────── */
function createSpeech() {
  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window
    && typeof window.SpeechSynthesisUtterance === 'function';
  let on = false;
  let chunks = [];
  let idx = 0;
  let btn = null;
  let token = 0;

  function label() {
    if (!btn) return;
    const idle = (btn.dataset && btn.dataset.labelIdle) || '🔊 읽어주기';
    btn.textContent = on ? '⏹ 중단' : idle;
    btn.setAttribute('aria-pressed', String(on));
    btn.classList.toggle('on', on);
  }
  function pickVoice() {
    let voices = [];
    try { voices = window.speechSynthesis.getVoices() || []; } catch (e) { voices = []; }
    return voices.find((v) => /^ko([-_]|$)/i.test(v.lang || ''))
      || voices.find((v) => /korean|한국/i.test(v.name || ''))
      || null;
  }
  function stop() {
    const wasOn = on;
    on = false; chunks = []; idx = 0; token++;
    if (supported) { try { window.speechSynthesis.cancel(); } catch (e) { /* noop */ } }
    if (wasOn) label();
  }
  function next(myToken) {
    if (!on || myToken !== token || idx >= chunks.length) { stop(); return; }
    const u = new window.SpeechSynthesisUtterance(chunks[idx++]);
    u.lang = 'ko-KR'; u.rate = 1; u.pitch = 1;
    const v = pickVoice();
    if (v) u.voice = v;
    u.onend = () => { if (on && myToken === token) next(myToken); };
    u.onerror = () => { if (on && myToken === token) next(myToken); };
    try { window.speechSynthesis.speak(u); } catch (e) { stop(); }
  }
  function speak(text) {
    if (!supported) return false;
    stop();
    chunks = splitSentences(text);
    if (!chunks.length) return false;
    on = true; idx = 0;
    const myToken = token;
    label();
    next(myToken);
    return true;
  }
  if (supported) {
    try { window.speechSynthesis.getVoices(); } catch (e) { /* noop */ }
    window.speechSynthesis.onvoiceschanged = () => { try { window.speechSynthesis.getVoices(); } catch (e) { /* noop */ } };
  }
  window.addEventListener('pagehide', () => stop());
  return {
    get on() { return on; }, bind(el) { btn = el; label(); }, speak, stop,
    get supported() { return supported; }
  };
}

function docentText(art, zoneName) {
  const parts = [];
  if (art.title) parts.push(`${art.title}.`);
  const meta = [art.artist, art.year, art.museum].filter(Boolean).join(', ');
  if (meta) parts.push(`${meta}.`);
  if (zoneName) parts.push(`${zoneName}에 걸린 작품입니다.`);
  let adult = String(art.adult || '').replace(/\s+/g, ' ').trim();
  adult = adult.replace(/^왜 유명한가:\s*/, '왜 유명한가. ');
  if (adult) parts.push(adult);
  const kid = art.kid || {};
  if (kid.q) parts.push(`은서와 함께 볼 때는 이런 질문을 해 보세요. ${kid.q}`);
  if (kid.play) parts.push(kid.play);
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

function splitSentences(text) {
  const src = String(text || '').replace(/\s+/g, ' ').trim();
  const out = [];
  let buf = '';
  for (const ch of src) {
    buf += ch;
    if (ch === '.' || ch === '!' || ch === '?' || ch === '…' || ch === '。') {
      const t = buf.trim();
      if (t.length > 1) out.push(t);
      buf = '';
    }
  }
  const tail = buf.trim();
  if (tail.length > 1) out.push(tail);
  const merged = [];
  for (const s of out) {
    if (s.length < 4 && merged.length) merged[merged.length - 1] += ' ' + s;
    else merged.push(s);
  }
  return merged;
}
