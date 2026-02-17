/**
 * JSON-RPC клиент для Kanboard API.
 * Аутентификация: HTTP Basic Auth (логин + пароль или jsonrpc + API-ключ).
 * Учётные данные сохраняются в localStorage — остаётесь залогинены после закрытия вкладки/браузера. Выйти — кнопка «Выйти».
 */
(function (global) {
  var STORAGE_KEY = 'kanboard_spa_auth';
  var credentials = { user: null, pass: null };

  function loadFromStorage() {
    try {
      var raw = global.localStorage && global.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var data = JSON.parse(raw);
        if (data && data.user && data.pass) {
          credentials.user = data.user;
          credentials.pass = data.pass;
        }
      }
    } catch (e) { /* ignore */ }
  }

  function saveToStorage() {
    try {
      if (credentials.user && credentials.pass)
        global.localStorage.setItem(STORAGE_KEY, JSON.stringify({ user: credentials.user, pass: credentials.pass }));
      else
        global.localStorage.removeItem(STORAGE_KEY);
    } catch (e) { /* ignore */ }
  }

  loadFromStorage();

  function getAuthHeader() {
    if (credentials.user && credentials.pass)
      return 'Basic ' + btoa(credentials.user + ':' + credentials.pass);
    return null;
  }

  function setCredentials(user, pass) {
    credentials.user = user || null;
    credentials.pass = pass || null;
    saveToStorage();
  }

  function clearCredentials() {
    credentials.user = null;
    credentials.pass = null;
    saveToStorage();
  }

  function getCredentials() {
    return { user: credentials.user, pass: credentials.pass };
  }

  /**
   * Вызов метода API.
   * @param {string} method - имя метода (например getMe, getBoard)
   * @param {object} params - параметры (объект или массив)
   * @returns {Promise<any>} result из ответа JSON-RPC
   */
  function call(method, params) {
    params = params || {};
    var url = (window.APP_CONFIG && window.APP_CONFIG.apiPath) || '/api/jsonrpc.php';
    var body = JSON.stringify({
      jsonrpc: '2.0',
      method: method,
      params: params,
      id: Date.now()
    });
    var headers = {
      'Content-Type': 'application/json',
      'Accept': 'application/json'
    };
    var auth = getAuthHeader();
    if (auth) headers['Authorization'] = auth;

    return fetch(url, {
      method: 'POST',
      headers: headers,
      body: body
    })
      .then(function (res) {
        if (res.status === 401) {
          clearCredentials();
          throw new Error('Неверный логин или пароль');
        }
        return res.text();
      })
      .then(function (text) {
        var trimmed = (text || '').trim();
        if (trimmed.charAt(0) !== '{' && trimmed.charAt(0) !== '[') {
          var snippet = trimmed.slice(0, 80).replace(/\s+/g, ' ');
          throw new Error(
            'Сервер вернул не JSON (возможно HTML). ' +
            'Проверьте: 1) SPA открыта через nginx на :8080 и прокси /api/ настроен, или 2) укажите apiPath: \'/jsonrpc.php\' если Kanboard на том же домене. Ответ: ' + snippet + '…'
          );
        }
        var data = JSON.parse(text);
        if (data.error) {
          var msg = data.error.message || 'API error';
          throw new Error(msg);
        }
        return data.result;
      });
  }

  global.KanboardAPI = {
    call: call,
    setCredentials: setCredentials,
    getCredentials: getCredentials,
    clearCredentials: clearCredentials,
    isLoggedIn: function () { return !!(credentials.user && credentials.pass); }
  };
})(window);
