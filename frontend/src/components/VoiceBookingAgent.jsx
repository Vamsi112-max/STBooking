import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  CheckCircle2,
  Mic,
  MicOff,
  Pause,
  Play,
  Send,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { api } from '../lib/api';
import { useToast } from '../context/ToastContext';

const QUICK_PROMPTS = [
  'Book 2 tickets for Arijit Singh in Mumbai',
  'Open IPL Playoff in Bengaluru and hold 3 seats',
  'Show concerts in Mumbai',
  'Confirm my payment',
];

export default function VoiceBookingAgent() {
  const { addToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [open, setOpen] = useState(false);
  const [bookingMode, setBookingMode] = useState('ai'); // ai | auto
  const [voiceOn, setVoiceOn] = useState(true);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);
  const [lastReply, setLastReply] = useState(
    'Claude 3.5 Sonnet Concierge online. Tap the voice sphere or type a command — pause anytime to edit manually.'
  );
  const [lastUserCmd, setLastUserCmd] = useState('');

  const [steps, setSteps] = useState([]);
  const [stepIndex, setStepIndex] = useState(0);
  const [running, setRunning] = useState(false);
  const [paused, setPaused] = useState(false);

  const recognitionRef = useRef(null);
  const timerRef = useRef(null);

  useEffect(() => {
    const onMode = (e) => {
      const m = e.detail?.mode;
      if (m === 'manual') {
        setOpen(false);
        setRunning(false);
      } else if (m === 'ai') {
        setBookingMode('ai');
        setOpen(true);
      } else if (m === 'auto') {
        setBookingMode('auto');
        setOpen(true);
      }
    };
    window.addEventListener('tp:booking-mode', onMode);
    return () => window.removeEventListener('tp:booking-mode', onMode);
  }, []);

  const speak = (text) => {
    if (!voiceOn || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.rate = 1.04;
      utter.pitch = 1.0;
      utter.onstart = () => setSpeaking(true);
      utter.onend = () => setSpeaking(false);
      utter.onerror = () => setSpeaking(false);
      window.speechSynthesis.speak(utter);
    } catch {
      setSpeaking(false);
    }
  };

  const toggleMic = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      addToast('Voice recognition is not supported in this browser. Type your command below.', 'warning');
      return;
    }

    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const rec = new SpeechRecognition();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;

    rec.onstart = () => setListening(true);
    rec.onend = () => setListening(false);
    rec.onerror = () => {
      setListening(false);
      addToast('Could not capture voice. Please try again or type.', 'warning');
    };
    rec.onresult = (e) => {
      const transcript = e.results?.[0]?.[0]?.transcript;
      if (transcript) {
        setInput(transcript);
        handleSend(transcript);
      }
    };

    recognitionRef.current = rec;
    rec.start();
  };

  const executeStep = (step) => {
    if (!step) return;
    switch (step.action) {
      case 'search': {
        const params = new URLSearchParams();
        if (step.query) params.set('q', step.query);
        if (step.category && step.category !== 'All') params.set('cat', step.category);
        navigate(`/events?${params.toString()}`);
        window.dispatchEvent(new CustomEvent('tp:agent-command', { detail: step }));
        break;
      }
      case 'open_event': {
        if (step.event_id) navigate(`/events/${step.event_id}`);
        break;
      }
      case 'set_tickets':
      case 'hold_seats':
      case 'confirm_booking':
      case 'join_waitlist': {
        window.dispatchEvent(new CustomEvent('tp:agent-command', { detail: step }));
        break;
      }
      default:
        break;
    }
  };

  useEffect(() => {
    if (!running || paused) return;
    if (stepIndex >= steps.length) {
      setRunning(false);
      return;
    }

    timerRef.current = setTimeout(() => {
      executeStep(steps[stepIndex]);
      setStepIndex((i) => i + 1);
    }, stepIndex === 0 ? 450 : 1250);

    return () => clearTimeout(timerRef.current);
  }, [running, paused, stepIndex, steps]);

  const handleSend = async (overrideText) => {
    const text = (overrideText ?? input).trim();
    if (!text) return;

    setLastUserCmd(text);
    if (!overrideText) setInput('');
    setThinking(true);
    setRunning(false);
    setPaused(false);

    const eventMatch = location.pathname.match(/^\/events\/(\d+)/);
    const context = {
      current_path: location.pathname,
      current_event_id: eventMatch ? Number(eventMatch[1]) : null,
      has_active_hold: Boolean(window.__tpHasActiveHold),
      tickets: window.__tpTickets || 1,
    };

    try {
      const res = await api.aiCustomer(text, context);
      const reply = res.reply || 'Executing your request.';
      setLastReply(reply);
      speak(reply);

      if (Array.isArray(res.steps) && res.steps.length > 0) {
        let planned = [...res.steps];
        if (
          bookingMode === 'auto' &&
          planned.some((s) => s.action === 'hold_seats') &&
          !planned.some((s) => s.action === 'confirm_booking')
        ) {
          planned.push({ action: 'confirm_booking' });
        }
        setSteps(planned);
        setStepIndex(0);
        setPaused(false);
        setRunning(true);
      } else {
        setSteps([]);
      }
    } catch (err) {
      if (err.status === 404) {
        const lower = text.toLowerCase();
        const cat = ['Concert', 'Sports', 'Theater', 'Conference', 'Workshop', 'Festival'].find((c) =>
          lower.includes(c.toLowerCase())
        );
        if (lower.includes('show') || lower.includes('search') || cat) {
          const fallbackSteps = [{ action: 'search', query: cat ? '' : text, category: cat || 'All' }];
          const reply = cat ? `Filtering events for ${cat}.` : `Searching events for ${text}.`;
          setLastReply(reply);
          speak(reply);
          setSteps(fallbackSteps);
          setStepIndex(0);
          setPaused(false);
          setRunning(true);
          return;
        }
      }
      const msg = err.message;
      setLastReply(msg);
      speak(msg);
    } finally {
      setThinking(false);
    }
  };

  const handlePause = () => {
    clearTimeout(timerRef.current);
    setPaused(true);
    speak('Paused. Edit manually on screen, then press continue when ready.');
    addToast('Agent paused — edit seats, tickets, or payment manually, then click Continue.', 'info');
  };

  const handleResume = () => {
    setPaused(false);
    setRunning(true);
    speak('Continuing your booking.');
  };

  const handleStop = () => {
    clearTimeout(timerRef.current);
    setRunning(false);
    setPaused(false);
    setSteps([]);
    setStepIndex(0);
  };

  const stepLabel = (s) => {
    switch (s.action) {
      case 'search':
        return `Search ${s.category && s.category !== 'All' ? s.category : s.query || ''}`.trim();
      case 'open_event':
        return s.event_name || `Event #${s.event_id}`;
      case 'set_tickets':
        return `${s.tickets} Ticket(s)`;
      case 'hold_seats':
        return `Hold ${s.tickets || ''}`.trim();
      case 'confirm_booking':
        return 'Pay & Confirm';
      case 'join_waitlist':
        return 'Waitlist';
      default:
        return s.action;
    }
  };

  const isAuto = bookingMode === 'auto';
  const activeState = listening || speaking || running || thinking;

  return (
    <>
      {/* Unique Floating Radial Orb on Bottom-Left (zero overlap with right-side checkout) */}
      {!open && (
        <motion.button
          initial={{ scale: 0.85, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          whileHover={{ scale: 1.07 }}
          whileTap={{ scale: 0.95 }}
          onClick={() => setOpen(true)}
          className="fixed bottom-5 left-5 z-50 group flex items-center gap-3 rounded-full bg-white/95 backdrop-blur-xl p-1.5 pr-4 border border-slate-300 shadow-[0_14px_34px_rgba(15,23,42,0.18)]"
        >
          <div className="relative w-10 h-10 rounded-full bg-slate-950 flex items-center justify-center overflow-hidden">
            <motion.span
              animate={{ rotate: 360 }}
              transition={{ duration: 5, repeat: Infinity, ease: 'linear' }}
              className="absolute inset-1 rounded-full border border-dashed border-cyan-400"
            />
            <span className="w-4 h-4 rounded-full bg-gradient-to-tr from-cyan-400 via-indigo-500 to-fuchsia-500" />
          </div>
          <div className="text-left">
            <p className="text-xs font-bold text-slate-900 leading-none">AI Spotlight</p>
            <p className="text-[10px] font-medium text-indigo-600 mt-0.5">Claude 3.5 · Voice</p>
          </div>
        </motion.button>
      )}

      {/* Top-Center Holographic Bento Spotlight HUD */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -24, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -24, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 280, damping: 24 }}
            className="fixed top-20 left-1/2 -translate-x-1/2 z-50 w-[calc(100vw-1.5rem)] max-w-4xl rounded-3xl bg-white/95 backdrop-blur-2xl border border-slate-300/90 shadow-[0_28px_80px_rgba(15,23,42,0.22)] overflow-hidden"
          >
            {/* Animated Neural Waveform Strip */}
            <div className="relative h-8 bg-slate-950 px-5 flex items-center justify-between overflow-hidden">
              <div className="flex items-center gap-2 z-10">
                <span className={`w-2 h-2 rounded-full ${activeState ? 'bg-emerald-400 animate-ping' : 'bg-cyan-400'}`} />
                <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-cyan-300">
                  {isAuto ? 'Autonomous Booking Engine' : 'AI-Based Spotlight Concierge'}
                </span>
                <span className="hidden sm:inline-block text-[10px] px-2 py-0.5 rounded bg-white/10 text-slate-300 font-mono">
                  claude-3.5-sonnet
                </span>
              </div>

              {/* Live Voice Waveform Bars */}
              <div className="flex items-center gap-1 z-10">
                {Array.from({ length: 14 }).map((_, i) => (
                  <motion.span
                    key={i}
                    className={`w-0.5 rounded-full ${isAuto ? 'bg-emerald-400' : 'bg-cyan-400'}`}
                    animate={
                      activeState
                        ? { height: ['3px', `${6 + ((i * 7) % 14)}px`, '3px'] }
                        : { height: '3px' }
                    }
                    transition={{ duration: 0.45, repeat: Infinity, delay: i * 0.05 }}
                  />
                ))}
              </div>

              <div className="flex items-center gap-1.5 z-10">
                <button
                  type="button"
                  onClick={() => {
                    if (voiceOn) window.speechSynthesis?.cancel();
                    setVoiceOn(!voiceOn);
                  }}
                  className="p-1 rounded-lg hover:bg-white/10 text-slate-300"
                  title={voiceOn ? 'Mute voice' : 'Unmute voice'}
                >
                  {voiceOn ? <Volume2 className="w-3.5 h-3.5 text-cyan-400" /> : <VolumeX className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="p-1 rounded-lg hover:bg-white/10 text-slate-300"
                  title="Close HUD"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* 3-Column Bento Body */}
            <div className="p-4 sm:p-5 grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
              {/* Left: Interactive Voice Pulse Sphere */}
              <div className="md:col-span-3 flex md:flex-col items-center gap-3 md:text-center bg-slate-50 border border-slate-200 rounded-2xl p-3.5">
                <button
                  type="button"
                  onClick={toggleMic}
                  className="relative w-14 h-14 rounded-full bg-slate-950 flex items-center justify-center shadow-lg hover:scale-105 transition shrink-0"
                  title={listening ? 'Stop listening' : 'Tap to speak'}
                >
                  <motion.span
                    animate={{ rotate: 360 }}
                    transition={{ duration: listening ? 1.8 : 7, repeat: Infinity, ease: 'linear' }}
                    className={`absolute inset-1 rounded-full border-2 border-dashed ${
                      listening ? 'border-rose-400' : 'border-cyan-400'
                    }`}
                  />
                  {listening ? (
                    <MicOff className="w-5 h-5 text-rose-400 animate-pulse" />
                  ) : (
                    <Mic className="w-5 h-5 text-cyan-300" />
                  )}
                </button>
                <div>
                  <p className="text-xs font-bold text-slate-900">
                    {listening ? 'Listening (en-IN)...' : speaking ? 'Speaking...' : 'Tap to Speak'}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {isAuto ? 'Auto-books & pays' : 'Hands-free assistant'}
                  </p>
                </div>
              </div>

              {/* Center & Right: Spoken Reply + Pipeline Graph + Command Input */}
              <div className="md:col-span-9 space-y-3">
                <div className="rounded-2xl bg-slate-50 border border-slate-200 px-4 py-3">
                  {lastUserCmd && (
                    <p className="text-[11px] font-medium text-indigo-600 mb-0.5">You: “{lastUserCmd}”</p>
                  )}
                  <p className="text-xs sm:text-sm font-medium text-slate-800">
                    {thinking ? 'Claude 3.5 Sonnet is planning your booking...' : lastReply}
                  </p>
                </div>

                {/* Live Automation Graph + Pause/Edit/Continue */}
                {steps.length > 0 && (
                  <div className="rounded-2xl bg-indigo-50/70 border border-indigo-200 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
                      {steps.map((s, idx) => {
                        const done = idx < stepIndex;
                        const active = idx === stepIndex && running && !paused;
                        return (
                          <div key={idx} className="flex items-center gap-1.5 shrink-0">
                            <div
                              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono border transition ${
                                done
                                  ? 'bg-emerald-100 border-emerald-300 text-emerald-800'
                                  : active
                                  ? 'bg-indigo-600 border-indigo-600 text-white shadow-sm'
                                  : 'bg-white border-slate-300 text-slate-600'
                              }`}
                            >
                              <CheckCircle2 className={`w-3 h-3 ${done ? 'text-emerald-600' : 'opacity-60'}`} />
                              <span>{stepLabel(s)}</span>
                            </div>
                            {idx < steps.length - 1 && <span className="text-slate-400 text-xs">→</span>}
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {running && !paused && (
                        <button
                          type="button"
                          onClick={handlePause}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-100 border border-amber-300 text-amber-900 text-xs font-semibold hover:bg-amber-200"
                        >
                          <Pause className="w-3.5 h-3.5" /> Pause & Edit
                        </button>
                      )}
                      {paused && stepIndex < steps.length && (
                        <button
                          type="button"
                          onClick={handleResume}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-500"
                        >
                          <Play className="w-3.5 h-3.5" /> Continue
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleStop}
                        className="p-1.5 rounded-xl bg-white border border-slate-300 text-slate-600 hover:bg-slate-100"
                        title="Stop"
                      >
                        <Square className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                {/* Quick Chips */}
                <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                  {QUICK_PROMPTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => handleSend(q)}
                      className="text-[11px] px-3 py-1 rounded-full bg-slate-100 border border-slate-200 text-slate-700 hover:bg-slate-200 whitespace-nowrap transition"
                    >
                      {q}
                    </button>
                  ))}
                </div>

                {/* Command Bar */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSend();
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="Type or speak an instruction (e.g. 'Book 2 tickets for Arijit Singh in Mumbai')..."
                    className="input-dark"
                  />
                  <button type="submit" disabled={thinking} className="btn-primary shrink-0">
                    {isAuto ? <Zap className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
                    <span className="hidden sm:inline">{isAuto ? 'Auto-Book' : 'Execute'}</span>
                    <Send className="w-3.5 h-3.5 sm:hidden" />
                  </button>
                </form>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
