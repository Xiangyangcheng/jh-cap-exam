(function(global) {
  'use strict';
  
  var BATTLE_PREF_KEY = 'jh_cap_battle_anim_off';
  var comboCount = 0;
  var activeBattleTimers = [];
  var crownSVG = '<svg class="battle-elite-crown" viewBox="0 0 24 24" fill="#fbbf24" stroke="#d97706" stroke-width="1.5"><path d="M2 19h20v2H2v-2zm1-2l2-10 4 3 3-7 3 7 4-3 2 10H3z"/></svg>';

  var svgDict = {
    '國文': '<svg viewBox="0 0 100 100" width="60" height="60"><rect width="100" height="100" rx="15" fill="#fca5a5"/><text x="50" y="65" font-size="40" font-weight="bold" text-anchor="middle" fill="#7f1d1d">文</text><circle cx="30" cy="30" r="6" fill="#fff"/><circle cx="70" cy="30" r="6" fill="#fff"/></svg>',
    '英文': '<svg viewBox="0 0 100 100" width="60" height="60"><rect width="100" height="100" rx="50" fill="#93c5fd"/><text x="50" y="65" font-size="36" font-weight="bold" text-anchor="middle" fill="#1e3a8a">EN</text><circle cx="30" cy="30" r="6" fill="#fff"/><circle cx="70" cy="30" r="6" fill="#fff"/></svg>',
    '數學': '<svg viewBox="0 0 100 100" width="60" height="60"><polygon points="50,10 90,90 10,90" fill="#fde047"/><text x="50" y="75" font-size="40" font-weight="bold" text-anchor="middle" fill="#713f12">∑</text><circle cx="40" cy="50" r="5" fill="#fff"/><circle cx="60" cy="50" r="5" fill="#fff"/></svg>',
    '自然': '<svg viewBox="0 0 100 100" width="60" height="60"><rect width="80" height="80" x="10" y="10" transform="rotate(45 50 50)" fill="#86efac"/><text x="50" y="65" font-size="40" font-weight="bold" text-anchor="middle" fill="#14532d">⚛</text><circle cx="35" cy="40" r="6" fill="#fff"/><circle cx="65" cy="40" r="6" fill="#fff"/></svg>',
    '社會': '<svg viewBox="0 0 100 100" width="60" height="60"><circle cx="50" cy="50" r="45" fill="#fdba74"/><text x="50" y="65" font-size="36" font-weight="bold" text-anchor="middle" fill="#7c2d12">🌍</text><circle cx="30" cy="35" r="6" fill="#fff"/><circle cx="70" cy="35" r="6" fill="#fff"/></svg>',
    '預設': '<svg viewBox="0 0 100 100" width="60" height="60"><rect width="100" height="100" rx="15" fill="#d1d5db"/><text x="50" y="65" font-size="40" font-weight="bold" text-anchor="middle" fill="#374151">?</text><circle cx="30" cy="30" r="6" fill="#fff"/><circle cx="70" cy="30" r="6" fill="#fff"/></svg>'
  };

  function isBattleModeEnabled() {
    var qs = new URLSearchParams(window.location.search || '');
    if (qs.has('battle')) return qs.get('battle') === '1';
    var enableDate = new Date('2027-01-21T00:00:00+08:00').getTime();
    return Date.now() >= enableDate;
  }

  function getEnemySVG(subject, isElite) {
    var s = String(subject || '');
    var key = '預設';
    if (s.indexOf('國') !== -1) key = '國文';
    else if (s.indexOf('英') !== -1) key = '英文';
    else if (s.indexOf('數') !== -1) key = '數學';
    else if (s.indexOf('自') !== -1 || s.indexOf('理化') !== -1 || s.indexOf('生物') !== -1) key = '自然';
    else if (s.indexOf('社') !== -1) key = '社會';
    
    var baseSvg = svgDict[key] || svgDict['預設'];
    var html = '<div class="battle-enemy-container"><div class="battle-enemy' + (isElite ? ' is-elite' : '') + '">';
    html += baseSvg;
    if (isElite) html += crownSVG;
    html += '</div></div>';
    return html;
  }

  function toggleBattleAnim() {
    var isOff = localStorage.getItem(BATTLE_PREF_KEY) === '1';
    if (isOff) {
      localStorage.setItem(BATTLE_PREF_KEY, '0');
      document.body.classList.remove('battle-anim-off');
    } else {
      localStorage.setItem(BATTLE_PREF_KEY, '1');
      document.body.classList.add('battle-anim-off');
    }
    updateToggleButton();
  }

  function updateToggleButton() {
    var btns = document.querySelectorAll('.battle-toggle-btn');
    var isOff = localStorage.getItem(BATTLE_PREF_KEY) === '1';
    btns.forEach(function(btn) {
      btn.textContent = isOff ? '開啟戰鬥動畫' : '關閉戰鬥動畫';
      btn.className = 'map-ctrl-pill battle-toggle-btn ' + (isOff ? 'audio-off' : 'audio-on');
    });
  }

  function replaceText(el, oldText, newText) {
    if (el && el.textContent.indexOf(oldText) !== -1 && el.textContent.indexOf(newText) === -1) {
      el.textContent = el.textContent.replace(oldText, newText);
    }
  }

  function clearBattleTimers() {
    activeBattleTimers.forEach(function(t) { clearTimeout(t); });
    activeBattleTimers = [];
  }

  function initBattleMode() {
    if (!isBattleModeEnabled()) return;
    document.body.classList.add('battle-mode-active');
    if (localStorage.getItem(BATTLE_PREF_KEY) === '1') {
      document.body.classList.add('battle-anim-off');
    }

    // 監聽按鈕點擊以清除計時器（點擊下一題或結束戰鬥）
    document.addEventListener('click', function(e) {
      var btn = e.target.closest('button');
      if (btn && (btn.id === 'btn-action' || btn.classList.contains('obo-nav-btn') || btn.classList.contains('quiz-mini-btn'))) {
         clearBattleTimers();
      }
    }, true);

    var observer = new MutationObserver(function(mutations) {
      var startBtn = document.getElementById('btn-start');
      if (startBtn && startBtn.textContent === '開始挑戰') startBtn.textContent = '⚔️ 開始戰鬥';
      
      var actionBtn = document.getElementById('btn-action');
      if (actionBtn && actionBtn.textContent === '確認挑戰') actionBtn.textContent = '結束戰鬥';
      
      var taskTypeEl = document.querySelector('.task-line');
      if (taskTypeEl) {
         replaceText(taskTypeEl, '錯題重測關卡', '復活戰');
         replaceText(taskTypeEl, '複習關卡', '復活戰');
      }

      var weakTitle = document.querySelector('#result-weakness');
      if (weakTitle && weakTitle.previousElementSibling && weakTitle.previousElementSibling.tagName === 'H2') {
         if (weakTitle.previousElementSibling.textContent.indexOf('本場弱點敵人類型') === -1) {
             weakTitle.previousElementSibling.textContent = '本場弱點敵人類型';
         }
      }

      var resultScore = document.getElementById('result-score');
      if (resultScore && resultScore.querySelector('.fail') && resultScore.innerHTML.indexOf('敵人撤退') === -1) {
        var failEl = resultScore.querySelector('.fail');
        failEl.insertAdjacentHTML('afterend', '<div style="font-size:14px;color:#b91c1c;margin-top:4px;font-weight:bold;">敵人撤退，明日再戰</div>');
      }

      var questions = document.querySelectorAll('.question');
      questions.forEach(function(q) {
         var qno = q.querySelector('.qno');
         if (qno && !q.querySelector('.battle-enemy-container')) {
            var text = qno.textContent || '';
            var isElite = text.indexOf('+') !== -1 || text.indexOf('難') !== -1 || q.innerHTML.indexOf('+1') !== -1 || q.innerHTML.indexOf('+2') !== -1;
            var subjectMatch = q.innerHTML.match(/\[([^\]]+)\]/);
            var subject = subjectMatch ? subjectMatch[1] : text;
            
            var enemyHtml = getEnemySVG(subject, isElite);
            var h2 = q.querySelector('h2');
            if (h2) {
              h2.insertAdjacentHTML('beforebegin', enemyHtml + '<div class="battle-enemy-status"></div>');
            }
         }
      });
    });
    observer.observe(document.body, { childList: true, subtree: true });

    document.addEventListener('click', function(e) {
      var opt = e.target.closest('.opt');
      if (!opt) return;

      var qEl = opt.closest('.question');
      if (!qEl) return;
      
      if (qEl.getAttribute('data-battle-answered')) return;
      qEl.setAttribute('data-battle-answered', '1');

      var opts = qEl.querySelectorAll('.opt');
      opts.forEach(function(o) { o.style.pointerEvents = 'none'; });

      // 立刻判定動畫
      setTimeout(function() {
        var enemy = qEl.querySelector('.battle-enemy');
        var status = qEl.querySelector('.battle-enemy-status');
        if (!enemy) return;

        var isCorrect = opt.classList.contains('correct');
        
        if (!isCorrect && !opt.classList.contains('wrong')) {
           try {
             var qIndex = Array.prototype.indexOf.call(qEl.parentNode.children, qEl);
             var draft = JSON.parse(localStorage.getItem('jh_cap_draft_v1') || '{}');
             var qData = draft.questions && draft.questions[qIndex];
             if (qData) {
                var selectedKey = opt.querySelector('.key').textContent.trim();
                var actualAns = String(qData.answer || qData.correctAnswer || '').trim();
                isCorrect = (selectedKey === actualAns) || (qData.options && qData.options[selectedKey] === actualAns);
             }
           } catch(ex) {}
        }

        if (isCorrect) {
          enemy.classList.add('hit', 'enemy-hit');
          comboCount++;
          if (comboCount > 1) {
            enemy.parentElement.insertAdjacentHTML('beforeend', '<div class="battle-combo-text">Combo x' + comboCount + '!</div>');
          }
          if (status) status.textContent = '';
        } else {
          enemy.classList.add('miss', 'enemy-counter');
          comboCount = 0;
          if (status) status.textContent = '敵人逃走（已收入錯題本）';
        }

        // 統一設為 5000 毫秒（5秒）後移除動畫與狀態，選項維持鎖定（嚴禁當場重答）
        var timerId = setTimeout(function() {
          if (enemy) {
            enemy.classList.remove('hit', 'enemy-hit', 'miss', 'enemy-counter');
          }
          if (status) status.textContent = '';
          var comboText = qEl.querySelector('.battle-combo-text');
          if (comboText) comboText.remove();
        }, 5000);
        
        activeBattleTimers.push(timerId);
      }, 50);
    }, true);

    var checkTimer = setInterval(function() {
      var topbar = document.querySelector('.map-controls-bar');
      if (topbar && !document.getElementById('battle-anim-toggle')) {
        var btn = document.createElement('button');
        btn.id = 'battle-anim-toggle';
        btn.className = 'map-ctrl-pill battle-toggle-btn';
        btn.onclick = toggleBattleAnim;
        topbar.appendChild(btn);
        updateToggleButton();
        clearInterval(checkTimer);
      }
    }, 500);

    var origFetch = window.fetch;
    window.fetch = function() {
      if (arguments[0] && typeof arguments[0] === 'string' && arguments[0].indexOf('exec') !== -1 && arguments[1] && arguments[1].body) {
         try {
           var payload = JSON.parse(arguments[1].body);
           if (payload.eventType === 'EXAM_SUBMITTED') {
             payload.notes = (payload.notes ? payload.notes + ' ' : '') + '[UI:Battle_v1]';
             arguments[1].body = JSON.stringify(payload);
           }
         } catch(e) {}
      }
      return origFetch.apply(this, arguments);
    };
  }

  global.BattleMode = {
    init: initBattleMode,
    isBattleModeEnabled: isBattleModeEnabled,
    getEnemySVG: getEnemySVG
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initBattleMode);
  } else {
    initBattleMode();
  }

})(window);