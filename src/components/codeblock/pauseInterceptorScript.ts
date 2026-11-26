import { SANDBOX_MESSAGE_TYPES } from './constants';

export function buildPauseInterceptorScript(): string {
  return `
<style id="syntax-pause-styles">
  .syntax-paused, .syntax-paused * {
    animation-play-state: paused !important;
  }
</style>
<script>
(function() {
  window.__syntax_is_paused = false;
  var _origRAF = window.requestAnimationFrame ? window.requestAnimationFrame.bind(window) : null;
  var _origCancelRAF = window.cancelAnimationFrame ? window.cancelAnimationFrame.bind(window) : null;
  var _origSetInterval = window.setInterval ? window.setInterval.bind(window) : null;
  var _origSetTimeout = window.setTimeout ? window.setTimeout.bind(window) : null;
  var _origClearTimeout = window.clearTimeout ? window.clearTimeout.bind(window) : null;
  var _nextRafId = 1;
  var _rafPending = {};
  var _rafQueue = [];
  var _nextTimeoutId = 1;
  var _timeoutPending = {};
  var _pausedTimeouts = [];

  window.alert = function(msg) {
    try {
      var hud = document.getElementById('syntax-runner-toast');
      if (!hud) {
        hud = document.createElement('div');
        hud.id = 'syntax-runner-toast';
        hud.style.cssText = 'position:fixed;top:50%;left:50%;transform:translate(-50%, -50%) scale(1);background:rgba(15,23,42,0.96);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);color:#f8fafc;padding:16px 26px;border-radius:18px;font-family:system-ui,-apple-system,sans-serif;font-size:13px;font-weight:600;box-shadow:0 25px 60px rgba(0,0,0,0.85),0 0 0 1px rgba(99,102,241,0.5);z-index:999999;text-align:center;max-width:85%;line-height:1.6;cursor:pointer;user-select:none;transition:all 0.2s cubic-bezier(0.16,1,0.3,1);';
        hud.onclick = function() {
          hud.style.opacity = '0';
          hud.style.transform = 'translate(-50%, -50%) scale(0.95)';
        };
        document.body.appendChild(hud);
      }
      hud.textContent = String(msg);
      hud.style.opacity = '1';
      hud.style.transform = 'translate(-50%, -50%) scale(1)';
      clearTimeout(window.__syntax_toast_timer);
      window.__syntax_toast_timer = setTimeout(function() {
        if (hud) {
          hud.style.opacity = '0';
          hud.style.transform = 'translate(-50%, -50%) scale(0.95)';
        }
      }, 4000);
    } catch(e) {
      // Ignore transient DOM issues inside sandboxed previews.
    }
  };
  window.confirm = function() { return true; };
  window.prompt = function(_msg, def) { return def || ''; };

  if (_origRAF) {
    window.requestAnimationFrame = function(cb) {
      var id = _nextRafId++;
      if (window.__syntax_is_paused) {
        _rafPending[id] = { cb: cb, nativeId: null };
        _rafQueue.push(id);
        return id;
      }
      var nativeId = _origRAF(function(time) {
        if (!_rafPending[id]) return;
        if (window.__syntax_is_paused) {
          _rafPending[id].nativeId = null;
          _rafQueue.push(id);
        } else {
          delete _rafPending[id];
          cb(time);
        }
      });
      _rafPending[id] = { cb: cb, nativeId: nativeId };
      return id;
    };
    window.cancelAnimationFrame = function(id) {
      var entry = _rafPending[id];
      if (!entry) return;
      delete _rafPending[id];
      if (entry.nativeId !== null && _origCancelRAF) {
        _origCancelRAF(entry.nativeId);
      }
    };
  }

  if (_origSetInterval) {
    window.setInterval = function(fn, delay) {
      var args = Array.prototype.slice.call(arguments, 2);
      return _origSetInterval(function() {
        if (!window.__syntax_is_paused && typeof fn === 'function') {
          fn.apply(null, args);
        }
      }, delay);
    };
  }

  if (_origSetTimeout) {
    window.setTimeout = function(fn, delay) {
      var args = Array.prototype.slice.call(arguments, 2);
      var id = _nextTimeoutId++;
      var entry = { fn: fn, args: args, nativeId: null };
      _timeoutPending[id] = entry;
      entry.nativeId = _origSetTimeout(function() {
        if (!_timeoutPending[id]) return;
        if (window.__syntax_is_paused) {
          entry.nativeId = null;
          _pausedTimeouts.push(id);
        } else {
          delete _timeoutPending[id];
          if (typeof fn === 'function') {
            fn.apply(null, args);
          }
        }
      }, delay);
      return id;
    };
    window.clearTimeout = function(id) {
      var entry = _timeoutPending[id];
      if (!entry) {
        if (_origClearTimeout) _origClearTimeout(id);
        return;
      }
      delete _timeoutPending[id];
      if (entry.nativeId !== null && _origClearTimeout) {
        _origClearTimeout(entry.nativeId);
      }
    };
  }

  function applyPause() {
    window.__syntax_is_paused = true;
    try {
      if (document.documentElement) document.documentElement.classList.add('syntax-paused');
      var media = document.querySelectorAll('audio, video');
      for (var i = 0; i < media.length; i++) {
        if (!media[i].paused) {
          media[i].__syntax_was_playing = true;
          media[i].pause();
        }
      }
    } catch(e) {
      // Non-fatal if sandbox restricts media elements.
    }
  }

  function applyResume() {
    window.__syntax_is_paused = false;
    try {
      if (document.documentElement) document.documentElement.classList.remove('syntax-paused');
      var media = document.querySelectorAll('audio, video');
      for (var i = 0; i < media.length; i++) {
        if (media[i].__syntax_was_playing) {
          media[i].play().catch(function(){ /* Ignore autoplay blocks on resume. */ });
          media[i].__syntax_was_playing = false;
        }
      }
    } catch(e) {
      // Non-fatal if sandbox restricts media elements.
    }

    var queued = _rafQueue.slice();
    _rafQueue = [];
    for (var j = 0; j < queued.length; j++) {
      var rafId = queued[j];
      var rafEntry = _rafPending[rafId];
      if (rafEntry && _origRAF) {
        (function(id, entry) {
          entry.nativeId = _origRAF(function(time) {
            if (!_rafPending[id]) return;
            delete _rafPending[id];
            entry.cb(time);
          });
        })(rafId, rafEntry);
      }
    }

    var dueTimeouts = _pausedTimeouts.slice();
    _pausedTimeouts = [];
    for (var k = 0; k < dueTimeouts.length; k++) {
      var tid = dueTimeouts[k];
      var tEntry = _timeoutPending[tid];
      if (tEntry) {
        delete _timeoutPending[tid];
        if (typeof tEntry.fn === 'function') {
          tEntry.fn.apply(null, tEntry.args);
        }
      }
    }
  }

  window.addEventListener('message', function(e) {
    if (e.source !== window.parent) return;
    var msgType = e.data && typeof e.data === 'object' ? e.data.type : e.data;
    if (msgType === '${SANDBOX_MESSAGE_TYPES.PAUSE}') {
      applyPause();
    } else if (msgType === '${SANDBOX_MESSAGE_TYPES.RESUME}') {
      applyResume();
    }
  });

  window.addEventListener('keydown', function(e) {
    if (e.key === 'Escape') {
      try {
        // Target origin is '*' because sandboxed srcdoc iframes have an opaque ('null') origin.
        window.parent.postMessage({ type: '${SANDBOX_MESSAGE_TYPES.EXIT_FULLSCREEN}' }, '*');
      } catch(err) {
        // Ignore if parent frame is unreachable.
      }
    }
    var target = e.target;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable)
    ) {
      return;
    }
    if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key)) {
      e.preventDefault();
    }
  }, { passive: false });
})();
</script>`;
}
