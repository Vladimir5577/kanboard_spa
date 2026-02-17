/**
 * Конфиг SPA.
 * - Через nginx на :8080 (прокси /api/ -> Kanboard): apiPath: '/api/jsonrpc.php'
 * - SPA и Kanboard с одного домена (одна точка входа, без прокси): apiPath: '/jsonrpc.php'
 * При ошибке 405 Not Allowed обычно нужен второй вариант.
 */
window.APP_CONFIG = {
  // При 405 Not Allowed используйте: apiPath: '/jsonrpc.php'
  apiPath: '/api/jsonrpc.php'
};
