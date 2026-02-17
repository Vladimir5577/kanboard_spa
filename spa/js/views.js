/**
 * Экраны SPA: логин, дашборд, доска, задача.
 */
(function (global) {
  var api = global.KanboardAPI;
  var router = global.Router;
  var appEl = document.getElementById('app');
  var sidebarEl = document.getElementById('sidebar');
  var taskSidebarEl = document.getElementById('task-sidebar');
  var layoutEl = document.getElementById('layout');
  /** Кэш списка проектов для боковой панели — запрос к бэку только при первом показе после входа. */
  var cachedProjects = null;
  /** Кэш данных доски по project_id — при возврате из задачи не делаем повторный запрос. */
  var boardCache = {};
  /** Фильтр доски: open | closed | all */
  var boardStatusFilter = 'open';

  function render(html) {
    if (appEl) appEl.innerHTML = html;
  }

  function getCurrentProjectIdFromHash() {
    var hash = (global.location.hash || '').slice(1);
    var parts = hash.split('/');
    if (parts[0] === 'board' && parts[1]) return parseInt(parts[1], 10);
    if (parts[0] === 'task') return null;
    return null;
  }

  function renderSidebarFromProjects(projects, activeProjectId) {
    if (!sidebarEl) return;
    activeProjectId = activeProjectId != null ? activeProjectId : getCurrentProjectIdFromHash();
    var listHtml = '';
    if (projects && projects.length) {
      listHtml = projects.map(function (p) {
        var active = (activeProjectId && p.id === activeProjectId) ? ' active' : '';
        return '<a href="#/board/' + p.id + '" class="sidebar-project' + active + '">' + escapeHtml(p.name) + '</a>';
      }).join('');
    } else {
      listHtml = '<div class="sidebar-empty">Нет проектов</div>';
    }
    sidebarEl.innerHTML =
      '<div class="sidebar-title">Проекты</div>' +
      '<button type="button" class="sidebar-new-project-btn">+ Новый проект</button>' +
      '<div class="sidebar-new-project-form" style="display:none">' +
        '<input type="text" class="sidebar-new-project-input" placeholder="Название проекта" maxlength="255">' +
        '<button type="button" class="sidebar-new-project-submit">Создать</button>' +
      '</div>' +
      listHtml +
      '<a href="#/login" class="sidebar-logout" data-logout>Выйти</a>';
    bindSidebarLogout();
    bindSidebarNewProject();
  }

  function bindSidebarNewProject() {
    if (!sidebarEl) return;
    var btn = sidebarEl.querySelector('.sidebar-new-project-btn');
    var form = sidebarEl.querySelector('.sidebar-new-project-form');
    var input = sidebarEl.querySelector('.sidebar-new-project-input');
    var submit = sidebarEl.querySelector('.sidebar-new-project-submit');
    if (!btn || !form || !input) return;
    btn.addEventListener('click', function () {
      form.style.display = 'block';
      input.value = '';
      input.focus();
    });
    function doCreate() {
      var name = (input.value || '').trim();
      if (!name) return;
      submit.disabled = true;
      api.call('createProject', { name: name })
        .then(function (projectId) {
          cachedProjects = null;
          form.style.display = 'none';
          input.value = '';
          renderSidebar(null);
          if (projectId) router.go('board', projectId);
        })
        .catch(function (err) {
          showError(err.message || 'Не удалось создать проект');
        })
        .then(function () { submit.disabled = false; });
    }
    submit.addEventListener('click', doCreate);
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); doCreate(); }
      if (e.key === 'Escape') { form.style.display = 'none'; input.value = ''; }
    });
  }

  /** Боковая панель: список проектов. Проекты запрашиваются с бэка только при первом вызове после входа. */
  function renderSidebar(activeProjectId) {
    if (!sidebarEl) return;
    activeProjectId = activeProjectId != null ? activeProjectId : getCurrentProjectIdFromHash();
    if (cachedProjects !== null) {
      renderSidebarFromProjects(cachedProjects, activeProjectId);
      return;
    }
    sidebarEl.innerHTML = '<div class="sidebar-loading">Загрузка проектов…</div>';
    api.call('getMyProjects')
      .then(function (projects) {
        cachedProjects = projects || [];
        renderSidebarFromProjects(cachedProjects, activeProjectId);
      })
      .catch(function () {
        sidebarEl.innerHTML = '<div class="sidebar-title">Проекты</div><div class="sidebar-empty">Ошибка загрузки</div>' +
          '<a href="#/login" class="sidebar-logout" data-logout>Выйти</a>';
        bindSidebarLogout();
      });
  }

  function bindSidebarLogout() {
    var a = sidebarEl && sidebarEl.querySelector('[data-logout]');
    if (a) {
      a.addEventListener('click', function (e) {
        e.preventDefault();
        api.clearCredentials();
        router.go('login');
      });
    }
  }

  function showSidebar() {
    if (layoutEl) layoutEl.classList.add('has-sidebar');
  }

  function hideSidebar() {
    if (layoutEl) layoutEl.classList.remove('has-sidebar');
    if (sidebarEl) sidebarEl.innerHTML = '';
    closeTaskSidebar();
    cachedProjects = null;
    boardCache = {};
  }

  var currentTaskSidebar = { task: null, projectId: null };

  function closeTaskSidebar() {
    if (!taskSidebarEl) return;
    taskSidebarEl.classList.remove('is-open');
    taskSidebarEl.innerHTML = '';
    currentTaskSidebar.task = null;
    currentTaskSidebar.projectId = null;
    setActiveBoardTask(null);
  }

  function formatTaskInfoDate(v) {
    if (v == null || v === '' || v === 0) return null;
    var ts = typeof v === 'number' ? v : parseInt(v, 10);
    if (isNaN(ts)) return null;
    if (ts < 1e10) ts *= 1000;
    var d = new Date(ts);
    return isNaN(d.getTime()) ? null : d.toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  function formatUserName(user) {
    if (!user) return '';
    var name = (user.name || '').trim();
    if (name) return name;
    return (user.username || '').trim() || '';
  }

  function formatDateForInput(v) {
    if (v == null || v === '' || v === 0) return '';
    var ts = typeof v === 'number' ? v : parseInt(v, 10);
    if (isNaN(ts)) return '';
    if (ts < 1e10) ts *= 1000;
    var d = new Date(ts);
    if (isNaN(d.getTime())) return '';
    var pad = function (n) { return n < 10 ? '0' + n : '' + n; };
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function buildTaskInfoHtml(task, assigneeName, creatorName) {
    function row(label, value) {
      if (value == null || value === '') return '';
      return '<div class="task-panel-info-row"><span class="task-panel-label">' + escapeHtml(label) + '</span> <span class="task-panel-value">' + escapeHtml(String(value)) + '</span></div>';
    }
    function editableDate(label, field, value) {
      var val = formatDateForInput(value);
      return '<div class="task-panel-info-field">' +
        '<label class="task-panel-field-label">' + escapeHtml(label) + '</label>' +
        '<input type="datetime-local" class="task-panel-field-input" data-field="' + field + '" value="' + escapeHtml(val) + '">' +
        '</div>';
    }
    function editableNumber(label, field, value, suffix) {
      var val = (value != null && value !== '') ? value : 0;
      return '<div class="task-panel-info-field task-panel-info-field--inline">' +
        '<label class="task-panel-field-label">' + escapeHtml(label) + '</label>' +
        '<div class="task-panel-field-row">' +
        '<input type="number" class="task-panel-field-input task-panel-field-input--short" data-field="' + field + '" value="' + escapeHtml(String(val)) + '" min="0" step="any">' +
        (suffix ? '<span class="task-panel-field-suffix">' + escapeHtml(suffix) + '</span>' : '') +
        '</div></div>';
    }
    var rows = [];
    // Assignee (interactive dropdown)
    var assigneeDisplay = assigneeName || task.assignee_name || 'Не назначен';
    rows.push('<div class="task-panel-info-row task-panel-assignee-row" data-assignee-row>' +
      '<span class="task-panel-label">Исполнитель</span> ' +
      '<span class="task-panel-value task-panel-assignee-value" data-assignee-value>' + escapeHtml(assigneeDisplay) + '</span>' +
      '<button type="button" class="task-panel-assignee-btn" data-assignee-edit title="Изменить исполнителя">&#9998;</button>' +
      '<div class="task-panel-assignee-dropdown" data-assignee-dropdown style="display:none"></div>' +
      '</div>');
    rows.push(row('Создатель', creatorName || task.creator_name || null));
    // Editable fields
    rows.push(editableDate('Срок', 'date_due', task.date_due));
    rows.push(editableDate('Дата начала', 'date_started', task.date_started));
    rows.push(editableNumber('Оценка времени', 'time_estimated', task.time_estimated, 'часов'));
    rows.push(editableNumber('Затрачено времени', 'time_spent', task.time_spent, 'часов'));
    rows.push(editableNumber('Сложность', 'score', task.score, ''));
    // Read-only dates
    rows.push(row('Создана', formatTaskInfoDate(task.date_creation)));
    rows.push(row('Изменена', formatTaskInfoDate(task.date_modification)));
    rows.push(row('Перемещена', formatTaskInfoDate(task.date_moved)));
    rows = rows.filter(Boolean);
    if (!rows.length) return '<p class="task-panel-empty">Нет данных</p>';
    return '<div class="task-panel-info-list">' + rows.join('') + '</div>';
  }

  function syncBoardCard(taskId, projectId, changedFields) {
    // 1. Update board cache
    var cached = boardCache[projectId];
    if (cached && cached.board) {
      var swimlanes = Array.isArray(cached.board) ? cached.board : (cached.board.swimlanes || []);
      if (swimlanes.length && swimlanes[0].columns) {
        var columns = swimlanes[0].columns;
        for (var c = 0; c < columns.length; c++) {
          var tasks = columns[c].tasks || [];
          for (var i = 0; i < tasks.length; i++) {
            if (tasks[i].id == taskId) {
              var keys = Object.keys(changedFields);
              for (var k = 0; k < keys.length; k++) {
                tasks[i][keys[k]] = changedFields[keys[k]];
              }
              break;
            }
          }
        }
      }
    }
    // 2. Update visible card DOM
    if (!appEl) return;
    var card = appEl.querySelector('.task[data-task-id="' + taskId + '"]');
    if (!card) return;
    var link = card.querySelector('.task-card-link');
    if (!link) return;
    var footer = link.querySelector('.task-card-footer');
    // Update or create individual footer elements
    if ('score' in changedFields) {
      var scoreEl = footer && footer.querySelector('.task-card-score');
      if (changedFields.score) {
        if (scoreEl) { scoreEl.textContent = changedFields.score; }
        else { appendFooterSpan(link, 'task-card-score', changedFields.score, 'Сложность'); }
      } else if (scoreEl) { scoreEl.parentNode.removeChild(scoreEl); }
    }
    if ('time_estimated' in changedFields || 'time_spent' in changedFields) {
      var task = currentTaskSidebar.task;
      var te = ('time_estimated' in changedFields) ? changedFields.time_estimated : (task.time_estimated || 0);
      var ts = ('time_spent' in changedFields) ? changedFields.time_spent : (task.time_spent || 0);
      footer = link.querySelector('.task-card-footer');
      var timeEl = footer && footer.querySelector('.task-card-time');
      if (te || ts) {
        var txt = (ts || '0') + '/' + (te || '0') + 'ч';
        if (timeEl) { timeEl.textContent = txt; }
        else { appendFooterSpan(link, 'task-card-time', txt, null); }
      } else if (timeEl) { timeEl.parentNode.removeChild(timeEl); }
    }
    if ('date_due' in changedFields) {
      footer = link.querySelector('.task-card-footer');
      var dueEl = footer && footer.querySelector('.task-card-due');
      var dueVal = changedFields.date_due;
      if (dueVal) {
        var d = new Date(dueVal);
        var dueStr;
        if (!isNaN(d.getTime())) {
          dueStr = d.toISOString().slice(0, 10);
        } else {
          dueStr = String(dueVal).slice(0, 10);
        }
        if (dueEl) { dueEl.textContent = dueStr; }
        else { appendFooterSpan(link, 'task-card-due', dueStr, null); }
      } else if (dueEl) { dueEl.parentNode.removeChild(dueEl); }
    }
    // Remove empty footer
    footer = link.querySelector('.task-card-footer');
    if (footer && !footer.children.length) footer.parentNode.removeChild(footer);
  }

  function appendFooterSpan(link, className, text, title) {
    var footer = link.querySelector('.task-card-footer');
    if (!footer) {
      footer = document.createElement('div');
      footer.className = 'task-card-footer';
      link.appendChild(footer);
    }
    var span = document.createElement('span');
    span.className = className;
    if (title) span.title = title;
    span.textContent = text;
    footer.appendChild(span);
  }

  function bindInfoFieldEdits() {
    if (!taskSidebarEl || !currentTaskSidebar.task) return;
    var task = currentTaskSidebar.task;
    var projectId = currentTaskSidebar.projectId || task.project_id;
    var fields = taskSidebarEl.querySelectorAll('.task-panel-field-input[data-field]');
    fields.forEach(function (input) {
      var field = input.getAttribute('data-field');
      if (input.type === 'number') {
        input.addEventListener('focus', function () {
          if (input.value === '0' || input.value === '') {
            input.select();
          }
        });
        input.addEventListener('keydown', function (e) {
          if ((input.value === '0' || input.value === '') && /^[0-9]$/.test(e.key)) {
            input.value = '';
          }
        });
      }
      input.addEventListener('change', function () {
        var params = { id: task.id };
        var rawValue;
        if (field === 'date_due' || field === 'date_started') {
          var val = input.value;
          if (val) {
            var d = new Date(val);
            if (!isNaN(d.getTime())) {
              var pad = function (n) { return n < 10 ? '0' + n : '' + n; };
              params[field] = pad(d.getMonth() + 1) + '/' + pad(d.getDate()) + '/' + d.getFullYear() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
            } else {
              params[field] = '';
            }
          } else {
            params[field] = '';
          }
          rawValue = params[field];
        } else {
          rawValue = parseFloat(input.value) || 0;
          params[field] = rawValue;
        }
        input.classList.add('task-panel-field-input--saving');
        api.call('updateTask', params)
          .then(function () {
            task[field] = params[field];
            input.classList.remove('task-panel-field-input--saving');
            input.classList.add('task-panel-field-input--saved');
            setTimeout(function () { input.classList.remove('task-panel-field-input--saved'); }, 1500);
            // Sync changed field to board card
            var changed = {};
            changed[field] = rawValue;
            syncBoardCard(task.id, projectId, changed);
          })
          .catch(function (err) {
            input.classList.remove('task-panel-field-input--saving');
            showError(err.message || 'Не удалось сохранить');
          });
      });
    });
  }

  function bindAssigneeEdit() {
    if (!taskSidebarEl || !currentTaskSidebar.task) return;
    var btn = taskSidebarEl.querySelector('[data-assignee-edit]');
    var dropdown = taskSidebarEl.querySelector('[data-assignee-dropdown]');
    var valueEl = taskSidebarEl.querySelector('[data-assignee-value]');
    if (!btn || !dropdown || !valueEl) return;
    var task = currentTaskSidebar.task;
    var projectId = currentTaskSidebar.projectId || task.project_id;

    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      var isOpen = dropdown.style.display === 'block';
      if (isOpen) {
        dropdown.style.display = 'none';
        return;
      }
      dropdown.innerHTML = '<div class="task-panel-assignee-loading">Загрузка…</div>';
      dropdown.style.display = 'block';

      api.call('getAssignableUsers', { project_id: parseInt(projectId, 10), prepend_unassigned: true })
        .then(function (users) {
          if (!users) { dropdown.innerHTML = '<div class="task-panel-assignee-loading">Нет пользователей</div>'; return; }
          var html = '';
          var keys = Object.keys(users);
          for (var i = 0; i < keys.length; i++) {
            var uid = keys[i];
            var name = users[uid] || 'Не назначен';
            var isActive = (String(uid) === String(task.owner_id || 0));
            html += '<button type="button" class="task-panel-assignee-option' + (isActive ? ' is-active' : '') + '" data-user-id="' + escapeHtml(uid) + '">' + escapeHtml(name) + '</button>';
          }
          dropdown.innerHTML = html;
          dropdown.querySelectorAll('.task-panel-assignee-option').forEach(function (opt) {
            opt.addEventListener('click', function () {
              var userId = parseInt(opt.getAttribute('data-user-id'), 10);
              var userName = opt.textContent;
              dropdown.style.display = 'none';
              api.call('updateTask', { id: task.id, owner_id: userId })
                .then(function () {
                  task.owner_id = userId;
                  valueEl.textContent = userId === 0 ? 'Не назначен' : userName;
                  // Update board card assignee name
                  updateBoardCacheTaskAssignee(projectId, task.id, userId === 0 ? '' : userName);
                  updateBoardCardAssignee(task.id, userId === 0 ? '' : userName);
                })
                .catch(function (err) {
                  showError(err.message || 'Не удалось назначить исполнителя');
                });
            });
          });
        })
        .catch(function () {
          dropdown.innerHTML = '<div class="task-panel-assignee-loading">Ошибка загрузки</div>';
        });

      setTimeout(function () {
        document.addEventListener('click', function closeAssignee(ev) {
          if (!dropdown.contains(ev.target) && ev.target !== btn) {
            dropdown.style.display = 'none';
          }
          document.removeEventListener('click', closeAssignee);
        }, { once: true });
      }, 0);
    });
  }

  function updateBoardCacheTaskAssignee(projectId, taskId, assigneeName) {
    var cached = boardCache[projectId];
    if (!cached || !cached.board) return;
    var swimlanes = Array.isArray(cached.board) ? cached.board : (cached.board.swimlanes || []);
    if (!swimlanes.length || !swimlanes[0].columns) return;
    var columns = swimlanes[0].columns;
    for (var c = 0; c < columns.length; c++) {
      var tasks = columns[c].tasks || [];
      for (var i = 0; i < tasks.length; i++) {
        if (tasks[i].id == taskId) {
          tasks[i].assignee_name = assigneeName;
          return;
        }
      }
    }
  }

  function updateBoardCardAssignee(taskId, assigneeName) {
    if (!appEl) return;
    var card = appEl.querySelector('.task[data-task-id="' + taskId + '"]');
    if (!card) return;
    var el = card.querySelector('.task-card-assignee');
    if (assigneeName) {
      if (el) {
        el.textContent = assigneeName;
      } else {
        var header = card.querySelector('.task-card-header');
        if (header) {
          var span = document.createElement('span');
          span.className = 'task-card-assignee';
          span.textContent = assigneeName;
          header.appendChild(span);
        }
      }
    } else {
      if (el) el.parentNode.removeChild(el);
    }
  }

  function renderTaskSidebarTabsContent(activeTab) {
    var container = taskSidebarEl && taskSidebarEl.querySelector('.task-sidebar-content');
    if (!container || !currentTaskSidebar.task) return;
    var task = currentTaskSidebar.task;
    var tid = task.id;
    if (activeTab === 'info') {
      container.innerHTML = '<div class="task-panel-chat-loading">Загрузка…</div>';
      var ownerId = task.owner_id != null && task.owner_id !== '' ? parseInt(task.owner_id, 10) : 0;
      var creatorId = task.creator_id != null && task.creator_id !== '' ? parseInt(task.creator_id, 10) : 0;
      var promises = [];
      if (ownerId > 0) promises.push(api.call('getUser', { user_id: ownerId }).then(function (u) { return { type: 'assignee', name: formatUserName(u) }; }).catch(function () { return { type: 'assignee', name: '' }; }));
      else promises.push(Promise.resolve({ type: 'assignee', name: '' }));
      if (creatorId > 0) promises.push(api.call('getUser', { user_id: creatorId }).then(function (u) { return { type: 'creator', name: formatUserName(u) }; }).catch(function () { return { type: 'creator', name: '' }; }));
      else promises.push(Promise.resolve({ type: 'creator', name: '' }));
      Promise.all(promises).then(function (results) {
        var assigneeName = '';
        var creatorName = '';
        results.forEach(function (r) { if (r.type === 'assignee') assigneeName = r.name; if (r.type === 'creator') creatorName = r.name; });
        var infoHtml = buildTaskInfoHtml(task, assigneeName, creatorName);
        container.innerHTML = '<div class="task-panel-scroll">' + infoHtml + '</div>';
        bindAssigneeEdit();
        bindInfoFieldEdits();
      }).catch(function () {
        var infoHtml = buildTaskInfoHtml(task, '', '');
        container.innerHTML = '<div class="task-panel-scroll">' + infoHtml + '</div>';
        bindAssigneeEdit();
        bindInfoFieldEdits();
      });
    } else if (activeTab === 'description') {
      var descText = task.description != null ? String(task.description) : '';
      var descHtml = descText
        ? '<div class="task-sidebar-description">' + escapeHtml(descText).replace(/\n/g, '<br>') + '</div>'
        : '<p class="task-panel-empty">Нет описания</p>';
      container.innerHTML = '<div class="task-panel-scroll">' +
        '<div class="task-panel-description-view">' +
        '<button type="button" class="task-panel-description-edit-btn" data-description-edit>Редактировать описание</button>' +
        descHtml + '</div></div>';
      bindDescriptionEdit();
    } else if (activeTab === 'chat') {
      container.innerHTML = '<div class="task-panel-chat-loading">Загрузка…</div>';
      api.call('getAllComments', { task_id: tid })
        .then(function (comments) {
          var list = (comments || []).map(function (c) {
            var date = c.date_creation ? new Date(c.date_creation * 1000).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
            var author = (c.name || c.username || '').trim() || 'Пользователь';
            return '<div class="task-panel-comment"><div class="task-panel-comment-text">' + escapeHtml(c.comment || '') + '</div><div class="task-panel-comment-meta">' + escapeHtml(author) + ' · ' + date + '</div></div>';
          }).join('');
          var html = '<div class="task-panel-chat-wrap">' +
            '<div class="task-panel-chat-list">' + (list || '<p class="task-panel-empty">Нет комментариев</p>') + '</div>' +
            '<div class="task-panel-chat-form"><textarea class="task-panel-chat-input" placeholder="Написать сообщение…" rows="2"></textarea><button type="button" class="task-panel-chat-send" data-chat-send aria-label="Отправить" title="Отправить (Enter)"><svg class="task-panel-chat-send-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="20" height="20"><path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z"/></svg></button></div>' +
            '</div>';
          container.innerHTML = html;
          bindTaskSidebarChatSend();
          scrollChatListToBottom();
        })
        .catch(function () {
          container.innerHTML = '<p class="task-panel-empty">Не удалось загрузить комментарии</p>';
        });
    } else if (activeTab === 'subtasks') {
      container.innerHTML = '<div class="task-panel-chat-loading">Загрузка…</div>';
      api.call('getAllSubtasks', { task_id: tid })
        .then(function (subtasks) {
          var addBlock = '<div class="task-panel-subtask-add">' +
            '<button type="button" class="task-panel-subtask-add-btn" data-subtask-add>+ Создать подзадачу</button>' +
            '<div class="task-panel-subtask-add-form" style="display:none">' +
              '<input type="text" class="task-panel-subtask-add-input" placeholder="Название подзадачи" maxlength="255">' +
              '<div class="task-panel-subtask-add-actions">' +
                '<button type="button" class="task-panel-subtask-add-submit">Добавить</button>' +
                '<button type="button" class="task-panel-subtask-add-cancel">Отмена</button>' +
              '</div>' +
            '</div></div>';
          if (!subtasks || !subtasks.length) {
            container.innerHTML = '<div class="task-panel-scroll">' +
              '<p class="task-panel-empty">Нет подзадач</p>' + addBlock + '</div>';
            bindSubtaskAdd();
            return;
          }
          var statusText = { 0: 'К выполнению', 1: 'В работе', 2: 'Выполнена' };
          var list = subtasks.map(function (s) {
            var done = s.status == 2;
            var te = (s.time_estimated != null && s.time_estimated !== '') ? String(s.time_estimated) : '0';
            var ts = (s.time_spent != null && s.time_spent !== '') ? String(s.time_spent) : '0';
            var body = '<div class="task-panel-subtask-body">' +
              '<div class="task-panel-subtask-detail task-panel-subtask-detail--row">' +
                '<span class="task-panel-label">Оценка</span>' +
                '<input type="number" class="task-panel-subtask-input task-panel-subtask-time-est" data-subtask-id="' + s.id + '" value="' + escapeHtml(te) + '" min="0" step="any"> ч' +
              '</div>' +
              '<div class="task-panel-subtask-detail task-panel-subtask-detail--row">' +
                '<span class="task-panel-label">Затрачено</span>' +
                '<input type="number" class="task-panel-subtask-input task-panel-subtask-time-spent" data-subtask-id="' + s.id + '" value="' + escapeHtml(ts) + '" min="0" step="any"> ч' +
              '</div>' +
              '<div class="task-panel-subtask-detail task-panel-subtask-assignee-row" data-subtask-id="' + s.id + '">' +
                '<span class="task-panel-label">Исполнитель</span>' +
                '<span class="task-panel-subtask-assignee-value" data-subtask-assignee-value>' + (s.user_id ? '…' : 'Не назначен') + '</span>' +
                '<button type="button" class="task-panel-subtask-assignee-btn" data-subtask-assignee-edit title="Изменить">&#9998;</button>' +
                '<div class="task-panel-subtask-assignee-dropdown" data-subtask-assignee-dropdown style="display:none"></div>' +
              '</div>' +
              '</div>';
            return '<div class="task-panel-subtask' + (done ? ' is-done' : '') + '" data-subtask-id="' + s.id + '" data-task-id="' + tid + '">' +
              '<div class="task-panel-subtask-head" tabindex="0" role="button">' +
                '<span class="task-panel-subtask-title" data-subtask-title tabindex="-1">' + escapeHtml(s.title) + '</span>' +
                '<select class="task-panel-subtask-status" data-subtask-status aria-label="Статус">' +
                  '<option value="0"' + (s.status == 0 ? ' selected' : '') + '>К выполнению</option>' +
                  '<option value="1"' + (s.status == 1 ? ' selected' : '') + '>В работе</option>' +
                  '<option value="2"' + (s.status == 2 ? ' selected' : '') + '>Выполнена</option>' +
                '</select>' +
                '<button type="button" class="task-panel-subtask-remove" data-subtask-remove title="Удалить подзадачу" aria-label="Удалить">×</button>' +
                '<span class="task-panel-subtask-chevron" aria-hidden="true"></span>' +
              '</div>' + body + '</div>';
          }).join('');
          container.innerHTML = '<div class="task-panel-scroll">' + addBlock + '<div class="task-panel-subtasks">' + list + '</div></div>';
          bindSubtaskAccordion();
          bindSubtaskAdd();
          bindSubtaskEdits(tid);
        })
        .catch(function () {
          container.innerHTML = '<p class="task-panel-empty">Не удалось загрузить подзадачи</p>';
        });
    }
  }

  function scrollChatListToBottom() {
    var listEl = taskSidebarEl && taskSidebarEl.querySelector('.task-panel-chat-list');
    if (listEl) {
      requestAnimationFrame(function () {
        listEl.scrollTop = listEl.scrollHeight;
      });
    }
  }

  function bindDescriptionEdit() {
    if (!taskSidebarEl || !currentTaskSidebar.task) return;
    var btn = taskSidebarEl.querySelector('[data-description-edit]');
    var scrollEl = taskSidebarEl.querySelector('.task-sidebar-content .task-panel-scroll');
    if (!btn || !scrollEl) return;
    var taskId = currentTaskSidebar.task.id;
    btn.addEventListener('click', function () {
      var task = currentTaskSidebar.task;
      var currentDesc = task.description != null ? String(task.description) : '';
      scrollEl.innerHTML =
        '<div class="task-panel-description-edit">' +
          '<textarea class="task-panel-description-textarea" rows="8" placeholder="Описание задачи…"></textarea>' +
          '<div class="task-panel-description-actions">' +
            '<button type="button" class="task-panel-description-save">Сохранить</button>' +
            '<button type="button" class="task-panel-description-cancel">Отмена</button>' +
          '</div></div>';
      var textarea = scrollEl.querySelector('.task-panel-description-textarea');
      textarea.value = currentDesc;
      var saveBtn = scrollEl.querySelector('.task-panel-description-save');
      var cancelBtn = scrollEl.querySelector('.task-panel-description-cancel');
      textarea.focus();
      saveBtn.addEventListener('click', function () {
        var newDesc = (textarea.value || '').trim();
        api.call('updateTask', { id: taskId, description: newDesc })
          .then(function () {
            currentTaskSidebar.task.description = newDesc;
            renderTaskSidebarTabsContent('description');
          })
          .catch(function (err) {
            showError(err.message || 'Не удалось сохранить описание');
          });
      });
      cancelBtn.addEventListener('click', function () {
        renderTaskSidebarTabsContent('description');
      });
    });
  }

  function bindSubtaskAccordion() {
    if (!taskSidebarEl) return;
    var wrapper = taskSidebarEl.querySelector('.task-panel-subtasks');
    if (!wrapper) return;
    wrapper.querySelectorAll('.task-panel-subtask-head').forEach(function (head) {
      function toggle(e) {
        if (e && (e.target.closest('select, [data-subtask-remove], [data-subtask-title]'))) return;
        var item = head.closest('.task-panel-subtask');
        if (!item) return;
        var wasOpen = item.classList.contains('is-open');
        wrapper.querySelectorAll('.task-panel-subtask').forEach(function (el) { el.classList.remove('is-open'); });
        if (!wasOpen) item.classList.add('is-open');
        if (item.classList.contains('is-open')) {
          var assigneeRow = item.querySelector('.task-panel-subtask-assignee-row');
          var nameEl = assigneeRow && assigneeRow.querySelector('.task-panel-subtask-assignee-value');
          if (nameEl && nameEl.textContent === '…') {
            var subId = item.getAttribute('data-subtask-id');
            var taskIdAttr = item.getAttribute('data-task-id');
            api.call('getAllSubtasks', { task_id: parseInt(taskIdAttr, 10) })
              .then(function (list) {
                var sub = list && list.find(function (s) { return s.id == subId; });
                if (sub && sub.user_id && nameEl.textContent === '…') {
                  nameEl.setAttribute('data-current-user-id', sub.user_id);
                  api.call('getUser', { user_id: parseInt(sub.user_id, 10) })
                    .then(function (u) { nameEl.textContent = formatUserName(u) || sub.user_id; })
                    .catch(function () { nameEl.textContent = sub.user_id; });
                }
              });
          }
        }
      }
      head.addEventListener('click', function (e) {
        if (e.target.closest('select') || e.target.closest('[data-subtask-remove]')) return;
        if (e.target.closest('[data-subtask-title]') || e.target.closest('.task-panel-subtask-title-input')) return;
        toggle(e);
      });
      head.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') {
          if (e.target.tagName === 'SELECT' || e.target.getAttribute('data-subtask-remove')) return;
          e.preventDefault();
          toggle(e);
        }
      });
    });
  }

  function bindSubtaskEdits(taskId) {
    if (!taskSidebarEl || !taskId || !currentTaskSidebar.task) return;
    var projectId = currentTaskSidebar.projectId || currentTaskSidebar.task.project_id;
    var wrapper = taskSidebarEl.querySelector('.task-panel-subtasks');
    if (!wrapper) return;

    function saveSubtaskAndRefresh(subtaskId, params) {
      api.call('updateSubtask', { id: subtaskId, task_id: taskId, title: params.title, user_id: params.user_id, time_estimated: params.time_estimated, time_spent: params.time_spent, status: params.status })
        .then(function () {
          renderTaskSidebarTabsContent('subtasks');
          if (projectId) refreshBoardCardSubtasks(projectId, taskId);
        })
        .catch(function (err) {
          showError(err.message || 'Не удалось сохранить');
        });
    }

    function attachTitleEdit(spanEl) {
      var item = spanEl.closest('.task-panel-subtask');
      var subtaskId = item && item.getAttribute('data-subtask-id');
      if (!subtaskId) return;
      spanEl.addEventListener('click', function (e) {
        e.stopPropagation();
        var current = (spanEl.textContent || '').trim();
        var input = document.createElement('input');
        input.type = 'text';
        input.className = 'task-panel-subtask-title-input';
        input.value = current;
        input.setAttribute('data-subtask-id', subtaskId);
        input.maxLength = 255;
        spanEl.parentNode.replaceChild(input, spanEl);
        input.focus();
        input.select();
        function finishEdit(restoreSpan) {
          if (restoreSpan) {
            var span = document.createElement('span');
            span.className = 'task-panel-subtask-title';
            span.setAttribute('data-subtask-title', '');
            span.textContent = (input.value || '').trim() || current;
            input.parentNode.replaceChild(span, input);
            attachTitleEdit(span);
          }
        }
        function done() {
          var newTitle = (input.value || '').trim();
          if (newTitle !== current && newTitle) {
            saveSubtaskAndRefresh(parseInt(subtaskId, 10), { title: newTitle });
          } else {
            finishEdit(true);
          }
        }
        input.addEventListener('blur', function () { done(); });
        input.addEventListener('keydown', function (e) {
          if (e.key === 'Enter') { e.preventDefault(); done(); }
          if (e.key === 'Escape') { finishEdit(true); }
        });
      });
    }
    wrapper.querySelectorAll('[data-subtask-title]').forEach(function (titleEl) {
      if (titleEl.tagName !== 'INPUT') attachTitleEdit(titleEl);
    });

    wrapper.querySelectorAll('.task-panel-subtask-status').forEach(function (sel) {
      var item = sel.closest('.task-panel-subtask');
      var subtaskId = item && item.getAttribute('data-subtask-id');
      if (!subtaskId) return;
      sel.addEventListener('change', function (e) {
        e.stopPropagation();
        var status = parseInt(sel.value, 10);
        saveSubtaskAndRefresh(parseInt(subtaskId, 10), { status: status });
      });
      sel.addEventListener('click', function (e) { e.stopPropagation(); });
    });

    wrapper.querySelectorAll('[data-subtask-remove]').forEach(function (btn) {
      var item = btn.closest('.task-panel-subtask');
      var subtaskId = item && item.getAttribute('data-subtask-id');
      if (!subtaskId) return;
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        if (!window.confirm('Удалить подзадачу?')) return;
        api.call('removeSubtask', { subtask_id: parseInt(subtaskId, 10) })
          .then(function () {
            renderTaskSidebarTabsContent('subtasks');
            if (projectId) refreshBoardCardSubtasks(projectId, taskId);
          })
          .catch(function (err) {
            showError(err.message || 'Не удалось удалить');
          });
      });
    });

    wrapper.querySelectorAll('.task-panel-subtask-time-est').forEach(function (input) {
      var subtaskId = input.getAttribute('data-subtask-id');
      if (!subtaskId) return;
      input.addEventListener('change', function (e) {
        var val = parseFloat(input.value) || 0;
        saveSubtaskAndRefresh(parseInt(subtaskId, 10), { time_estimated: val });
      });
    });

    wrapper.querySelectorAll('.task-panel-subtask-time-spent').forEach(function (input) {
      var subtaskId = input.getAttribute('data-subtask-id');
      if (!subtaskId) return;
      input.addEventListener('change', function (e) {
        var val = parseFloat(input.value) || 0;
        saveSubtaskAndRefresh(parseInt(subtaskId, 10), { time_spent: val });
      });
    });

    function positionSubtaskAssigneeDropdown(btn, dropdown) {
      var rect = btn.getBoundingClientRect();
      dropdown.style.position = 'fixed';
      dropdown.style.left = rect.left + 'px';
      dropdown.style.top = (rect.bottom + 4) + 'px';
      dropdown.style.right = 'auto';
      requestAnimationFrame(function () {
        var dr = dropdown.getBoundingClientRect();
        var vw = window.innerWidth;
        var vh = window.innerHeight;
        if (dr.right > vw) dropdown.style.left = (vw - dr.width - 8) + 'px';
        if (dr.bottom > vh) dropdown.style.top = (rect.top - dr.height - 4) + 'px';
      });
    }
    function hideSubtaskAssigneeDropdown(dropdown) {
      dropdown.style.display = 'none';
      dropdown.style.position = '';
      dropdown.style.left = '';
      dropdown.style.top = '';
      dropdown.style.right = '';
    }

    wrapper.querySelectorAll('[data-subtask-assignee-edit]').forEach(function (btn) {
      var row = btn.closest('.task-panel-subtask-assignee-row');
      var dropdown = row && row.querySelector('[data-subtask-assignee-dropdown]');
      var valueEl = row && row.querySelector('[data-subtask-assignee-value]');
      var subtaskId = row && row.getAttribute('data-subtask-id');
      if (!row || !dropdown || !valueEl || !subtaskId) return;
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        var isOpen = dropdown.style.display === 'block';
        if (isOpen) { hideSubtaskAssigneeDropdown(dropdown); return; }
        dropdown.innerHTML = '<div class="task-panel-assignee-loading">Загрузка…</div>';
        dropdown.style.display = 'block';
        positionSubtaskAssigneeDropdown(btn, dropdown);
        api.call('getAssignableUsers', { project_id: parseInt(projectId, 10), prepend_unassigned: true })
          .then(function (users) {
            if (!users) { dropdown.innerHTML = '<div class="task-panel-assignee-loading">Нет пользователей</div>'; return; }
            var html = '';
            var keys = Object.keys(users);
            for (var i = 0; i < keys.length; i++) {
              var uid = keys[i];
              var name = users[uid] || 'Не назначен';
              var currentUserId = valueEl.getAttribute('data-current-user-id');
              var isActive = (String(uid) === String(currentUserId || '0'));
              html += '<button type="button" class="task-panel-assignee-option' + (isActive ? ' is-active' : '') + '" data-user-id="' + escapeHtml(uid) + '">' + escapeHtml(name) + '</button>';
            }
            dropdown.innerHTML = html;
            requestAnimationFrame(function () { positionSubtaskAssigneeDropdown(btn, dropdown); });
            dropdown.querySelectorAll('.task-panel-assignee-option').forEach(function (opt) {
              opt.addEventListener('click', function (e) {
                e.stopPropagation();
                var userId = parseInt(opt.getAttribute('data-user-id'), 10);
                var userName = opt.textContent;
                hideSubtaskAssigneeDropdown(dropdown);
                saveSubtaskAndRefresh(parseInt(subtaskId, 10), { user_id: userId });
                valueEl.textContent = userId === 0 ? 'Не назначен' : userName;
                valueEl.setAttribute('data-current-user-id', userId);
              });
            });
          })
          .catch(function () {
            dropdown.innerHTML = '<div class="task-panel-assignee-loading">Ошибка загрузки</div>';
          });
        setTimeout(function () {
          document.addEventListener('click', function closeDropdown(ev) {
            if (!dropdown.contains(ev.target) && ev.target !== btn) hideSubtaskAssigneeDropdown(dropdown);
            document.removeEventListener('click', closeDropdown);
          }, { once: true });
        }, 0);
      });
    });

    api.call('getAllSubtasks', { task_id: parseInt(taskId, 10) })
      .then(function (list) {
        if (!list) return;
        wrapper.querySelectorAll('.task-panel-subtask-assignee-row').forEach(function (row) {
          var subtaskId = row.getAttribute('data-subtask-id');
          var sub = list.find(function (s) { return s.id == subtaskId; });
          if (!sub || !sub.user_id) return;
          var valueEl = row.querySelector('[data-subtask-assignee-value]');
          if (!valueEl || valueEl.textContent !== '…') return;
          valueEl.setAttribute('data-current-user-id', sub.user_id);
          api.call('getUser', { user_id: parseInt(sub.user_id, 10) })
            .then(function (u) { valueEl.textContent = formatUserName(u) || sub.user_id; })
            .catch(function () { valueEl.textContent = sub.user_id; });
        });
      });
  }

  function bindSubtaskAdd() {
    if (!taskSidebarEl) return;
    var btn = taskSidebarEl.querySelector('[data-subtask-add]');
    var form = taskSidebarEl.querySelector('.task-panel-subtask-add-form');
    var input = taskSidebarEl.querySelector('.task-panel-subtask-add-input');
    if (!btn || !form || !input || !currentTaskSidebar.task) return;
    var taskId = currentTaskSidebar.task.id;
    btn.addEventListener('click', function () {
      form.style.display = '';
      input.value = '';
      input.focus();
    });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        form.style.display = 'none';
        input.value = '';
      } else if (e.key === 'Enter') {
        e.preventDefault();
        submitSubtask();
      }
    });
    taskSidebarEl.querySelector('.task-panel-subtask-add-submit') && taskSidebarEl.querySelector('.task-panel-subtask-add-submit').addEventListener('click', submitSubtask);
    taskSidebarEl.querySelector('.task-panel-subtask-add-cancel') && taskSidebarEl.querySelector('.task-panel-subtask-add-cancel').addEventListener('click', function () {
      form.style.display = 'none';
      input.value = '';
    });
    function submitSubtask() {
      var title = (input.value || '').trim();
      if (!title) return;
      api.call('createSubtask', {
        task_id: taskId,
        title: title,
        user_id: 0,
        time_estimated: 0,
        time_spent: 0,
        status: 0
      }).then(function () {
        form.style.display = 'none';
        input.value = '';
        renderTaskSidebarTabsContent('subtasks');
        var projectId = currentTaskSidebar.projectId || (currentTaskSidebar.task && currentTaskSidebar.task.project_id);
        if (projectId) {
          refreshBoardCardSubtasks(projectId, taskId);
        }
      }).catch(function (err) {
        showError(err.message || 'Не удалось создать подзадачу');
      });
    }
  }

  function bindTaskSidebarChatSend() {
    var btn = taskSidebarEl && taskSidebarEl.querySelector('[data-chat-send]');
    var textarea = taskSidebarEl && taskSidebarEl.querySelector('.task-panel-chat-input');
    if (!btn || !textarea || !currentTaskSidebar.task) return;

    function sendMessage() {
      var text = (textarea.value || '').trim();
      if (!text) return;
      api.call('getMe').then(function (me) {
        var userId = me && me.id ? me.id : 0;
        return api.call('createComment', { task_id: currentTaskSidebar.task.id, user_id: userId, content: text, reference: '', visibility: 'app-user' });
      }).then(function () {
        textarea.value = '';
        renderTaskSidebarTabsContent('chat');
      }).catch(function (err) {
        showError(err.message || 'Ошибка отправки');
      });
    }

    textarea.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
      }
    });

    btn.addEventListener('click', sendMessage);
  }

  function bindTaskSidebarTabs() {
    if (!taskSidebarEl) return;
    var tabs = taskSidebarEl.querySelectorAll('.task-panel-tab');
    tabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        var name = tab.getAttribute('data-tab');
        if (!name) return;
        taskSidebarEl.querySelectorAll('.task-panel-tab').forEach(function (t) { t.classList.remove('is-active'); });
        tab.classList.add('is-active');
        renderTaskSidebarTabsContent(name);
      });
    });
  }

  /** Показать задачу в правом сайдбаре (вкладки Chat, Info, Description, Subtasks). */
  function renderTaskSidebar(taskId, projectId) {
    if (!taskSidebarEl) return;
    taskSidebarEl.classList.add('is-open');
    taskSidebarEl.innerHTML = '<div class="task-sidebar-loading">Загрузка…</div>';
    api.call('getTask', { task_id: parseInt(taskId, 10) })
      .then(function (task) {
        if (!task) {
          taskSidebarEl.innerHTML = '<div class="task-sidebar-header"><button class="task-sidebar-close" data-task-close data-board-id="' + (projectId || '') + '" aria-label="Закрыть">×</button></div><div class="task-sidebar-body task-sidebar-error">Задача не найдена</div>';
          bindTaskSidebarClose();
          return;
        }
        currentTaskSidebar.task = task;
        currentTaskSidebar.projectId = projectId || task.project_id;
        var backProjectId = currentTaskSidebar.projectId;
        taskSidebarEl.innerHTML =
          '<div class="task-sidebar-header">' +
            '<a href="#/board/' + backProjectId + '" class="task-sidebar-back" data-task-close data-board-id="' + backProjectId + '">← К доске</a>' +
            '<button class="task-sidebar-close" data-task-close data-board-id="' + backProjectId + '" aria-label="Закрыть">×</button>' +
          '</div>' +
          '<div class="task-panel-title-row">' +
            '<div class="task-panel-title-wrap">' +
              '<h2 class="task-panel-title" data-task-title>' + escapeHtml(task.title) + '</h2>' +
              '<button type="button" class="task-sidebar-menu-btn" data-task-menu aria-label="Меню">⋮</button>' +
              '<div class="task-sidebar-dropdown" data-task-dropdown style="display:none">' +
                '<button type="button" class="task-sidebar-dropdown-item" data-task-rename>Переименовать</button>' +
                '<button type="button" class="task-sidebar-dropdown-item" data-task-close-task>Закрыть задачу</button>' +
                '<div class="task-sidebar-dropdown-section">' +
                  '<span class="task-sidebar-dropdown-label">Цвет</span>' +
                  '<div class="task-sidebar-dropdown-colors" data-task-colors></div>' +
                '</div></div></div></div>' +
          (task.reference ? '<div class="task-panel-ref">' + escapeHtml(task.reference) + '</div>' : '') +
          '<nav class="task-panel-tabs">' +
            '<button type="button" class="task-panel-tab is-active" data-tab="chat">Чат</button>' +
            '<button type="button" class="task-panel-tab" data-tab="info">Info</button>' +
            '<button type="button" class="task-panel-tab" data-tab="description">Описание</button>' +
            '<button type="button" class="task-panel-tab" data-tab="subtasks">Подзадачи</button>' +
          '</nav>' +
          '<div class="task-sidebar-content"></div>';
        bindTaskSidebarClose();
        bindTaskSidebarMenu();
        bindTaskSidebarTabs();
        renderTaskSidebarTabsContent('chat');
        setActiveBoardTask(String(task.id));
      })
      .catch(function (err) {
        taskSidebarEl.innerHTML = '<div class="task-sidebar-header"><button class="task-sidebar-close" data-task-close data-board-id="' + (projectId || '') + '" aria-label="Закрыть">×</button></div><div class="task-sidebar-body task-sidebar-error">' + escapeHtml(err.message) + '</div>';
        bindTaskSidebarClose();
      });
  }

  function bindTaskSidebarClose() {
    if (!taskSidebarEl) return;
    taskSidebarEl.querySelectorAll('[data-task-close]').forEach(function (el) {
      el.addEventListener('click', function (e) {
        e.preventDefault();
        var boardId = el.getAttribute('data-board-id');
        if (boardId) router.go('board', boardId);
        else router.go('');
      });
    });
  }

  function bindTaskSidebarMenu() {
    if (!taskSidebarEl || !currentTaskSidebar.task) return;
    var menuBtn = taskSidebarEl.querySelector('[data-task-menu]');
    var dropdown = taskSidebarEl.querySelector('[data-task-dropdown]');
    if (!menuBtn || !dropdown) return;
    var taskId = currentTaskSidebar.task.id;

    menuBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      var isOpen = dropdown.style.display === 'block';
      dropdown.style.display = isOpen ? 'none' : 'block';
      if (!isOpen) {
        fillTaskColorSwatches();
        setTimeout(function () {
          document.addEventListener('click', function closeDropdown() {
            dropdown.style.display = 'none';
            document.removeEventListener('click', closeDropdown);
          }, { once: true });
        }, 0);
      }
    });

    taskSidebarEl.querySelector('[data-task-rename]').addEventListener('click', function () {
      dropdown.style.display = 'none';
      var task = currentTaskSidebar.task;
      var currentTitle = task.title != null ? String(task.title) : '';
      var currentTitleEl = taskSidebarEl.querySelector('[data-task-title]');
      if (!currentTitleEl) return;
      var wrap = currentTitleEl.closest('.task-panel-title-wrap');
      if (!wrap || !wrap.contains(currentTitleEl)) return;
      var input = document.createElement('input');
      input.type = 'text';
      input.className = 'task-panel-title-input';
      input.value = currentTitle;
      input.setAttribute('data-task-title-input', '1');
      wrap.insertBefore(input, currentTitleEl);
      wrap.removeChild(currentTitleEl);
      input.focus();
      input.select();
      function applyTitleDisplay(titleText) {
        if (currentTaskSidebar.task && currentTaskSidebar.task.id != taskId) return;
        var titleWrap = taskSidebarEl && taskSidebarEl.querySelector('.task-panel-title-wrap');
        if (!titleWrap) return;
        var current = titleWrap.querySelector('[data-task-title], [data-task-title-input]');
        if (!current || !current.parentNode) return;
        var parent = current.parentNode;
        if (!parent) return;
        var h2 = document.createElement('h2');
        h2.className = 'task-panel-title';
        h2.setAttribute('data-task-title', '');
        h2.textContent = titleText;
        if (current.nextSibling) {
          parent.insertBefore(h2, current.nextSibling);
        } else {
          parent.appendChild(h2);
        }
        parent.removeChild(current);
      }
      function done() {
        var newTitle = (input.value || '').trim();
        if (newTitle && newTitle !== currentTitle) {
          api.call('updateTask', { id: taskId, title: newTitle })
            .then(function () {
              task.title = newTitle;
              updateBoardCacheTaskTitle(currentTaskSidebar.projectId, taskId, newTitle);
              updateBoardCardTitle(taskId, newTitle);
              applyTitleDisplay(newTitle);
            })
            .catch(function (err) {
              showError(err.message || 'Не удалось переименовать');
              applyTitleDisplay(currentTitle);
            });
        } else {
          applyTitleDisplay(currentTitle);
        }
      }
      input.addEventListener('blur', done);
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); done(); }
        if (e.key === 'Escape') { input.value = currentTitle; input.blur(); }
      });
    });

    taskSidebarEl.querySelector('[data-task-close-task]').addEventListener('click', function () {
      dropdown.style.display = 'none';
      api.call('closeTask', { task_id: taskId })
        .then(function () {
          currentTaskSidebar.task.is_active = 0;
          api.call('getTask', { task_id: taskId }).then(function (t) {
            if (t) currentTaskSidebar.task = t;
          });
        })
        .catch(function (err) {
          showError(err.message || 'Не удалось закрыть задачу');
        });
    });

    function fillTaskColorSwatches() {
      var container = taskSidebarEl.querySelector('[data-task-colors]');
      if (!container || container.children.length > 0) return;
      api.call('getDefaultTaskColors', {}).then(function (colors) {
        if (!colors || !container) return;
        var currentId = (currentTaskSidebar.task && currentTaskSidebar.task.color_id) || '';
        Object.keys(colors).forEach(function (id) {
          var c = colors[id];
          var bg = (c && c.background) || '#eee';
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'task-sidebar-color-swatch' + (id === currentId ? ' is-active' : '');
          btn.style.background = bg;
          btn.setAttribute('data-color-id', id);
          btn.setAttribute('aria-label', (c && c.name) || id);
          container.appendChild(btn);
          btn.addEventListener('click', function () {
            api.call('updateTask', { id: taskId, color_id: id }).then(function () {
              currentTaskSidebar.task.color_id = id;
              if (currentTaskSidebar.task.color) currentTaskSidebar.task.color = c;
              container.querySelectorAll('.task-sidebar-color-swatch').forEach(function (s) { s.classList.remove('is-active'); });
              btn.classList.add('is-active');
              dropdown.style.display = 'none';
              updateBoardCacheTaskColor(currentTaskSidebar.projectId, taskId, id);
              updateBoardCardColor(taskId, id);
            }).catch(function (err) {
              showError(err.message || 'Не удалось изменить цвет');
            });
          });
        });
      }).catch(function () {});
    }
  }

  function escapeHtml(s) {
    if (s == null) return '';
    var div = document.createElement('div');
    div.textContent = s;
    return div.innerHTML;
  }

  function showError(msg) {
    var el = document.getElementById('global-error');
    if (el) {
      el.textContent = msg;
      el.style.display = 'block';
      setTimeout(function () { el.style.display = 'none'; }, 5000);
    }
  }

  // --- Login ---
  function renderLogin() {
    render(
      '<div class="view view-login">' +
        '<h1>Kanboard SPA</h1>' +
        '<form id="login-form" class="card">' +
          '<label>Логин <input type="text" name="user" required autocomplete="username"></label>' +
          '<label>Пароль <input type="password" name="pass" required autocomplete="current-password"></label>' +
          '<button type="submit">Войти</button>' +
        '</form>' +
        '<p class="hint">Или используйте API-ключ: логин <code>jsonrpc</code>, пароль — ваш API-ключ.</p>' +
      '</div>'
    );
    var form = document.getElementById('login-form');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var user = form.user.value.trim();
        var pass = form.pass.value;
        api.setCredentials(user, pass);
        api.call('getMe')
          .then(function () {
            router.go('');
          })
          .catch(function (err) {
            api.clearCredentials();
            showError(err.message || 'Ошибка входа');
          });
      });
    }
  }

  // --- Dashboard (мои проекты) ---
  function renderDashboard() {
    render('<div class="view view-dashboard"><p class="loading">Загрузка…</p></div>');
    api.call('getMyProjects')
      .then(function (projects) {
        if (!projects || !projects.length) {
          render(
            '<div class="view view-dashboard">' +
              '<header class="bar"><span>Мои проекты</span> <a href="#/login" data-logout>Выйти</a></header>' +
              '<p class="empty">Нет проектов. Создайте проект в веб-интерфейсе Kanboard.</p>' +
            '</div>'
          );
        } else {
          var list = projects.map(function (p) {
            var url = (p.url && p.url.board) ? p.url.board : '#/board/' + p.id;
            return '<a class="project-card" href="#/board/' + p.id + '">' +
              '<span class="name">' + escapeHtml(p.name) + '</span>' +
              (p.description ? '<span class="desc">' + escapeHtml(p.description) + '</span>' : '') +
              '</a>';
          }).join('');
          render(
            '<div class="view view-dashboard">' +
              '<header class="bar"><span>Мои проекты</span> <a href="#/login" data-logout>Выйти</a></header>' +
              '<div class="project-list">' + list + '</div>' +
            '</div>'
          );
        }
        bindLogout();
      })
      .catch(function (err) {
        showError(err.message || 'Ошибка загрузки');
        render(
          '<div class="view view-dashboard">' +
            '<p class="error">' + escapeHtml(err.message) + '</p>' +
            '<a href="#/login">Войти снова</a>' +
          '</div>'
        );
      });
  }

  function bindLogout() {
    var a = document.querySelector('[data-logout]');
    if (a) {
      a.addEventListener('click', function (e) {
        e.preventDefault();
        api.clearCredentials();
        router.go('login');
      });
    }
  }

  function formatTaskCard(t, projectId) {
    var color = t.color_id ? ' task--' + t.color_id : '';
    var link = '#/board/' + projectId + '/task/' + t.id;
    var header = '<div class="task-card-header">' +
      '<span class="task-card-id">#' + t.id + '</span>' +
      (t.assignee_name ? '<span class="task-card-assignee">' + escapeHtml(t.assignee_name) + '</span>' : '') +
      '</div>';
    var title = '<div class="task-card-title" data-task-card-title>' + escapeHtml(t.title) + '</div>';
    var parts = [];
    if (t.reference) parts.push('<span class="task-card-ref">' + escapeHtml(t.reference) + '</span>');
    if (t.category_name) parts.push('<span class="task-card-category">' + escapeHtml(t.category_name) + '</span>');
    if (t.tags && t.tags.length) {
      parts.push('<span class="task-card-tags">' + t.tags.map(function (tag) {
        return '<span class="task-tag">' + escapeHtml(tag.name || tag) + '</span>';
      }).join(' ') + '</span>');
    }
    if (t.score) parts.push('<span class="task-card-score" title="Сложность">' + t.score + '</span>');
    if (t.time_estimated || t.time_spent) {
      parts.push('<span class="task-card-time">' + (t.time_spent || '0') + '/' + (t.time_estimated || '0') + 'ч</span>');
    }
    if (t.date_due) {
      var dueStr = typeof t.date_due === 'number' ? new Date(t.date_due * 1000).toISOString().slice(0, 10) : String(t.date_due).slice(0, 10);
      parts.push('<span class="task-card-due">' + escapeHtml(dueStr) + '</span>');
    }
    var nbSub = t.nb_subtasks != null ? t.nb_subtasks : 0;
    var doneSub = t.nb_completed_subtasks || 0;
    parts.push('<span class="task-card-subtasks' + (nbSub === 0 ? ' task-card-subtasks-empty' : '') + '">' + doneSub + '/' + nbSub + '</span>');
    if (t.nb_comments > 0) parts.push('<span class="task-card-comments">' + t.nb_comments + '</span>');
    if (t.nb_files > 0) parts.push('<span class="task-card-files">' + t.nb_files + '</span>');
    if (t.priority) parts.push('<span class="task-card-priority">P' + t.priority + '</span>');
    var footer = parts.length ? '<div class="task-card-footer">' + parts.join(' ') + '</div>' : '';
    var subtasksBlock = '<div class="task-card-subtasks-block" data-task-id="' + t.id + '">' +
        '<div class="task-card-subtasks-header">' +
          '<button type="button" class="task-card-subtasks-toggle" data-task-id="' + t.id + '" data-done="' + doneSub + '" data-total="' + nbSub + '">' +
            '<span class="task-card-subtasks-label">Подзадачи ' + doneSub + '/' + nbSub + '</span>' +
            '<span class="task-card-subtasks-chevron" aria-hidden="true">▾</span>' +
          '</button>' +
          '<button type="button" class="task-card-subtasks-add-btn" data-subtask-add title="Добавить подзадачу" aria-label="Добавить подзадачу">+</button>' +
        '</div>' +
        '<div class="task-card-subtasks-add-form" style="display:none">' +
          '<input type="text" class="task-card-subtasks-add-input" placeholder="Название подзадачи" maxlength="255">' +
        '</div>' +
        '<div class="task-card-subtasks-list" style="display:none"></div>' +
        '</div>';
    var dropdownHtml = '<div class="task-card-dropdown" data-task-card-dropdown style="display:none">' +
      '<button type="button" class="task-card-dropdown-item" data-task-card-rename>Переименовать</button>' +
      '<button type="button" class="task-card-dropdown-item" data-task-card-close-task>Закрыть задачу</button>' +
      '<div class="task-card-dropdown-section">' +
        '<span class="task-card-dropdown-label">Цвет</span>' +
        '<div class="task-card-dropdown-colors" data-task-card-colors></div>' +
      '</div></div>';
    return '<div class="task' + color + '" draggable="true" data-task-id="' + t.id + '" data-project-id="' + projectId + '">' +
      '<a href="' + link + '" class="task-card-link" draggable="false">' + header + title + footer + '</a>' +
      subtasksBlock +
      '<button type="button" class="task-card-menu-btn" data-task-card-menu aria-label="Меню">⋮</button>' +
      dropdownHtml +
      '</div>';
  }

  function getCurrentTaskIdFromHash() {
    var hash = (global.location.hash || '').slice(1);
    var parts = hash.split('/');
    if (parts[0] === 'board' && parts[2] === 'task' && parts[3]) return parts[3];
    return null;
  }

  function setActiveBoardTask(taskId) {
    if (!appEl) return;
    var cards = appEl.querySelectorAll('.task');
    cards.forEach(function (card) {
      card.classList.remove('task--active');
    });
    if (!taskId) return;
    var active = appEl.querySelector('.task[data-task-id="' + taskId + '"]');
    if (active) active.classList.add('task--active');
  }

  function isTaskClosed(t) {
    return t.is_active === 0 || t.is_active === '0' || t.is_active === false;
  }

  function filterTasksByStatus(tasks, statusFilter) {
    if (!tasks || !tasks.length) return tasks;
    if (statusFilter === 'all') return tasks;
    if (statusFilter === 'closed') return tasks.filter(isTaskClosed);
    if (statusFilter === 'open') return tasks.filter(function (t) { return !isTaskClosed(t); });
    return tasks;
  }

  function drawBoardFromData(board, project, filterOpt) {
    var filter = filterOpt != null ? filterOpt : boardStatusFilter;
    var swimlanes = Array.isArray(board) ? board : (board && board.swimlanes) || [];
    var columns = swimlanes.length && swimlanes[0].columns ? swimlanes[0].columns : (board && board.columns) || [];
    if (!columns.length) {
      render('<div class="view view-board"><p class="empty">Нет колонок или доска пуста.</p><a href="#/">← Проекты</a></div>');
      return;
    }
    var projectId = project && project.id ? project.id : '';
    var swimlaneId = (swimlanes[0] && swimlanes[0].id != null) ? swimlanes[0].id : 0;
    var title = project && project.name ? escapeHtml(project.name) : 'Доска';
    var filterSelect = '<select class="board-filter" title="Фильтр по статусу" aria-label="Фильтр по статусу">' +
      '<option value="open"' + (filter === 'open' ? ' selected' : '') + '>Открытые</option>' +
      '<option value="closed"' + (filter === 'closed' ? ' selected' : '') + '>Закрытые</option>' +
      '<option value="all"' + (filter === 'all' ? ' selected' : '') + '>Все</option>' +
      '</select>';
    var columnsHtml = columns.map(function (col) {
      var tasks = filterTasksByStatus(col.tasks || [], filter).map(function (t) {
        return formatTaskCard(t, projectId);
      }).join('');
      return '<div class="column" data-column-id="' + col.id + '" data-project-id="' + projectId + '" data-swimlane-id="' + swimlaneId + '">' +
        '<div class="column-header">' +
          '<button type="button" class="column-add-btn" title="Добавить задачу" aria-label="Добавить задачу">+</button>' +
          '<h3 class="column-title">' + escapeHtml(col.title) + '</h3>' +
        '</div>' +
        '<div class="column-add-form" style="display:none">' +
          '<input type="text" class="column-add-input" placeholder="Название задачи" maxlength="255">' +
        '</div>' +
        '<div class="column-tasks">' + tasks + '</div>' +
        '</div>';
    }).join('');
    render(
      '<div class="view view-board" data-project-id="' + projectId + '">' +
        '<header class="bar">' +
          '<a href="#/">← Проекты</a>' +
          '<span>' + title + '</span>' +
          filterSelect +
        '</header>' +
        '<div class="board-columns">' + columnsHtml + '</div>' +
      '</div>'
    );
    bindBoardFilter();
    bindColumnAddTask();
    bindBoardDragDrop();
    bindTaskCardMenus();
    bindBoardSubtaskToggles();
    var activeTaskId = getCurrentTaskIdFromHash();
    if (activeTaskId) setActiveBoardTask(activeTaskId);
  }

  function bindBoardSubtaskToggles() {
    if (!appEl) return;
    appEl.querySelectorAll('.task-card-subtasks-block').forEach(function (block) {
      var taskId = block.getAttribute('data-task-id');
      var card = block.closest('.task');
      var projectId = card && card.getAttribute('data-project-id');
      var toggle = block.querySelector('.task-card-subtasks-toggle');
      var addBtn = block.querySelector('[data-subtask-add]');
      var addForm = block.querySelector('.task-card-subtasks-add-form');
      var addInput = block.querySelector('.task-card-subtasks-add-input');
      var listEl = block.querySelector('.task-card-subtasks-list');
      var labelEl = block.querySelector('.task-card-subtasks-label');
      if (!taskId || !toggle || !listEl) return;

      function updateSubtaskCount(done, total) {
        if (labelEl) labelEl.textContent = 'Подзадачи ' + done + '/' + total;
        toggle.setAttribute('data-done', done);
        toggle.setAttribute('data-total', total);
        var footerSub = card && card.querySelector('.task-card-footer .task-card-subtasks');
        if (footerSub) {
          footerSub.textContent = done + '/' + total;
          if (total > 0) footerSub.classList.remove('task-card-subtasks-empty');
        }
      }

      function renderSubtaskList(subtasks) {
        var html = !subtasks || !subtasks.length
          ? '<p class="task-card-subtasks-empty">Нет подзадач</p>'
          : subtasks.map(function (s) {
              var done = s.status == 2;
              return '<div class="task-card-subtask-item' + (done ? ' is-done' : '') + '" data-subtask-id="' + s.id + '">' +
                '<span class="task-card-subtask-icon" role="button" tabindex="0" title="Отметить выполненным / не выполненным">' + (done ? '☑' : '☐') + '</span>' +
                '<span class="task-card-subtask-title">' + escapeHtml(s.title) + '</span>' +
                '</div>';
            }).join('');
        listEl.innerHTML = html;
        listEl.setAttribute('data-loaded', '1');
        var doneCount = subtasks ? subtasks.filter(function (s) { return s.status == 2; }).length : 0;
        var total = subtasks ? subtasks.length : 0;
        updateSubtaskCount(doneCount, total);
        updateBoardCacheTaskSubtaskCount(projectId, parseInt(taskId, 10), doneCount, total);
        listEl.querySelectorAll('.task-card-subtask-icon').forEach(function (icon) {
          var item = icon.closest('.task-card-subtask-item');
          var subtaskId = item && item.getAttribute('data-subtask-id');
          if (!subtaskId) return;
          icon.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopPropagation();
            var done = item.classList.contains('is-done');
            var newStatus = done ? 0 : 2;
            api.call('updateSubtask', { id: parseInt(subtaskId, 10), task_id: parseInt(taskId, 10), status: newStatus })
              .then(function () {
                api.call('getAllSubtasks', { task_id: parseInt(taskId, 10) }).then(renderSubtaskList);
                if (currentTaskSidebar.task && currentTaskSidebar.task.id == taskId) {
                  renderTaskSidebarTabsContent('subtasks');
                }
              })
              .catch(function (err) { showError(err.message || 'Не удалось обновить'); });
          });
        });
      }

      toggle.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        var isOpen = listEl.style.display === 'block';
        if (isOpen) {
          listEl.style.display = 'none';
          block.classList.remove('is-open');
          if (addForm) addForm.style.display = 'none';
          return;
        }
        if (listEl.getAttribute('data-loaded') === '1') {
          listEl.style.display = 'block';
          block.classList.add('is-open');
          return;
        }
        listEl.innerHTML = '<span class="task-card-subtasks-loading">…</span>';
        listEl.style.display = 'block';
        block.classList.add('is-open');
        api.call('getAllSubtasks', { task_id: parseInt(taskId, 10) })
          .then(renderSubtaskList)
          .catch(function () {
            listEl.innerHTML = '<p class="task-card-subtasks-error">Ошибка загрузки</p>';
          });
      });

      if (addBtn && addForm && addInput) {
        addBtn.addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();
          addForm.style.display = '';
          addInput.value = '';
          addInput.focus();
          listEl.style.display = 'block';
          block.classList.add('is-open');
          if (listEl.getAttribute('data-loaded') !== '1') {
            listEl.innerHTML = '<span class="task-card-subtasks-loading">…</span>';
            api.call('getAllSubtasks', { task_id: parseInt(taskId, 10) })
              .then(renderSubtaskList)
              .catch(function () {
                listEl.innerHTML = '<p class="task-card-subtasks-error">Ошибка загрузки</p>';
              });
          }
        });
        addInput.addEventListener('keydown', function (e) {
          if (e.key === 'Escape') {
            addForm.style.display = 'none';
            addInput.value = '';
          } else if (e.key === 'Enter') {
            e.preventDefault();
            submitSubtask();
          }
        });
        addInput.addEventListener('blur', function () {
          if (!addInput.value.trim()) {
            setTimeout(function () { addForm.style.display = 'none'; }, 150);
          }
        });
        function submitSubtask() {
          var title = (addInput.value || '').trim();
          if (!title) return;
          api.call('createSubtask', {
            task_id: parseInt(taskId, 10),
            title: title,
            user_id: 0,
            time_estimated: 0,
            time_spent: 0,
            status: 0
          }).then(function () {
            addForm.style.display = 'none';
            addInput.value = '';
            api.call('getAllSubtasks', { task_id: parseInt(taskId, 10) })
              .then(renderSubtaskList);
            if (currentTaskSidebar.task && currentTaskSidebar.task.id == taskId) {
              renderTaskSidebarTabsContent('subtasks');
            }
          }).catch(function (err) {
            showError(err.message || 'Не удалось создать подзадачу');
          });
        }
      }
    });
  }

  function bindBoardFilter() {
    if (!appEl) return;
    var sel = appEl.querySelector('.board-filter');
    if (!sel) return;
    sel.addEventListener('change', function () {
      boardStatusFilter = sel.value;
      var projectId = appEl.querySelector('.view-board') && appEl.querySelector('.view-board').getAttribute('data-project-id');
      if (projectId && boardCache[projectId]) {
        drawBoardFromData(boardCache[projectId].board, boardCache[projectId].project, boardStatusFilter);
      }
    });
  }

  function bindTaskCardMenus() {
    if (!appEl) return;
    appEl.querySelectorAll('.task').forEach(function (card) {
      var menuBtn = card.querySelector('[data-task-card-menu]');
      var dropdown = card.querySelector('[data-task-card-dropdown]');
      if (!menuBtn || !dropdown) return;
      var taskId = card.getAttribute('data-task-id');
      var projectId = card.getAttribute('data-project-id');
      if (!taskId || !projectId) return;

      menuBtn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        var isOpen = dropdown.style.display === 'block';
        if (!isOpen) {
          appEl.querySelectorAll('[data-task-card-dropdown]').forEach(function (d) {
            if (d !== dropdown) {
              d.style.display = 'none';
              d.style.position = '';
              d.style.left = '';
              d.style.top = '';
              d.style.right = '';
              d.style.marginTop = '';
            }
          });
        }
        dropdown.style.display = isOpen ? 'none' : 'block';
        if (!isOpen) {
          var x = e.clientX;
          var y = e.clientY + 4;
          dropdown.style.position = 'fixed';
          dropdown.style.left = x + 'px';
          dropdown.style.top = y + 'px';
          dropdown.style.right = 'auto';
          dropdown.style.marginTop = '0';
          function clampToViewport() {
            var rect = dropdown.getBoundingClientRect();
            var vw = window.innerWidth;
            var vh = window.innerHeight;
            if (rect.right > vw) dropdown.style.left = (vw - rect.width - 8) + 'px';
            if (rect.bottom > vh) dropdown.style.top = (vh - rect.height - 8) + 'px';
          }
          requestAnimationFrame(clampToViewport);
          fillTaskCardColorSwatches(card, dropdown, taskId, projectId);
          setTimeout(function () {
            document.addEventListener('click', function closeDropdown() {
              dropdown.style.display = 'none';
              dropdown.style.position = '';
              dropdown.style.left = '';
              dropdown.style.top = '';
              dropdown.style.right = '';
              dropdown.style.marginTop = '';
              document.removeEventListener('click', closeDropdown);
            }, { once: true });
          }, 0);
        }
      });

      card.querySelector('[data-task-card-rename]').addEventListener('click', function (e) {
        e.preventDefault();
        dropdown.style.display = 'none';
        var titleEl = card.querySelector('[data-task-card-title]');
        if (!titleEl) return;
        var currentTitle = (titleEl.textContent || '').trim();
        var input = document.createElement('input');
        input.type = 'text';
        input.className = 'task-card-title-input';
        input.value = currentTitle;
        input.setAttribute('data-task-card-title-input', '1');
        titleEl.parentNode.insertBefore(input, titleEl);
        titleEl.parentNode.removeChild(titleEl);
        input.focus();
        input.select();
        function done() {
          var newTitle = (input.value || '').trim();
          if (newTitle && newTitle !== currentTitle) {
            api.call('updateTask', { id: taskId, title: newTitle })
              .then(function () {
                updateBoardCacheTaskTitle(projectId, taskId, newTitle);
                if (currentTaskSidebar.task && currentTaskSidebar.task.id == taskId) {
                  currentTaskSidebar.task.title = newTitle;
                  var sidebarTitle = taskSidebarEl && taskSidebarEl.querySelector('[data-task-title]');
                  if (sidebarTitle) sidebarTitle.textContent = newTitle;
                }
                var parent = input.parentNode;
                if (parent) {
                  var newTitleEl = document.createElement('div');
                  newTitleEl.className = 'task-card-title';
                  newTitleEl.setAttribute('data-task-card-title', '');
                  newTitleEl.textContent = newTitle;
                  parent.insertBefore(newTitleEl, input);
                  parent.removeChild(input);
                }
              })
              .catch(function (err) {
                showError(err.message || 'Не удалось переименовать');
                var parent = input.parentNode;
                if (parent) {
                  var restore = document.createElement('div');
                  restore.className = 'task-card-title';
                  restore.setAttribute('data-task-card-title', '');
                  restore.textContent = currentTitle;
                  parent.insertBefore(restore, input);
                  parent.removeChild(input);
                }
              });
          } else {
            var parent = input.parentNode;
            if (parent) {
              var restore = document.createElement('div');
              restore.className = 'task-card-title';
              restore.setAttribute('data-task-card-title', '');
              restore.textContent = currentTitle;
              parent.insertBefore(restore, input);
              parent.removeChild(input);
            }
          }
        }
        input.addEventListener('blur', done);
        input.addEventListener('keydown', function (e) {
          if (e.key === 'Enter') { e.preventDefault(); done(); }
          if (e.key === 'Escape') { input.value = currentTitle; input.blur(); }
        });
      });

      card.querySelector('[data-task-card-close-task]').addEventListener('click', function (e) {
        e.preventDefault();
        dropdown.style.display = 'none';
        api.call('closeTask', { task_id: taskId })
          .then(function () {
            var cached = boardCache[projectId];
            if (cached) boardCache[projectId] = null;
            renderBoard(projectId, getCurrentTaskIdFromHash(), { silent: true });
          })
          .catch(function (err) {
            showError(err.message || 'Не удалось закрыть задачу');
          });
      });
    });
  }

  function fillTaskCardColorSwatches(card, dropdown, taskId, projectId) {
    var container = dropdown.querySelector('[data-task-card-colors]');
    if (!container || container.children.length > 0) return;
    api.call('getDefaultTaskColors', {}).then(function (colors) {
      if (!colors || !container) return;
      var match = card.className.match(/task--(\w+)/);
      var currentId = match ? match[1] : '';
      Object.keys(colors).forEach(function (id) {
        var c = colors[id];
        var bg = (c && c.background) || '#eee';
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'task-card-color-swatch' + (id === currentId ? ' is-active' : '');
        btn.style.background = bg;
        btn.setAttribute('data-color-id', id);
        btn.setAttribute('aria-label', (c && c.name) || id);
        container.appendChild(btn);
        btn.addEventListener('click', function (e) {
          e.preventDefault();
          api.call('updateTask', { id: taskId, color_id: id }).then(function () {
            if (card.parentNode) {
              card.classList.remove('task--red', 'task--green', 'task--blue', 'task--yellow', 'task--purple', 'task--orange', 'task--grey', 'task--brown', 'task--deep_orange', 'task--dark_grey', 'task--pink', 'task--teal', 'task--cyan', 'task--lime', 'task--light_green', 'task--amber');
              card.classList.add('task--' + id);
            }
            container.querySelectorAll('.task-card-color-swatch').forEach(function (s) { s.classList.remove('is-active'); });
            btn.classList.add('is-active');
            dropdown.style.display = 'none';
            updateBoardCacheTaskColor(projectId, taskId, id);
          }).catch(function (err) {
            showError(err.message || 'Не удалось изменить цвет');
          });
        });
      });
    }).catch(function () {});
  }

  function updateBoardCacheTaskColor(projectId, taskId, colorId) {
    var cached = boardCache[projectId];
    if (!cached || !cached.board) return;
    var swimlanes = Array.isArray(cached.board) ? cached.board : (cached.board.swimlanes || []);
    if (!swimlanes.length || !swimlanes[0].columns) return;
    var columns = swimlanes[0].columns;
    for (var c = 0; c < columns.length; c++) {
      var tasks = columns[c].tasks || [];
      for (var i = 0; i < tasks.length; i++) {
        if (tasks[i].id == taskId) {
          tasks[i].color_id = colorId;
          return;
        }
      }
    }
  }

  function updateBoardCardColor(taskId, colorId) {
    if (!appEl) return;
    var card = appEl.querySelector('.task[data-task-id="' + taskId + '"]');
    if (!card) return;
    card.classList.remove('task--red', 'task--green', 'task--blue', 'task--yellow', 'task--purple', 'task--orange', 'task--grey', 'task--brown', 'task--deep_orange', 'task--dark_grey', 'task--pink', 'task--teal', 'task--cyan', 'task--lime', 'task--light_green', 'task--amber');
    if (colorId) card.classList.add('task--' + colorId);
  }

  function updateBoardCardTitle(taskId, newTitle) {
    if (!appEl) return;
    var card = appEl.querySelector('.task[data-task-id="' + taskId + '"]');
    if (!card) return;
    var titleEl = card.querySelector('.task-card-title');
    if (titleEl) titleEl.textContent = newTitle;
  }

  function updateBoardCacheTaskTitle(projectId, taskId, newTitle) {
    var cached = boardCache[projectId];
    if (!cached || !cached.board) return;
    var swimlanes = Array.isArray(cached.board) ? cached.board : (cached.board.swimlanes || []);
    if (!swimlanes.length || !swimlanes[0].columns) return;
    var columns = swimlanes[0].columns;
    for (var c = 0; c < columns.length; c++) {
      var tasks = columns[c].tasks || [];
      for (var i = 0; i < tasks.length; i++) {
        if (tasks[i].id == taskId) {
          tasks[i].title = newTitle;
          return;
        }
      }
    }
  }

  function refreshBoardCardSubtasks(projectId, taskId) {
    if (!appEl || !projectId || !taskId) return;
    var card = appEl.querySelector('.task[data-task-id="' + taskId + '"]');
    var block = card && card.querySelector('.task-card-subtasks-block');
    if (!block) return;
    var listEl = block.querySelector('.task-card-subtasks-list');
    var labelEl = block.querySelector('.task-card-subtasks-label');
    var toggle = block.querySelector('.task-card-subtasks-toggle');
    var footerSub = card.querySelector('.task-card-footer .task-card-subtasks');
    if (!listEl || !toggle) return;

    api.call('getAllSubtasks', { task_id: parseInt(taskId, 10) })
      .then(function (subtasks) {
        var html = !subtasks || !subtasks.length
          ? '<p class="task-card-subtasks-empty">Нет подзадач</p>'
          : subtasks.map(function (s) {
              var done = s.status == 2;
              return '<div class="task-card-subtask-item' + (done ? ' is-done' : '') + '" data-subtask-id="' + s.id + '">' +
                '<span class="task-card-subtask-icon">' + (done ? '☑' : '☐') + '</span>' +
                '<span class="task-card-subtask-title">' + escapeHtml(s.title) + '</span>' +
                '</div>';
            }).join('');
        listEl.innerHTML = html;
        listEl.setAttribute('data-loaded', '1');
        var doneCount = subtasks ? subtasks.filter(function (s) { return s.status == 2; }).length : 0;
        var total = subtasks ? subtasks.length : 0;
        if (labelEl) labelEl.textContent = 'Подзадачи ' + doneCount + '/' + total;
        toggle.setAttribute('data-done', doneCount);
        toggle.setAttribute('data-total', total);
        if (footerSub) {
          footerSub.textContent = doneCount + '/' + total;
          if (total > 0) footerSub.classList.remove('task-card-subtasks-empty');
        }
        updateBoardCacheTaskSubtaskCount(projectId, parseInt(taskId, 10), doneCount, total);
      });
  }

  function updateBoardCacheTaskSubtaskCount(projectId, taskId, doneCount, totalCount) {
    if (!projectId) return;
    var cached = boardCache[projectId];
    if (!cached || !cached.board) return;
    var swimlanes = Array.isArray(cached.board) ? cached.board : (cached.board.swimlanes || []);
    if (!swimlanes.length || !swimlanes[0].columns) return;
    var columns = swimlanes[0].columns;
    for (var c = 0; c < columns.length; c++) {
      var tasks = columns[c].tasks || [];
      for (var i = 0; i < tasks.length; i++) {
        if (tasks[i].id == taskId) {
          tasks[i].nb_subtasks = totalCount;
          tasks[i].nb_completed_subtasks = doneCount;
          return;
        }
      }
    }
  }

  function updateBoardCacheAfterMove(projectId, taskId, columnId, position, swimlaneId) {
    var cached = boardCache[projectId];
    if (!cached || !cached.board) return;
    var swimlanes = Array.isArray(cached.board) ? cached.board : (cached.board.swimlanes || []);
    if (!swimlanes.length || !swimlanes[0].columns) return;
    var columns = swimlanes[0].columns;
    var task = null;
    for (var c = 0; c < columns.length; c++) {
      var tasks = columns[c].tasks || [];
      for (var i = 0; i < tasks.length; i++) {
        if (tasks[i].id == taskId) {
          task = tasks[i];
          tasks.splice(i, 1);
          break;
        }
      }
      if (task) break;
    }
    if (!task) return;
    for (var j = 0; j < columns.length; j++) {
      if (columns[j].id == columnId) {
        var targetTasks = columns[j].tasks || [];
        targetTasks.splice(Math.max(0, position - 1), 0, task);
        columns[j].tasks = targetTasks;
        break;
      }
    }
  }

  function getInsertIndex(zone, clientY, draggedTaskId) {
    var tasks = Array.from(zone.querySelectorAll('.task')).filter(function (t) {
      return t.getAttribute('data-task-id') !== draggedTaskId;
    });
    if (!tasks.length) return 0;
    for (var i = 0; i < tasks.length; i++) {
      var rect = tasks[i].getBoundingClientRect();
      if (clientY < rect.top + rect.height / 2) return i;
    }
    return tasks.length;
  }

  function removeInsertPlaceholder() {
    var ph = document.getElementById('board-insert-placeholder');
    if (ph && ph.parentNode) ph.parentNode.removeChild(ph);
  }

  function bindBoardDragDrop() {
    if (!appEl) return;
    var boardColumns = appEl.querySelector('.board-columns');
    if (!boardColumns) return;
    var placeholder = document.createElement('div');
    placeholder.id = 'board-insert-placeholder';
    placeholder.className = 'column-insert-placeholder';
    placeholder.setAttribute('aria-hidden', 'true');
    var lastInsertZone = null;
    var lastInsertIndex = 0;
    var draggedTaskId = null;
    appEl.querySelectorAll('.task').forEach(function (el) {
      el.addEventListener('dragstart', function (e) {
        var taskId = el.getAttribute('data-task-id');
        if (!taskId) return;
        draggedTaskId = taskId;
        e.dataTransfer.setData('application/x-kanboard-task-id', taskId);
        e.dataTransfer.setData('text/plain', taskId);
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setDragImage(el, 0, 0);
        el.classList.add('is-dragging');
      });
      el.addEventListener('dragend', function () {
        el.classList.remove('is-dragging');
        draggedTaskId = null;
        removeInsertPlaceholder();
        lastInsertZone = null;
        boardColumns.querySelectorAll('.column-tasks').forEach(function (z) { z.classList.remove('column-tasks--drag-over'); });
      });
    });
    appEl.querySelectorAll('.column-tasks').forEach(function (zone) {
      zone.addEventListener('dragover', function (e) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        zone.classList.add('column-tasks--drag-over');
        var taskId = draggedTaskId || e.dataTransfer.getData('application/x-kanboard-task-id') || e.dataTransfer.getData('text/plain');
        if (!taskId) return;
        var idx = getInsertIndex(zone, e.clientY, taskId);
        lastInsertZone = zone;
        lastInsertIndex = idx;
        var draggedEl = zone.querySelector('.task[data-task-id="' + taskId + '"]');
        if (draggedEl) {
          var allTasks = Array.from(zone.querySelectorAll('.task'));
          var currentIndex = allTasks.indexOf(draggedEl);
          if (currentIndex >= 0 && idx === currentIndex) {
            removeInsertPlaceholder();
            return;
          }
        }
        removeInsertPlaceholder();
        var tasksOrdered = Array.from(zone.querySelectorAll('.task')).filter(function (t) {
          return t.getAttribute('data-task-id') !== taskId;
        });
        var ref = tasksOrdered[idx] || null;
        zone.insertBefore(placeholder, ref);
      });
      zone.addEventListener('dragleave', function (e) {
        if (!zone.contains(e.relatedTarget)) {
          zone.classList.remove('column-tasks--drag-over');
          if (lastInsertZone === zone) {
            removeInsertPlaceholder();
            lastInsertZone = null;
          }
        }
      });
      zone.addEventListener('drop', function (e) {
        e.preventDefault();
        zone.classList.remove('column-tasks--drag-over');
        var savedZone = lastInsertZone;
        var savedIndex = lastInsertIndex;
        removeInsertPlaceholder();
        lastInsertZone = null;
        var taskId = e.dataTransfer.getData('application/x-kanboard-task-id');
        if (!taskId) return;
        var column = zone.closest('.column');
        if (!column) return;
        var colId = column.getAttribute('data-column-id');
        var projId = column.getAttribute('data-project-id');
        var swId = column.getAttribute('data-swimlane-id') || '0';
        if (!projId || !colId) return;
        var position;
        if (savedZone === zone) {
          position = savedIndex + 1;
        } else {
          var tasksInZone = Array.from(zone.querySelectorAll('.task'));
          var droppedOnTask = e.target.closest && e.target.closest('.task');
          if (droppedOnTask && tasksInZone.indexOf(droppedOnTask) >= 0) {
            position = tasksInZone.indexOf(droppedOnTask) + 1;
          } else {
            position = tasksInZone.length;
          }
        }
        var draggedEl = boardColumns.querySelector('.task[data-task-id="' + taskId + '"]');
        if (!draggedEl) return;
        var sameColumn = zone.contains(draggedEl);
        if (sameColumn) {
          var tasksInZone = Array.from(zone.querySelectorAll('.task'));
          var currentIndex = tasksInZone.indexOf(draggedEl);
          if (currentIndex >= 0 && position === currentIndex + 1) return;
        }
        var originalZone = draggedEl.closest('.column-tasks');
        var originalTasks = originalZone ? Array.from(originalZone.querySelectorAll('.task')) : [];
        var originalIndex = originalZone ? originalTasks.indexOf(draggedEl) : -1;
        originalZone && originalZone.removeChild(draggedEl);
        var tasksInTarget = Array.from(zone.querySelectorAll('.task')).filter(function (t) { return t.getAttribute('data-task-id') !== taskId; });
        var ref = tasksInTarget[savedIndex] || null;
        zone.insertBefore(draggedEl, ref);
        draggedEl.classList.remove('is-dragging');
        api.call('moveTaskPosition', {
          project_id: parseInt(projId, 10),
          task_id: parseInt(taskId, 10),
          column_id: parseInt(colId, 10),
          position: position,
          swimlane_id: parseInt(swId, 10)
        }).then(function () {
          var pid = parseInt(projId, 10);
          updateBoardCacheAfterMove(pid, parseInt(taskId, 10), parseInt(colId, 10), position, parseInt(swId, 10));
        }).catch(function (err) {
          if (originalZone) {
            var currentTasks = originalZone.querySelectorAll('.task');
            var ref = currentTasks[originalIndex] || null;
            originalZone.insertBefore(draggedEl, ref);
          }
          showError(err.message || 'Не удалось переместить задачу');
        });
      });
    });
  }

  function bindColumnAddTask() {
    if (!appEl) return;
    appEl.querySelectorAll('.column-add-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var column = btn.closest('.column');
        if (!column) return;
        var form = column.querySelector('.column-add-form');
        var input = column.querySelector('.column-add-input');
        if (!form || !input) return;
        var otherForms = appEl.querySelectorAll('.column-add-form');
        otherForms.forEach(function (f) { f.style.display = 'none'; f.querySelector('input') && (f.querySelector('input').value = ''); });
        form.style.display = 'block';
        input.value = '';
        input.focus();
      });
    });
    appEl.querySelectorAll('.column-add-input').forEach(function (input) {
      input.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        var column = input.closest('.column');
        if (!column) return;
        var title = (input.value || '').trim();
        if (!title) return;
        var projectId = column.getAttribute('data-project-id');
        var columnId = column.getAttribute('data-column-id');
        if (!projectId || !columnId) return;
        input.disabled = true;
        api.call('createTask', {
          title: title,
          project_id: parseInt(projectId, 10),
          column_id: parseInt(columnId, 10)
        }).then(function (taskId) {
          var pid = parseInt(projectId, 10);
          if (boardCache[pid]) boardCache[pid] = null;
          var taskIdFromHash = getCurrentTaskIdFromHash();
          renderBoard(projectId, taskIdFromHash, { silent: true });
        }).catch(function (err) {
          showError(err.message || 'Не удалось создать задачу');
          input.disabled = false;
        });
      });
      input.addEventListener('blur', function () {
        var form = input.closest('.column-add-form');
        if (form && !input.value.trim()) setTimeout(function () { form.style.display = 'none'; }, 150);
      });
    });
  }

  // --- Board (доска: колонки и задачи) ---
  function renderBoard(projectId, taskId, options) {
    options = options || {};
    if (!projectId) { router.go(''); return; }
    if (!taskId) closeTaskSidebar();
    var pid = parseInt(projectId, 10);
    var cached = boardCache[pid];
    if (cached) {
      drawBoardFromData(cached.board, cached.project);
      if (taskId) renderTaskSidebar(taskId, projectId);
      return;
    }
    if (!options.silent) {
      render('<div class="view view-board"><p class="loading">Загрузка доски…</p></div>');
    }
    Promise.all([
      api.call('getBoard', { project_id: pid }),
      api.call('getProjectById', { project_id: pid })
    ]).then(function (results) {
      var board = results[0];
      var project = results[1];
      if (!board || !project) {
        render('<div class="view view-board"><p class="error">Нет данных доски или проекта.</p><a href="#/">← Проекты</a></div>');
        return;
      }
      boardCache[pid] = { board: board, project: project };
      try {
        drawBoardFromData(board, project);
        if (taskId) renderTaskSidebar(taskId, projectId);
      } catch (e) {
        console.error('drawBoardFromData', e);
        render('<div class="view view-board"><p class="error">Ошибка отрисовки: ' + escapeHtml(String(e.message)) + '</p><a href="#/">← Проекты</a></div>');
      }
    }).catch(function (err) {
      showError(err.message || 'Ошибка загрузки доски');
      render(
        '<div class="view view-board">' +
          '<p class="error">' + escapeHtml(err.message) + '</p>' +
          '<a href="#/">К проектам</a>' +
        '</div>'
      );
    });
  }

  // --- Task (карточка задачи) ---
  function renderTask(taskId) {
    if (!taskId) { router.go(''); return; }
    render('<div class="view view-task"><p class="loading">Загрузка задачи…</p></div>');
    api.call('getTask', { task_id: parseInt(taskId, 10) })
      .then(function (task) {
        if (!task) {
          render('<div class="view view-task"><p class="error">Задача не найдена.</p></div>');
          return;
        }
        var desc = task.description ? '<div class="task-description">' + escapeHtml(task.description).replace(/\n/g, '<br>') + '</div>' : '';
        var meta = [];
        if (task.reference) meta.push('Реф: ' + escapeHtml(task.reference));
        if (task.assignee_name) meta.push('Исполнитель: ' + escapeHtml(task.assignee_name));
        if (task.date_due) meta.push('Срок: ' + escapeHtml(task.date_due));
        if (task.priority) meta.push('Приоритет: ' + task.priority);
        render(
          '<div class="view view-task">' +
            '<header class="bar">' +
              '<a href="#/board/' + task.project_id + '">← К доске</a>' +
              '<span>Задача</span>' +
            '</header>' +
            '<div class="task-detail card">' +
              '<h1 class="task-detail-title">' + escapeHtml(task.title) + '</h1>' +
              (meta.length ? '<p class="task-meta">' + meta.join(' · ') + '</p>' : '') +
              desc +
            '</div>' +
          '</div>'
        );
      })
      .catch(function (err) {
        showError(err.message || 'Ошибка загрузки задачи');
        render(
          '<div class="view view-task">' +
            '<p class="error">' + escapeHtml(err.message) + '</p>' +
            '<a href="#/">К проектам</a>' +
          '</div>'
        );
      });
  }

  global.Views = {
    login: renderLogin,
    dashboard: renderDashboard,
    board: renderBoard,
    task: renderTask,
    sidebar: renderSidebar,
    showSidebar: showSidebar,
    hideSidebar: hideSidebar,
    renderTaskSidebar: renderTaskSidebar,
    closeTaskSidebar: closeTaskSidebar
  };
})(window);
