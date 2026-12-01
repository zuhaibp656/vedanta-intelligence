import React, { useEffect, useRef, useState } from 'react';
import {
  BadgeCheck,
  Bell,
  Box,
  Building2,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  History,
  LogOut,
  Mail,
  MapPin,
  MessageSquare,
  Mic,
  Phone,
  Plus,
  Send,
  Shield,
  ShieldAlert,
  Sparkles,
  Square,
  Trash2,
  UserCheck,
  Video,
  X,
} from 'lucide-react';
import { MachineStudio3D, type DynamicScene3D } from '../studio/MachineStudio3D';
import { api } from '../platform/api';
import type {
  ChatMessage,
  ChatSession,
  DirectoryProfile,
  GeoContext,
  TicketRecord,
  UserProfile,
} from '../types/saathi';

interface Props {
  user: UserProfile | null;
  directoryProfile: DirectoryProfile | null;
  personas: UserProfile[];
  messages: ChatMessage[];
  chatSessions: ChatSession[];
  activeSessionId: string;
  tickets: TicketRecord[];
  activeAlerts: TicketRecord[];
  rbacScope: string;
  activeLanguage: string;
  onChangeLanguage: (lang: string) => void;
  geoContext: GeoContext | null;
  micActive: boolean;
  liveStatus: 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'resumed' | 'error';
  liveVoiceState: 'idle' | 'listening' | 'thinking' | 'speaking';
  liveCaption: string;
  liveAgentCaption: string;
  liveVideoActive: boolean;
  liveVideoStream: MediaStream | null;
  onToggleMic: () => void;
  onToggleLiveVideo: () => void;
  onLogin: (email: string, password: string) => Promise<void>;
  onLogout: () => void;
  onNewSession: () => void;
  onOpenSession: (sessionId: string) => void;
  onDeleteSession: (sessionId: string) => Promise<void>;
  onSendMessage: (text: string, photoLabel?: string, photoUrl?: string, signal?: AbortSignal) => Promise<void>;
  onConfirmTicket: (proposed: {
    title: string;
    summary: string;
    asset_id?: string;
    severity?: string;
    sop_reference?: string;
    photo_url?: string;
    ticket_type?: string;
    queue_name?: string;
  }) => Promise<any>;
  onUploadMedia: (file: File, prompt?: string, signal?: AbortSignal) => Promise<void>;
  onOpenAlert: (alert: TicketRecord) => void;
  onQuickAlertAction: (ticketId: string, status: string, note: string) => void;
  actingAlert: boolean;
  alertOverlay?: React.ReactNode;
}

const GEMINI_LIVE_LANGUAGES = [
  'English',
  'Hinglish',
  'Hindi (Devanagari)',
  'Odia',
  'Tamil',
  'Telugu',
  'Bengali',
  'Marathi',
  'Gujarati',
  'Kannada',
  'Assamese',
  'Urdu',
];

const WEB_LOCALE: Record<string, { hi: string; sub: string; tapOrb: string; placeholder: string }> = {
  English: {
    hi: 'Good shift,',
    sub: 'Speak naturally via Gemini Live, upload a photo, or ask any SOP, PPE, compliance, or hazard question.',
    tapOrb: 'Start Live Voice Conversation',
    placeholder: 'Ask Vedanta Intelligence (VI) anything in any language...',
  },
  Hinglish: {
    hi: 'Namaste,',
    sub: 'Aaram se boliye, photo upload kijiye, ya koi bhi SOP, PPE, compliance ya hazard sawal poochiye.',
    tapOrb: 'Live Voice Baat Shuru Karein',
    placeholder: 'Vedanta Intelligence (VI) se kuch bhi poochiye (Hinglish default)...',
  },
  'Hindi (Devanagari)': {
    hi: 'नमस्ते,',
    sub: 'आराम से बोलें, फोटो अपलोड करें, या कोई भी SOP, PPE या सुरक्षा प्रश्न पूछें।',
    tapOrb: 'लाइव वॉइस बातचीत शुरू करें',
    placeholder: 'वेदांता इंटेलिजेंस (VI) से कुछ भी पूछें...',
  },
  Odia: {
    hi: 'ନମସ୍କାର,',
    sub: 'ସହଜରେ କୁହନ୍ତୁ, ଫଟୋ ଅପଲୋଡ୍ କରନ୍ତୁ କିମ୍ବା ଯେକୌଣସି SOP ବା ସୁରକ୍ଷା ପ୍ରଶ୍ନ ପଚାରନ୍ତୁ।',
    tapOrb: 'ଲାଇଭ୍ ଭଏସ୍ ଆରମ୍ଭ କରନ୍ତୁ',
    placeholder: 'Vedanta Intelligence (VI) କୁ କିଛି ବି ପଚାରନ୍ତୁ...',
  },
  Tamil: {
    hi: 'வணக்கம்,',
    sub: 'இயல்பாகப் பேசுங்கள், புகைப்படம் பதிவேற்றுங்கள் அல்லது பாதுகாப்பு கேள்விகளைக் கேளுங்கள்.',
    tapOrb: 'நேரடி குரல் உரையாடலைத் தொடங்கு',
    placeholder: 'Vedanta Intelligence (VI) இடம் எதையும் கேளுங்கள்...',
  },
  Telugu: {
    hi: 'నమస్కారం,',
    sub: 'సహజంగా మాట్లాడండి, ఫోటో అప్‌లోడ్ చేయండి లేదా ఏదైనా SOP / భద్రతా ప్రశ్న అడగండి.',
    tapOrb: 'లైవ్ వాయిస్ ప్రారంభించండి',
    placeholder: 'Vedanta Intelligence (VI) ని ఏదైనా అడగండి...',
  },
  Bengali: {
    hi: 'নমস্কার,',
    sub: 'স্বাভাবিকভাবে বলুন, ছবি আপলোড করুন বা যেকোনো SOP ও নিরাপত্তা প্রশ্ন করুন।',
    tapOrb: 'লাইভ ভয়েস শুরু করুন',
    placeholder: 'Vedanta Intelligence (VI) কে যেকোনো কিছু জিজ্ঞাসা করুন...',
  },
  Marathi: {
    hi: 'नमस्कार,',
    sub: 'सहज बोला, फोटो अपलोड करा किंवा कोणताही SOP किंवा सुरक्षा प्रश्न विचारा.',
    tapOrb: 'लाईव्ह व्हॉइस सुरू करा',
    placeholder: 'Vedanta Intelligence (VI) ला काहीही विचारा...',
  },
  Gujarati: {
    hi: 'નમસ્તે,',
    sub: 'સહજતાથી બોલો, ફોટો અપલોડ કરો અથવા કોઈપણ SOP કે સુરક્ષા પ્રશ્ન પૂછો.',
    tapOrb: 'લાઈવ વોઈસ શરૂ કરો',
    placeholder: 'Vedanta Intelligence (VI) ને કંઈપણ પૂછો...',
  },
  Kannada: {
    hi: 'ನಮಸ್ಕಾರ,',
    sub: 'ಸಹಜವಾಗಿ ಮಾತನಾಡಿ, ಫೋಟೋ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ ಅಥವಾ ಯಾವುದೇ SOP / ಸುರಕ್ಷತಾ ಪ್ರಶ್ನೆ ಕೇಳಿ.',
    tapOrb: 'ಲೈವ್ ವಾಯ್ಸ್ ಪ್ರಾರಂಭಿಸಿ',
    placeholder: 'Vedanta Intelligence (VI) ಗೆ ಏನು ಬೇಕಾದರೂ ಕೇಳಿ...',
  },
  Urdu: {
    hi: 'Assalam-o-Alaikum,',
    sub: 'Aaram se bolein, tasveer upload karein, ya koi bhi SOP ya safety sawal poochein.',
    tapOrb: 'Live Voice Shuru Karein',
    placeholder: 'Vedanta Intelligence (VI) se kuch bhi poochein...',
  },
};

const QUICK_SCENARIOS = [
  {
    label: 'Hydraulic Oil Spill (Real Photo)',
    badge: 'HSE-014',
    photoUrl: '/scenarios/oil_spill_real.jpg',
    prompt: 'There is an oil spill near the sump drain, how do I deploy the yellow absorbent boom?',
  },
  {
    label: 'Electrical Fire — P.A.S.S. & Video',
    badge: 'FIRE-01',
    photoUrl: '/scenarios/metal_fire_real.jpg',
    prompt: 'There is an electrical fire — show me the fire extinguisher, how to pull the pin, and the training video.',
  },
  {
    label: 'Acid / Chemical Flange Leak',
    badge: 'CHEM-09',
    photoUrl: '/scenarios/acid_spill_real.jpg',
    prompt: 'There is a fuming acid chemical spill leaking from a pipe flange, what should I do?',
  },
  {
    label: 'Pre-Shift Cap Lamp, 4-Gas & PPE',
    badge: 'UG-08',
    photoUrl: '/scenarios/miner_ppe_lamp_real.jpg',
    prompt: 'How do I check my underground miner cap lamp, emergency torch, 4-gas detector, and wear my safety harness?',
  },
  {
    label: 'Crusher LOTO Isolation',
    badge: 'LOTO-01',
    photoUrl: '/scenarios/crusher_loto_real.jpg',
    prompt: 'How do I isolate and lock out Crusher Panel 04 using One-Man-One-Lock LOTO?',
  },
];

function renderBoldInline(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={idx} className="font-bold">{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code key={idx} className="px-1.5 py-0.5 rounded bg-slate-100 text-[#003d73] font-mono text-[11px]">
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

const WebFormattedMessage: React.FC<{ text: string; isUser: boolean }> = ({ text, isUser }) => {
  if (isUser) return <div className="whitespace-pre-wrap leading-relaxed">{text}</div>;
  const lines = text.split('\n');
  return (
    <div className="space-y-1.5 leading-relaxed">
      {lines.map((raw, i) => {
        const line = raw.trim();
        if (!line) return <div key={i} className="h-1" />;
        if (line.startsWith('### ') || line.startsWith('## ')) {
          return (
            <div key={i} className="text-[13.5px] font-extrabold text-[#003d73] pt-1">
              {renderBoldInline(line.replace(/^#{2,3}\s+/, ''))}
            </div>
          );
        }
        if (/^[-•*]\s+/.test(line)) {
          return (
            <div key={i} className="flex items-start gap-2 pl-1">
              <span className="mt-2 w-1.5 h-1.5 rounded-full bg-[#00529B] shrink-0" />
              <div className="flex-1">{renderBoldInline(line.replace(/^[-•*]\s+/, ''))}</div>
            </div>
          );
        }
        const numMatch = line.match(/^(\d+)[.)]\s+(.*)$/);
        if (numMatch) {
          return (
            <div key={i} className="flex items-start gap-2 pl-0.5">
              <span className="w-5 h-5 rounded-full bg-[#e8f0fe] text-[#00529B] font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                {numMatch[1]}
              </span>
              <div className="flex-1">{renderBoldInline(numMatch[2])}</div>
            </div>
          );
        }
        return <div key={i}>{renderBoldInline(line)}</div>;
      })}
    </div>
  );
};

export const DesktopWebApp: React.FC<Props> = ({
  user,
  directoryProfile,
  personas,
  messages,
  chatSessions,
  activeSessionId,
  tickets,
  activeAlerts,
  rbacScope,
  activeLanguage,
  onChangeLanguage,
  geoContext,
  micActive,
  liveStatus,
  liveVoiceState,
  liveCaption,
  liveAgentCaption,
  liveVideoActive,
  liveVideoStream,
  onToggleMic,
  onToggleLiveVideo,
  onLogin,
  onLogout,
  onNewSession,
  onOpenSession,
  onDeleteSession,
  onSendMessage,
  onConfirmTicket,
  onUploadMedia,
  onOpenAlert,
  onQuickAlertAction,
  actingAlert,
  alertOverlay,
}) => {
  const [navView, setNavView] = useState<'chat' | 'tickets' | 'handover' | 'profile'>('chat');
  const [notifOpen, setNotifOpen] = useState(false);
  const [email, setEmail] = useState('ramesh.worker@vedanta-demo.com');
  const [password, setPassword] = useState('vedanta123');
  const [loginErr, setLoginErr] = useState('');
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [pendingUserMsg, setPendingUserMsg] = useState<string | null>(null);
  const [checkedSteps, setCheckedSteps] = useState<Record<string, boolean>>({});
  const [approvedDrafts, setApprovedDrafts] = useState<Record<string, any>>({});
  const [submittingDraftKey, setSubmittingDraftKey] = useState<string | null>(null);
  const [activeVideoByMsg, setActiveVideoByMsg] = useState<Record<number, string>>({});
  const [generatingVisual, setGeneratingVisual] = useState<'none' | '3d' | 'blueprint'>('none');
  const [live3DResult, setLive3DResult] = useState<{ scene: DynamicScene3D; reused_from_cache?: boolean } | null>(null);
  const [liveBlueprintResult, setLiveBlueprintResult] = useState<{ title: string; caption?: string; image_url?: string } | null>(null);
  const [handovers, setHandovers] = useState<any[]>([]);
  const [handoverNote, setHandoverNote] = useState('');
  const [handoverLoto, setHandoverLoto] = useState('LOTO-OD01-07 (Active Tag)');
  const [savingHandover, setSavingHandover] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const liveVideoRef = useRef<HTMLVideoElement | null>(null);
  const activeRequestAbortRef = useRef<AbortController | null>(null);

  const uiText = WEB_LOCALE[activeLanguage] || WEB_LOCALE.English;
  const visibleMessages = messages.filter((m) => m.intent !== 'welcome');
  const inJourney = visibleMessages.length > 0 || Boolean(pendingUserMsg) || sending || Boolean(liveAgentCaption);
  const isSupervisorOrManager = user?.role === 'shift_supervisor' || user?.role === 'senior_manager';

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [visibleMessages.length, pendingUserMsg, live3DResult, liveBlueprintResult]);

  useEffect(() => {
    if (liveVideoRef.current) {
      liveVideoRef.current.srcObject = liveVideoActive && liveVideoStream ? liveVideoStream : null;
    }
  }, [liveVideoActive, liveVideoStream]);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginErr('');
    try {
      await onLogin(email, password);
    } catch {
      setLoginErr('Invalid credentials — pick any quick Vedanta account below.');
    }
  };

  const handleSend = async (textOverride?: string, photoLabel = '', photoUrl = '') => {
    const q = (textOverride ?? inputText).trim();
    if (!q || sending) return;
    setNavView('chat');
    setInputText('');
    setPendingUserMsg(q);
    setLive3DResult(null);
    setLiveBlueprintResult(null);
    setSending(true);
    const ctrl = new AbortController();
    activeRequestAbortRef.current = ctrl;
    try {
      await onSendMessage(q, photoLabel, photoUrl, ctrl.signal);
    } finally {
      activeRequestAbortRef.current = null;
      setPendingUserMsg(null);
      setSending(false);
    }
  };

  const handleStop = () => {
    activeRequestAbortRef.current?.abort();
    activeRequestAbortRef.current = null;
    setSending(false);
    setPendingUserMsg(null);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setNavView('chat');
    setSending(true);
    setPendingUserMsg(`Uploaded media: ${file.name}`);
    try {
      await onUploadMedia(file, inputText.trim() || 'Inspect this photo/video for hazards, SOP steps, and safety risks.');
      setInputText('');
    } finally {
      setSending(false);
      setPendingUserMsg(null);
      e.target.value = '';
    }
  };

  const handleRequest3D = async (msg: ChatMessage) => {
    setGeneratingVisual('3d');
    setLiveBlueprintResult(null);
    try {
      const vc = msg.metadata?.visual_context;
      const res = await api.generateDynamic3D({
        machine_name: vc?.machine_name || msg.metadata?.sop?.title || 'Industrial Equipment',
        focus_action: vc?.target_label || 'Key Safety Controls',
        context_summary: msg.text.slice(0, 420),
      });
      setLive3DResult({ scene: res.scene, reused_from_cache: res.reused_from_cache });
    } finally {
      setGeneratingVisual('none');
    }
  };

  const handleRequestBlueprint = async (msg: ChatMessage) => {
    setGeneratingVisual('blueprint');
    setLive3DResult(null);
    try {
      const vc = msg.metadata?.visual_context;
      const res = await api.generateDynamicBlueprint({
        machine_name: vc?.machine_name || msg.metadata?.sop?.title || 'Industrial Equipment',
        focus_action: vc?.target_label || 'Key Safety Controls',
        context_summary: msg.text.slice(0, 420),
      });
      setLiveBlueprintResult({
        title: res.title,
        caption: res.caption,
        image_url: res.file_url || res.image_url,
      });
    } finally {
      setGeneratingVisual('none');
    }
  };

  const openHandovers = async () => {
    setNavView('handover');
    try {
      const res = await api.getShiftHandovers();
      setHandovers(res.handovers || []);
    } catch {
      setHandovers([]);
    }
  };

  const handleSaveHandover = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!handoverNote.trim() || savingHandover) return;
    setSavingHandover(true);
    try {
      const res = await api.createShiftHandover({
        from_shift: 'Shift A (Morning)',
        to_shift: 'Shift B (Afternoon)',
        summary: handoverNote.trim(),
        loto_tags: handoverLoto.trim(),
      });
      setHandovers((prev) => [res.handover, ...prev]);
      setHandoverNote('');
    } finally {
      setSavingHandover(false);
    }
  };

  // Logged-Out Enterprise Desktop Login View
  if (!user) {
    return (
      <div className="w-full max-w-[1380px] h-full mx-auto bg-white rounded-2xl border border-[#dadce0] shadow-xl overflow-hidden flex flex-col">
        <div className="h-10 px-4 bg-[#f1f5f9] border-b border-[#e2e8f0] flex items-center justify-between text-xs text-[#64748b] shrink-0">
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-[#ef4444]" />
            <span className="w-3 h-3 rounded-full bg-[#f59e0b]" />
            <span className="w-3 h-3 rounded-full bg-[#10b981]" />
            <span className="ml-2 px-3 py-0.5 rounded-full bg-white border border-[#e2e8f0] font-mono text-[11px] text-[#334155]">
              https://vi.vedanta-ops.internal/web
            </span>
          </div>
          <span className="text-[11px] font-semibold text-[#00529B]">Vedanta Intelligence (VI) • Desktop Web Portal</span>
        </div>
        <div className="flex-1 flex items-center justify-center p-8 bg-gradient-to-br from-[#f8fafc] via-white to-[#eff6ff]">
          <div className="w-full max-w-md bg-white border border-[#e2e8f0] rounded-3xl p-8 shadow-lg space-y-6">
            <div className="text-center space-y-2">
              <img src="/vedanta-vi-logo.svg" alt="VI" className="w-14 h-14 mx-auto rounded-2xl border border-[#e2e8f0] p-1.5 shadow-sm" />
              <h2 className="text-2xl font-extrabold text-[#003d73]">
                Vedanta Intelligence <span className="text-[#00A651]">(VI)</span>
              </h2>
              <p className="text-sm text-[#64748b]">Sign in from your computer for live voice, 3D guides, HSE training &amp; real-time alerts.</p>
            </div>
            <form onSubmit={handleSignIn} className="space-y-3">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Work Email"
                className="w-full px-4 py-2.5 rounded-xl border border-[#cbd5e1] text-sm focus:outline-none focus:border-[#00529B]"
              />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                className="w-full px-4 py-2.5 rounded-xl border border-[#cbd5e1] text-sm focus:outline-none focus:border-[#00529B]"
              />
              {loginErr && <div className="text-xs text-[#dc2626] font-semibold">{loginErr}</div>}
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-[#00529B] hover:bg-[#003d73] text-white font-bold text-sm cursor-pointer transition"
              >
                Sign In to Desktop Web App
              </button>
            </form>
            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#94a3b8]">Quick Enterprise Demo Accounts</div>
              {personas.map((p) => (
                <button
                  key={p.user_id}
                  onClick={() => onLogin(p.email, 'vedanta123')}
                  className="w-full text-left p-3 rounded-xl border border-[#e2e8f0] hover:border-[#00529B] hover:bg-[#f8fafc] flex items-center justify-between cursor-pointer transition"
                >
                  <div>
                    <div className="text-sm font-bold text-[#0f172a]">{p.full_name}</div>
                    <div className="text-xs text-[#64748b]">{p.site_name} • {p.role.replace('_', ' ')}</div>
                  </div>
                  <span className="text-xs font-bold text-[#00529B]">Sign In →</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-[1460px] h-full mx-auto bg-white rounded-2xl border border-[#dadce0] shadow-xl overflow-hidden flex flex-col relative">
      <input ref={fileInputRef} type="file" accept="image/*,video/*" className="hidden" onChange={handleFileChange} />

      {/* Desktop Browser Chrome + Web App Header */}
      <div className="h-14 px-5 bg-white border-b border-[#e2e8f0] flex items-center justify-between gap-4 shrink-0 z-20">
        <div className="flex items-center gap-3 min-w-0">
          <div className="hidden sm:flex items-center gap-1.5 mr-1">
            <span className="w-2.5 h-2.5 rounded-full bg-[#ef4444]" />
            <span className="w-2.5 h-2.5 rounded-full bg-[#f59e0b]" />
            <span className="w-2.5 h-2.5 rounded-full bg-[#10b981]" />
          </div>
          <img src="/vedanta-vi-logo.svg" alt="VI" className="w-8 h-8 rounded-lg border border-[#e2e8f0] p-0.5 bg-white shrink-0" />
          <div className="min-w-0">
            <div className="text-sm font-extrabold text-[#003d73] truncate flex items-center gap-2">
              <span>Vedanta Intelligence <span className="text-[#00A651]">(VI)</span></span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#e8f0fe] text-[#00529B]">Desktop Web App</span>
            </div>
            <div className="text-[11px] text-[#64748b] flex items-center gap-2 truncate">
              <span className="inline-flex items-center gap-1 text-[#00A651] font-semibold">
                <MapPin className="w-3 h-3" />
                {geoContext ? `${geoContext.state} • ${geoContext.weather.temp_c}°C` : user.site_name}
              </span>
              <span>•</span>
              <span>RBAC Scope: {rbacScope}</span>
            </div>
          </div>
        </div>

        {/* Right Controls: Instant Language Switcher, Live Video Toggle, Notification Bell, User */}
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="flex items-center gap-1.5 bg-[#f8fafc] border border-[#e2e8f0] rounded-full px-3 py-1.5">
            <span className="text-[11px] font-bold text-[#64748b]">Lang:</span>
            <select
              aria-label="Desktop Active Language"
              value={GEMINI_LIVE_LANGUAGES.includes(activeLanguage) ? activeLanguage : 'English'}
              onChange={(e) => onChangeLanguage(e.target.value)}
              className="text-xs font-bold text-[#00A651] bg-transparent focus:outline-none cursor-pointer"
            >
              {GEMINI_LIVE_LANGUAGES.map((l) => (
                <option key={l} value={l} className="text-[#0f172a] bg-white">{l}</option>
              ))}
            </select>
          </div>

          <button
            onClick={onToggleLiveVideo}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition cursor-pointer ${
              liveVideoActive
                ? 'bg-[#e6f4ea] border-[#00A651] text-[#006b34]'
                : 'bg-[#f8fafc] border-[#e2e8f0] text-[#475569] hover:border-[#00529B]'
            }`}
            title="Toggle 1 FPS Live Camera Vision (Off by default to save tokens)"
          >
            <Video className="w-3.5 h-3.5" />
            <span>{liveVideoActive ? 'Live Video: ON' : 'Live Video: OFF'}</span>
          </button>

          {/* Desktop Notification Bell */}
          <div className="relative">
            <button
              onClick={() => setNotifOpen((v) => !v)}
              className={`relative w-9 h-9 rounded-full border flex items-center justify-center transition cursor-pointer ${
                activeAlerts.length > 0
                  ? 'bg-[#fef2f2] border-[#fca5a5] text-[#dc2626] hover:bg-[#fee2e2]'
                  : 'bg-[#f8fafc] border-[#e2e8f0] text-[#475569] hover:text-[#0f172a]'
              }`}
              title="Notifications & Priority Alerts"
            >
              <Bell className={`w-4 h-4 ${activeAlerts.length > 0 ? 'animate-bounce' : ''}`} />
              {activeAlerts.length > 0 && (
                <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-[#dc2626] text-white text-[10px] font-extrabold flex items-center justify-center shadow">
                  {activeAlerts.length}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 mt-2 w-96 bg-white rounded-2xl border border-[#e2e8f0] shadow-2xl z-40 overflow-hidden">
                <div className="px-4 py-3 bg-[#f8fafc] border-b border-[#e2e8f0] flex items-center justify-between">
                  <div className="text-xs font-extrabold text-[#0f172a] flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4 text-[#dc2626]" />
                    Priority Alerts &amp; Notifications ({activeAlerts.length})
                  </div>
                  <button onClick={() => setNotifOpen(false)} className="text-[#94a3b8] hover:text-[#0f172a] cursor-pointer">
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="max-h-80 overflow-y-auto p-3 space-y-2">
                  {activeAlerts.length === 0 ? (
                    <div className="p-4 text-center text-xs text-[#64748b]">No active emergency alerts.</div>
                  ) : (
                    activeAlerts.map((al) => (
                      <div key={al.ticket_id} className="rounded-xl bg-[#fef2f2] border border-[#fecaca] p-3 space-y-1.5">
                        <div className="flex items-center justify-between text-[10px] font-extrabold text-[#dc2626]">
                          <span>{al.severity} • {al.ticket_id}</span>
                          <span>{al.reporter_name}</span>
                        </div>
                        <div className="text-xs font-bold text-[#0f172a]">{al.title}</div>
                        <div className="text-[11px] text-[#475569]">{al.summary}</div>
                        <div className="flex gap-2 pt-1">
                          <button
                            onClick={() => {
                              setNotifOpen(false);
                              onOpenAlert(al);
                            }}
                            className="flex-1 py-1.5 rounded-lg bg-[#dc2626] text-white text-[11px] font-bold cursor-pointer"
                          >
                            Open Alert Modal
                          </button>
                          <button
                            disabled={actingAlert}
                            onClick={() => {
                              onQuickAlertAction(al.ticket_id, 'ACKNOWLEDGED_DISPATCHED', 'Crew dispatched via Desktop Web Notification Center.');
                              setNotifOpen(false);
                            }}
                            className="py-1.5 px-2.5 rounded-lg bg-[#00529B] text-white text-[11px] font-bold cursor-pointer"
                          >
                            Dispatch
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 pl-2 border-l border-[#e2e8f0]">
            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[#00529B] to-[#00A651] text-white text-xs font-extrabold flex items-center justify-center">
              {user.full_name.slice(0, 2).toUpperCase()}
            </div>
            <div className="hidden md:block leading-tight">
              <div className="text-xs font-bold text-[#0f172a]">{user.full_name}</div>
              <div className="text-[10px] text-[#64748b] capitalize">{user.role.replace('_', ' ')}</div>
            </div>
            <button
              onClick={onLogout}
              className="p-1.5 rounded-lg text-[#64748b] hover:bg-[#f1f5f9] hover:text-[#0f172a] cursor-pointer"
              title="Sign Out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Persistent Red Emergency Banner inside Desktop Web App if manager snoozed the pop-up */}
      {isSupervisorOrManager && activeAlerts.length > 0 && !alertOverlay && (
        <div className="px-5 py-2.5 bg-gradient-to-r from-[#b91c1c] via-[#dc2626] to-[#ef4444] text-white flex items-center justify-between gap-4 shrink-0 z-10">
          <div className="flex items-center gap-2.5 text-xs font-bold min-w-0">
            <span className="w-2.5 h-2.5 rounded-full bg-white animate-ping shrink-0" />
            <span className="uppercase tracking-wider text-red-100 shrink-0">ACTIVE PRIORITY ALERT:</span>
            <span className="truncate">{activeAlerts[0].title} ({activeAlerts[0].ticket_id} • Raised by {activeAlerts[0].reporter_name})</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => onOpenAlert(activeAlerts[0])}
              className="px-3 py-1 rounded-full bg-white text-[#b91c1c] text-xs font-extrabold hover:bg-red-50 cursor-pointer"
            >
              Review &amp; Take Action
            </button>
          </div>
        </div>
      )}

      {/* 3-Column Desktop Body */}
      <div className="flex-1 flex min-h-0 overflow-hidden bg-[#f8fafc]">
        {/* LEFT SIDEBAR */}
        <aside className="w-64 bg-white border-r border-[#e2e8f0] flex flex-col p-3.5 gap-3 shrink-0">
          <button
            onClick={() => {
              setNavView('chat');
              setLive3DResult(null);
              setLiveBlueprintResult(null);
              onNewSession();
            }}
            className="w-full py-2.5 px-3.5 rounded-xl bg-[#0f172a] hover:bg-[#1e293b] text-white text-xs font-bold flex items-center justify-center gap-2 shadow-xs cursor-pointer transition"
          >
            <Plus className="w-4 h-4" /> New Conversation
          </button>

          <nav className="space-y-1">
            {[
              { id: 'chat' as const, label: 'AI Workspace', icon: MessageSquare, badge: null },
              { id: 'tickets' as const, label: 'Tickets & Alerts', icon: Shield, badge: tickets.length },
              { id: 'handover' as const, label: 'Shift Handover', icon: ClipboardCheck, badge: null },
              { id: 'profile' as const, label: 'Employee Profile', icon: UserCheck, badge: null },
            ].map((item) => {
              const Icon = item.icon;
              const active = navView === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => (item.id === 'handover' ? openHandovers() : setNavView(item.id))}
                  className={`w-full px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between cursor-pointer transition ${
                    active ? 'bg-[#e8f0fe] text-[#00529B]' : 'text-[#475569] hover:bg-[#f1f5f9] hover:text-[#0f172a]'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <Icon className="w-4 h-4" />
                    {item.label}
                  </span>
                  {item.badge !== null && (
                    <span className="px-2 py-0.5 rounded-full bg-white text-[10px] font-extrabold text-[#00529B] border border-[#bfdbfe]">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Recent Conversations */}
          <div className="flex-1 min-h-0 flex flex-col border-t border-[#f1f5f9] pt-3">
            <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#94a3b8] px-1 mb-2 flex items-center gap-1.5">
              <History className="w-3.5 h-3.5" /> Recent Chats ({chatSessions.length})
            </div>
            <div className="flex-1 overflow-y-auto space-y-1.5 pr-0.5">
              {chatSessions.length === 0 ? (
                <div className="text-xs text-[#94a3b8] px-2 py-4 text-center">Your voice &amp; chat history appears here.</div>
              ) : (
                chatSessions.map((sess) => {
                  const firstUser = sess.messages.find((m) => m.sender === 'user');
                  const title = (firstUser?.text || 'Conversation').slice(0, 40);
                  const isAct = sess.session_id === activeSessionId && navView === 'chat';
                  return (
                    <div
                      key={sess.session_id}
                      onClick={() => {
                        setNavView('chat');
                        onOpenSession(sess.session_id);
                      }}
                      className={`group p-2.5 rounded-xl border cursor-pointer transition flex items-start justify-between gap-2 ${
                        isAct ? 'bg-[#eff6ff] border-[#93c5fd]' : 'bg-white border-transparent hover:bg-[#f8fafc] hover:border-[#e2e8f0]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#0f172a] truncate">{title}</div>
                        <div className="text-[10px] text-[#64748b] mt-0.5">{sess.messages.length} msgs</div>
                      </div>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteSession(sess.session_id);
                        }}
                        className="opacity-0 group-hover:opacity-100 text-[#94a3b8] hover:text-[#dc2626] p-1 cursor-pointer"
                        title="Delete chat"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </aside>

        {/* CENTER WORKSPACE */}
        <section className="flex-1 flex flex-col min-w-0 overflow-hidden relative">
          {navView === 'tickets' ? (
            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-extrabold text-[#0f172a]">Scoped Tickets &amp; Safety Escalations ({rbacScope})</h2>
                  <p className="text-xs text-[#64748b]">Real-time SAP EHS / PM tickets scoped strictly to your role permissions.</p>
                </div>
                <button onClick={() => setNavView('chat')} className="px-3.5 py-1.5 rounded-xl bg-[#00529B] text-white text-xs font-bold cursor-pointer">
                  Back to AI Workspace
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {tickets.map((t) => (
                  <div key={t.ticket_id} className="bg-white rounded-2xl border border-[#e2e8f0] p-4 shadow-2xs space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-[#00529B]">{t.ticket_id}</span>
                      <span className={`text-[10.5px] font-bold px-2.5 py-0.5 rounded-full ${
                        t.severity === 'CRITICAL' || t.severity === 'HIGH' ? 'bg-[#fee2e2] text-[#dc2626]' : 'bg-[#e6f4ea] text-[#00A651]'
                      }`}>
                        {t.severity} • {t.status}
                      </span>
                    </div>
                    <div className="text-sm font-bold text-[#0f172a]">{t.title}</div>
                    <div className="text-xs text-[#475569] leading-relaxed">{t.summary}</div>
                    <div className="text-[11px] text-[#64748b] flex items-center justify-between pt-2 border-t border-[#f1f5f9]">
                      <span>By {t.reporter_name} • {t.site_id}</span>
                      <a href={t.report_html_url} target="_blank" rel="noreferrer" className="text-[#00529B] font-bold hover:underline">
                        ISO-45001 Report ↗
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : navView === 'handover' ? (
            <div className="flex-1 overflow-y-auto p-6 max-w-3xl space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-extrabold text-[#0f172a]">Digital Shift Handover Log</h2>
                  <p className="text-xs text-[#64748b]">Carries active LOTO padlocks, pending maintenance &amp; safety notes seamlessly across shifts.</p>
                </div>
                <button onClick={() => setNavView('chat')} className="px-3.5 py-1.5 rounded-xl bg-[#00529B] text-white text-xs font-bold cursor-pointer">
                  Back to AI Workspace
                </button>
              </div>
              <form onSubmit={handleSaveHandover} className="bg-white rounded-2xl border border-[#e2e8f0] p-4 space-y-3 shadow-2xs">
                <input
                  type="text"
                  value={handoverLoto}
                  onChange={(e) => setHandoverLoto(e.target.value)}
                  placeholder="Active LOTO Padlock / Tag IDs"
                  className="w-full px-3.5 py-2 rounded-xl border border-[#cbd5e1] text-xs"
                />
                <textarea
                  rows={3}
                  value={handoverNote}
                  onChange={(e) => setHandoverNote(e.target.value)}
                  placeholder="Enter shift handover status, open hazards, or equipment notes for the incoming crew..."
                  className="w-full px-3.5 py-2 rounded-xl border border-[#cbd5e1] text-xs"
                />
                <button
                  type="submit"
                  disabled={savingHandover || !handoverNote.trim()}
                  className="px-4 py-2 rounded-xl bg-[#00A651] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {savingHandover ? 'Saving...' : 'Save Shift Handover Note'}
                </button>
              </form>
              <div className="space-y-2.5">
                {handovers.map((h, i) => (
                  <div key={i} className="bg-white rounded-2xl border border-[#e2e8f0] p-4 space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-[#00529B]">{h.from_shift} → {h.to_shift}</span>
                      <span className="text-[11px] font-mono bg-[#fef3c7] text-[#92400e] px-2 py-0.5 rounded-full">{h.loto_tags}</span>
                    </div>
                    <div className="text-xs text-[#334155] leading-relaxed">{h.summary}</div>
                  </div>
                ))}
              </div>
            </div>
          ) : navView === 'profile' ? (
            <div className="flex-1 overflow-y-auto p-6 max-w-2xl space-y-4">
              <div className="bg-white rounded-3xl border border-[#e2e8f0] p-6 shadow-xs space-y-4">
                <div className="flex items-center gap-4">
                  <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#00529B] to-[#00A651] text-white text-xl font-extrabold flex items-center justify-center">
                    {user.full_name.slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <h2 className="text-xl font-extrabold text-[#0f172a]">{user.full_name}</h2>
                    <div className="text-xs font-semibold text-[#00529B]">{directoryProfile?.job_title || user.role}</div>
                    <div className="text-xs text-[#64748b] mt-0.5">{user.site_name} • Primary Language: {user.primary_language}</div>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3 text-xs pt-2 border-t border-[#f1f5f9]">
                  <div className="flex items-center gap-2 text-[#334155]"><Mail className="w-4 h-4 text-[#00529B]" /> {user.email}</div>
                  <div className="flex items-center gap-2 text-[#334155]"><Building2 className="w-4 h-4 text-[#00529B]" /> {directoryProfile?.department || 'Mining Operations'}</div>
                  <div className="flex items-center gap-2 text-[#334155]"><Phone className="w-4 h-4 text-[#00A651]" /> {directoryProfile?.emergency_contact || 'Site Control Room'}</div>
                  <div className="flex items-center gap-2 text-[#334155]"><BadgeCheck className="w-4 h-4 text-[#00A651]" /> {user.certifications.join(', ')}</div>
                </div>
              </div>
            </div>
          ) : (
            /* MAIN DESKTOP AI WORKSPACE (VOICE + CHAT + INLINE VIDEO + 3D) */
            <>
              <div className="flex-1 overflow-y-auto px-6 py-5">
                {!inJourney ? (
                  <div className="h-full max-w-2xl mx-auto flex flex-col items-center justify-center text-center space-y-6">
                    <div className="space-y-2">
                      <h1 className="text-3xl font-extrabold tracking-tight text-[#0f172a]">
                        {uiText.hi} <span className="text-[#00529B]">{user.full_name.split(' ')[0]}</span>
                      </h1>
                      <p className="text-sm text-[#64748b] max-w-xl mx-auto">{uiText.sub}</p>
                    </div>

                    {/* Interactive Live Voice Orb */}
                    <div className="flex flex-col items-center">
                      <div className="relative flex items-center justify-center w-36 h-36">
                        {micActive && (
                          <>
                            <span className="voice-wave-ring" />
                            <span className="voice-wave-ring delay-1" />
                          </>
                        )}
                        <button
                          onClick={onToggleMic}
                          className={`liquid-orb w-32 h-32 flex items-center justify-center text-white cursor-pointer z-10 ${
                            micActive ? 'listening' : 'hover:scale-105'
                          }`}
                          title={micActive ? 'Stop Live Voice' : 'Start Gemini Live Voice'}
                        >
                          {micActive ? (
                            <div className="flex items-center gap-1.5 h-10">
                              <span className="voice-eq-bar h-5" style={{ animationDelay: '0s' }} />
                              <span className="voice-eq-bar h-9" style={{ animationDelay: '0.15s' }} />
                              <span className="voice-eq-bar h-11" style={{ animationDelay: '0.3s' }} />
                              <span className="voice-eq-bar h-8" style={{ animationDelay: '0.45s' }} />
                              <span className="voice-eq-bar h-5" style={{ animationDelay: '0.6s' }} />
                            </div>
                          ) : (
                            <Mic className="w-11 h-11 drop-shadow" />
                          )}
                        </button>
                      </div>
                      <div className="mt-3 text-sm font-bold text-[#0f172a]">
                        {!micActive
                          ? uiText.tapOrb
                          : liveStatus === 'connecting'
                            ? 'Connecting Gemini Live...'
                            : liveVoiceState === 'speaking'
                              ? 'VI is Speaking — Interrupt Anytime'
                              : 'Live • Speak Naturally in Any Language'}
                      </div>
                      {micActive && liveCaption ? (
                        <div className="mt-2 px-4 py-2 rounded-2xl bg-white border border-[#bfdbfe] text-xs font-semibold text-[#003d73] shadow-xs max-w-md">
                          “{liveCaption}”
                        </div>
                      ) : (
                        <div className="text-xs text-[#64748b] mt-1">
                          All Gemini Live languages • Instant auto-switch • Roman-script Hinglish default for Hindi
                        </div>
                      )}
                      {liveVideoActive && liveVideoStream && (
                        <div className="mt-3 w-56 h-32 rounded-2xl overflow-hidden border-2 border-[#00A651] shadow-md bg-black relative">
                          <video ref={liveVideoRef} autoPlay muted playsInline className="w-full h-full object-cover" />
                          <span className="absolute top-1.5 left-2 px-2 py-0.5 rounded-full bg-[#00A651] text-white text-[10px] font-bold">
                            LIVE 1 FPS
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Quick Starter Cards */}
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 w-full pt-2">
                      {QUICK_SCENARIOS.slice(0, 3).map((s) => (
                        <button
                          key={s.label}
                          onClick={() => handleSend(s.prompt)}
                          className="text-left p-3.5 rounded-2xl bg-white border border-[#e2e8f0] hover:border-[#00529B] hover:shadow-sm cursor-pointer transition space-y-1"
                        >
                          <span className="text-[10px] font-extrabold text-[#00529B] bg-[#e8f0fe] px-2 py-0.5 rounded-full">{s.badge}</span>
                          <div className="text-xs font-bold text-[#0f172a] leading-snug">{s.label}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="max-w-3xl mx-auto space-y-4">
                    {visibleMessages.map((m, i) => {
                      const isUser = m.sender === 'user';
                      const sop = m.metadata?.sop;
                      const bp = m.metadata?.blueprint_preview;
                      const vid = m.metadata?.training_video;
                      const proposed = m.metadata?.proposed_ticket;
                      const draftKey = `${activeSessionId}-${i}`;
                      const approvedTicket = approvedDrafts[draftKey];
                      const sopSteps: string[] = sop?.steps || [];
                      const allDone = sopSteps.length > 0 && sopSteps.every((_, si) => checkedSteps[`${i}-${si}`]);
                      const activeVidId = activeVideoByMsg[i] || vid?.video_id;

                      return (
                        <div key={i} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                          <div className="text-[10.5px] font-bold text-[#64748b] mb-1 px-1">
                            {isUser ? user.full_name : 'Vedanta Intelligence (VI)'} • {m.language}
                          </div>
                          <div
                            className={`rounded-3xl px-5 py-3.5 text-[13.5px] shadow-2xs max-w-[92%] ${
                              isUser
                                ? 'bg-[#00529B] text-white rounded-br-md'
                                : 'bg-white border border-[#e2e8f0] text-[#0f172a] rounded-bl-md space-y-3'
                            }`}
                          >
                            <WebFormattedMessage text={m.text} isUser={isUser} />

                            {/* Active Safety Gate Checklist */}
                            {!isUser && sopSteps.length > 0 && (
                              <div className={`rounded-2xl p-3.5 border ${allDone ? 'bg-[#ecfdf5] border-[#6ee7b7]' : 'bg-[#fef2f2] border-[#fecaca]'}`}>
                                <div className="flex items-center justify-between text-xs font-extrabold mb-2">
                                  <span className={allDone ? 'text-[#047857]' : 'text-[#b91c1c]'}>
                                    {allDone ? '✅ SAFETY GATE CLEARED — PROCEED' : '⛔ SAFETY GATE: HOLD UNTIL VERIFIED'}
                                  </span>
                                  <span className="text-[10.5px] text-[#64748b]">{sop.sop_id}</span>
                                </div>
                                <div className="space-y-1.5">
                                  {sopSteps.map((step, si) => {
                                    const k = `${i}-${si}`;
                                    const checked = Boolean(checkedSteps[k]);
                                    return (
                                      <label key={k} className="flex items-start gap-2 text-xs text-[#1e293b] cursor-pointer">
                                        <input
                                          type="checkbox"
                                          checked={checked}
                                          onChange={() => setCheckedSteps((prev) => ({ ...prev, [k]: !prev[k] }))}
                                          className="mt-0.5 accent-[#00A651]"
                                        />
                                        <span className={checked ? 'line-through text-[#64748b]' : ''}>{step}</span>
                                      </label>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                            {/* Inline CAD Blueprint + Vedanta HSE Training Video side-by-side on Desktop */}
                            {!isUser && (bp || vid) && (
                              <div className={`grid gap-3 pt-1 ${bp && vid ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'}`}>
                                {bp && (bp.file_url || bp.image_url) && (
                                  <div className="rounded-2xl border border-[#cbd5e1] bg-[#f8fafc] p-3 space-y-2">
                                    <div className="flex items-center justify-between gap-2">
                                      <div className="text-[11px] font-extrabold text-[#003d73] truncate">{bp.title}</div>
                                      <a href={bp.file_url || bp.image_url} target="_blank" rel="noreferrer" className="text-[10.5px] font-bold text-[#00529B] hover:underline shrink-0">
                                        Zoom ↗
                                      </a>
                                    </div>
                                    <img
                                      src={bp.file_url || bp.image_url}
                                      alt={bp.title}
                                      className="w-full h-44 object-contain bg-white rounded-xl border border-[#e2e8f0]"
                                    />
                                    {bp.caption && <div className="text-[11px] text-[#475569]">{bp.caption}</div>}
                                  </div>
                                )}

                                {vid && activeVidId && (
                                  <div className="rounded-2xl border border-[#bfdbfe] bg-[#0f172a] text-white p-3 space-y-2">
                                    <div className="flex items-center justify-between gap-2">
                                      <div className="min-w-0">
                                        <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#34d399]">
                                          Vedanta HSE Training Library • Internal LMS
                                        </div>
                                        <div className="text-xs font-bold truncate">{vid.title}</div>
                                      </div>
                                      {vid.pdf_url && (
                                        <a href={vid.pdf_url} target="_blank" rel="noreferrer" className="text-[10.5px] font-bold px-2.5 py-1 rounded-full bg-[#00529B] text-white shrink-0">
                                          SOP PDF ↗
                                        </a>
                                      )}
                                    </div>
                                    <div className="aspect-video w-full rounded-xl overflow-hidden bg-black">
                                      <iframe
                                        src={`https://www.youtube.com/embed/${activeVidId}?rel=0&modestbranding=1`}
                                        title={vid.title}
                                        className="w-full h-full border-0"
                                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                                        allowFullScreen
                                      />
                                    </div>
                                    {vid.modules && vid.modules.length > 1 && (
                                      <div className="flex flex-wrap gap-1.5">
                                        {vid.modules.map((mod: any) => (
                                          <button
                                            key={mod.video_id}
                                            onClick={() => setActiveVideoByMsg((prev) => ({ ...prev, [i]: mod.video_id }))}
                                            className={`text-[10.5px] font-bold px-2.5 py-1 rounded-full cursor-pointer ${
                                              activeVidId === mod.video_id ? 'bg-[#00A651] text-white' : 'bg-white/10 text-slate-200 hover:bg-white/20'
                                            }`}
                                          >
                                            ▶ {mod.label}
                                          </button>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            )}

                            {/* Human-in-the-Loop Pre-Filled Ticket Approval Card */}
                            {!isUser && proposed && (
                              <div className="rounded-2xl border border-[#fecaca] bg-[#fff7ed] p-3.5 space-y-2">
                                <div className="flex items-center justify-between text-xs font-extrabold text-[#9a3412]">
                                  <span>PRE-FILLED TICKET DRAFT • {proposed.queue_name}</span>
                                  <span className="px-2 py-0.5 rounded-full bg-[#fee2e2] text-[#dc2626] text-[10px]">{proposed.severity}</span>
                                </div>
                                <div className="text-xs font-bold text-[#0f172a]">{proposed.title}</div>
                                <div className="text-xs text-[#475569]">{proposed.summary}</div>
                                {approvedTicket ? (
                                  <div className="flex items-center justify-between pt-1 text-xs font-bold text-[#047857]">
                                    <span className="flex items-center gap-1.5">
                                      <CheckCircle2 className="w-4 h-4" /> Approved &amp; Routed ({approvedTicket.ticket_id})
                                    </span>
                                    <a href={approvedTicket.report_html_url} target="_blank" rel="noreferrer" className="text-[#00529B] hover:underline">
                                      View ISO-45001 Dossier ↗
                                    </a>
                                  </div>
                                ) : (
                                  <button
                                    disabled={submittingDraftKey === draftKey}
                                    onClick={async () => {
                                      setSubmittingDraftKey(draftKey);
                                      try {
                                        const res = await onConfirmTicket(proposed);
                                        if (res?.ticket) {
                                          setApprovedDrafts((prev) => ({ ...prev, [draftKey]: res.ticket }));
                                        }
                                      } finally {
                                        setSubmittingDraftKey(null);
                                      }
                                    }}
                                    className="px-4 py-2 rounded-xl bg-[#dc2626] hover:bg-[#b91c1c] text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
                                  >
                                    {submittingDraftKey === draftKey ? 'Escalating...' : 'Approve & Escalate to Supervisor / Manager'}
                                  </button>
                                )}
                              </div>
                            )}

                            {/* On-Demand 3D & Blueprint Action Buttons */}
                            {!isUser && i === visibleMessages.length - 1 && m.metadata?.show_visual_actions !== false && (
                              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#f1f5f9]">
                                <button
                                  onClick={() => handleRequestBlueprint(m)}
                                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#e8f0fe] text-[#00529B] text-xs font-bold hover:bg-[#d2e3fc] cursor-pointer"
                                >
                                  <Sparkles className="w-3.5 h-3.5" /> 3-View CAD Blueprint
                                </button>
                                <button
                                  onClick={() => handleRequest3D(m)}
                                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#f3e8ff] text-[#7c3aed] text-xs font-bold hover:bg-[#e9d5ff] cursor-pointer"
                                >
                                  <Box className="w-3.5 h-3.5" /> Interactive 3D Studio
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}

                    {pendingUserMsg && (
                      <div className="flex justify-end">
                        <div className="rounded-3xl rounded-br-md px-5 py-3 bg-[#00529B] text-white text-sm max-w-[80%]">
                          {pendingUserMsg}
                        </div>
                      </div>
                    )}

                    {liveAgentCaption && (
                      <div className="rounded-3xl p-4 bg-white border border-[#bfdbfe] text-sm text-[#0f172a] shadow-xs">
                        <div className="text-[11px] font-bold text-[#00529B] mb-1">Vedanta Intelligence (VI) • Live Voice</div>
                        <WebFormattedMessage text={liveAgentCaption} isUser={false} />
                      </div>
                    )}

                    {sending && (
                      <div className="bg-white border border-[#e2e8f0] rounded-2xl px-4 py-3 text-xs text-[#475569] flex items-center justify-between">
                        <span className="flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-full bg-[#00529B] animate-ping" />
                          Vedanta Intelligence (VI) is analyzing...
                        </span>
                        <button onClick={handleStop} className="px-3 py-1 rounded-full bg-[#fee2e2] text-[#dc2626] font-bold cursor-pointer">
                          Stop
                        </button>
                      </div>
                    )}

                    {generatingVisual !== 'none' && (
                      <div className="bg-white border border-[#bfdbfe] rounded-2xl px-4 py-3 text-xs font-bold text-[#00529B] flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-[#7c3aed] animate-ping" />
                        Loading Interactive {generatingVisual === '3d' ? '3D Assembly' : 'CAD Blueprint'}...
                      </div>
                    )}

                    {live3DResult && (
                      <div className="bg-[#0b1220] rounded-3xl p-4 border border-[#334155] shadow-lg space-y-2">
                        <div className="flex items-center justify-between text-white">
                          <div className="text-xs font-extrabold">{live3DResult.scene.title}</div>
                          <button onClick={() => setLive3DResult(null)} className="text-xs text-slate-300 hover:text-white cursor-pointer">
                            Close 3D ×
                          </button>
                        </div>
                        <MachineStudio3D dynamicScene={live3DResult.scene} compact={false} />
                      </div>
                    )}

                    {liveBlueprintResult && (
                      <div className="bg-white rounded-3xl p-4 border border-[#cbd5e1] shadow-md space-y-2">
                        <div className="flex items-center justify-between">
                          <div className="text-sm font-extrabold text-[#003d73]">{liveBlueprintResult.title}</div>
                          <button onClick={() => setLiveBlueprintResult(null)} className="text-xs text-[#64748b] cursor-pointer">Close ×</button>
                        </div>
                        {liveBlueprintResult.image_url && (
                          <img src={liveBlueprintResult.image_url} alt={liveBlueprintResult.title} className="w-full max-h-80 object-contain rounded-xl border border-[#e2e8f0]" />
                        )}
                      </div>
                    )}

                    <div ref={endRef} />
                  </div>
                )}
              </div>

              {/* Desktop Bottom Composer */}
              <div className="px-6 py-3.5 bg-white border-t border-[#e2e8f0] shrink-0">
                <div className="max-w-3xl mx-auto flex items-center gap-2.5 bg-[#f8fafc] border border-[#cbd5e1] focus-within:border-[#00529B] focus-within:bg-white rounded-2xl px-2.5 py-2 shadow-2xs transition">
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="w-10 h-10 rounded-xl bg-white border border-[#e2e8f0] text-[#0f172a] hover:border-[#00529B] flex items-center justify-center cursor-pointer shrink-0"
                    title="Upload Photo or 10s Video"
                  >
                    <Camera className="w-4 h-4" />
                  </button>
                  <input
                    type="text"
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleSend()}
                    placeholder={uiText.placeholder}
                    className="flex-1 bg-transparent text-sm text-[#0f172a] placeholder:text-[#94a3b8] focus:outline-none px-1"
                  />
                  {sending ? (
                    <button
                      onClick={handleStop}
                      className="w-10 h-10 rounded-xl bg-[#dc2626] text-white flex items-center justify-center cursor-pointer shrink-0"
                      title="Stop"
                    >
                      <Square className="w-4 h-4 fill-current" />
                    </button>
                  ) : inputText.trim() ? (
                    <button
                      onClick={() => handleSend()}
                      className="px-4 h-10 rounded-xl bg-[#00529B] hover:bg-[#003d73] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <Send className="w-3.5 h-3.5" /> Send
                    </button>
                  ) : (
                    <button
                      onClick={onToggleMic}
                      className={`w-10 h-10 rounded-xl liquid-orb-inline text-white flex items-center justify-center cursor-pointer shrink-0 ${
                        micActive ? 'listening' : ''
                      }`}
                      title={micActive ? 'Stop Live Voice' : 'Start Gemini Live Voice'}
                    >
                      <Mic className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </>
          )}
        </section>

        {/* RIGHT CONTEXTUAL RAIL: Supervisor/Manager Alert Queue + Quick Computer Demo Scenarios */}
        <aside className="hidden xl:flex w-80 bg-white border-l border-[#e2e8f0] flex-col p-4 gap-4 overflow-y-auto shrink-0">
          {isSupervisorOrManager && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#dc2626] flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4" />
                  Live Escalation Queue ({activeAlerts.length})
                </div>
              </div>
              {activeAlerts.length === 0 ? (
                <div className="rounded-2xl bg-[#f0fdf4] border border-[#bbf7d0] p-3 text-xs text-[#166534] font-semibold">
                  All clear — no unacknowledged priority alerts.
                </div>
              ) : (
                activeAlerts.map((al) => (
                  <div key={al.ticket_id} className="rounded-2xl bg-[#fef2f2] border-2 border-[#fca5a5] p-3.5 space-y-2 shadow-xs">
                    <div className="flex items-center justify-between text-[10px] font-extrabold text-[#dc2626]">
                      <span className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-[#dc2626] animate-ping" />
                        {al.severity} • {al.ticket_id}
                      </span>
                      <span>{al.site_id}</span>
                    </div>
                    <div className="text-xs font-extrabold text-[#0f172a] leading-snug">{al.title}</div>
                    <div className="text-[11px] text-[#475569]">Raised by <strong>{al.reporter_name}</strong></div>
                    <div className="grid grid-cols-1 gap-1.5 pt-1">
                      <button
                        disabled={actingAlert}
                        onClick={() => onQuickAlertAction(al.ticket_id, 'ACKNOWLEDGED_DISPATCHED', 'Emergency crew dispatched from Desktop Command Portal.')}
                        className="w-full py-1.5 rounded-xl bg-[#dc2626] hover:bg-[#b91c1c] text-white text-[11px] font-extrabold cursor-pointer disabled:opacity-50"
                      >
                        🚨 Dispatch Emergency Crew
                      </button>
                      <button
                        onClick={() => onOpenAlert(al)}
                        className="w-full py-1.5 rounded-xl bg-white border border-[#fca5a5] text-[#b91c1c] text-[11px] font-bold hover:bg-red-50 cursor-pointer"
                      >
                        Open Full Red Alert Pop-Up
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          <div className="space-y-2">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#64748b]">
              Quick Field Demo Scenarios
            </div>
            <p className="text-[11px] text-[#64748b] leading-snug">
              Testing on a computer without a camera? Click any scenario to simulate a real field photo or SOP check.
            </p>
            <div className="space-y-2 pt-1">
              {QUICK_SCENARIOS.map((s) => (
                <button
                  key={s.label}
                  onClick={() => handleSend(s.prompt, s.label, s.photoUrl)}
                  className="w-full text-left p-2.5 rounded-2xl bg-[#f8fafc] border border-[#e2e8f0] hover:border-[#00529B] hover:bg-[#eff6ff] flex items-center gap-3 cursor-pointer transition"
                >
                  <img src={s.photoUrl} alt={s.label} className="w-12 h-10 rounded-lg object-cover border border-[#cbd5e1] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#0f172a] leading-tight">{s.label}</div>
                    <div className="text-[10px] font-semibold text-[#00529B] mt-0.5">{s.badge} • Video + 3D + CAD</div>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="mt-auto rounded-2xl bg-[#f8fafc] border border-[#e2e8f0] p-3 text-[11px] text-[#475569] space-y-1">
            <div className="font-bold text-[#003d73] flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5" /> Shared State With Mobile App
            </div>
            <div>Chats, tickets, shift handovers, language switch, and Red Alerts stay 100% synced between Android and Desktop Web.</div>
          </div>
        </aside>
      </div>

      {/* Strictly Contained Desktop Web Red Priority Wake-Up Alert Modal */}
      {alertOverlay}
    </div>
  );
};
