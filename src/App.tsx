import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@primer/react-brand/esm'
import {
  BellIcon,
  CheckCircleIcon,
  CheckIcon,
  ClockIcon,
  GearIcon,
  HistoryIcon,
  MoonIcon,
  PauseIcon,
  PlayIcon,
  PlusIcon,
  SkipIcon,
  SparkleIcon,
  SunIcon,
  TasklistIcon,
  TrashIcon,
  XIcon,
} from '@primer/octicons-react'
import { defineSound } from '@web-kits/audio'

type Mode = 'focus' | 'shortBreak' | 'longBreak'
type ColorMode = 'light' | 'dark'
type Task = { id: string; title: string; pomodoros: number; done: boolean }
type Settings = {
  focus: number
  shortBreak: number
  longBreak: number
  longBreakEvery: number
  autoStartBreaks: boolean
  autoStartFocus: boolean
  sound: boolean
}
type SavedState = {
  mode: Mode
  secondsLeft: number
  endAt: number | null
  completed: number
  sessionsToday: number
  tasks: Task[]
  activeTaskId: string | null
  settings: Settings
}

const STORAGE_KEY = 'primer-pomodoro-v1'
const LEGACY_STORAGE_KEY = 'focus-garden-v1'
const DEFAULT_SETTINGS: Settings = {
  focus: 25,
  shortBreak: 5,
  longBreak: 15,
  longBreakEvery: 4,
  autoStartBreaks: false,
  autoStartFocus: false,
  sound: true,
}
const DEFAULT_STATE: SavedState = {
  mode: 'focus',
  secondsLeft: 25 * 60,
  endAt: null,
  completed: 0,
  sessionsToday: 0,
  tasks: [
    { id: 'first', title: 'Plan the day', pomodoros: 0, done: false },
    { id: 'second', title: 'Review priorities', pomodoros: 0, done: false },
  ],
  activeTaskId: 'first',
  settings: DEFAULT_SETTINGS,
}

const modeNames: Record<Mode, string> = {
  focus: 'Focus time',
  shortBreak: 'Short break',
  longBreak: 'Long break',
}
const modeDurations: Record<Mode, keyof Pick<Settings, 'focus' | 'shortBreak' | 'longBreak'>> = {
  focus: 'focus',
  shortBreak: 'shortBreak',
  longBreak: 'longBreak',
}

function readSavedState(): SavedState {
  const saved = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(LEGACY_STORAGE_KEY)
  if (saved) {
    let parsed: Partial<SavedState>
    try {
      parsed = JSON.parse(saved) as Partial<SavedState>
    } catch (error) {
      if (error instanceof SyntaxError) return DEFAULT_STATE
      throw error
    }
    const settings = { ...DEFAULT_SETTINGS, ...parsed.settings }
    const mode = parsed.mode && modeNames[parsed.mode] ? parsed.mode : 'focus'
    const secondsLeft = Math.max(0, Number(parsed.secondsLeft) || settings[modeDurations[mode]] * 60)
    const endAt = typeof parsed.endAt === 'number' ? parsed.endAt : null
    return {
      ...DEFAULT_STATE,
      ...parsed,
      mode,
      settings,
      secondsLeft: endAt ? Math.max(0, Math.ceil((endAt - Date.now()) / 1000)) : secondsLeft,
      endAt: endAt && endAt > Date.now() ? endAt : null,
      tasks: Array.isArray(parsed.tasks)
        ? parsed.tasks.map((task) => ({
            ...task,
            title: task.title === 'Planejar o dia'
              ? 'Plan the day'
              : task.title === 'Revisar as prioridades'
                ? 'Review priorities'
                : task.title,
          }))
        : DEFAULT_STATE.tasks,
    }
  }
  return DEFAULT_STATE
}

function formatTime(seconds: number) {
  const minutes = Math.floor(seconds / 60).toString().padStart(2, '0')
  const remainder = (seconds % 60).toString().padStart(2, '0')
  return `${minutes}:${remainder}`
}

const sounds = {
  interaction: defineSound({
    source: { type: 'sine', frequency: { start: 520, end: 390 } },
    envelope: { attack: 0.002, decay: 0.045 },
    gain: 0.06,
  }),
  selection: defineSound({
    source: { type: 'sine', frequency: { start: 480, end: 620 } },
    envelope: { attack: 0.002, decay: 0.06 },
    gain: 0.055,
  }),
  completion: defineSound({
    source: { type: 'sine', frequency: { start: 660, end: 880 } },
    envelope: { attack: 0.02, decay: 0.28 },
    gain: 0.12,
  }),
}

const iconComponents = {
  leaf: SparkleIcon,
  settings: GearIcon,
  play: PlayIcon,
  pause: PauseIcon,
  reset: HistoryIcon,
  skip: SkipIcon,
  plus: PlusIcon,
  check: CheckIcon,
  trash: TrashIcon,
  close: XIcon,
  clock: ClockIcon,
  sun: SunIcon,
  moon: MoonIcon,
  plant: SparkleIcon,
  bell: BellIcon,
  checkCircle: CheckCircleIcon,
  tasks: TasklistIcon,
}

function Icon({ name, size = 18 }: { name: keyof typeof iconComponents; size?: number }) {
  const Octicon = iconComponents[name]
  return <Octicon size={size} aria-hidden="true" />
}

function App({ colorMode, onToggleColorMode }: { colorMode: ColorMode; onToggleColorMode: () => void }) {
  const [app, setApp] = useState<SavedState>(readSavedState)
  const [isAddingTask, setIsAddingTask] = useState(false)
  const [newTaskTitle, setNewTaskTitle] = useState('')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [draftSettings, setDraftSettings] = useState(app.settings)
  const [toast, setToast] = useState('')
  const [todayKey] = useState(() => new Date().toDateString())
  const settingsDialogRef = useRef<HTMLElement>(null)
  const settingsTriggerRef = useRef<HTMLButtonElement>(null)
  const playInteraction = useCallback((selection = false) => {
    if (app.settings.sound) (selection ? sounds.selection : sounds.interaction)()
  }, [app.settings.sound])
  const openSettings = (trigger: HTMLButtonElement) => {
    settingsTriggerRef.current = trigger
    playInteraction()
    setDraftSettings(app.settings)
    setSettingsOpen(true)
  }

  useEffect(() => {
    if (settingsOpen) {
      settingsDialogRef.current?.querySelector<HTMLButtonElement>('button')?.focus()
      return
    }
    settingsTriggerRef.current?.focus()
  }, [settingsOpen])

  useEffect(() => {
    if (!settingsOpen) return
    const handleDialogKeys = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        playInteraction()
        setSettingsOpen(false)
        return
      }
      if (event.key !== 'Tab') return
      const focusable = settingsDialogRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled])',
      )
      if (!focusable?.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', handleDialogKeys)
    return () => window.removeEventListener('keydown', handleDialogKeys)
  }, [settingsOpen, playInteraction])

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(app))
  }, [app])

  useEffect(() => {
    document.title = `${formatTime(app.secondsLeft)} — ${modeNames[app.mode]} | Primer Pomodoro`
  }, [app.mode, app.secondsLeft])

  const activeTask = app.tasks.find((task) => task.id === app.activeTaskId)
  const finishedCount = app.tasks.filter((task) => task.done).length
  const totalCount = app.tasks.length
  const progress = Math.max(0, Math.min(1, app.secondsLeft / (app.settings[modeDurations[app.mode]] * 60)))
  const circumference = 2 * Math.PI * 105
  const strokeOffset = circumference * (1 - progress)
  const sessionCount = app.completed % app.settings.longBreakEvery

  useEffect(() => {
    if (!app.endAt) return
    const updateTimer = () => {
      const remaining = Math.max(0, Math.ceil((app.endAt! - Date.now()) / 1000))
      setApp((current) => current.secondsLeft === remaining ? current : { ...current, secondsLeft: remaining })
      if (remaining === 0) {
        const nextMode: Mode =
          app.mode === 'focus'
            ? (app.completed + 1) % app.settings.longBreakEvery === 0
              ? 'longBreak'
              : 'shortBreak'
            : 'focus'
        const active = app.mode === 'focus' ? app.tasks.find((task) => task.id === app.activeTaskId) : undefined
        setApp((current) => ({
          ...current,
          mode: nextMode,
          secondsLeft: current.settings[modeDurations[nextMode]] * 60,
          endAt: (app.mode === 'focus' ? current.settings.autoStartBreaks : current.settings.autoStartFocus)
            ? Date.now() + current.settings[modeDurations[nextMode]] * 60 * 1000
            : null,
          completed: app.mode === 'focus' ? current.completed + 1 : current.completed,
          sessionsToday: app.mode === 'focus' ? current.sessionsToday + 1 : current.sessionsToday,
          tasks: active
            ? current.tasks.map((task) =>
                task.id === active.id ? { ...task, pomodoros: task.pomodoros + 1 } : task,
              )
            : current.tasks,
        }))
        if (app.settings.sound) sounds.completion()
        setToast(app.mode === 'focus' ? 'Focus session complete. Time to take a break.' : 'Break complete. Ready to focus?')
      }
    }
    const timer = window.setInterval(updateTimer, 250)
    return () => window.clearInterval(timer)
  }, [app.endAt, app.mode, app.completed, app.activeTaskId, app.tasks, app.settings])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(''), 3800)
    return () => window.clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    const savedDay = localStorage.getItem(`${STORAGE_KEY}-day`) ?? localStorage.getItem(`${LEGACY_STORAGE_KEY}-day`)
    if (savedDay !== todayKey) {
      localStorage.setItem(`${STORAGE_KEY}-day`, todayKey)
      setApp((current) => ({ ...current, sessionsToday: 0 }))
    }
  }, [todayKey])

  const setMode = useCallback((mode: Mode) => {
    setApp((current) => ({
      ...current,
      mode,
      secondsLeft: current.settings[modeDurations[mode]] * 60,
      endAt: null,
    }))
  }, [])

  const startTimer = useCallback(() => {
    setApp((current) => ({
      ...current,
      endAt: Date.now() + current.secondsLeft * 1000,
    }))
  }, [])

  const pauseTimer = useCallback(() => {
    setApp((current) => ({
      ...current,
      secondsLeft: current.endAt ? Math.max(0, Math.ceil((current.endAt - Date.now()) / 1000)) : current.secondsLeft,
      endAt: null,
    }))
  }, [])

  const resetTimer = useCallback(() => {
    setApp((current) => ({
      ...current,
      secondsLeft: current.settings[modeDurations[current.mode]] * 60,
      endAt: null,
    }))
  }, [])

  const skipSession = useCallback(() => {
    setApp((current) => {
      const nextMode: Mode =
        current.mode === 'focus'
          ? (current.completed + 1) % current.settings.longBreakEvery === 0
            ? 'longBreak'
            : 'shortBreak'
          : 'focus'
      return {
        ...current,
        mode: nextMode,
        secondsLeft: current.settings[modeDurations[nextMode]] * 60,
        endAt: null,
      }
    })
  }, [])

  const addTask = () => {
    const title = newTaskTitle.trim()
    if (!title) return
    playInteraction(true)
    const task = { id: crypto.randomUUID(), title, pomodoros: 0, done: false }
    setApp((current) => ({
      ...current,
      tasks: [...current.tasks, task],
      activeTaskId: current.activeTaskId ?? task.id,
    }))
    setNewTaskTitle('')
    setIsAddingTask(false)
  }

  const sortedTasks = useMemo(
    () => [...app.tasks].sort((a, b) => Number(a.done) - Number(b.done)),
    [app.tasks],
  )

  const saveSettings = () => {
    const safeSettings = {
      ...draftSettings,
      focus: Math.max(1, Math.min(120, draftSettings.focus)),
      shortBreak: Math.max(1, Math.min(60, draftSettings.shortBreak)),
      longBreak: Math.max(1, Math.min(90, draftSettings.longBreak)),
      longBreakEvery: Math.max(2, Math.min(8, draftSettings.longBreakEvery)),
    }
    setApp((current) => ({
      ...current,
      settings: safeSettings,
      secondsLeft: current.endAt
        ? current.secondsLeft
        : safeSettings[modeDurations[current.mode]] * 60,
    }))
    setSettingsOpen(false)
  }

  const currentModeCopy = app.mode === 'focus' ? 'One step at a time.' : 'A well-deserved pause.'

  return (
    <div className={`app-shell mode-${app.mode}`}>
      <aside className="sidebar">
        <a className="brand-lockup" href="#timer" aria-label="Primer Pomodoro, home">
          <span className="brand-mark"><Icon name="leaf" size={21} /></span>
          <span>primer<span className="brand-light">pomodoro</span></span>
        </a>

        <div className="workspace-label">YOUR SPACE</div>
        <nav className="side-nav" aria-label="Main navigation">
          <a href="#timer" className="side-link active" onClick={() => playInteraction(true)}><Icon name="clock" /><span>Timer</span></a>
          <a href="#tasks" className="side-link" onClick={() => playInteraction(true)}><Icon name="tasks" /><span>My tasks</span><span className="nav-count">{app.tasks.filter((task) => !task.done).length}</span></a>
        </nav>

        <div className="sidebar-spacer" />

        <div className="sidebar-note">
          <span className="note-icon"><Icon name="plant" size={17} /></span>
          <p>Small steps can take you a long way.</p>
          <span className="note-decoration">✳</span>
        </div>
        <button className="side-link settings-link" onClick={(event) => openSettings(event.currentTarget)}>
          <Icon name="settings" /><span>Settings</span>
        </button>
        <div className="sidebar-footer"><span className="online-dot" /> Focus at your own pace</div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="breadcrumb"><span>Primer Pomodoro</span><span className="breadcrumb-separator">/</span><strong>Your space</strong></div>
          <div className="topbar-right">
            <span className="today-date"><Icon name="sun" size={16} /> {new Intl.DateTimeFormat('en-US', { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date())}</span>
            <button
              className="icon-button theme-toggle"
              aria-label={`Switch to ${colorMode === 'dark' ? 'light' : 'dark'} mode`}
              title={`Switch to ${colorMode === 'dark' ? 'light' : 'dark'} mode`}
              onClick={() => { playInteraction(); onToggleColorMode() }}
            ><Icon name={colorMode === 'dark' ? 'sun' : 'moon'} /></button>
            <button className="icon-button top-settings" aria-label="Open settings" onClick={(event) => openSettings(event.currentTarget)}><Icon name="settings" /></button>
            <div className="avatar" aria-label="Profile">P</div>
          </div>
        </header>

        <div className="page-content">
          <section className="welcome-row">
            <div>
              <div className="eyebrow"><span className="eyebrow-line" /> ONE DAY AT A TIME</div>
              <h1>Let’s make room to focus <span className="heading-flower">✳</span></h1>
              <p className="welcome-copy">Find your rhythm. Progress happens one step at a time.</p>
            </div>
            <div className="daily-progress">
              <div className="daily-progress-icon"><Icon name="plant" size={18} /></div>
              <div><span className="daily-label">FOCUS SESSIONS TODAY</span><strong>{app.sessionsToday}<span> / 8</span></strong></div>
              <div className="daily-bar"><span style={{ width: `${Math.min(100, app.sessionsToday / 8 * 100)}%` }} /></div>
            </div>
          </section>

          <section className="focus-layout" id="timer">
            <div className="timer-card">
              <div className="timer-card-top">
                <div className="session-label"><span className="session-dot" /> CURRENT SESSION</div>
                <div className="cycle-indicator" aria-label={`${sessionCount} of ${app.settings.longBreakEvery} sessions completed in this cycle`}>
                  {Array.from({ length: app.settings.longBreakEvery }, (_, index) => (
                    <span key={index} className={index < sessionCount ? 'cycle-dot complete' : 'cycle-dot'} />
                  ))}
                  <span className="cycle-caption">CYCLE {Math.floor(app.completed / app.settings.longBreakEvery) + 1}</span>
                </div>
              </div>

              <div className="mode-switch" role="tablist" aria-label="Session type">
                {(['focus', 'shortBreak', 'longBreak'] as Mode[]).map((mode) => (
                  <button
                    key={mode}
                    role="tab"
                    aria-selected={app.mode === mode}
                    className={app.mode === mode ? 'mode-tab selected' : 'mode-tab'}
                    onClick={() => { playInteraction(true); setMode(mode) }}
                  >
                    {mode === 'focus' && <span className="tab-dot focus-dot" />}
                    {mode !== 'focus' && <span className="tab-dot break-dot" />}
                    {mode === 'focus' ? 'Focus' : mode === 'shortBreak' ? 'Short break' : 'Long break'}
                  </button>
                ))}
              </div>

              <div className="timer-area">
                <div className="timer-halo halo-one" />
                <div className="timer-halo halo-two" />
                <svg className="timer-ring" viewBox="0 0 240 240" role="img" aria-label={`${formatTime(app.secondsLeft)} remaining`}>
                  <circle className="ring-track" cx="120" cy="120" r="105" />
                  <circle
                    className="ring-progress"
                    cx="120"
                    cy="120"
                    r="105"
                    strokeDasharray={circumference}
                    strokeDashoffset={strokeOffset}
                  />
                </svg>
                <div className="timer-readout">
                  <span className="timer-caption">{modeNames[app.mode]}</span>
                  <span className="time-figures">{formatTime(app.secondsLeft)}</span>
                  <span className="timer-subtitle">{app.endAt ? 'One moment at a time' : currentModeCopy}</span>
                </div>
                <span className="timer-spark spark-a">✳</span>
                <span className="timer-spark spark-b">·</span>
              </div>

              <div className="timer-actions">
                <Button
                  variant="primary"
                  className="timer-primary"
                  leadingVisual={<Icon name={app.endAt ? 'pause' : 'play'} size={16} />}
                  onClick={() => { playInteraction(); app.endAt ? pauseTimer() : startTimer() }}
                >
                  {app.endAt ? 'Pause' : 'Start focusing'}
                </Button>
                <button className="timer-secondary" aria-label="Reset timer" title="Reset timer" onClick={() => { playInteraction(); resetTimer() }}><Icon name="reset" /></button>
                <button className="timer-secondary" aria-label="Skip session" title="Skip session" onClick={() => { playInteraction(); skipSession() }}><Icon name="skip" /></button>
              </div>

              <div className="timer-card-footer">
                <span><Icon name="clock" size={15} /> {app.settings[modeDurations[app.mode]]} min</span>
                <span className="footer-divider" />
                <span>{activeTask ? <>Focusing on <strong>{activeTask.title}</strong></> : 'Choose a task to get started'}</span>
              </div>
            </div>

            <aside className="right-column">
              <section className="task-card" id="tasks">
                <div className="card-heading">
                  <div><span className="card-kicker">YOUR PLAN</span><h2>Task list</h2></div>
                  <span className="task-count">{finishedCount}/{totalCount}</span>
                </div>
                <div className="task-progress-track"><span style={{ width: `${totalCount ? finishedCount / totalCount * 100 : 0}%` }} /></div>

                <div className="task-list">
                  {sortedTasks.map((task) => (
                    <div key={task.id} className={`task-row${task.done ? ' task-done' : ''}${task.id === app.activeTaskId && !task.done ? ' task-active' : ''}`}>
                      <button
                        className={`task-check${task.done ? ' checked' : ''}`}
                        aria-label={task.done ? `Reopen ${task.title}` : `Complete ${task.title}`}
                        onClick={() => {
                          playInteraction(true)
                          setApp((current) => ({
                            ...current,
                            tasks: current.tasks.map((item) => item.id === task.id ? { ...item, done: !item.done } : item),
                            activeTaskId: task.id === current.activeTaskId && !task.done
                              ? current.tasks.find((item) => item.id !== task.id && !item.done)?.id ?? null
                              : current.activeTaskId ?? task.id,
                          }))
                        }}
                      >{task.done && <Icon name="check" size={14} />}</button>
                      <button className="task-title" onClick={() => {
                        if (task.done) return
                        playInteraction(true)
                        setApp((current) => ({ ...current, activeTaskId: task.id }))
                      }}>
                        <span>{task.title}</span>
                        <span className="task-meta"><Icon name="clock" size={12} /> {task.pomodoros}</span>
                      </button>
                      <button className="task-delete" aria-label={`Remove ${task.title}`} onClick={() => {
                        playInteraction()
                        setApp((current) => ({
                          ...current,
                          tasks: current.tasks.filter((item) => item.id !== task.id),
                          activeTaskId: current.activeTaskId === task.id ? null : current.activeTaskId,
                        }))
                      }}><Icon name="trash" size={15} /></button>
                    </div>
                  ))}
                  {sortedTasks.length === 0 && <div className="empty-tasks"><span className="empty-illustration"><Icon name="plant" size={21} /></span><p>A blank slate for your<br />next big idea.</p></div>}
                </div>

                {isAddingTask ? (
                  <form className="add-task-form" onSubmit={(event) => { event.preventDefault(); addTask() }}>
                    <input
                      autoFocus
                      aria-label="Task name"
                      placeholder="What would you like to do?"
                      value={newTaskTitle}
                      maxLength={80}
                      onChange={(event) => setNewTaskTitle(event.target.value)}
                      onKeyDown={(event) => { if (event.key === 'Escape') setIsAddingTask(false) }}
                    />
                    <button type="submit" className="save-task-button" aria-label="Save task"><Icon name="check" size={14} /></button>
                    <button type="button" className="cancel-task-button" aria-label="Cancel" onClick={() => { playInteraction(); setIsAddingTask(false); setNewTaskTitle('') }}><Icon name="close" size={16} /></button>
                  </form>
                ) : (
                  <button className="add-task-button" onClick={() => { playInteraction(); setIsAddingTask(true) }}><Icon name="plus" size={16} /> Add a task</button>
                )}
              </section>

              <section className="quote-card">
                <span className="quote-mark">“</span>
                <p>Small steps, taken with intention, lead to meaningful progress.</p>
                <span className="quote-author"><span /> A GENTLER WAY TO GET THINGS DONE</span>
                <span className="quote-decoration quote-leaf"><Icon name="leaf" size={68} /></span>
              </section>
            </aside>
          </section>

          <section className="bottom-stats" aria-label="Session summary">
            <div className="stat-item">
              <span className="stat-icon stat-blue"><Icon name="checkCircle" size={18} /></span>
              <span className="stat-label">POMODOROS COMPLETED</span>
              <strong>{app.completed}</strong>
            </div>
            <span className="stat-separator" />
            <div className="stat-item">
              <span className="stat-icon stat-green"><Icon name="clock" size={18} /></span>
              <span className="stat-label">TOTAL FOCUS TIME</span>
              <strong>{Math.floor(app.completed * app.settings.focus / 60)}<small>h</small> {app.completed * app.settings.focus % 60}<small>m</small></strong>
            </div>
            <span className="stat-separator" />
            <div className="stat-item">
              <span className="stat-icon stat-yellow"><Icon name="plant" size={18} /></span>
              <span className="stat-label">TASKS COMPLETED</span>
              <strong>{finishedCount}<small>/{totalCount}</small></strong>
            </div>
            <div className="stats-message"><span>✳</span> Every session counts. Keep it up!</div>
          </section>
          <footer className="page-footer"><span>Made with care <span className="heart">♥</span> with <a href="https://github.com/features/copilot" target="_blank" rel="noopener noreferrer">Copilot</a>.</span><span>Build a rhythm that works for you.</span></footer>
        </div>
      </main>

      {settingsOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) { playInteraction(); setSettingsOpen(false) } }}>
          <section ref={settingsDialogRef} className="settings-modal" role="dialog" aria-modal="true" aria-labelledby="settings-heading">
            <div className="modal-header">
              <div><span className="card-kicker">MAKE IT YOURS</span><h2 id="settings-heading">Settings</h2></div>
              <button className="icon-button" aria-label="Close settings" onClick={() => { playInteraction(); setSettingsOpen(false) }}><Icon name="close" /></button>
            </div>
            <div className="settings-section">
              <span className="settings-label">SESSION LENGTH <span>(minutes)</span></span>
              <div className="duration-grid">
                {([
                  ['focus', 'Focus'],
                  ['shortBreak', 'Short break'],
                  ['longBreak', 'Long break'],
                ] as const).map(([key, label]) => (
                  <label key={key} className="duration-field">{label}
                    <span className="number-control">
                      <input type="number" min={1} max={key === 'focus' ? 120 : key === 'shortBreak' ? 60 : 90} value={draftSettings[key]} onChange={(event) => setDraftSettings((current) => ({ ...current, [key]: Number(event.target.value) || 1 }))} />
                      <span>min</span>
                    </span>
                  </label>
                ))}
                <label className="duration-field">Long break every
                  <span className="number-control">
                    <input type="number" min={2} max={8} value={draftSettings.longBreakEvery} onChange={(event) => setDraftSettings((current) => ({ ...current, longBreakEvery: Number(event.target.value) || 2 }))} />
                    <span>sessions</span>
                  </span>
                </label>
              </div>
            </div>
            <div className="settings-section setting-toggles">
              <span className="settings-label">YOUR RHYTHM</span>
              <label className="toggle-row"><span><strong>Auto-start breaks</strong><small>Start a break when a focus session ends</small></span><input type="checkbox" checked={draftSettings.autoStartBreaks} onChange={(event) => { playInteraction(); setDraftSettings((current) => ({ ...current, autoStartBreaks: event.target.checked })) }} /><span className="toggle-ui" /></label>
              <label className="toggle-row"><span><strong>Auto-start focus</strong><small>Start focusing again when a break ends</small></span><input type="checkbox" checked={draftSettings.autoStartFocus} onChange={(event) => { playInteraction(); setDraftSettings((current) => ({ ...current, autoStartFocus: event.target.checked })) }} /><span className="toggle-ui" /></label>
              <label className="toggle-row"><span><strong>Interaction sounds</strong><small>Soft sounds for actions and completed sessions</small></span><input type="checkbox" checked={draftSettings.sound} onChange={(event) => { if (event.target.checked) sounds.interaction(); setDraftSettings((current) => ({ ...current, sound: event.target.checked })) }} /><span className="toggle-ui" /></label>
            </div>
            <div className="modal-actions"><button className="modal-cancel" onClick={() => { playInteraction(); setSettingsOpen(false) }}>Cancel</button><button className="modal-save" onClick={() => { playInteraction(); saveSettings() }}>Save preferences</button></div>
          </section>
        </div>
      )}
      {toast && <div className="toast" role="status"><span className="toast-icon"><Icon name="check" size={15} /></span>{toast}</div>}
    </div>
  )
}

export default App
