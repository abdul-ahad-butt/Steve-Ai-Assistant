function safeGetStorage(key, fallback) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      var raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    }
  } catch (e) {}
  return fallback;
}
function safeSetStorage(key, val) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, JSON.stringify(val));
    }
  } catch (e) {}
}

let items = safeGetStorage('steve_expenses', [
  { desc: "Cloudflare Edge Deployment", amount: 20.00, category: "💻 Tech", date: new Date().toISOString() },
  { desc: "Domain Registration (.dev)", amount: 14.50, category: "💻 Tech", date: new Date().toISOString() },
  { desc: "Espresso & Team Lunch", amount: 35.00, category: "🍔 Food", date: new Date().toISOString() }
]);

const form = document.getElementById('expenseForm');
const txList = document.getElementById('txList');
const totalBalance = document.getElementById('totalBalance');

function render() {
  txList.innerHTML = '';
  let sum = 0;
  items.forEach((item, index) => {
    sum += Number(item.amount);
    const li = document.createElement('li');
    li.className = 'tx-item';
    li.innerHTML = `
      <div>
        <div class="tx-title">${item.desc}</div>
        <div class="tx-meta">${item.category} • ${new Date(item.date).toLocaleDateString()}</div>
      </div>
      <div class="tx-amount">-$${Number(item.amount).toFixed(2)}</div>
    `;
    txList.appendChild(li);
  });

  const net = 3400 - sum;
  totalBalance.textContent = `$${net.toFixed(2)}`;
  safeSetStorage('steve_expenses', items);
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const desc = document.getElementById('desc').value.trim();
  const amount = parseFloat(document.getElementById('amount').value);
  const category = document.getElementById('category').value;
  if (!desc || isNaN(amount)) return;

  items.unshift({ desc, amount, category, date: new Date().toISOString() });
  form.reset();
  render();
});

render();