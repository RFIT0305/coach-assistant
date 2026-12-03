import React, { useState, useEffect } from 'react';
import { Send, Wallet, Dumbbell, CheckSquare, MessageSquare, Download, Trash2, Plus, Check } from 'lucide-react';

type TxType = 'income' | 'expense';
interface Transaction {
  id: string;
  type: TxType;
  amount: number;
  category: string;
  note: string;
  date: string;
  uncategorized?: boolean;
}

interface TaskItem {
  id: string;
  text: string;
  done: boolean;
  createdAt: string;
}

interface ClientItem {
  id: string;
  name: string;
  goal: string;
  sessionsLeft: number;
  note: string;
}

interface ChatMsg {
  id: string;
  sender: 'user' | 'bot';
  text: string;
  time: string;
}

const STORAGE_KEY = 'coach_assistant_v1';

export default function App() {
  const [tab, setTab] = useState<'chat' | 'finance' | 'coach' | 'tasks'>('chat');
  const [input, setInput] = useState('');

  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      id: '1',
      sender: 'bot',
      text: 'Привет! Пиши в свободной форме: «Пришло 25000 за тренировку», «Потратил 4500 питание», «Задача заказать протеин» или «1пм 130 на 10».',
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    }
  ]);
  const [txs, setTxs] = useState<Transaction[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [clients, setClients] = useState<ClientItem[]>([]);

  useEffect(() => {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      try {
        const data = JSON.parse(raw);
        if (data.messages) setMessages(data.messages);
        if (data.txs) setTxs(data.txs);
        if (data.tasks) setTasks(data.tasks);
        if (data.clients) setClients(data.clients);
      } catch {}
    }
  }, []);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ messages, txs, tasks, clients }));
  }, [messages, txs, tasks, clients]);

  const reply = (text: string) => {
    setMessages((prev) => [
      ...prev,
      {
        id: String(Date.now() + Math.random()),
        sender: 'bot',
        text,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      }
    ]);
  };

  const handleCommand = (rawText: string) => {
    const text = rawText.trim();
    if (!text) return;

    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setMessages((prev) => [...prev, { id: String(Date.now()), sender: 'user', text, time: nowTime }]);
    setInput('');

    const lower = text.toLowerCase();

    // 1. Калькулятор 1ПМ: "1пм 130 на 10" или "жим 130 10"
    const rmMatch = lower.match(/(?:1пм|максимум|жим|присед|тяга)\s*(\d+(?:[.,]\d+)?)\s*(?:на|х|x|\*|\s)\s*(\d+)/);
    if (rmMatch) {
      const w = parseFloat(rmMatch[1].replace(',', '.'));
      const r = parseInt(rmMatch[2], 10);
      const oneRm = Math.round(w * (1 + r / 30));
      reply(`Расчётный 1ПМ: ~${oneRm} кг (от ${w} кг × ${r}).\n85%: ${Math.round(oneRm * 0.85)} кг | 75%: ${Math.round(oneRm * 0.75)} кг`);
      return;
    }

    // 2. Задача / напоминание
    if (/^(?:задача|напомни|купить|сделать|записать)\b/i.test(lower)) {
      const cleanTask = text.replace(/^(?:задача|напомни)\s*[:\-]?\s*/i, '');
      setTasks((prev) => [{ id: String(Date.now()), text: cleanTask, done: false, createdAt: new Date().toLocaleDateString() }, ...prev]);
      reply(`Записал в задачи: «${cleanTask}»`);
      return;
    }

    // 3. Финансы: ищем сумму
    const amountMatch = lower.match(/(\d[\d\s]{1,9})/);
    const isIncome = /(?:пришло|доход|оплатил|перевел|заработал|\+)/.test(lower);
    const isExpense = /(?:потратил|расход|купил|оплата|списание|\-)/.test(lower);

    if (amountMatch && (isIncome || isExpense)) {
      const amount = parseInt(amountMatch[1].replace(/\s+/g, ''), 10);
      const type: TxType = isIncome ? 'income' : 'expense';
      let category = isIncome ? 'Персоналки' : 'Прочее';
      if (lower.includes('питани') || lower.includes('еда') || lower.includes('продукт')) category = 'Питание';
      else if (lower.includes('спортпит') || lower.includes('протеин') || lower.includes('креатин')) category = 'Спортпит';
      else if (lower.includes('авто') || lower.includes('бензин')) category = 'Авто';
      else if (lower.includes('онлайн')) category = 'Онлайн-ведение';
      else if (lower.includes('замер') || lower.includes('sonka')) category = 'Замеры';

      setTxs((prev) => [
        {
          id: String(Date.now()),
          type,
          amount,
          category,
          note: text,
          date: new Date().toLocaleDateString()
        },
        ...prev
      ]);
      reply(`${type === 'income' ? 'Доход' : 'Расход'} ${amount.toLocaleString()} ₸ записан в «${category}».`);
      return;
    }

    // 4. Новый клиент: "клиент Азамат цель сушка 10 тренировок"
    if (lower.startsWith('клиент ')) {
      const rest = text.slice(7).trim();
      const parts = rest.split(/\s+/);
      const name = parts[0] || 'Клиент';
      const numMatch = rest.match(/(\d+)\s*(?:трен|зан|блок)/i);
      const sessionsLeft = numMatch ? parseInt(numMatch[1], 10) : 10;
      setClients((prev) => [{ id: String(Date.now()), name, goal: rest, sessionsLeft, note: '' }, ...prev]);
      reply(`Добавил клиента ${name} (остаток: ${sessionsLeft} трен.).`);
      return;
    }

    reply('Не совсем понял формат. Попробуй начать со слова: «Пришло...», «Потратил...», «Задача...», «Клиент...» или «1ПМ 130 на 10».');
  };

  const totalIncome = txs.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
  const totalExpense = txs.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);

  const exportBackup = () => {
    const blob = new Blob([JSON.stringify({ txs, tasks, clients }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `coach-assistant-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  };

  return (
    <div className="flex flex-col h-screen max-w-md mx-auto bg-zinc-950 text-zinc-100">
      {/* Шапка */}
      <header className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between bg-zinc-900">
        <div>
          <h1 className="font-bold text-amber-400 text-lg tracking-wide">COACH ASSISTANT</h1>
          <p className="text-xs text-zinc-400">Оффлайн-помощник тренера</p>
        </div>
        <button onClick={exportBackup} className="p-2 rounded-lg bg-zinc-800 text-amber-400" title="Бэкап JSON">
          <Download size={18} />
        </button>
      </header>

      {/* Контент */}
      <main className="flex-1 overflow-y-auto p-4 space-y-3">
        {tab === 'chat' && (
          <div className="space-y-3">
            {messages.map((m) => (
              <div key={m.id} className={`flex flex-col ${m.sender === 'user' ? 'items-end' : 'items-start'}`}>
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm whitespace-pre-line ${
                    m.sender === 'user' ? 'bg-amber-400 text-zinc-950 font-medium' : 'bg-zinc-900 border border-zinc-800 text-zinc-100'
                  }`}
                >
                  {m.text}
                </div>
                <span className="text-[10px] text-zinc-500 mt-1 px-1">{m.time}</span>
              </div>
            ))}
          </div>
        )}

        {tab === 'finance' && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2">
              <div className="bg-zinc-900 p-3 rounded-xl border border-zinc-800">
                <div className="text-xs text-zinc-400">Доход</div>
                <div className="text-sm font-bold text-emerald-400 mt-1">+{totalIncome.toLocaleString()} ₸</div>
              </div>
              <div className="bg-zinc-900 p-3 rounded-xl border border-zinc-800">
                <div className="text-xs text-zinc-400">Расход</div>
                <div className="text-sm font-bold text-rose-400 mt-1">-{totalExpense.toLocaleString()} ₸</div>
              </div>
              <div className="bg-zinc-900 p-3 rounded-xl border border-zinc-800">
                <div className="text-xs text-zinc-400">Баланс</div>
                <div className="text-sm font-bold text-amber-400 mt-1">{(totalIncome - totalExpense).toLocaleString()} ₸</div>
              </div>
            </div>

            <div className="space-y-2">
              <h2 className="text-xs uppercase tracking-wider text-zinc-400">Операции ({txs.length})</h2>
              {txs.length === 0 && <p className="text-sm text-zinc-500">Пока пусто. Напиши в чат: «Пришло 20000 за тренировку».</p>}
              {txs.map((t) => (
                <div key={t.id} className="bg-zinc-900 p-3 rounded-xl border border-zinc-800 flex justify-between items-center">
                  <div>
                    <div className="text-sm font-medium">{t.category}</div>
                    <div className="text-xs text-zinc-400">{t.note} • {t.date}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`font-bold text-sm ${t.type === 'income' ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {t.type === 'income' ? '+' : '-'}{t.amount.toLocaleString()} ₸
                    </span>
                    <button onClick={() => setTxs((prev) => prev.filter((x) => x.id !== t.id))} className="text-zinc-500">
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'coach' && (
          <div className="space-y-3">
            <div className="flex justify-between items-center">
              <h2 className="text-xs uppercase tracking-wider text-zinc-400">Подопечные ({clients.length})</h2>
              <button
                onClick={() => {
                  const name = prompt('Имя клиента:');
                  if (name) setClients((prev) => [{ id: String(Date.now()), name, goal: 'Персональные тренировки', sessionsLeft: 10, note: '' }, ...prev]);
                }}
                className="flex items-center gap-1 text-xs bg-amber-400 text-zinc-950 font-semibold px-2.5 py-1.5 rounded-lg"
              >
                <Plus size={14} /> Клиент
              </button>
            </div>
            {clients.length === 0 && <p className="text-sm text-zinc-500">Добавь клиента кнопкой выше или через чат: «Клиент Азамат 10 тренировок».</p>}
            {clients.map((c) => (
              <div key={c.id} className="bg-zinc-900 p-3.5 rounded-xl border border-zinc-800 flex justify-between items-center">
                <div>
                  <div className="font-bold text-base">{c.name}</div>
                  <div className="text-xs text-zinc-400">{c.goal}</div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs bg-zinc-800 px-2.5 py-1 rounded-lg text-amber-400 font-bold">
                    {c.sessionsLeft} тр.
                  </span>
                  <button
                    onClick={() =>
                      setClients((prev) =>
                        prev.map((x) => (x.id === c.id ? { ...x, sessionsLeft: Math.max(0, x.sessionsLeft - 1) } : x))
                      )
                    }
                    className="px-2.5 py-1 bg-emerald-500/20 text-emerald-400 rounded-lg text-xs font-semibold"
                  >
                    -1 тр.
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === 'tasks' && (
          <div className="space-y-2">
            <h2 className="text-xs uppercase tracking-wider text-zinc-400">Задачи ({tasks.filter((t) => !t.done).length})</h2>
            {tasks.length === 0 && <p className="text-sm text-zinc-500">Задач нет. Напиши в чат: «Задача купить креатин».</p>}
            {tasks.map((t) => (
              <div
                key={t.id}
                onClick={() => setTasks((prev) => prev.map((x) => (x.id === t.id ? { ...x, done: !x.done } : x)))}
                className="bg-zinc-900 p-3 rounded-xl border border-zinc-800 flex items-center justify-between cursor-pointer"
              >
                <div className="flex items-center gap-2.5">
                  <div className={`w-5 h-5 rounded flex items-center justify-center ${t.done ? 'bg-amber-400 text-zinc-950' : 'border border-zinc-600'}`}>
                    {t.done && <Check size={14} />}
                  </div>
                  <span className={`text-sm ${t.done ? 'line-through text-zinc-500' : ''}`}>{t.text}</span>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setTasks((prev) => prev.filter((x) => x.id !== t.id));
                  }}
                  className="text-zinc-500"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Поле ввода ассистента */}
      {tab === 'chat' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleCommand(input);
          }}
          className="p-3 bg-zinc-900 border-t border-zinc-800 flex gap-2"
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Напиши задачу, расход, доход или 1ПМ..."
            className="flex-1 bg-zinc-950 border border-zinc-700 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-amber-400"
          />
          <button type="submit" className="bg-amber-400 text-zinc-950 px-4 rounded-xl font-bold flex items-center justify-center">
            <Send size={18} />
          </button>
        </form>
      )}

      {/* Нижняя навигация */}
      <nav className="grid grid-cols-4 bg-zinc-900 border-t border-zinc-800 py-2 text-xs">
        <button onClick={() => setTab('chat')} className={`flex flex-col items-center gap-1 ${tab === 'chat' ? 'text-amber-400' : 'text-zinc-400'}`}>
          <MessageSquare size={18} />
          <span>Чат</span>
        </button>
        <button onClick={() => setTab('finance')} className={`flex flex-col items-center gap-1 ${tab === 'finance' ? 'text-amber-400' : 'text-zinc-400'}`}>
          <Wallet size={18} />
          <span>Финансы</span>
        </button>
        <button onClick={() => setTab('coach')} className={`flex flex-col items-center gap-1 ${tab === 'coach' ? 'text-amber-400' : 'text-zinc-400'}`}>
          <Dumbbell size={18} />
          <span>Тренер</span>
        </button>
        <button onClick={() => setTab('tasks')} className={`flex flex-col items-center gap-1 ${tab === 'tasks' ? 'text-amber-400' : 'text-zinc-400'}`}>
          <CheckSquare size={18} />
          <span>Задачи</span>
        </button>
      </nav>
    </div>
  );
}
