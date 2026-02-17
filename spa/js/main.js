/**
 * Точка входа SPA: роутинг и проверка авторизации.
 */
(function (global) {
  var api = global.KanboardAPI;
  var Router = global.Router;
  var Views = global.Views;

  function ensureAuth(parts) {
    parts = parts || [];
    var path = parts[0] || 'dashboard';
    if (path === 'login') {
      Views.hideSidebar();
      Views.login();
      return;
    }
    if (!api.isLoggedIn()) {
      Router.go('login');
      return;
    }
    Views.showSidebar();
    var projectId = (path === 'board' && parts[1]) ? parts[1] : null;
    var taskIdInBoard = (path === 'board' && parts[2] === 'task' && parts[3]) ? parts[3] : null;
    Views.sidebar(projectId ? parseInt(projectId, 10) : null);
    if (path === 'dashboard' || path === '') {
      Views.closeTaskSidebar();
      Views.dashboard();
    } else if (path === 'board') {
      Views.board(parts[1], taskIdInBoard);
    } else if (path === 'task') {
      Views.closeTaskSidebar();
      Views.task(parts[1]);
    } else {
      Views.closeTaskSidebar();
      Views.dashboard();
    }
  }

  Router.register('login', function (p) { ensureAuth(['login']); });
  Router.register('dashboard', function (p) { ensureAuth(p && p[0] ? p : ['dashboard']); });
  Router.register('board', function (p) { ensureAuth(p); });
  Router.register('task', function (p) { ensureAuth(p); });

  Router.start();
})(window);
