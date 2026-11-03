import { esc } from '../ui.js';
import { icon } from '../icons.js';

export const aiView = {
  title: 'ИИ-помощник',
  render(ctx) {
    return `
      <div class="page-head">
        <div>
          <h1>ИИ-помощник по агро</h1>
          <p class="page-head__sub">
            Отвечает с учётом вашей роли в команде.
          </p>
        </div>
        <span class="pill pill--gold">${icon('leaf', 14)} Роль: ${esc(ctx.roleName)}</span>
      </div>

      <div class="card">
        <div class="ai-log" id="ai-log">
          <div class="ai-msg ai-msg--bot">Здравствуйте. Спросите про обработку поля, хранение урожая, логистику или работу техники. Я подскажу с учётом вашей роли и не заменю консультацию профильного специалиста.</div>
        </div>
        <form class="ai-form" id="ai-form">
          <input class="input" id="ai-input" type="text" placeholder="Напишите сообщение" autocomplete="off" />
          <button class="btn" type="submit">${icon('send', 16)} Спросить</button>
        </form>
      </div>`;
  },

  mount(root, ctx) {
    const logEl = root.querySelector('#ai-log');
    const formEl = root.querySelector('#ai-form');
    const inputEl = root.querySelector('#ai-input');

    // История для контекста: [{role: 'user'|'model', text}]
    const history = [];
    let busy = false;

    function addMessage(kind, text) {
      const div = document.createElement('div');
      div.className = `ai-msg ai-msg--${kind}`;
      div.textContent = text;
      logEl.appendChild(div);
      logEl.scrollTop = logEl.scrollHeight;
      return div;
    }

    function errorMessage(err) {
      const status = err && err.status;
      if (status === 429) return 'Исчерпан лимит запросов к ИИ. Подождите минуту и попробуйте снова.';
      if (status === 503) return 'Сервис ИИ временно недоступен или нет связи. Проверьте интернет и повторите.';
      if (status === 401) return 'Сессия истекла. Войдите заново, чтобы продолжить.';
      return (err && err.message) || 'Не удалось получить ответ. Попробуйте ещё раз.';
    }

    formEl.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (busy) return;
      const text = inputEl.value.trim();
      if (!text) return;

      inputEl.value = '';
      addMessage('user', text);
      history.push({ role: 'user', text });

      busy = true;
      const pending = addMessage('bot', 'Печатаю ответ...');
      const btn = formEl.querySelector('button[type="submit"]');
      btn.disabled = true;

      try {
        const data = await ctx.askAi(history);
        pending.textContent = data.reply;
        history.push({ role: 'model', text: data.reply });
      } catch (err) {
        pending.className = 'ai-msg ai-msg--error';
        pending.textContent = errorMessage(err);
        // неудачный вопрос не оставляем в контексте
        history.pop();
      } finally {
        busy = false;
        btn.disabled = false;
        logEl.scrollTop = logEl.scrollHeight;
        inputEl.focus();
      }
    });
  },
};
