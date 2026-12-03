import React, { useState, useEffect, useMemo, useRef } from 'react';
import { registerPlugin } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import {
  Send,
  Mic,
  MicOff,
  Wallet,
  Dumbbell,
  CheckSquare,
  MessageSquare,
  Download,
  Upload,
  Trash2,
  Plus,
  Check,
  BellRing,
  Tag,
  Timer,
  Calculator,
  Settings,
  Play,
  Pause,
  RotateCcw
} from 'lucide-react';

interface KaspiBridgeInterface {
  popPending(): Promise<{ events: string }>;
  isPermissionGranted(): Promise<{ granted: boolean }>;
  openNotificationSettings(): Promise<void>;
}

const KaspiBridge = registerPlugin<KaspiBridgeInterface>('KaspiBridge');

type TxType = 'income' | 'expense';
type PeriodFilter = 'day' | 'week' | 'month' | 'year' | 'all';

interface Transaction {
  id: string;
  type: TxType;
  amount: number;
  category: string;
  note: string;
  date: string;
  ts: number;
  uncategorized?: boolean;
  source?: 'manual' | 'chat' | 'kaspi_notif';
}

interface TaskItem {
  id: string;
  text: string;
  done: boolean;
  priority?: 'normal' | 'high';
  remindAt?: string;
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

const STORAGE_KEY = 'coach_assistant_v3';

const INCOME_CATEGORIES = ['Персоналки', 'Онлайн-ведение', 'Замеры', 'Магазин / Питание', 'Прочее'];
const EXPENSE_CATEGORIES = ['Питание', 'Спортпит', 'Авто', 'Зал / Инвентарь', 'Семья / Личное', 'Налоги / ИП', 'Прочее'];

export default function App() {
  const [tab, setTab] = useState<'chat' | 'finance' | 'coach' | 'tasks'>('chat');
  const [period, setPeriod] = useState<PeriodFilter>('month');
  const [taskFilter, setTaskFilter] = useState<'active' | 'done'>('active');
  const [coachSubTab, setCoachSubTab] = useState<'clients' | 'tools'>('clients');
  const [input, setInput] = useState('');
  const [listening, setListening] = useState(false);
  const [notifAccess, setNotifAccess] = useState<boolean | null>(null);

  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      id: '1',
      sender: 'bot',
      text: 'Привет! Можешь писать или диктовать голосом:\n• «Скинули 25к за блок»\n• «Потратил 4200 питание»\n• «Напомни через 45 мин проверить смену»\n• «1пм 130 на 10»\n• «Клиент Азамат 10 тренировок»',
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    }
  ]);
  const [txs, setTxs] = useState<Transaction[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [clients, setClients] = useState<ClientItem[]>([]);

  // Калькуляторы и таймер тренера
  const [rmWeight, setRmWeight] = useState('130');
  const [rmReps, setRmReps] = useState('10');
  const [kbjuWeight, setKbjuWeight] = useState('95');
  const [kbjuGoal, setKbjuGoal] = useState<'cut' | 'maintain' | 'bulk'>('cut');
  const [timerSec, setTimerSec] = useState(90);
  const [timerLeft, setTimerLeft] = useState(90);
  const [timerRunning, setTimerRunning] = useState(false);

  const recognitionRef = useRef<any>(null);

  // Загрузка локальной базы
  useEffect(() => {
    const raw =
      localStorage.getItem(STORAGE_KEY) ||
      localStorage.getItem('coach_assistant_v2') ||
      localStorage.getItem('coach_assistant_v1');
    if (raw) {
      try {
        const data = JSON.parse(raw);
        if (data.messages) setMessages(data.messages);
        if (data.txs) setTxs(data.txs.map((t: any) => ({ ...t, ts: t.ts || Date.now() })));
        if (data.tasks) setTasks(data.tasks);
        if (data.clients) setClients(data.clients);
      } catch {}
    }
  }, []);

  // Сохранение локальной базы
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ messages, txs, tasks, clients }));
  }, [messages, txs, tasks, clients]);

  // Запрос прав на локальные уведомления и синхронизация перехваченных пушей Kaspi
  useEffect(() => {
    LocalNotifications.requestPermissions().catch(() => {});

    const syncKaspi = async () => {
      try {
        const perm = await KaspiBridge.isPermissionGranted();
        setNotifAccess(perm.granted);

        const res = await KaspiBridge.popPending();
        const events = JSON.parse(res.events || '[]');
        if (Array.isArray(events) && events.length > 0) {
          setTxs((prev) => {
            const existingIds = new Set(prev.map((x) => x.id));
            const incoming: Transaction[] = events
              .filter((ev: any) => !existingIds.has(String(ev.id)))
              .map((ev: any) => ({
                id: String(ev.id),
                type: ev.type === 'income' ? 'income' : 'expense',
                amount: Number(ev.amount) || 0,
                category: 'Без категории',
                note: ev.note || 'Kaspi уведомление',
                date: new Date(ev.ts || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                ts: Number(ev.ts) || Date.now(),
                uncategorized: true,
                source: 'kaspi_notif'
              }));
            return incoming.length > 0 ? [...incoming, ...prev] : prev;
          });
        }
      } catch {}
    };

    syncKaspi();
    const interval = setInterval(syncKaspi, 4000);
    return () => clearInterval(interval);
  }, []);

  // Таймер отдыха
  useEffect(() => {
    if (!timerRunning) return;
    const id = setInterval(() => {
      setTimerLeft((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          LocalNotifications.schedule({
            notifications: [
              {
                id: Math.floor(Math.random() * 100000),
                title: 'Время отдыха вышло!',
                body: 'Пора на следующий подход 💪',
                schedule: { at: new Date(Date.now() + 200) }
              }
            ]
          }).catch(() => {});
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [timerRunning]);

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

  const scheduleReminder = async (title: string, triggerAt: Date) => {
    try {
      await LocalNotifications.schedule({
        notifications: [
          {
            id: Math.floor(Math.random() * 1000000),
            title: 'Напоминание тренера',
            body: title,
            schedule: { at: triggerAt }
          }
        ]
      });
    } catch {}
  };

  const parseAmount = (text: string): number | null => {
    const kMatch = text.match(/(\d+(?:[.,]\d+)?)\s*к\b/i);
    if (kMatch) return Math.round(parseFloat(kMatch[1].replace(',', '.')) * 1000);
    const numMatch = text.match(/(\d[\d\s]{1,9})/);
    if (numMatch) {
      const val = parseInt(numMatch[1].replace(/\s+/g, ''), 10);
      if (!Number.isNaN(val) && val > 0) return val;
    }
    return null;
  };

  const detectCategory = (lower: string, type: TxType): string => {
    if (type === 'income') {
      if (lower.includes('онлайн')) return 'Онлайн-ведение';
      if (lower.includes('замер') || lower.includes('sonka') || lower.includes('весы')) return 'Замеры';
      if (lower.includes('магаз') || lower.includes('еда') || lower.includes('комбо') || lower.includes('донер'))
        return 'Магазин / Питание';
      if (lower.includes('трен') || lower.includes('блок') || lower.includes('перс')) return 'Персоналки';
      return 'Прочее';
    } else {
      if (
        lower.includes('питани') ||
        lower.includes('еда') ||
        lower.includes('продукт') ||
        lower.includes('мяс') ||
        lower.includes('куриц')
      )
        return 'Питание';
      if (lower.includes('спортпит') || lower.includes('протеин') || lower.includes('креатин') || lower.includes('амино'))
        return 'Спортпит';
      if (lower.includes('авто') || lower.includes('бенз') || lower.includes('мойк') || lower.includes('запчаст'))
        return 'Авто';
      if (lower.includes('зал') || lower.includes('инвентар') || lower.includes('форма')) return 'Зал / Инвентарь';
      if (lower.includes('налог') || lower.includes('ип') || lower.includes('kaspi')) return 'Налоги / ИП';
      if (lower.includes('семь') || lower.includes('дом') || lower.includes('дет')) return 'Семья / Личное';
      return 'Прочее';
    }
  };

  const handleCommand = (rawText: string) => {
    const text = rawText.trim();
    if (!text) return;

    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setMessages((prev) => [...prev, { id: String(Date.now()), sender: 'user', text, time: nowTime }]);
    setInput('');

    const lower = text.toLowerCase();

    // 1. Калькулятор 1ПМ
    const rmMatch = lower.match(/(?:1пм|максимум|жим|присед|тяга)\s*(\d+(?:[.,]\d+)?)\s*(?:на|х|x|\*|\s)\s*(\d+)/);
    if (rmMatch) {
      const w = parseFloat(rmMatch[1].replace(',', '.'));
      const r = parseInt(rmMatch[2], 10);
      const oneRm = Math.round(w * (1 + r / 30));
      reply(
        `Расчётный 1ПМ: ~${oneRm} кг (от ${w} кг × ${r}).\n90%: ${Math.round(oneRm * 0.9)} кг | 85%: ${Math.round(
          oneRm * 0.85
        )} кг | 75%: ${Math.round(oneRm * 0.75)} кг`
      );
      return;
    }

    // 2. Задача / напоминание со временем ("через 30 мин" или "в 18:30")
    if (/^(?:задача|напомни|купить|сделать|записать)\b/i.test(lower)) {
      const isHigh = /(?:срочн|важн|сегодня|завтра)/.test(lower);
      const cleanTask = text.replace(/^(?:задача|напомни)\s*[:\-]?\s*/i, '');

      let remindLabel: string | undefined;
      const inMinMatch = lower.match(/через\s+(\d+)\s*(?:мин|м\b)/);
      const inHourMatch = lower.match(/через\s+(\d+)\s*(?:час|ч\b)/);
      const atTimeMatch = lower.match(/\bв\s+(\d{1,2})[:.](\d{2})/);

      if (inMinMatch) {
        const mins = parseInt(inMinMatch[1], 10);
        const dt = new Date(Date.now() + mins * 60 * 1000);
        remindLabel = dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        scheduleReminder(cleanTask, dt);
      } else if (inHourMatch) {
        const hrs = parseInt(inHourMatch[1], 10);
        const dt = new Date(Date.now() + hrs * 3600 * 1000);
        remindLabel = dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        scheduleReminder(cleanTask, dt);
      } else if (atTimeMatch) {
        const hh = parseInt(atTimeMatch[1], 10);
        const mm = parseInt(atTimeMatch[2], 10);
        const dt = new Date();
        dt.setHours(hh, mm, 0, 0);
        if (dt.getTime() <= Date.now()) dt.setDate(dt.getDate() + 1);
        remindLabel = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
        scheduleReminder(cleanTask, dt);
      }

      setTasks((prev) => [
        {
          id: String(Date.now()),
          text: cleanTask,
          done: false,
          priority: isHigh ? 'high' : 'normal',
          remindAt: remindLabel,
          createdAt: new Date().toLocaleDateString()
        },
        ...prev
      ]);
      reply(
        `Задача записана: «${cleanTask}»${remindLabel ? ` • пуш в ${remindLabel}` : ''}${isHigh ? ' (важно)' : ''}.`
      );
      return;
    }

    // 3. Финансы
    const amount = parseAmount(lower);
    const isIncome = /(?:пришло|доход|оплатил|перевел|перевёл|скинули|заработал|приход|\+)/.test(lower);
    const isExpense = /(?:потратил|расход|купил|взял|оплата|списание|минус|\-)/.test(lower);

    if (amount && (isIncome || isExpense)) {
      const type: TxType = isIncome ? 'income' : 'expense';
      const category = detectCategory(lower, type);
      const now = Date.now();
      setTxs((prev) => [
        {
          id: String(now),
          type,
          amount,
          category,
          note: text,
          date: new Date(now).toLocaleDateString(),
          ts: now,
          source: 'chat'
        },
        ...prev
      ]);
      reply(`${type === 'income' ? 'Доход' : 'Расход'} ${amount.toLocaleString()} ₸ → «${category}».`);
      return;
    }

    // 4. Клиент
    if (lower.startsWith('клиент ')) {
      const rest = text.slice(7).trim();
      const parts = rest.split(/\s+/);
      const name = parts[0] || 'Клиент';
      const numMatch = rest.match(/(\d+)\s*(?:трен|зан|блок)/i);
      const sessionsLeft = numMatch ? parseInt(numMatch[1], 10) : 10;
      setClients((prev) => [{ id: String(Date.now()), name, goal: rest, sessionsLeft, note: '' }, ...prev]);
      reply(`Клиент ${name} добавлен (остаток: ${sessionsLeft} тр.).`);
      return;
    }

    reply(
      'Попробуй команду: «Скинули 20к за блок», «Потратил 3500 еда», «Напомни через 30 мин звонок», «Клиент Азамат 10 тренировок» или «1пм 130 на 10».'
    );
  };

  // Голосовой ввод через Web Speech API
  const toggleVoice = () => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      reply('Голосовой ввод не поддерживается в этом WebView — используй микрофон на клавиатуре Gboard/Samsung.');
      return;
    }

    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const rec = new SpeechRecognition();
    rec.lang = 'ru-RU';
    rec.interimResults = false;
    rec.maxAlternatives = 1;

    rec.onstart = () => setListening(true);
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    rec.onresult = (event: any) => {
      const spoken = event.results?.[0]?.[0]?.transcript;
      if (spoken) handleCommand(spoken);
    };

    recognitionRef.current = rec;
    rec.start();
  };

  const assignCategory = (txId: string, category: string) => {
    setTxs((prev) => prev.map((t) => (t.id === txId ? { ...t, category, uncategorized: false } : t)));
  };

  const filteredTxs = useMemo(() => {
    const now = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;
    if (period === 'all') return txs;
    if (period === 'day') return txs.filter((t) => now - t.ts <= dayMs);
    if (period === 'week') return txs.filter((t) => now - t.ts <= 7 * dayMs);
    if (period === 'month') return txs.filter((t) => now - t.ts <= 30 * dayMs);
    if (period === 'year') return txs.filter((t) => now - t.ts <= 365 * dayMs);
    return txs;
  }, [txs, period]);

  const uncategorizedTxs = txs.filter((t) => t.uncategorized);
  const categorizedFiltered = filteredTxs.filter((t) => !t.uncategorized);

  const totalIncome = categorizedFiltered.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
  const totalExpense = categorizedFiltered.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);

  const categoryBreakdown = useMemo(() => {
    const map: Record<string, { type: TxType; sum: number }> = {};
    for (const item of categorizedFiltered) {
      const key = `${item.type}:${item.category}`;
      if (!map[key]) map[key] = { type: item.type, sum: 0 };
      map[key].sum += item.amount;
    }
    return Object.entries(map)
      .map(([key, val]) => ({
        name: key.split(':')[1],
        type: val.type,
        sum: val.sum
      }))
      .sort((a, b) => b.sum - a.sum);
  }, [categorizedFiltered]);

  const exportBackup = () => {
    const blob = new Blob([JSON.stringify({ messages, txs, tasks, clients }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `coach-assistant-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  };

  const importBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (Array.isArray(parsed.txs)) setTxs(parsed.txs);
        if (Array.isArray(parsed.tasks)) setTasks(parsed.tasks);
        if (Array.isArray(parsed.clients)) setClients(parsed.clients);
        if (Array.isArray(parsed.messages)) setMessages(parsed.messages);
        reply('База успешно восстановлена из JSON.');
      } catch {
        reply('Не удалось прочитать файл бэкапа.');
      }
    };
    reader.readAsText(file);
  };

  // Расчёт 1ПМ и КБЖУ для блока инструментов
  const calc1RM = useMemo(() => {
    const w = parseFloat(rmWeight) || 0;
    const r = parseInt(rmReps, 10) || 1;
    return Math.round(w * (1 + r / 30));
  }, [rmWeight, rmReps]);

  const calcKBJU = useMemo(() => {
    const w = parseFloat(kbjuWeight) || 80;
    const baseKcal = w * 31;
    const kcal = Math.round(kbjuGoal === 'cut' ? baseKcal * 0.8 : kbjuGoal === 'bulk' ? baseKcal * 1.15 : baseKcal);
    const protein = Math.round(w * 2.2);
    const fat = Math.round(w * 0.9);
    const carbs = Math.max(50, Math.round((kcal - protein * 4 - fat * 9) / 4));
    return { kcal, protein, fat, carbs };
  }, [kbjuWeight, kbjuGoal]);

  const visibleTasks = tasks.filter((t) => (taskFilter === 'active' ? !t.done : t.done));

  return (
    <div className="flex flex-col h-screen max-w-md mx-auto bg-zinc-950 text-zinc-100">
      {/* Шапка */}
      <header className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between bg-zinc-900">
        <div>
          <h1 className="font-bold text-amber-400 text-lg tracking-wide">COACH ASSISTANT</h1>
          <p className="text-xs text-zinc-400">Оффлайн • Kaspi • Тренер</p>
        </div>
        <div className="flex items-center gap-2">
          <label className="p-2 rounded-lg bg-zinc-800 text-zinc-300 cursor-pointer" title="Импорт JSON">
            <Upload size={18} />
            <input type="file" accept="application/json" onChange={importBackup} className="hidden" />
          </label>
          <button onClick={exportBackup} className="p-2 rounded-lg bg-zinc-800 text-amber-400" title="Экспорт JSON">
            <Download size={18} />
          </button>
        </div>
      </header>

      {/* Контент */}
      <main className="flex-1 overflow-y-auto p-4 space-y-4">
        {tab === 'chat' && (
          <div className="space-y-3">
            {messages.map((m) => (
              <div key={m.id} className={`flex flex-col ${m.sender === 'user' ? 'items-end' : 'items-start'}`}>
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm whitespace-pre-line ${
                    m.sender === 'user'
                      ? 'bg-amber-400 text-zinc-950 font-medium'
                      : 'bg-zinc-900 border border-zinc-800 text-zinc-100'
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
            {/* Статус перехвата уведомлений Kaspi */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3 flex items-center justify-between">
              <div>
                <div className="text-xs font-semibold text-zinc-200">Авточтение пушей Kaspi из шторки</div>
                <div className="text-[11px] text-zinc-400">
                  {notifAccess ? 'Активно — списания ловятся в фоне' : 'Нужно разрешить доступ к уведомлениям'}
                </div>
              </div>
              <button
                onClick={() => KaspiBridge.openNotificationSettings().catch(() => {})}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 ${
                  notifAccess ? 'bg-emerald-500/20 text-emerald-400' : 'bg-amber-400 text-zinc-950'
                }`}
              >
                <Settings size={13} />
                {notifAccess ? 'Включено' : 'Включить'}
              </button>
            </div>

            {/* Фильтр периода */}
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {(
                [
                  ['day', 'День'],
                  ['week', 'Неделя'],
                  ['month', 'Месяц'],
                  ['year', 'Год'],
                  ['all', 'Всё']
                ] as [PeriodFilter, string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => setPeriod(key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                    period === key ? 'bg-amber-400 text-zinc-950' : 'bg-zinc-900 text-zinc-400 border border-zinc-800'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Сводка */}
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

            {/* Очередь Без категории */}
            <div className="bg-zinc-900/90 border border-amber-500/30 rounded-xl p-3 space-y-2.5">
              <div className="flex items-center gap-1.5 text-amber-400 font-semibold text-xs uppercase tracking-wider">
                <BellRing size={14} />
                <span>Без категории ({uncategorizedTxs.length})</span>
              </div>

              {uncategorizedTxs.length === 0 && (
                <p className="text-xs text-zinc-500">
                  Новых неразобранных пушей Kaspi нет. После оплаты картой здесь появится сумма для выбора категории в один тап.
                </p>
              )}

              {uncategorizedTxs.map((item) => {
                const cats = item.type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
                return (
                  <div key={item.id} className="bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 space-y-2">
                    <div className="flex justify-between items-start gap-2">
                      <div>
                        <div className="text-xs text-zinc-300">{item.note}</div>
                        <div className="text-[11px] text-zinc-500">{item.date}</div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={`font-bold text-sm ${item.type === 'income' ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {item.type === 'income' ? '+' : '-'}
                          {item.amount.toLocaleString()} ₸
                        </span>
                        <button onClick={() => setTxs((prev) => prev.filter((x) => x.id !== item.id))} className="text-zinc-500">
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {cats.map((c) => (
                        <button
                          key={c}
                          onClick={() => assignCategory(item.id, c)}
                          className="text-[11px] px-2 py-1 rounded bg-zinc-800 text-zinc-200 hover:bg-amber-400 hover:text-zinc-950 font-medium flex items-center gap-1"
                        >
                          <Tag size={10} /> {c}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Разбивка по категориям */}
            {categoryBreakdown.length > 0 && (
              <div className="bg-zinc-900 p-3 rounded-xl border border-zinc-800 space-y-2">
                <div className="text-xs uppercase tracking-wider text-zinc-400">По категориям за период</div>
                {categoryBreakdown.map((cb) => (
                  <div
                    key={`${cb.type}-${cb.name}`}
                    className="flex justify-between text-xs py-1 border-b border-zinc-800/70 last:border-none"
                  >
                    <span className="text-zinc-300">{cb.name}</span>
                    <span className={cb.type === 'income' ? 'text-emerald-400 font-semibold' : 'text-rose-400 font-semibold'}>
                      {cb.type === 'income' ? '+' : '-'}
                      {cb.sum.toLocaleString()} ₸
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* Лента операций */}
            <div className="space-y-2">
              <h2 className="text-xs uppercase tracking-wider text-zinc-400">Операции ({categorizedFiltered.length})</h2>
              {categorizedFiltered.map((t) => (
                <div key={t.id} className="bg-zinc-900 p-3 rounded-xl border border-zinc-800 flex justify-between items-center">
                  <div>
                    <div className="text-sm font-medium">{t.category}</div>
                    <div className="text-xs text-zinc-400">
                      {t.note} • {t.date}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`font-bold text-sm ${t.type === 'income' ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {t.type === 'income' ? '+' : '-'}
                      {t.amount.toLocaleString()} ₸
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
          <div className="space-y-4">
            {/* Переключатель Клиенты / Инструменты */}
            <div className="grid grid-cols-2 gap-2 bg-zinc-900 p-1 rounded-xl border border-zinc-800">
              <button
                onClick={() => setCoachSubTab('clients')}
                className={`py-1.5 rounded-lg text-xs font-semibold ${
                  coachSubTab === 'clients' ? 'bg-amber-400 text-zinc-950' : 'text-zinc-400'
                }`}
              >
                Клиенты ({clients.length})
              </button>
              <button
                onClick={() => setCoachSubTab('tools')}
                className={`py-1.5 rounded-lg text-xs font-semibold ${
                  coachSubTab === 'tools' ? 'bg-amber-400 text-zinc-950' : 'text-zinc-400'
                }`}
              >
                1ПМ • КБЖУ • Таймер
              </button>
            </div>

            {coachSubTab === 'clients' && (
              <div className="space-y-3">
                <div className="flex justify-between items-center">
                  <h2 className="text-xs uppercase tracking-wider text-zinc-400">Подопечные</h2>
                  <button
                    onClick={() => {
                      const name = prompt('Имя клиента:');
                      if (!name) return;
                      const goal = prompt('Цель / заметка (например: жим / сушка):') || 'Персональные тренировки';
                      setClients((prev) => [{ id: String(Date.now()), name, goal, sessionsLeft: 10, note: '' }, ...prev]);
                    }}
                    className="flex items-center gap-1 text-xs bg-amber-400 text-zinc-950 font-semibold px-2.5 py-1.5 rounded-lg"
                  >
                    <Plus size={14} /> Клиент
                  </button>
                </div>

                {clients.length === 0 && (
                  <p className="text-sm text-zinc-500">Добавь клиента кнопкой выше или через чат: «Клиент Азамат 10 тренировок».</p>
                )}

                {clients.map((c) => (
                  <div key={c.id} className="bg-zinc-900 p-3.5 rounded-xl border border-zinc-800 space-y-2">
                    <div className="flex justify-between items-center">
                      <div>
                        <div className="font-bold text-base">{c.name}</div>
                        <div className="text-xs text-zinc-400">{c.goal}</div>
                      </div>
                      <span className="text-xs bg-zinc-800 px-2.5 py-1 rounded-lg text-amber-400 font-bold">
                        {c.sessionsLeft} тр.
                      </span>
                    </div>
                    <div className="flex items-center justify-between pt-1 border-t border-zinc-800/80">
                      <div className="flex gap-1.5">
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
                        <button
                          onClick={() =>
                            setClients((prev) =>
                              prev.map((x) => (x.id === c.id ? { ...x, sessionsLeft: x.sessionsLeft + 10 } : x))
                            )
                          }
                          className="px-2.5 py-1 bg-zinc-800 text-amber-300 rounded-lg text-xs font-semibold"
                        >
                          +10 блок
                        </button>
                      </div>
                      <button
                        onClick={() => setClients((prev) => prev.filter((x) => x.id !== c.id))}
                        className="text-zinc-500"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {coachSubTab === 'tools' && (
              <div className="space-y-4">
                {/* Таймер отдыха */}
                <div className="bg-zinc-900 p-3.5 rounded-xl border border-zinc-800 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs uppercase tracking-wider text-amber-400 font-semibold flex items-center gap-1.5">
                      <Timer size={14} /> Таймер отдыха
                    </span>
                    <div className="flex gap-1">
                      {[60, 90, 120, 180].map((s) => (
                        <button
                          key={s}
                          onClick={() => {
                            setTimerRunning(false);
                            setTimerSec(s);
                            setTimerLeft(s);
                          }}
                          className="text-[11px] px-2 py-0.5 rounded bg-zinc-800 text-zinc-300"
                        >
                          {s}с
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center justify-between">
                    <div className="text-3xl font-black text-zinc-100 tabular-nums">
                      {Math.floor(timerLeft / 60)}:{String(timerLeft % 60).padStart(2, '0')}
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => setTimerRunning((r) => !r)}
                        className="px-3.5 py-2 rounded-lg bg-amber-400 text-zinc-950 font-bold flex items-center gap-1 text-xs"
                      >
                        {timerRunning ? <Pause size={15} /> : <Play size={15} />}
                        {timerRunning ? 'Пауза' : 'Старт'}
                      </button>
                      <button
                        onClick={() => {
                          setTimerRunning(false);
                          setTimerLeft(timerSec);
                        }}
                        className="p-2 rounded-lg bg-zinc-800 text-zinc-300"
                      >
                        <RotateCcw size={15} />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Калькулятор 1ПМ */}
                <div className="bg-zinc-900 p-3.5 rounded-xl border border-zinc-800 space-y-2.5">
                  <div className="text-xs uppercase tracking-wider text-amber-400 font-semibold flex items-center gap-1.5">
                    <Calculator size={14} /> Калькулятор 1ПМ (Эпли)
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[11px] text-zinc-400">Вес (кг)</label>
                      <input
                        type="number"
                        value={rmWeight}
                        onChange={(e) => setRmWeight(e.target.value)}
                        className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-zinc-400">Повторения</label>
                      <input
                        type="number"
                        value={rmReps}
                        onChange={(e) => setRmReps(e.target.value)}
                        className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-sm"
                      />
                    </div>
                  </div>
                  <div className="bg-zinc-950 p-2.5 rounded-lg text-xs flex justify-between items-center">
                    <span>
                      1ПМ: <strong className="text-amber-400 text-sm">{calc1RM} кг</strong>
                    </span>
                    <span className="text-zinc-400">
                      90%: {Math.round(calc1RM * 0.9)} | 80%: {Math.round(calc1RM * 0.8)} | 70%: {Math.round(calc1RM * 0.7)}
                    </span>
                  </div>
                </div>

                {/* Калькулятор КБЖУ */}
                <div className="bg-zinc-900 p-3.5 rounded-xl border border-zinc-800 space-y-2.5">
                  <div className="text-xs uppercase tracking-wider text-amber-400 font-semibold">Быстрый расчёт КБЖУ</div>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      value={kbjuWeight}
                      onChange={(e) => setKbjuWeight(e.target.value)}
                      placeholder="Вес кг"
                      className="w-24 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-sm"
                    />
                    <div className="flex-1 grid grid-cols-3 gap-1">
                      {(
                        [
                          ['cut', 'Сушка'],
                          ['maintain', 'Баланс'],
                          ['bulk', 'Масса']
                        ] as ['cut' | 'maintain' | 'bulk', string][]
                      ).map(([k, lbl]) => (
                        <button
                          key={k}
                          onClick={() => setKbjuGoal(k)}
                          className={`rounded-lg text-xs font-semibold ${
                            kbjuGoal === k ? 'bg-amber-400 text-zinc-950' : 'bg-zinc-800 text-zinc-300'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5 text-center bg-zinc-950 p-2 rounded-lg text-xs">
                    <div>
                      <div className="text-zinc-500 text-[10px]">Ккал</div>
                      <div className="font-bold text-amber-400">{calcKBJU.kcal}</div>
                    </div>
                    <div>
                      <div className="text-zinc-500 text-[10px]">Белки</div>
                      <div className="font-bold">{calcKBJU.protein} г</div>
                    </div>
                    <div>
                      <div className="text-zinc-500 text-[10px]">Жиры</div>
                      <div className="font-bold">{calcKBJU.fat} г</div>
                    </div>
                    <div>
                      <div className="text-zinc-500 text-[10px]">Углев.</div>
                      <div className="font-bold">{calcKBJU.carbs} г</div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'tasks' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2 bg-zinc-900 p-1 rounded-xl border border-zinc-800">
              <button
                onClick={() => setTaskFilter('active')}
                className={`py-1.5 rounded-lg text-xs font-semibold ${
                  taskFilter === 'active' ? 'bg-amber-400 text-zinc-950' : 'text-zinc-400'
                }`}
              >
                Активные ({tasks.filter((t) => !t.done).length})
              </button>
              <button
                onClick={() => setTaskFilter('done')}
                className={`py-1.5 rounded-lg text-xs font-semibold ${
                  taskFilter === 'done' ? 'bg-amber-400 text-zinc-950' : 'text-zinc-400'
                }`}
              >
                Выполненные ({tasks.filter((t) => t.done).length})
              </button>
            </div>

            {visibleTasks.length === 0 && (
              <p className="text-sm text-zinc-500">
                {taskFilter === 'active' ? 'Активных задач нет. Напиши или продиктуй в чате.' : 'Выполненных задач пока нет.'}
              </p>
            )}

            {visibleTasks.map((t) => (
              <div
                key={t.id}
                onClick={() => setTasks((prev) => prev.map((x) => (x.id === t.id ? { ...x, done: !x.done } : x)))}
                className="bg-zinc-900 p-3 rounded-xl border border-zinc-800 flex items-center justify-between cursor-pointer"
              >
                <div className="flex items-center gap-2.5">
                  <div
                    className={`w-5 h-5 rounded flex items-center justify-center ${
                      t.done ? 'bg-amber-400 text-zinc-950' : 'border border-zinc-600'
                    }`}
                  >
                    {t.done && <Check size={14} />}
                  </div>
                  <div>
                    <div className={`text-sm ${t.done ? 'line-through text-zinc-500' : ''}`}>{t.text}</div>
                    <div className="flex gap-2 mt-0.5">
                      {t.remindAt && <span className="text-[10px] text-amber-400">Пуш: {t.remindAt}</span>}
                      {t.priority === 'high' && !t.done && (
                        <span className="text-[10px] text-rose-400 font-semibold">ВАЖНО</span>
                      )}
                    </div>
                  </div>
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

      {/* Поле ввода с голосовым микрофоном */}
      {tab === 'chat' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleCommand(input);
          }}
          className="p-3 bg-zinc-900 border-t border-zinc-800 flex gap-2"
        >
          <button
            type="button"
            onClick={toggleVoice}
            className={`px-3 rounded-xl flex items-center justify-center ${
              listening ? 'bg-rose-500 text-white animate-pulse' : 'bg-zinc-800 text-amber-400'
            }`}
            title="Голосовой ввод"
          >
            {listening ? <MicOff size={18} /> : <Mic size={18} />}
          </button>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={listening ? 'Слушаю...' : 'Напиши или надиктуй...'}
            className="flex-1 bg-zinc-950 border border-zinc-700 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-amber-400"
          />
          <button type="submit" className="bg-amber-400 text-zinc-950 px-4 rounded-xl font-bold flex items-center justify-center">
            <Send size={18} />
          </button>
        </form>
      )}

      {/* Нижняя навигация */}
      <nav className="grid grid-cols-4 bg-zinc-900 border-t border-zinc-800 py-2 text-xs">
        <button
          onClick={() => setTab('chat')}
          className={`flex flex-col items-center gap-1 ${tab === 'chat' ? 'text-amber-400' : 'text-zinc-400'}`}
        >
          <MessageSquare size={18} />
          <span>Чат</span>
        </button>
        <button
          onClick={() => setTab('finance')}
          className={`flex flex-col items-center gap-1 relative ${tab === 'finance' ? 'text-amber-400' : 'text-zinc-400'}`}
        >
          <Wallet size={18} />
          <span>Финансы</span>
          {uncategorizedTxs.length > 0 && <span className="absolute top-0 right-5 w-2 h-2 rounded-full bg-amber-400" />}
        </button>
        <button
          onClick={() => setTab('coach')}
          className={`flex flex-col items-center gap-1 ${tab === 'coach' ? 'text-amber-400' : 'text-zinc-400'}`}
        >
          <Dumbbell size={18} />
          <span>Тренер</span>
        </button>
        <button
          onClick={() => setTab('tasks')}
          className={`flex flex-col items-center gap-1 ${tab === 'tasks' ? 'text-amber-400' : 'text-zinc-400'}`}
        >
          <CheckSquare size={18} />
          <span>Задачи</span>
        </button>
      </nav>
    </div>
  );
}
