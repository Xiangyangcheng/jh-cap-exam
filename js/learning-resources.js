(function(global) {
  'use strict';

  var RESOURCES = [
    {
      id: 'junyi',
      name: '均一教育平台',
      desc: '全科觀念補底',
      url: 'https://www.junyiacademy.org/',
      subjects: ['國文', '英文', '數學', '自然', '社會', '跨科錯題總檢', '本週最弱科加強'],
      icon: '💡'
    },
    {
      id: 'adl',
      name: '教育部因材網',
      desc: '官方教學資源',
      url: 'https://adl.edu.tw/',
      subjects: ['國文', '英文', '數學', '自然', '社會', '跨科錯題總檢', '本週最弱科加強'],
      icon: '🏛️'
    },
    {
      id: 'phet',
      name: 'PhET 互動模擬',
      desc: '視覺驗證與實驗操作',
      url: 'https://phet.colorado.edu/zh_TW/',
      localFallback: './offline-sims/phet-index.html',
      subjects: ['自然', '數學'],
      icon: '⚛️'
    },
    {
      id: 'desmos-graph',
      name: 'Desmos 繪圖計算機',
      desc: '函數圖形驗證',
      url: 'https://www.desmos.com/calculator',
      subjects: ['數學'],
      icon: '📈'
    },
    {
      id: 'desmos-sci',
      name: 'Desmos 科學計算機',
      desc: '複雜計算器',
      url: 'https://www.desmos.com/scientific',
      subjects: ['數學', '自然'],
      icon: '🔢'
    },
    {
      id: 'geogebra',
      name: 'GeoGebra 經典版',
      desc: '幾何與代數視覺化',
      url: 'https://www.geogebra.org/classic?lang=zh_TW',
      subjects: ['數學'],
      icon: '📐'
    },
    {
      id: 'learnmode',
      name: '學習吧',
      desc: '語文朗讀與補充',
      url: 'https://www.learnmode.net/knowledge/',
      subjects: ['國文', '英文'],
      icon: '📖'
    },
    {
      id: 'pagamo',
      name: 'PaGamO',
      desc: '測驗與動機遊戲',
      url: 'https://www.pagamo.org/',
      subjects: ['跨科錯題總檢', '本週最弱科加強'],
      icon: '🎮',
      optional: true
    },
    {
      id: 'wayground',
      name: 'Wayground',
      desc: '互動英語學習',
      url: 'https://wayground.com/?lng=zh-TW',
      subjects: ['英文'],
      icon: '🗣️',
      optional: true
    }
  ];

  function renderResources(subject) {
    var container = document.getElementById('learning-portal-content');
  var badge = document.getElementById('lp-offline-badge');
  if (!container) return;

  var safeSubject = subject || '跨科錯題總檢';
  var isOnline = typeof navigator !== 'undefined' && navigator.onLine !== false;
  if (badge) badge.style.display = isOnline ? 'none' : 'inline-flex';

  var list = RESOURCES.filter(function(r) { return r.subjects.indexOf(safeSubject) !== -1; });
  if (list.length === 0) {
    list = RESOURCES.filter(function(r) { return r.subjects.indexOf('跨科錯題總檢') !== -1; });
  }

  var html = '';
  if (!isOnline) {
    html += '<div style="font-size:11.5px;color:#92400e;background:#fffbeb;padding:8px;border-radius:8px;border:1px solid #fde68a;line-height:1.4;margin-bottom:8px;">'
      + '目前離線，外部連結需連網開啟；可改用既有離線題庫。若需離線版 PhET，請於連網時下載單檔 HTML5 至 ./offline-sims/phet-index.html。</div>';
  }

  list.forEach(function(r) {
    var hasLocal = Boolean(r.localFallback && r.localVerified === true);
    var usable = isOnline || hasLocal;
    var targetUrl = (!isOnline && hasLocal) ? r.localFallback : r.url;
    var hint = '';
    if (!isOnline) {
      hint = hasLocal
        ? '（開啟本機離線版）'
        : (r.localFallback ? '（需連網；將單檔 HTML5 放至 ' + r.localFallback + ' 並設 localVerified: true 後可離線開啟）' : '（需連網開啟）');
    }

    var baseStyle = 'display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:12px;background:#f8fafc;border:1px solid #cbd5e1;text-decoration:none;color:#334155;min-height:48px;';
    var inner = '<span style="font-size:22px;flex-shrink:0;">' + r.icon + '</span>' +
      '<div style="flex:1;min-width:0;">' +
      '<div style="font-size:14.5px;font-weight:800;color:var(--theme);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + r.name + '</div>' +
      '<div style="font-size:12px;color:#64748b;margin-top:2px;">' + r.desc + hint + '</div>' +
      '</div>' +
      '<span style="font-size:14px;color:#94a3b8;font-weight:800;">' + (usable ? '›' : '—') + '</span>';

    if (usable) {
      html += '<a href="' + targetUrl + '" target="_blank" rel="noopener noreferrer" style="' + baseStyle + '">' + inner + '</a>';
    } else {
      html += '<div role="link" aria-disabled="true" style="' + baseStyle + 'opacity:0.6;cursor:not-allowed;">' + inner + '</div>';
    }
  });

  container.innerHTML = html;
}

(function initLearningPortal() {
  function boot() {
    var taskLine = document.getElementById('task-line');
    var currentSubject = '';
    var core = ['國文', '英文', '數學', '自然', '社會', '跨科錯題總檢', '本週最弱科加強'];

    function syncFromTaskLine(forceRender) {
      var text = taskLine ? (taskLine.textContent || '') : '';
      var newSubject = '';
      for (var i = 0; i < core.length; i++) {
        if (text.indexOf(core[i]) !== -1) {
          newSubject = core[i];
          break;
        }
      }
      if (newSubject && newSubject !== currentSubject) {
        currentSubject = newSubject;
        renderResources(currentSubject);
      } else if (forceRender) {
        renderResources(currentSubject || '跨科錯題總檢');
      }
    }

    syncFromTaskLine(true);

    if (taskLine && typeof MutationObserver !== 'undefined') {
      var observer = new MutationObserver(function() { syncFromTaskLine(false); });
      observer.observe(taskLine, { childList: true, characterData: true, subtree: true });
    }

    window.addEventListener('online', function() { syncFromTaskLine(true); });
    window.addEventListener('offline', function() { syncFromTaskLine(true); });
  }

  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();

})(window);
