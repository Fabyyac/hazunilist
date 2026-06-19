const STORAGE_KEY = "hazuni_list_data";
const categories = [
  { id: "listas", title: "Listas", icon: "🛒" },
  { id: "contas", title: "Contas", icon: "💰" },
  { id: "lembretes", title: "Lembretes", icon: "📅" },
  { id: "anotacoes", title: "Anotações", icon: "📝" },
];

const defaultData = {
  listas: [],
  contas: [],
  lembretes: [],
  anotacoes: [],
};

const homeGrid = document.getElementById("homeGrid");
const categoryView = document.getElementById("categoryView");
const backBtn = document.getElementById("backBtn");
const viewLabel = document.getElementById("viewLabel");
const pageTitle = document.getElementById("pageTitle");
const openAddItem = document.getElementById("openAddItem");
const cardsPanel = document.getElementById("cardsPanel");
const formOverlay = document.getElementById("formOverlay");
const closeForm = document.getElementById("closeForm");
const formTitle = document.getElementById("formTitle");
const itemForm = document.getElementById("itemForm");
const textInput = document.getElementById("textInput");
const dateInput = document.getElementById("dateInput");
const clearDataBtn = document.getElementById("clearDataBtn");

let data = loadData();
let currentCategory = null;
let editingIndex = null;
// timers map for scheduled reminders
const reminderTimers = new Map();

// Max safe setTimeout delay (approx 24.8 days)
const MAX_TIMEOUT = 2147483647;

function loadData() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (!saved) return defaultData;
  try {
    return JSON.parse(saved);
  } catch {
    return defaultData;
  }
}

function saveData() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

function playBeep(duration = 350, frequency = 880) {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = frequency;
    g.gain.value = 0.0001;
    o.connect(g);
    g.connect(ctx.destination);
    o.start();
    g.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + 0.02);
    setTimeout(() => {
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.02);
      o.stop(ctx.currentTime + 0.03);
      ctx.close();
    }, duration);
  } catch (e) {
    // fallback: try HTMLAudioElement with silent fail
    const a = new Audio();
    a.play().catch(() => {});
  }
}

// play a stored audio dataURL if set, otherwise fallback to beep
function playReminderSound() {
  const stored = localStorage.getItem('hazuni_reminder_sound');
  if (stored) {
    try {
      const a = new Audio(stored);
      a.play().catch(() => playBeep());
      return;
    } catch (e) {
      playBeep();
      return;
    }
  }
  playBeep();
}

function showToast(msg) {
  let container = document.getElementById('toastContainer');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toastContainer';
    document.body.appendChild(container);
  }
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  container.appendChild(t);
  requestAnimationFrame(() => t.classList.add('visible'));
  setTimeout(() => {
    t.classList.remove('visible');
    setTimeout(() => t.remove(), 350);
  }, 3800);
}

function requestNotificationPermission() {
  if (!('Notification' in window)) return;
  if (Notification.permission === 'default') {
    Notification.requestPermission().then(() => {});
  }
}

function showNotification(title, body) {
  if (!('Notification' in window)) return;
  if (Notification.permission === 'granted') {
    try {
      new Notification(title, { body });
    } catch (e) {}
  }
}

function clearScheduledReminders() {
  for (const id of reminderTimers.values()) clearTimeout(id);
  reminderTimers.clear();
}

function scheduleReminders() {
  clearScheduledReminders();
  const now = Date.now();
  if (!data.lembretes) return;
  data.lembretes.forEach((item, idx) => {
    // ensure flagged field exists
    if (typeof item.alerted === 'undefined') item.alerted = false;
    const timePart = item.time ? item.time : '00:00';
    const target = new Date(item.date + 'T' + timePart + ':00').getTime();
    const delay = target - now;
    if (item.alerted) return;
    if (delay <= 0) {
      // due now or overdue
      playBeep();
      showNotification('Lembrete: ' + item.text, item.date + (item.time ? ' ' + item.time : ''));
      showToast('Lembrete: ' + item.text);
      item.alerted = true;
      saveData();
      return;
    }
    if (delay > MAX_TIMEOUT) {
      // too far in future for single timeout; schedule a periodic check instead
      // fallback: do nothing now, periodic check will pick it up
      return;
    }
    const tid = setTimeout(() => {
      playBeep();
      showNotification('Lembrete: ' + item.text, item.date + (item.time ? ' ' + item.time : ''));
      showToast('Lembrete: ' + item.text);
      item.alerted = true;
      saveData();
    }, delay);
    reminderTimers.set(idx, tid);
  });
}

// periodic check to catch long delays or missed timers (runs every hour)
setInterval(() => scheduleReminders(), 60 * 60 * 1000);

function formatDate(value) {
  if (!value) return "";
  const [year, month, day] = value.split("-");
  return `${day}/${month}/${year}`;
}

function formatDateTime(item) {
  if (!item) return "";
  const d = formatDate(item.date);
  if (item.time) return `${d} ${item.time}`;
  return d;
}

function renderHome() {
  homeGrid.innerHTML = "";
  categories.forEach((category) => {
    const button = document.createElement("button");
    button.className = "category-card";
    button.dataset.view = category.id;
    button.innerHTML = `
      <div class="category-icon">${category.icon}</div>
      <div class="category-info"><span>${category.title}</span></div>
      <div class="category-add" data-action="add" data-view="${category.id}">+</div>
    `;

    button.addEventListener("click", (event) => {
      const action = event.target.dataset.action;
      if (action === "add") {
        openForm(category.id);
      } else {
        openCategory(category.id);
      }
    });

    homeGrid.appendChild(button);
  });
}

function openCategory(categoryId) {
  currentCategory = categoryId;
  const category = categories.find((item) => item.id === categoryId);
  pageTitle.textContent = category.title;
  viewLabel.textContent = `${data[categoryId].length} item(s)`;
  homeGrid.classList.add("hidden");
  categoryView.classList.remove("hidden");
  renderItems();
}

function renderItems() {
  cardsPanel.innerHTML = "";
  if (!data[currentCategory] || data[currentCategory].length === 0) {
    cardsPanel.innerHTML = `<div class="card"><p>Nenhum item ainda. Use + para adicionar.</p></div>`;
    return;
  }

  data[currentCategory].forEach((item, index) => {
    const card = document.createElement("article");
    card.className = "card";
    const amountLabel = item.amount ? `<div><span class="item-amount">R$ ${Number(item.amount).toFixed(2)}</span></div>` : '';
    card.innerHTML = `
      <div>
        <div class="card-row">
          <h3>${item.text}</h3>
        </div>
        <span class="item-date">${formatDateTime(item)}</span>
        ${amountLabel}
      </div>
      <div class="card-actions">
        <button class="card-action edit" data-index="${index}">Editar</button>
        <button class="card-action delete" data-index="${index}">Excluir</button>
      </div>
    `;

    card.querySelector(".edit").addEventListener("click", () => openForm(currentCategory, index));
    card.querySelector(".delete").addEventListener("click", () => {
      data[currentCategory].splice(index, 1);
      saveData();
      scheduleReminders();
      renderItems();
      viewLabel.textContent = `${data[currentCategory].length} item(s)`;
    });

    cardsPanel.appendChild(card);
  });
}

function openForm(categoryId, index = null) {
  currentCategory = categoryId;
  editingIndex = index;
  const category = categories.find((item) => item.id === categoryId);
  formTitle.textContent = index === null ? `Novo item em ${category.title}` : `Editar item em ${category.title}`;
  textInput.value = index === null ? "" : data[categoryId][index].text;
  dateInput.value = index === null ? "" : data[categoryId][index].date;
  // add optional controls depending on category (lembretes -> time; contas -> amount + calculator)
  const existing = document.getElementById('extraControlsWrapper');
  if (categoryId === 'lembretes') {
    if (!existing) {
      const wrap = document.createElement('div');
      wrap.id = 'extraControlsWrapper';
      wrap.className = 'form-extra';

      const timeField = document.createElement('div');
      timeField.className = 'form-field';
      const timeLabel = document.createElement('label');
      timeLabel.setAttribute('for', 'timeInput');
      timeLabel.textContent = 'Hora (opcional)';
      const timeInput = document.createElement('input');
      timeInput.type = 'time';
      timeInput.id = 'timeInput';
      timeField.appendChild(timeLabel);
      timeField.appendChild(timeInput);

      wrap.appendChild(timeField);
      const submitBtn = itemForm.querySelector('.submit-btn');
      itemForm.insertBefore(wrap, submitBtn);
    }
    // populate fields when editing
    const timeEl = document.getElementById('timeInput');
    if (timeEl) timeEl.value = index === null ? '' : (data[categoryId][index].time || '');
  } else if (categoryId === 'contas') {
    if (!existing) {
      const wrap = document.createElement('div');
      wrap.id = 'extraControlsWrapper';
      wrap.className = 'form-extra';

      // amount field
      const amtField = document.createElement('div');
      amtField.className = 'form-field';
      const amtLabel = document.createElement('label');
      amtLabel.setAttribute('for', 'amountInput');
      amtLabel.textContent = 'Valor (opcional)';
      const amtInput = document.createElement('input');
      amtInput.type = 'text';
      amtInput.id = 'amountInput';
      amtInput.placeholder = '0.00';
      amtField.appendChild(amtLabel);
      amtField.appendChild(amtInput);

      // calculator
      const calcWrap = document.createElement('div');
      calcWrap.className = 'calc-wrap';
      const calcDisplay = document.createElement('input');
      calcDisplay.className = 'calc-display';
      calcDisplay.id = 'calcDisplay';
      calcDisplay.readOnly = true;
      calcWrap.appendChild(calcDisplay);

      const buttons = ['7','8','9','/','4','5','6','*','1','2','3','-','0','.','=','+','C'];
      const btnGrid = document.createElement('div');
      btnGrid.className = 'calc-buttons';
      buttons.forEach((b) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = b;
        btn.className = 'calc-button';
        if ('+-*/'.includes(b)) btn.classList.add('op');
        if (b === '=') btn.classList.add('equal');
        btn.addEventListener('click', () => {
          handleCalc(b);
        });
        btnGrid.appendChild(btn);
      });
      calcWrap.appendChild(btnGrid);

      wrap.appendChild(amtField);
      wrap.appendChild(calcWrap);
      const submitBtn = itemForm.querySelector('.submit-btn');
      itemForm.insertBefore(wrap, submitBtn);

      // calculator state and handler
      let expr = '';
      function handleCalc(key) {
        const display = document.getElementById('calcDisplay');
        const amountEl = document.getElementById('amountInput');
        if (!display) return;
        if (key === 'C') {
          expr = '';
          display.value = '';
          return;
        }
        if (key === '=') {
          // validate expression
          if (!/^[0-9+\-*/().\s]+$/.test(expr)) return;
          try {
            // evaluate safely
            const res = Function('return ' + expr)();
            const num = typeof res === 'number' && isFinite(res) ? res : NaN;
            if (!isNaN(num)) {
              const fixed = Math.round(num * 100) / 100;
              display.value = String(fixed);
              amountEl.value = fixed.toFixed(2);
              expr = String(fixed);
            }
          } catch (e) {
            // ignore invalid
          }
          return;
        }
        // append digit or operator
        expr += key;
        display.value = expr;
      }
    }
    // populate when editing
    const amtEl = document.getElementById('amountInput');
    if (amtEl) amtEl.value = index === null ? '' : (data[categoryId][index].amount || '');
  } else {
    if (existing) existing.remove();
  }
  formOverlay.classList.remove("hidden");
}

function closeModal() {
  formOverlay.classList.add("hidden");
  editingIndex = null;
  itemForm.reset();
}

function submitForm(event) {
  event.preventDefault();
  const text = textInput.value.trim();
  const date = dateInput.value;
  if (!text || !date) return;

  const entry = { text, date, alerted: false };
  // include optional time if present (for lembretes)
  const timeEl = document.getElementById('timeInput');
  if (timeEl && timeEl.value) entry.time = timeEl.value;
  // include optional amount if present (for contas)
  const amountEl = document.getElementById('amountInput');
  if (amountEl && amountEl.value) {
    // store as number with 2 decimals when possible
    const parsed = parseFloat(amountEl.value.toString().replace(',', '.'));
    if (!isNaN(parsed)) entry.amount = Math.round(parsed * 100) / 100;
    else entry.amount = amountEl.value;
  }
  if (editingIndex === null) {
    data[currentCategory].unshift(entry);
  } else {
    // preserve alerted flag if editing existing
    const prev = data[currentCategory][editingIndex] || {};
    entry.alerted = typeof prev.alerted === 'boolean' ? prev.alerted : false;
    data[currentCategory][editingIndex] = entry;
  }

  saveData();
  // reschedule reminders whenever data changes
  scheduleReminders();
  closeModal();
  if (!categoryView.classList.contains("hidden")) {
    viewLabel.textContent = `${data[currentCategory].length} item(s)`;
    renderItems();
  }
}

function clearAllData() {
  const ok = window.confirm('Confirma limpar todos os dados? Isso irá apagar itens salvos localmente.');
  if (!ok) return;
  localStorage.removeItem(STORAGE_KEY);
  data = { listas: [], contas: [], lembretes: [], anotacoes: [] };
  clearScheduledReminders();
  if (categoryView.classList.contains('hidden')) {
    renderHome();
  } else {
    viewLabel.textContent = `${data[currentCategory].length} item(s)`;
    renderItems();
  }
}

homeGrid.addEventListener("click", (event) => {
  const action = event.target.dataset.action;
  const view = event.target.dataset.view || event.target.closest(".category-card")?.dataset.view;
  if (!view) return;
  if (action === "add") {
    openForm(view);
  } else {
    openCategory(view);
  }
});

backBtn.addEventListener("click", () => {
  categoryView.classList.add("hidden");
  homeGrid.classList.remove("hidden");
});

openAddItem.addEventListener("click", () => openForm(currentCategory));
closeForm.addEventListener("click", closeModal);
itemForm.addEventListener("submit", submitForm);
clearDataBtn?.addEventListener('click', clearAllData);

renderHome();
// request notification permission and schedule reminders on load
requestNotificationPermission();
scheduleReminders();