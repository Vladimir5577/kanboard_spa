/**
 * Простой hash-роутер для SPA.
 */
(function (global) {
  var routes = [];
  var currentView = null;

  function onHashChange() {
    var hash = (global.location.hash || '#/').slice(1);
    var parts = hash.split('/').filter(Boolean);
    var path = parts[0] || 'dashboard';
    var matched = routes.find(function (r) { return r.path === path; });
    if (matched && matched.handler) {
      matched.handler(parts);
    } else {
      var dash = routes.find(function (r) { return r.path === 'dashboard'; });
      if (dash && dash.handler) dash.handler(['dashboard']);
    }
  }

  function register(path, handler) {
    routes.push({ path: path, handler: handler });
  }

  function start() {
    global.addEventListener('hashchange', onHashChange);
    onHashChange();
  }

  /** Переход по hash. Примеры: go('login'), go('board', 1), go('board', 1, 'task', 123) */
  function go() {
    var segments = [];
    for (var i = 0; i < arguments.length; i++) {
      if (arguments[i] != null && arguments[i] !== '') segments.push(arguments[i]);
    }
    global.location.hash = segments.length ? '#/' + segments.join('/') : '#/';
  }

  global.Router = {
    register: register,
    start: start,
    go: go
  };
})(window);
