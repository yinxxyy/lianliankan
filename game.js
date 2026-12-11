(function () {
  'use strict';

  var EMOJIS = [
    '🍎', '🍊', '🍋', '🍉', '🍇', '🍓', '🍒', '🍑', '🥝', '🍍',
    '🥑', '🍌', '🌽', '🥕', '🍄', '🌸', '🌻', '🌈', '⭐', '🌙',
    '☀️', '🔥', '💧', '⚡', '🐱', '🐶', '🐼', '🦊', '🐸', '🐧'
  ];

  var LEVELS = [
    { rows: 6, cols: 6, time: 180 },
    { rows: 6, cols: 8, time: 180 },
    { rows: 8, cols: 8, time: 200 },
    { rows: 8, cols: 10, time: 220 },
    { rows: 10, cols: 10, time: 240 }
  ];

  var STORE = { best: 'llk_best_v1', sound: 'llk_sound_v1' };
  var SVG_NS = 'http://www.w3.org/2000/svg';

  var $ = function (id) { return document.getElementById(id); };
  var el = {
    topbar: $('topbar'), hud: $('hud'), controls: $('controls'),
    board: $('board'), boardWrap: $('boardWrap'), boardShell: $('boardShell'),
    pathLayer: $('pathLayer'), toast: $('toast'),
    levelVal: $('levelVal'), scoreVal: $('scoreVal'), bestVal: $('bestVal'),
    timeVal: $('timeVal'), timeBar: $('timeBar'),
    hintCount: $('hintCount'), shuffleCount: $('shuffleCount'),
    soundBtn: $('soundBtn'), hintBtn: $('hintBtn'), shuffleBtn: $('shuffleBtn'),
    pauseBtn: $('pauseBtn'), restartBtn: $('restartBtn'),
    overlayStart: $('overlayStart'), overlayPause: $('overlayPause'), overlayResult: $('overlayResult'),
    startBtn: $('startBtn'), resumeBtn: $('resumeBtn'), resultBtn: $('resultBtn'),
    resultEmoji: $('resultEmoji'), resultTitle: $('resultTitle'), resultDesc: $('resultDesc')
  };

  var S = {
    level: 1, cfg: LEVELS[0], score: 0, levelStartScore: 0, best: 0,
    grid: [], cells: [], padded: [],
    selected: null, hints: 3, shuffles: 2,
    timeLeft: 180, timer: null, running: false, paused: false,
    combo: 0, lastMatchTs: 0, sound: true, resultAction: null, toastTimer: null
  };

  function levelConfig(n) {
    if (n <= LEVELS.length) return LEVELS[n - 1];
    return { rows: 10, cols: 10, time: Math.min(300, 240 + (n - 5) * 10) };
  }

  function shuffleArray(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function buildPadded() {
    var rows = S.cfg.rows, cols = S.cfg.cols;
    S.padded = [];
    for (var r = 0; r <= rows + 1; r++) {
      var line = [];
      for (var c = 0; c <= cols + 1; c++) {
        line.push(0);
      }
      S.padded.push(line);
    }
    for (var i = 0; i < rows; i++) {
      for (var j = 0; j < cols; j++) {
        S.padded[i + 1][j + 1] = S.grid[i][j] ? 1 : 0;
      }
    }
  }

  function findPath(a, b) {
    var P = S.padded;

    function clear(r1, c1, r2, c2) {
      if (r1 === r2) {
        var lo = Math.min(c1, c2), hi = Math.max(c1, c2);
        for (var c = lo + 1; c < hi; c++) if (P[r1][c]) return false;
      } else {
        var top = Math.min(r1, r2), bottom = Math.max(r1, r2);
        for (var r = top + 1; r < bottom; r++) if (P[r][c1]) return false;
      }
      return true;
    }

    if ((a.r === b.r || a.c === b.c) && clear(a.r, a.c, b.r, b.c)) return [a, b];

    var turns = [{ r: a.r, c: b.c }, { r: b.r, c: a.c }];
    for (var k = 0; k < turns.length; k++) {
      var t = turns[k];
      if (P[t.r][t.c]) continue;
      if (clear(a.r, a.c, t.r, t.c) && clear(t.r, t.c, b.r, b.c)) return [a, t, b];
    }

    for (var mr = 0; mr <= S.cfg.rows + 1; mr++) {
      if (P[mr][a.c] || P[mr][b.c]) continue;
      if (clear(a.r, a.c, mr, a.c) &&
          clear(mr, a.c, mr, b.c) &&
          clear(mr, b.c, b.r, b.c)) {
        return [a, { r: mr, c: a.c }, { r: mr, c: b.c }, b];
      }
    }

    for (var mc = 0; mc <= S.cfg.cols + 1; mc++) {
      if (P[a.r][mc] || P[b.r][mc]) continue;
      if (clear(a.r, a.c, a.r, mc) &&
          clear(a.r, mc, b.r, mc) &&
          clear(b.r, mc, b.r, b.c)) {
        return [a, { r: a.r, c: mc }, { r: b.r, c: mc }, b];
      }
    }

    return null;
  }

  function findAnyPair() {
    var groups = {};
    for (var r = 0; r < S.cfg.rows; r++) {
      for (var c = 0; c < S.cfg.cols; c++) {
        var type = S.grid[r][c];
        if (!type) continue;
        if (!groups[type]) groups[type] = [];
        groups[type].push({ r: r + 1, c: c + 1 });
      }
    }
    for (var key in groups) {
      var arr = groups[key];
      for (var i = 0; i < arr.length; i++) {
        for (var j = i + 1; j < arr.length; j++) {
          if (findPath(arr[i], arr[j])) return [arr[i], arr[j]];
        }
      }
    }
    return null;
  }

  function reshuffleValues() {
    var positions = [], values = [];
    for (var r = 0; r < S.cfg.rows; r++) {
      for (var c = 0; c < S.cfg.cols; c++) {
        if (S.grid[r][c]) {
          positions.push([r, c]);
          values.push(S.grid[r][c]);
        }
      }
    }
    shuffleArray(values);
    for (var i = 0; i < positions.length; i++) {
      S.grid[positions[i][0]][positions[i][1]] = values[i];
    }
    buildPadded();
    refreshFaces();
  }

  function ensureSolvable() {
    var guard = 0;
    while (!findAnyPair() && guard++ < 60) reshuffleValues();
  }

  function initBoard() {
    var rows = S.cfg.rows, cols = S.cfg.cols;
    var pairs = rows * cols / 2;
    var types = [];
    for (var i = 0; i < pairs; i++) types.push((i % EMOJIS.length) + 1);
    var tiles = [];
    for (var j = 0; j < types.length; j++) tiles.push(types[j], types[j]);
    shuffleArray(tiles);

    S.grid = [];
    var idx = 0;
    for (var r = 0; r < rows; r++) {
      var row = [];
      for (var c = 0; c < cols; c++) row.push(tiles[idx++]);
      S.grid.push(row);
    }
    buildPadded();
    ensureSolvable();
    renderBoard();
  }

  function renderBoard() {
    el.board.innerHTML = '';
    el.board.style.setProperty('--cols', S.cfg.cols);
    S.cells = [];
    var frag = document.createDocumentFragment();
    for (var r = 0; r < S.cfg.rows; r++) {
      var row = [];
      for (var c = 0; c < S.cfg.cols; c++) {
        var cell = document.createElement('div');
        cell.className = 'cell';
        cell.setAttribute('data-r', r);
        cell.setAttribute('data-c', c);
        cell.setAttribute('role', 'button');
        var face = document.createElement('span');
        face.className = 'face';
        face.textContent = EMOJIS[S.grid[r][c] - 1] || EMOJIS[0];
        cell.appendChild(face);
        frag.appendChild(cell);
        row.push(cell);
      }
      S.cells.push(row);
    }
    el.board.appendChild(frag);
    refreshFaces();
    fitBoard();
  }

  function refreshFaces() {
    for (var r = 0; r < S.cfg.rows; r++) {
      for (var c = 0; c < S.cfg.cols; c++) {
        var type = S.grid[r][c];
        var cell = S.cells[r][c];
        var face = cell.querySelector('.face');
        face.textContent = type ? (EMOJIS[type - 1] || EMOJIS[0]) : '';
        cell.classList.toggle('removed', !type);
        cell.setAttribute('aria-hidden', type ? 'false' : 'true');
      }
    }
  }

  function fitBoard() {
    if (!S.cfg || !S.cells.length) return;
    var gap = 5;
    var reserved = el.topbar.offsetHeight + el.hud.offsetHeight + el.controls.offsetHeight + 96;
    var availH = Math.max(160, window.innerHeight - reserved);
    var availW = Math.min(window.innerWidth, 480) - 28 - 22;
    var cell = Math.floor(Math.min(
      (availW - (S.cfg.cols - 1) * gap) / S.cfg.cols,
      (availH - (S.cfg.rows - 1) * gap) / S.cfg.rows
    ));
    cell = Math.max(26, Math.min(56, cell));
    var w = S.cfg.cols * cell + (S.cfg.cols - 1) * gap;
    el.board.style.width = w + 'px';
    el.board.style.setProperty('--cell-font', Math.max(16, Math.floor(cell * .55)) + 'px');
    el.boardWrap.style.width = w + 'px';
    el.pathLayer.setAttribute('viewBox', '0 0 ' + el.boardWrap.clientWidth + ' ' + el.boardWrap.clientHeight);
  }

  function pointOf(p) {
    var a = S.cells[0][0], bx = S.cells[0][1], by = S.cells[1][0];
    var stepX = bx.offsetLeft - a.offsetLeft;
    var stepY = by.offsetTop - a.offsetTop;
    return [
      a.offsetLeft + a.offsetWidth / 2 + (p.c - 1) * stepX,
      a.offsetTop + a.offsetHeight / 2 + (p.r - 1) * stepY
    ];
  }

  function drawPath(path) {
    var points = path.map(function (p) { return pointOf(p).join(','); }).join(' ');
    var poly = document.createElementNS(SVG_NS, 'polyline');
    poly.setAttribute('points', points);
    poly.setAttribute('class', 'link-line');
    el.pathLayer.appendChild(poly);
    setTimeout(function () { if (poly.parentNode) poly.parentNode.removeChild(poly); }, 460);
  }

  function floatText(p, text) {
    var node = document.createElement('div');
    node.className = 'float-text';
    node.textContent = text;
    var xy = pointOf(p);
    node.style.left = xy[0] + 'px';
    node.style.top = xy[1] + 'px';
    el.boardWrap.appendChild(node);
    setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, 950);
  }

  function setSelected(p) {
    clearSelection();
    if (!p) return;
    S.selected = p;
    var cell = S.cells[p.r - 1][p.c - 1];
    if (cell) cell.classList.add('selected');
  }

  function clearSelection() {
    if (!S.selected) return;
    var cell = S.cells[S.selected.r - 1][S.selected.c - 1];
    if (cell) cell.classList.remove('selected');
    S.selected = null;
  }

  function onBoardClick(e) {
    var cell = e.target.closest ? e.target.closest('.cell') : null;
    if (!cell || !S.running || S.paused) return;
    if (cell.classList.contains('removed')) return;

    var p = { r: Number(cell.getAttribute('data-r')) + 1, c: Number(cell.getAttribute('data-c')) + 1 };
    if (S.selected && S.selected.r === p.r && S.selected.c === p.c) {
      clearSelection();
      return;
    }

    if (!S.selected) {
      setSelected(p);
      return;
    }

    var a = S.selected;
    var typeA = S.grid[a.r - 1][a.c - 1];
    var typeB = S.grid[p.r - 1][p.c - 1];

    if (typeA !== typeB) {
      setSelected(p);
      return;
    }

    var path = findPath(a, p);
    if (path) {
      doMatch(a, p, path);
    } else {
      var ca = S.cells[a.r - 1][a.c - 1], cb = S.cells[p.r - 1][p.c - 1];
      ca.classList.add('shake'); cb.classList.add('shake');
      setTimeout(function () { ca.classList.remove('shake'); cb.classList.remove('shake'); }, 300);
      setSelected(p);
      beep('error');
      vibrate(60);
    }
  }

  function doMatch(a, b, path) {
    drawPath(path);
    S.grid[a.r - 1][a.c - 1] = 0;
    S.grid[b.r - 1][b.c - 1] = 0;
    buildPadded();
    clearSelection();
    refreshFaces();

    var now = Date.now();
    S.combo = (now - S.lastMatchTs <= 5000) ? S.combo + 1 : 1;
    S.lastMatchTs = now;
    var gain = 100 + Math.min(S.combo, 10) * 20;
    S.score += gain;
    S.timeLeft = Math.min(S.cfg.time, S.timeLeft + 2);
    floatText(a, '+' + gain);
    beep('match');
    vibrate(25);
    updateHud();

    var left = 0;
    for (var r = 0; r < S.cfg.rows; r++) {
      for (var c = 0; c < S.cfg.cols; c++) if (S.grid[r][c]) left++;
    }
    if (left === 0) {
      winLevel();
    } else if (!findAnyPair()) {
      reshuffleValues();
      toast('没有可消除的组合，已自动重排');
    }
  }

  function useHint() {
    if (!S.running || S.paused) return;
    if (S.hints <= 0) { toast('提示次数已用完'); return; }
    var pair = findAnyPair();
    if (!pair) return;
    S.hints--;
    updateHud();
    pair.forEach(function (p) {
      var cell = S.cells[p.r - 1][p.c - 1];
      cell.classList.add('hint');
      setTimeout(function () { cell.classList.remove('hint'); }, 1500);
    });
    beep('hint');
  }

  function useShuffle() {
    if (!S.running || S.paused) return;
    if (S.shuffles <= 0) { toast('重排次数已用完'); return; }
    S.shuffles--;
    clearSelection();
    reshuffleValues();
    ensureSolvable();
    updateHud();
    toast('已重新排列');
    beep('hint');
  }

  function updateHud() {
    el.levelVal.textContent = S.level;
    el.scoreVal.textContent = S.score;
    if (S.score > S.best) {
      S.best = S.score;
      try { localStorage.setItem(STORE.best, String(S.best)); } catch (e) {}
    }
    el.bestVal.textContent = S.best;
    el.timeVal.textContent = Math.max(0, S.timeLeft);
    el.timeVal.classList.toggle('low', S.timeLeft <= 30);
    var ratio = Math.max(0, Math.min(1, S.timeLeft / S.cfg.time));
    el.timeBar.style.width = (ratio * 100) + '%';
    el.hintCount.textContent = S.hints;
    el.shuffleCount.textContent = S.shuffles;
    el.hintBtn.disabled = S.hints <= 0;
    el.shuffleBtn.disabled = S.shuffles <= 0;
  }

  function startTimer() {
    if (S.timer) clearInterval(S.timer);
    S.timer = setInterval(function () {
      if (!S.running || S.paused) return;
      S.timeLeft--;
      if (S.timeLeft <= 0) {
        S.timeLeft = 0;
        updateHud();
        loseLevel();
        return;
      }
      updateHud();
    }, 1000);
  }

  function startLevel(level, resetScore) {
    S.level = level;
    S.cfg = levelConfig(level);
    if (resetScore) {
      S.score = S.levelStartScore;
    } else {
      S.levelStartScore = S.score;
    }
    S.hints = 3 + Math.min(2, Math.floor((level - 1) / 2));
    S.shuffles = 2;
    S.timeLeft = S.cfg.time;
    S.selected = null;
    S.combo = 0;
    S.lastMatchTs = 0;
    S.running = true;
    S.paused = false;
    el.overlayStart.hidden = true;
    el.overlayPause.hidden = true;
    el.overlayResult.hidden = true;
    initBoard();
    updateHud();
    startTimer();
  }

  function pauseGame() {
    if (!S.running || S.paused) return;
    S.paused = true;
    el.overlayPause.hidden = false;
  }

  function resumeGame() {
    if (!S.running || !S.paused) return;
    S.paused = false;
    el.overlayPause.hidden = true;
  }

  function showResult(emoji, title, desc, btn, action) {
    S.running = false;
    if (S.timer) clearInterval(S.timer);
    S.resultAction = action;
    el.resultEmoji.textContent = emoji;
    el.resultTitle.textContent = title;
    el.resultDesc.innerHTML = desc;
    el.resultBtn.textContent = btn;
    el.overlayResult.hidden = false;
    updateHud();
  }

  function winLevel() {
    var bonus = S.timeLeft * 5;
    S.score += bonus;
    beep('win');
    vibrate([30, 60, 30]);
    showResult('🎉', '过关啦！',
      '本关完成，时间奖励 <b>+' + bonus + '</b> 分<br>当前总分：' + S.score,
      '下一关', function () { startLevel(S.level + 1, false); });
  }

  function loseLevel() {
    beep('error');
    showResult('⏰', '时间到',
      '本关未能在规定时间内完成<br>当前总分：' + S.score,
      '再试一次', function () { startLevel(S.level, true); });
  }

  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    if (S.toastTimer) clearTimeout(S.toastTimer);
    S.toastTimer = setTimeout(function () { el.toast.classList.remove('show'); }, 1800);
  }

  var actx = null;
  var audioUnlocked = false;
  function ensureAudio() {
    if (!actx) {
      try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { actx = null; }
    }
    if (!actx) return;
    if (actx.state === 'suspended') {
      try { var p = actx.resume(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
    }
    if (!audioUnlocked) {
      try {
        var buf = actx.createBuffer(1, 2, actx.sampleRate);
        var src = actx.createBufferSource();
        src.buffer = buf;
        src.connect(actx.destination);
        src.start(0);
        audioUnlocked = true;
      } catch (e) {}
    }
  }

  function tone(freq, dur, when, type, vol) {
    if (!S.sound) return;
    ensureAudio();
    if (!actx) return;
    try {
      var t = actx.currentTime + .02 + when;
      var osc = actx.createOscillator();
      var gain = actx.createGain();
      var attack = .008;
      var release = Math.min(.05, dur * .3);
      var hold = Math.max(attack, dur - release);
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(.0001, t);
      gain.gain.linearRampToValueAtTime(vol || .08, t + attack);
      gain.gain.setValueAtTime(vol || .08, t + hold);
      gain.gain.exponentialRampToValueAtTime(.0001, t + dur);
      osc.connect(gain);
      gain.connect(actx.destination);
      osc.start(t);
      osc.stop(t + dur + .03);
    } catch (e) {}
  }

  function beep(kind) {
    if (kind === 'match') {
      tone(880, .20, 0, 'triangle', .55);
      tone(1320, .22, .06, 'triangle', .35);
    } else if (kind === 'error') {
      tone(220, .20, 0, 'square', .30);
    } else if (kind === 'hint') {
      tone(700, .15, 0, 'triangle', .50);
      tone(990, .17, .07, 'triangle', .35);
    } else if (kind === 'win') {
      [523, 659, 784, 1046].forEach(function (f, i) { tone(f, .24, i * .10, 'triangle', .50); });
    }
  }

  function vibrate(pattern) {
    try { if (navigator.vibrate) navigator.vibrate(pattern); } catch (e) {}
  }

  function bind() {
    el.board.addEventListener('click', onBoardClick);
    el.startBtn.addEventListener('click', function () {
      ensureAudio();
      beep('hint');
      startLevel(1, false);
    });
    el.resumeBtn.addEventListener('click', resumeGame);
    el.resultBtn.addEventListener('click', function () {
      var action = S.resultAction;
      S.resultAction = null;
      if (action) action();
    });
    el.hintBtn.addEventListener('click', useHint);
    el.shuffleBtn.addEventListener('click', useShuffle);
    el.pauseBtn.addEventListener('click', function () { S.paused ? resumeGame() : pauseGame(); });
    el.restartBtn.addEventListener('click', function () {
      if (!S.running) return;
      if (window.confirm('重新开始本关？')) startLevel(S.level, true);
    });
    el.soundBtn.addEventListener('click', function () {
      S.sound = !S.sound;
      el.soundBtn.textContent = S.sound ? '🔊' : '🔇';
      try { localStorage.setItem(STORE.sound, S.sound ? '1' : '0'); } catch (e) {}
      if (S.sound) beep('hint');
      toast(S.sound ? '音效已开启' : '音效已关闭');
    });

    ['touchstart', 'pointerdown', 'mousedown'].forEach(function (evt) {
      document.addEventListener(evt, ensureAudio, { passive: true, capture: true });
    });

    window.addEventListener('resize', fitBoard);
    window.addEventListener('orientationchange', function () { setTimeout(fitBoard, 300); });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && S.running && !S.paused) pauseGame();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && S.running) S.paused ? resumeGame() : pauseGame();
    });
  }

  function init() {
    try {
      S.best = Number(localStorage.getItem(STORE.best) || 0) || 0;
      S.sound = localStorage.getItem(STORE.sound) !== '0';
    } catch (e) {}
    el.soundBtn.textContent = S.sound ? '🔊' : '🔇';
    el.bestVal.textContent = S.best;
    bind();
    if ('serviceWorker' in navigator && /^https?:/.test(location.protocol)) {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    }
  }

  init();
})();
