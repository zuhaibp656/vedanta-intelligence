import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  Box,
  Building2,
  Camera,
  ChevronRight,
  FileText,
  History,
  Image as ImageIcon,
  LogOut,
  Mail,
  MapPin,
  Menu,
  MessageSquare,
  Mic,
  Phone,
  Plus,
  Send,
  Shield,
  Sparkles,
  Square,
  Trash2,
  UserCheck,
  Video,
  Volume2,
  X,
} from 'lucide-react';
import { MachineStudio3D, type DynamicScene3D } from '../studio/MachineStudio3D';
import { api } from '../platform/api';
import type {
  ChatMessage,
  ChatSession,
  DirectoryProfile,
  GeoContext,
  Schematic3D,
  TicketRecord,
  UserProfile,
  VisualGuideBundle,
} from '../types/saathi';

interface Props {
  user: UserProfile | null;
  directoryProfile: DirectoryProfile | null;
  personas: UserProfile[];
  messages: ChatMessage[];
  chatSessions: ChatSession[];
  activeSessionId: string;
  tickets: TicketRecord[];
  rbacScope: string;
  activeLanguage: string;
  onChangeLanguage?: (lang: string) => void;
  activeGuide: VisualGuideBundle | null;
  defaultSchematic: Schematic3D | null;
  geoContext: GeoContext | null;
  uiTier: 'full' | 'lite';
  micActive: boolean;
  liveStatus?: 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'resumed' | 'error';
  liveVoiceState?: 'idle' | 'listening' | 'thinking' | 'speaking';
  liveCaption?: string;
  liveAgentCaption?: string;
  liveVideoActive?: boolean;
  liveVideoStream?: MediaStream | null;
  onToggleMic: () => void;
  onToggleLiveVideo?: () => void;
  onSendVoiceAudio: (audioBlob: Blob, signal?: AbortSignal) => Promise<any>;
  onUseRealGPS: () => void;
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
    completed_steps?: string[];
  }) => Promise<void>;
  onUploadMedia: (file: File, prompt?: string, signal?: AbortSignal) => Promise<void>;
  onSelectGuideAction: (action: string) => void;
}

const SAMPLE_PROMPTS = [
  {
    label: 'Real Photo — Hydraulic Oil Spill',
    prompt: 'I found a hydraulic oil spill on the plant floor — how do I contain it with the yellow absorbent boom?',
    photoUrl: '/scenarios/oil_spill_real.jpg',
  },
  {
    label: 'Real Photo — Acid / Chemical Spill',
    prompt: 'There is a fuming acid chemical spill leaking from a pipe flange, what should I do?',
    photoUrl: '/scenarios/acid_spill_real.jpg',
  },
  {
    label: 'Real Photo — Fire / Metal Fire Hazard',
    prompt: 'There is a fire with bright sparks near the smelter trough — which extinguisher do I use and how do I open it?',
    photoUrl: '/scenarios/metal_fire_real.jpg',
  },
  {
    label: 'Real Photo — Huge Spreading Fire (Evacuate)',
    prompt: 'There is a huge spreading fire with heavy smoke that cannot be controlled with one extinguisher!',
    photoUrl: '/scenarios/metal_fire_real.jpg',
  },
  {
    label: 'Real Photo — Crusher LOTO Interlock',
    prompt: 'How do I twist the yellow interlock lever and apply my red LOTO padlock on Crusher Panel 04?',
    photoUrl: '/scenarios/crusher_loto_real.jpg',
  },
  {
    label: 'Real Photo — Miner Cap Lamp, Torch & PPE',
    prompt: 'How do I check my underground miner cap lamp, emergency torch, 4-gas detector, and wear my safety harness?',
    photoUrl: '/scenarios/miner_ppe_lamp_real.jpg',
  },
  {
    label: 'Real Photo — Atlas Copco TEX 280PE Jackhammer',
    prompt: 'My Atlas Copco TEX 280PE jackhammer has weak impact blows and exhaust icing — what safe checks can I do?',
    photoUrl: '/scenarios/jackhammer_real.jpg',
  },
];

function renderInlineBold(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? (
      <strong key={i} className="font-bold text-[#0f172a]">
        {part.slice(2, -2)}
      </strong>
    ) : (
      <React.Fragment key={i}>{part}</React.Fragment>
    ),
  );
}

const FormattedMessage: React.FC<{ text: string; isUser: boolean }> = ({ text, isUser }) => {
  if (isUser) return <div className="font-medium whitespace-pre-wrap">{text}</div>;
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  return (
    <div className="space-y-1.5 text-[12px] leading-relaxed text-[#1e293b]">
      {lines.map((raw, idx) => {
        const line = raw.trim();
        if (!line) return <div key={idx} className="h-1" />;
        if (/^---+$/.test(line)) return <hr key={idx} className="border-[#e2e8f0] my-1.5" />;
        if (line.startsWith('### ') || line.startsWith('## ')) {
          const clean = line.replace(/^#{2,3}\s+/, '').replace(/\*\*/g, '');
          return (
            <div key={idx} className="text-[12.5px] font-extrabold text-[#1a73e8] pt-1.5">
              {clean}
            </div>
          );
        }
        if (/^[-*•]\s+/.test(line)) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="text-[#4285f4] font-bold mt-[1px]">•</span>
              <span className="flex-1">{renderInlineBold(line.replace(/^[-*•]\s+/, ''))}</span>
            </div>
          );
        }
        const numMatch = line.match(/^(\d+)\.\s+(.*)$/);
        if (numMatch) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-0.5">
              <span className="w-4 h-4 rounded-full bg-[#e8f0fe] text-[#1a73e8] text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                {numMatch[1]}
              </span>
              <span className="flex-1">{renderInlineBold(numMatch[2])}</span>
            </div>
          );
        }
        return <p key={idx}>{renderInlineBold(line)}</p>;
      })}
    </div>
  );
};

function deriveSessionMeta(sess: ChatSession) {
  const realMsgs = (sess.messages || []).filter((m) => m.intent !== 'welcome');
  const firstUser = realMsgs.find((m) => m.sender === 'user');
  const lastMsg = realMsgs[realMsgs.length - 1];
  const rawTitle = firstUser?.text || lastMsg?.text || 'Shift Conversation';
  const title = rawTitle.length > 46 ? `${rawTitle.slice(0, 46).trim()}…` : rawTitle;
  const preview = lastMsg?.text || 'Tap to continue this conversation with voice or text.';
  const language = lastMsg?.language || firstUser?.language || 'English';
  const turns = realMsgs.length;
  const hasTicket = realMsgs.some((m) => Boolean(m.metadata?.ticket?.ticket_id));
  return { title, preview, language, turns, hasTicket };
}

/**
 * Flagship Fluidic Liquid-Glass Android Experience:
 * - Always opens on a pure, empty Voice-First Home Screen after login (never auto-opens old chats)
 * - Persistent Siri/Gemini Liquid Plasma Orb smoothly animates from center down into the bottom dock
 *   the moment a response/conversation starts (and glides right back to center on New Chat)
 * - Glowing liquid rainbow screen border when mic is active
 * - Top-Left ☰ frosted drawer with clickable AI-app Chat History cards (title, preview, resume with voice/text)
 * - Smoothly expanding 🔍 search text bar + big prominent Camera / 10s Video hero button
 * - Progressive Journey: Text + Steps + Data first -> 2.4s Animation or Realistic 3D ONLY when requested
 */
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

const UI_LOCALE: Record<string, { hi: string; sub: string; tapOrb: string; askPlaceholder: string; cameraBtn: string; cameraSub: string }> = {
  English: {
    hi: 'Hi',
    sub: "Speak naturally or show me what you're looking at",
    tapOrb: 'Tap Orb to Start Live Conversation',
    askPlaceholder: 'Ask Vedanta Intelligence (VI) anything...',
    cameraBtn: 'Open Camera / 10s Video',
    cameraSub: 'Optional — snap a machine, panel, or hazard',
  },
  Hinglish: {
    hi: 'Namaste',
    sub: 'Aaram se boliye ya camera se machine/hazard dikhaiye',
    tapOrb: 'Live Baat Shuru Karne Ke Liye Tap Karein',
    askPlaceholder: 'Vedanta Intelligence (VI) se kuch bhi poochiye...',
    cameraBtn: 'Camera / 10s Video Kholiye',
    cameraSub: 'Optional — machine, panel ya hazard ki photo bhejein',
  },
  'Hindi (Devanagari)': {
    hi: 'नमस्ते',
    sub: 'आराम से बोलें या कैमरा से मशीन या खतरा दिखाएँ',
    tapOrb: 'लाइव बातचीत शुरू करने के लिए टैप करें',
    askPlaceholder: 'वेदांता इंटेलिजेंस (VI) से कुछ भी पूछें...',
    cameraBtn: 'कैमरा / 10s वीडियो खोलें',
    cameraSub: 'वैकल्पिक — मशीन, पैनल या खतरे की फोटो लें',
  },
  Hindi: {
    hi: 'Namaste',
    sub: 'Aaram se boliye ya camera se machine/hazard dikhaiye',
    tapOrb: 'Live Baat Shuru Karne Ke Liye Tap Karein',
    askPlaceholder: 'Vedanta Intelligence (VI) se kuch bhi poochiye...',
    cameraBtn: 'Camera / 10s Video Kholiye',
    cameraSub: 'Optional — machine, panel ya hazard ki photo bhejein',
  },
  Odia: {
    hi: 'ନମସ୍କାର',
    sub: 'ସହଜରେ କୁହନ୍ତୁ କିମ୍ବା କ୍ୟାମେରାରେ ମେସିନ୍ ଦେଖାନ୍ତୁ',
    tapOrb: 'ଲାଇଭ୍ କଥାବାର୍ତ୍ତା ଆରମ୍ଭ କରିବାକୁ ଟ୍ୟାପ୍ କରନ୍ତୁ',
    askPlaceholder: 'Vedanta Intelligence (VI) କୁ କିଛି ବି ପଚାରନ୍ତୁ...',
    cameraBtn: 'କ୍ୟାମେରା / 10s ଭିଡିଓ ଖୋଲନ୍ତୁ',
    cameraSub: 'ବୈକଳ୍ପିକ — ମେସିନ୍ କିମ୍ବା ବିପଦର ଫଟୋ ଉଠାନ୍ତୁ',
  },
  Tamil: {
    hi: 'வணக்கம்',
    sub: 'இயல்பாகப் பேசுங்கள் அல்லது கேமராவில் காட்டுங்கள்',
    tapOrb: 'நேரடி உரையாடலைத் தொடங்க தட்டவும்',
    askPlaceholder: 'Vedanta Intelligence (VI) இடம் எதையும் கேளுங்கள்...',
    cameraBtn: 'கேமரா / 10s வீடியோ திறக்கவும்',
    cameraSub: 'விருப்பம் — இயந்திரம் அல்லது ஆபத்தை படம் எடுங்கள்',
  },
  Telugu: {
    hi: 'నమస్కారం',
    sub: 'సహజంగా మాట్లాడండి లేదా కెమెరాతో చూపించండి',
    tapOrb: 'లైవ్ సంభాషణ ప్రారంభించడానికి నొక్కండి',
    askPlaceholder: 'Vedanta Intelligence (VI) ని ఏదైనా అడగండి...',
    cameraBtn: 'కెమెరా / 10s వీడియో తెరవండి',
    cameraSub: 'ఐచ్ఛికం — యంత్రం లేదా ప్రమాదం ఫోటో తీయండి',
  },
  Bengali: {
    hi: 'নমস্কার',
    sub: 'স্বাভাবিকভাবে বলুন বা ক্যামেরায় দেখান',
    tapOrb: 'লাইভ কথাবার্তা শুরু করতে ট্যাপ করুন',
    askPlaceholder: 'Vedanta Intelligence (VI) কে যেকোনো কিছু জিজ্ঞাসা করুন...',
    cameraBtn: 'ক্যামেরা / 10s ভিডিও খুলুন',
    cameraSub: 'ঐচ্ছিক — মেশিন বা বিপদের ছবি তুলুন',
  },
  Marathi: {
    hi: 'नमस्कार',
    sub: 'सहज बोला किंवा कॅमेऱ्यातून मशीन दाखवा',
    tapOrb: 'लाईव्ह संभाषण सुरू करण्यासाठी टॅप करा',
    askPlaceholder: 'Vedanta Intelligence (VI) ला काहीही विचारा...',
    cameraBtn: 'कॅमेरा / 10s व्हिडिओ उघडा',
    cameraSub: 'पर्यायी — मशीन किंवा धोक्याचा फोटो काढा',
  },
  Gujarati: {
    hi: 'નમસ્તે',
    sub: 'સહજતાથી બોલો અથવા કેમેરામાં બતાવો',
    tapOrb: 'લાઈવ વાતચીત શરૂ કરવા ટૅપ કરો',
    askPlaceholder: 'Vedanta Intelligence (VI) ને કંઈપણ પૂછો...',
    cameraBtn: 'કેમેરા / 10s વિડિયો ખોલો',
    cameraSub: 'વૈકલ્પિક — મશીન અથવા જોખમનો ફોટો લો',
  },
  Kannada: {
    hi: 'ನಮಸ್ಕಾರ',
    sub: 'ಸಹಜವಾಗಿ ಮಾತನಾಡಿ ಅಥವಾ ಕ್ಯಾಮೆರಾದಲ್ಲಿ ತೋರಿಸಿ',
    tapOrb: 'ಲೈವ್ ಸಂಭಾಷಣೆ ಪ್ರಾರಂಭಿಸಲು ಟ್ಯಾಪ್ ಮಾಡಿ',
    askPlaceholder: 'Vedanta Intelligence (VI) ಗೆ ಏನು ಬೇಕಾದರೂ ಕೇಳಿ...',
    cameraBtn: 'ಕ್ಯಾಮೆರಾ / 10s ವೀಡಿಯೊ ತೆರೆಯಿರಿ',
    cameraSub: 'ಐಚ್ಛಿಕ — ಯಂತ್ರ ಅಥವಾ ಅಪಾಯದ ಫೋಟೋ ತೆಗೆಯಿರಿ',
  },
  Urdu: {
    hi: 'Assalam-o-Alaikum',
    sub: 'Aaram se bolein ya camera se machine/hazard dikhayein',
    tapOrb: 'Live Guftagu Shuru Karne Ke Liye Tap Karein',
    askPlaceholder: 'Vedanta Intelligence (VI) se kuch bhi poochein...',
    cameraBtn: 'Camera / 10s Video Kholein',
    cameraSub: 'Optional — machine ya hazard ki tasveer bhejein',
  },
};

export const MobileApp: React.FC<Props> = ({
  user,
  directoryProfile,
  personas,
  messages,
  chatSessions,
  activeSessionId,
  tickets,
  rbacScope,
  activeLanguage,
  onChangeLanguage,
  activeGuide,
  defaultSchematic,
  geoContext,
  micActive,
  liveStatus = 'disconnected',
  liveVoiceState = 'idle',
  liveCaption = '',
  liveAgentCaption = '',
  liveVideoActive = false,
  liveVideoStream = null,
  onToggleMic,
  onToggleLiveVideo,
  onSendVoiceAudio,
  onUseRealGPS,
  onLogin,
  onLogout,
  onNewSession,
  onOpenSession,
  onDeleteSession,
  onSendMessage,
  onConfirmTicket,
  onUploadMedia,
  onSelectGuideAction,
}) => {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerView, setDrawerView] = useState<'none' | 'tickets' | 'history' | 'profile' | 'handover'>('none');
  const [handovers, setHandovers] = useState<any[]>([]);
  const [handoverNote, setHandoverNote] = useState('');
  const [handoverLoto, setHandoverLoto] = useState('LOTO-OD01-07 (Active Tag)');
  const [savingHandover, setSavingHandover] = useState(false);
  const [email, setEmail] = useState('ramesh.worker@vedanta-demo.com');
  const [password, setPassword] = useState('vedanta123');
  const [loginErr, setLoginErr] = useState('');
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [pendingUserMsg, setPendingUserMsg] = useState<string | null>(null);
  const uiText = UI_LOCALE[activeLanguage] || UI_LOCALE.English;
  const [stoppedNotice, setStoppedNotice] = useState(false);
  const [showCaptureSheet, setShowCaptureSheet] = useState(false);
  const [uploadedPreview, setUploadedPreview] = useState<{ url: string; isVideo: boolean; name: string } | null>(null);
  const [checkedSteps, setCheckedSteps] = useState<Record<string, boolean>>({});
  const [confirmedTickets, setConfirmedTickets] = useState<Record<number, 'confirmed' | 'dismissed'>>({});
  const [confirmingTicketIdx, setConfirmingTicketIdx] = useState<number | null>(null);
  const [collapsedVideoIdx, setCollapsedVideoIdx] = useState<Record<number, boolean>>({});
  const [activeVideoUrlByIdx, setActiveVideoUrlByIdx] = useState<Record<number, string>>({});
  const [voiceFeedback, setVoiceFeedback] = useState<string | null>(null);
  const [visualError, setVisualError] = useState<string | null>(null);
  const [requestedVisualMode, setRequestedVisualMode] = useState<'none' | 'blueprint' | '3d'>('none');
  const [generatingVisual, setGeneratingVisual] = useState<'none' | 'blueprint' | '3d'>('none');
  const visualAnchorRef = useRef<HTMLDivElement | null>(null);
  const [liveBlueprintResult, setLiveBlueprintResult] = useState<{
    title: string;
    caption: string;
    image_url?: string;
    svg_markup?: string;
    reused_from_cache: boolean;
    sourceMsg?: ChatMessage;
  } | null>(null);
  const [live3DResult, setLive3DResult] = useState<{ scene: DynamicScene3D; reused_from_cache: boolean } | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const liveVideoElRef = useRef<HTMLVideoElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (liveVideoElRef.current) {
      liveVideoElRef.current.srcObject = liveVideoStream || null;
      if (liveVideoStream) {
        liveVideoElRef.current.play().catch(() => {});
      }
    }
  }, [liveVideoStream]);

  const visibleMessages = messages.filter((m) => m.intent !== 'welcome');
  const inJourney = visibleMessages.length > 0 || uploadedPreview !== null || sending || Boolean(liveAgentCaption);

  // Sessions with at least 1 real turn, newest first
  const meaningfulSessions = chatSessions.filter(
    (s) => (s.messages || []).filter((m) => m.intent !== 'welcome').length > 0,
  );

  // Wire functional Android System Navigation Bar (< Back, ○ Home, □ Recents)
  useEffect(() => {
    const onNav = (ev: Event) => {
      const action = (ev as CustomEvent<string>).detail;
      if (action === 'home') {
        handleStartFresh();
      } else if (action === 'recents') {
        setShowCaptureSheet(false);
        setDrawerOpen(false);
        setDrawerView((v) => (v === 'history' ? 'none' : 'history'));
      } else if (action === 'back') {
        if (showCaptureSheet) setShowCaptureSheet(false);
        else if (drawerOpen) setDrawerOpen(false);
        else if (requestedVisualMode !== 'none') setRequestedVisualMode('none');
        else if (drawerView !== 'none') setDrawerView('none');
        else if (inJourney) handleStartFresh();
      }
    };
    window.addEventListener('saathi-android-nav', onNav);
    const onVoice = (ev: Event) => {
      const transcript = (ev as CustomEvent<string>).detail;
      if (transcript) handleSend(transcript);
    };
    const onVoiceAudio = async (ev: Event) => {
      const detail = (ev as CustomEvent<{ blob: Blob; caption?: string }>).detail;
      if (!detail?.blob || sending) return;
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setStoppedNotice(false);
      setPendingUserMsg(detail.caption?.trim() || '🎙️ Listening & transcribing your voice...');
      setSending(true);
      setDrawerView('none');
      try {
        await onSendVoiceAudio(detail.blob, ctrl.signal);
      } catch (err: any) {
        if (err?.name === 'AbortError') setStoppedNotice(true);
      } finally {
        abortRef.current = null;
        setPendingUserMsg(null);
        setSending(false);
      }
    };
    window.addEventListener('saathi-voice-transcript', onVoice);
    window.addEventListener('saathi-voice-audio', onVoiceAudio);
    return () => {
      window.removeEventListener('saathi-android-nav', onNav);
      window.removeEventListener('saathi-voice-transcript', onVoice);
      window.removeEventListener('saathi-voice-audio', onVoiceAudio);
    };
  });

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginErr('');
    try {
      setUploadedPreview(null);
      setDrawerView('none');
      setRequestedVisualMode('none');
      await onLogin(email, password);
    } catch {
      setLoginErr('Invalid credentials. Use demo password: vedanta123');
    }
  };

  const handleStartFresh = () => {
    setUploadedPreview(null);
    setRequestedVisualMode('none');
    setDrawerView('none');
    setDrawerOpen(false);
    onNewSession();
  };

  const handleResumeSession = (sid: string) => {
    setUploadedPreview(null);
    setRequestedVisualMode('none');
    setDrawerView('none');
    setDrawerOpen(false);
    onOpenSession(sid);
  };

  const handleStopGenerating = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setSending(false);
    setStoppedNotice(true);
  };

  const handleConfirmProposedTicket = async (msgIdx: number, proposed: any) => {
    setConfirmingTicketIdx(msgIdx);
    try {
      // Automatically attach every Level-1 checkbox step the worker completed in this chat!
      const msgSteps: string[] = visibleMessages[msgIdx]?.metadata?.sop?.steps || [];
      const doneSteps = msgSteps.filter((_, si) => checkedSteps[`${msgIdx}-${si}`]);
      await onConfirmTicket({ ...proposed, completed_steps: doneSteps });
      setConfirmedTickets((p) => ({ ...p, [msgIdx]: 'confirmed' }));
      setVoiceFeedback(`Approved & routed to ${proposed.queue_name || 'Maintenance Queue'}.`);
    } finally {
      setConfirmingTicketIdx(null);
    }
  };

  const handleSend = async (textOverride?: string, photoLabel = '', photoUrl = '') => {
    const txt = (textOverride ?? inputText).trim();
    if (!txt || sending) return;
    const low = txt.toLowerCase();
    setVoiceFeedback(null);

    // 1. Voice / Text Confirmation of Pending Proposed Ticket (Human-in-the-Loop!)
    let latestProposedIdx = -1;
    for (let i = visibleMessages.length - 1; i >= 0; i--) {
      if (visibleMessages[i].metadata?.proposed_ticket && !confirmedTickets[i]) {
        latestProposedIdx = i;
        break;
      }
    }
    if (
      latestProposedIdx >= 0 &&
      /\b(yes|confirm|log|file|submit|create|go ahead|haan|kar do)\b.*(ticket|incident|report|it|now)?/.test(low) &&
      low.split(' ').length <= 9
    ) {
      setInputText('');
      await handleConfirmProposedTicket(latestProposedIdx, visibleMessages[latestProposedIdx].metadata!.proposed_ticket);
      return;
    }

    // 2. Voice / Text Checkbox Completion ("I completed step 1", "done with step 2", "all steps completed")
    let latestSopIdx = -1;
    for (let i = visibleMessages.length - 1; i >= 0; i--) {
      if (Array.isArray(visibleMessages[i].metadata?.sop?.steps) && visibleMessages[i].metadata!.sop.steps.length > 0) {
        latestSopIdx = i;
        break;
      }
    }
    if (
      latestSopIdx >= 0 &&
      /\b(done|completed|complete|finished|checked|did|ho gaya|pura)\b/.test(low)
    ) {
      const steps: string[] = visibleMessages[latestSopIdx].metadata!.sop.steps;
      const nextChecked = { ...checkedSteps };
      let matched = 0;

      if (/\b(all|everything|sab|every)\b/.test(low)) {
        steps.forEach((_, si) => {
          nextChecked[`${latestSopIdx}-${si}`] = true;
          matched++;
        });
      } else {
        // Match explicit step numbers (e.g. "step 1 and 2", "1, 2", "first", "second")
        const nums = Array.from(low.matchAll(/\b([1-9])\b/g)).map((m) => parseInt(m[1], 10) - 1);
        if (low.includes('first')) nums.push(0);
        if (low.includes('second')) nums.push(1);
        if (low.includes('third')) nums.push(2);
        if (low.includes('fourth')) nums.push(3);

        nums.forEach((si) => {
          if (si >= 0 && si < steps.length) {
            nextChecked[`${latestSopIdx}-${si}`] = true;
            matched++;
          }
        });

        // Also fuzzy-match step keywords ("cordoned", "valve", "boom", "absorbent", "interlock", "padlock")
        if (matched === 0) {
          steps.forEach((st, si) => {
            const words = st.toLowerCase().split(/\W+/).filter((w) => w.length >= 4);
            if (words.some((w) => low.includes(w))) {
              nextChecked[`${latestSopIdx}-${si}`] = true;
              matched++;
            }
          });
        }

        // If user just said "done" / "completed this", check the next unchecked step!
        if (matched === 0) {
          const nextUnchecked = steps.findIndex((_, si) => !nextChecked[`${latestSopIdx}-${si}`]);
          if (nextUnchecked >= 0) {
            nextChecked[`${latestSopIdx}-${nextUnchecked}`] = true;
            matched++;
          }
        }
      }

      if (matched > 0) {
        setCheckedSteps(nextChecked);
        setInputText('');
        const totalDone = steps.filter((_, si) => nextChecked[`${latestSopIdx}-${si}`]).length;
        const msgFeedback =
          totalDone === steps.length
            ? `All ${steps.length} steps completed! Check the Next Course of Action below.`
            : `Checked off ${matched} step(s) (${totalDone}/${steps.length} done).`;
        setVoiceFeedback(msgFeedback);
        speakText(msgFeedback);
        return;
      }
    }

    // 3. Voice / Text Direct Visual Control (switch between Blueprint Sketch, 3D, or Close by voice!)
    const lastAssistantMsg = [...visibleMessages].reverse().find((m) => m.sender === 'assistant');
    if (lastAssistantMsg && /\b(hide|close)\b.*(3d|animation|sketch|blueprint)/.test(low)) {
      setInputText('');
      setRequestedVisualMode('none');
      return;
    }
    if (
      lastAssistantMsg &&
      lastAssistantMsg.metadata?.show_visual_actions !== false &&
      /\b(show|open|view|switch|make|generate|see)\b.*\b3d\b/.test(low) &&
      low.split(' ').length <= 10
    ) {
      setInputText('');
      await handleRequestLive3D(lastAssistantMsg);
      return;
    }
    if (
      lastAssistantMsg &&
      lastAssistantMsg.metadata?.show_visual_actions !== false &&
      /\b(show|open|view|make|generate|draw|sketch|animate)\b.*(animation|sketch|blueprint|diagram)/.test(low) &&
      low.split(' ').length <= 10
    ) {
      setInputText('');
      await handleRequestLiveBlueprint(lastAssistantMsg);
      return;
    }

    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setStoppedNotice(false);
    setPendingUserMsg(txt);
    setSending(true);
    setInputText('');
    setShowCaptureSheet(false);
    setDrawerView('none');
    setRequestedVisualMode('none');

    try {
      await onSendMessage(txt, photoLabel, photoUrl, ctrl.signal);
    } catch (err: any) {
      if (err?.name === 'AbortError') setStoppedNotice(true);
    } finally {
      abortRef.current = null;
      setPendingUserMsg(null);
      setSending(false);
    }
  };

  const handleFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setStoppedNotice(false);
    const isVideo = file.type.startsWith('video/');
    setUploadedPreview({ url: URL.createObjectURL(file), isVideo, name: file.name });
    setShowCaptureSheet(false);
    setDrawerView('none');
    setRequestedVisualMode('none');
    setSending(true);
    try {
      await onUploadMedia(file, inputText.trim(), ctrl.signal);
      setInputText('');
    } catch (err: any) {
      if (err?.name === 'AbortError') setStoppedNotice(true);
    } finally {
      abortRef.current = null;
      setSending(false);
      e.target.value = '';
    }
  };

  const handleRequestLiveBlueprint = async (msg: ChatMessage) => {
    setVisualError(null);
    setRequestedVisualMode('blueprint');
    setGeneratingVisual('blueprint');
    setTimeout(() => visualAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }), 80);
    try {
      const vc = msg.metadata?.visual_context;
      const machineName = vc?.machine_name || msg.metadata?.detected_object || msg.metadata?.sop?.title || 'Industrial Equipment';
      const focusAction = vc?.target_label || 'Key Safety & Operating Controls';
      const res = await api.generateDynamicBlueprint({
        machine_name: machineName,
        focus_action: focusAction,
        context_summary: msg.text.slice(0, 420),
      });
      setLiveBlueprintResult({
        title: res.title,
        caption: res.caption,
        image_url: res.file_url || res.image_url,
        svg_markup: res.svg_markup,
        reused_from_cache: res.reused_from_cache,
        sourceMsg: msg,
      });
      setTimeout(() => visualAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }), 120);
    } catch {
      setVisualError('Could not generate blueprint animation right now — please tap retry.');
    } finally {
      setGeneratingVisual('none');
    }
  };

  const handleRequestLive3D = async (msg: ChatMessage) => {
    setVisualError(null);
    setRequestedVisualMode('3d');
    setGeneratingVisual('3d');
    setTimeout(() => visualAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }), 80);
    try {
      const vc = msg.metadata?.visual_context;
      const machineName = vc?.machine_name || msg.metadata?.detected_object || msg.metadata?.sop?.title || 'Industrial Equipment';
      const focusAction = vc?.target_label || 'Key Safety Controls';
      const res = await api.generateDynamic3D({
        machine_name: machineName,
        focus_action: focusAction,
        context_summary: msg.text.slice(0, 420),
      });
      setLive3DResult({ scene: res.scene, reused_from_cache: res.reused_from_cache });
      setTimeout(() => visualAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }), 120);
    } catch {
      setVisualError('Could not generate 3D assembly right now — please tap retry.');
    } finally {
      setGeneratingVisual('none');
    }
  };

  const openHandoverView = async () => {
    setDrawerView('handover');
    setDrawerOpen(false);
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

  const speakText = (text: string) => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
    }
  };

  // --- Clean Modern Login Screen ---
  if (!user) {
    return (
      <div className="h-full bg-gradient-to-b from-[#ffffff] via-[#f8fafc] to-[#eef2ff] p-6 flex flex-col justify-center">
        <div className="text-center mb-6">
          <div className="w-20 h-20 mx-auto rounded-3xl bg-white border border-[#e2e8f0] flex items-center justify-center shadow-lg p-2">
            <img src="/vedanta-vi-logo.svg" alt="Vedanta Intelligence (VI)" className="w-full h-full object-contain" />
          </div>
          <h2 className="mt-4 text-xl font-extrabold text-[#003d73]">
            Vedanta Intelligence <span className="text-[#00A651]">(VI)</span>
          </h2>
          <p className="text-xs text-[#64748b] mt-1">Sign in for skill guidance, safety & field ops</p>
        </div>

        <form onSubmit={handleLoginSubmit} className="space-y-3">
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Work Email"
            className="w-full rounded-2xl bg-white border border-[#e2e8f0] px-4 py-3 text-xs shadow-2xs focus:outline-none focus:border-[#4285f4]"
            required
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            className="w-full rounded-2xl bg-white border border-[#e2e8f0] px-4 py-3 text-xs shadow-2xs focus:outline-none focus:border-[#4285f4]"
            required
          />
          {loginErr && <div className="text-xs text-[#ea4335] font-medium">{loginErr}</div>}
          <button
            type="submit"
            className="w-full py-3 rounded-2xl bg-[#0f172a] text-white text-xs font-bold shadow-md hover:bg-[#1e293b] transition cursor-pointer"
          >
            Continue
          </button>
        </form>

        <div className="mt-6 space-y-1.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#94a3b8] text-center mb-2">Quick Demo Personas</div>
          {personas.map((p) => (
            <button
              key={p.user_id}
              onClick={() => {
                setUploadedPreview(null);
                setDrawerView('none');
                setRequestedVisualMode('none');
                onLogin(p.email, 'vedanta123');
              }}
              className="w-full text-left px-3.5 py-2.5 rounded-2xl bg-white/85 backdrop-blur border border-[#e2e8f0] hover:border-[#4285f4] flex items-center justify-between transition cursor-pointer"
            >
              <div>
                <div className="text-xs font-bold text-[#0f172a]">{p.full_name}</div>
                <div className="text-[10px] text-[#64748b]">{p.site_name}</div>
              </div>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#e8f0fe] text-[#1a73e8]">{p.role}</span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col bg-gradient-to-b from-[#ffffff] via-[#f8fafc] to-[#eef2ff]/60 relative overflow-hidden">
      <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleFilePicked} />
      <input ref={videoInputRef} type="file" accept="video/*" capture="environment" className="hidden" onChange={handleFilePicked} />
      <input ref={galleryInputRef} type="file" accept="image/*,video/*" className="hidden" onChange={handleFilePicked} />

      {/* Clean Top Glass Header: Left ☰ Hamburger | Center Title | Right + New Chat */}
      <div className="px-4 py-3 flex items-center justify-between gap-2 shrink-0 z-30">
        <button
          onClick={() => setDrawerOpen(true)}
          className="w-10 h-10 rounded-full bg-white/90 backdrop-blur border border-[#e2e8f0] flex items-center justify-center text-[#0f172a] shadow-2xs hover:bg-[#f1f5f9] transition cursor-pointer shrink-0"
          title="Menu & History"
        >
          <Menu className="w-4 h-4" />
        </button>

        <div className="flex items-center justify-center gap-2 flex-1 min-w-0">
          <img src="/vedanta-vi-logo.svg" alt="VI" className="w-7 h-7 rounded-lg border border-[#e2e8f0] bg-white p-0.5 shrink-0" />
          <div className="text-left min-w-0">
            <div className="text-xs font-extrabold tracking-tight text-[#003d73] truncate">
              Vedanta Intelligence <span className="text-[#00A651]">(VI)</span>
            </div>
            <div className="flex items-center gap-1">
              <select
                aria-label="Active Language"
                value={GEMINI_LIVE_LANGUAGES.includes(activeLanguage) ? activeLanguage : 'English'}
                onChange={(e) => onChangeLanguage?.(e.target.value)}
                className="text-[10px] font-bold text-[#00A651] bg-transparent focus:outline-none cursor-pointer pr-0.5"
                title="Instant Language Switch (All Gemini Live Languages)"
              >
                {GEMINI_LIVE_LANGUAGES.map((langOpt) => (
                  <option key={langOpt} value={langOpt} className="text-[#0f172a] bg-white">
                    {langOpt}
                  </option>
                ))}
              </select>
              <span className="text-[9.5px] font-semibold text-[#64748b]">• Auto</span>
            </div>
          </div>
        </div>

        <button
          onClick={handleStartFresh}
          className={`w-10 h-10 rounded-full bg-white/90 backdrop-blur border border-[#e2e8f0] flex items-center justify-center text-[#0f172a] shadow-2xs hover:border-[#4285f4] transition cursor-pointer shrink-0 ${
            inJourney || drawerView !== 'none' ? 'opacity-100' : 'opacity-40'
          }`}
          title="New Voice Chat"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>

      {/* Main Content Area */}
      <div className={`flex-1 overflow-y-auto px-4 flex flex-col relative z-10 ${drawerView === 'none' ? 'pb-24' : 'pb-4'}`}>
        {drawerView === 'tickets' ? (
          <div className="space-y-2.5 pt-1 flow-card">
            <div className="flex items-center justify-between">
              <div className="text-xs font-bold text-[#0f172a]">Tickets ({rbacScope})</div>
              <button onClick={() => setDrawerView('none')} className="text-xs font-semibold text-[#4285f4] cursor-pointer">Back</button>
            </div>
            {tickets.map((t) => (
              <div key={t.ticket_id} className="bg-white/95 backdrop-blur border border-[#e2e8f0] rounded-2xl p-3.5 shadow-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-[#4285f4]">{t.ticket_id}</span>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${t.severity === 'HIGH' ? 'bg-[#fce8e6] text-[#ea4335]' : 'bg-[#e6f4ea] text-[#34a853]'}`}>
                    {t.severity}
                  </span>
                </div>
                <div className="text-xs font-bold text-[#0f172a]">{t.title}</div>
                <div className="text-[11px] text-[#64748b]">{t.reporter_name} • {t.site_id}</div>
                <a href={t.report_html_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#4285f4] pt-1">
                  <FileText className="w-3 h-3" /> Open Printable Report ↗
                </a>
              </div>
            ))}
          </div>
        ) : drawerView === 'handover' ? (
          /* ===== MULTI-SHIFT MEMORY BANK & HANDOVER (INSPIRED BY CONVEYOR AGENT GOLDEN DEMO) ===== */
          <div className="space-y-3 pt-1 flow-card pb-6">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-bold text-[#0f172a]">Shift Handover Memory</div>
                <div className="text-[10px] text-[#64748b]">Carries LOTO tags & hazards across shifts</div>
              </div>
              <button onClick={() => setDrawerView('none')} className="text-xs font-semibold text-[#4285f4] cursor-pointer">Back</button>
            </div>

            <form onSubmit={handleSaveHandover} className="bg-white/95 border border-[#e2e8f0] rounded-3xl p-3.5 shadow-xs space-y-2">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#1a73e8]">Log Outgoing Shift Note</div>
              <textarea
                rows={2}
                value={handoverNote}
                onChange={(e) => setHandoverNote(e.target.value)}
                placeholder="Summarize equipment status, open hazards, or pending workshop work..."
                className="w-full rounded-2xl bg-[#f8fafc] border border-[#e2e8f0] px-3 py-2 text-xs focus:outline-none focus:border-[#4285f4]"
              />
              <input
                type="text"
                value={handoverLoto}
                onChange={(e) => setHandoverLoto(e.target.value)}
                placeholder="LOTO Tag Status"
                className="w-full rounded-2xl bg-[#f8fafc] border border-[#e2e8f0] px-3 py-1.5 text-[11px] focus:outline-none focus:border-[#4285f4]"
              />
              <button
                type="submit"
                disabled={savingHandover || !handoverNote.trim()}
                className="w-full py-2 rounded-2xl bg-[#0f172a] text-white text-xs font-bold hover:bg-[#1e293b] disabled:opacity-50 cursor-pointer"
              >
                {savingHandover ? 'Saving...' : 'Save to Multi-Shift Memory'}
              </button>
            </form>

            <div className="space-y-2">
              {handovers.map((h) => (
                <div key={h.handover_id} className="bg-white/95 border border-[#e2e8f0] rounded-2xl p-3 shadow-2xs space-y-1">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="font-bold text-[#1a73e8]">{h.from_shift} → {h.to_shift}</span>
                    <span className="px-2 py-0.5 rounded-full bg-[#fef3c7] text-[#92400e] font-bold">{h.loto_tags}</span>
                  </div>
                  <div className="text-[11.5px] text-[#0f172a] leading-snug">{h.summary}</div>
                  <div className="text-[10px] text-[#64748b]">By {h.author_name} • {h.site_id}</div>
                </div>
              ))}
            </div>
          </div>
        ) : drawerView === 'profile' ? (
          /* ===== ACTIVE DIRECTORY / EMPLOYEE DIRECTORY PROFILE VIEW (DEMO DATA) ===== */
          <div className="space-y-3 pt-1 flow-card pb-6">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-bold text-[#0f172a]">Employee Directory</div>
                <div className="text-[10px] text-[#64748b]">{directoryProfile?.directory_source || 'Azure AD / Workday HR (Demo)'}</div>
              </div>
              <button onClick={() => setDrawerView('none')} className="text-xs font-semibold text-[#4285f4] cursor-pointer">Back</button>
            </div>

            <div className="bg-white/95 border border-[#e2e8f0] rounded-3xl p-4 shadow-xs space-y-3">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#4285f4] via-[#a142f4] to-[#34a853] text-white flex items-center justify-center font-extrabold text-base shadow-sm shrink-0">
                  {user.full_name.slice(0, 2).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#0f172a] truncate">{directoryProfile?.full_name || user.full_name}</div>
                  <div className="text-[11px] font-semibold text-[#1a73e8]">{directoryProfile?.job_title || user.role}</div>
                  <div className="text-[10px] text-[#64748b]">ID: {directoryProfile?.employee_id || user.user_id}</div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 pt-2 border-t border-[#f1f5f9] text-[11px]">
                <div className="flex items-start gap-2">
                  <Building2 className="w-3.5 h-3.5 text-[#64748b] mt-0.5 shrink-0" />
                  <div>
                    <div className="text-[10px] text-[#94a3b8] uppercase font-bold">Department & Site</div>
                    <div className="font-semibold text-[#0f172a]">{directoryProfile?.department || 'Operations'}</div>
                    <div className="text-[#475569]">{directoryProfile?.site_name || user.site_name} • {directoryProfile?.shift_schedule}</div>
                  </div>
                </div>

                <div className="flex items-start gap-2">
                  <UserCheck className="w-3.5 h-3.5 text-[#34a853] mt-0.5 shrink-0" />
                  <div>
                    <div className="text-[10px] text-[#94a3b8] uppercase font-bold">Reporting Manager</div>
                    <div className="font-semibold text-[#0f172a]">{directoryProfile?.manager_name}</div>
                    <div className="text-[#475569]">{directoryProfile?.manager_title}</div>
                    <div className="text-[#1a73e8] text-[10.5px]">{directoryProfile?.manager_email}</div>
                  </div>
                </div>

                <div className="flex items-start gap-2">
                  <Mail className="w-3.5 h-3.5 text-[#4285f4] mt-0.5 shrink-0" />
                  <div>
                    <div className="text-[10px] text-[#94a3b8] uppercase font-bold">AD UPN / Corporate Email</div>
                    <div className="font-semibold text-[#0f172a]">{directoryProfile?.ad_upn || user.email}</div>
                  </div>
                </div>

                <div className="flex items-start gap-2">
                  <Phone className="w-3.5 h-3.5 text-[#ea4335] mt-0.5 shrink-0" />
                  <div>
                    <div className="text-[10px] text-[#94a3b8] uppercase font-bold">Phone & Emergency Desk</div>
                    <div className="font-semibold text-[#0f172a]">{directoryProfile?.phone}</div>
                    <div className="text-[#475569] text-[10.5px]">{directoryProfile?.emergency_contact}</div>
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-white/95 border border-[#e2e8f0] rounded-3xl p-3.5 shadow-xs space-y-2.5">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#94a3b8] flex items-center gap-1 mb-1.5">
                  <Shield className="w-3 h-3 text-[#4285f4]" /> Active Directory Security Groups
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(directoryProfile?.ad_groups || user.sso_groups || []).map((g) => (
                    <span key={g} className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#f1f5f9] text-[#334155]">
                      {g}
                    </span>
                  ))}
                </div>
              </div>

              <div className="pt-2 border-t border-[#f1f5f9]">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#94a3b8] flex items-center gap-1 mb-1.5">
                  <BadgeCheck className="w-3 h-3 text-[#34a853]" /> Safety Certifications
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(directoryProfile?.certifications || user.certifications || []).map((c) => (
                    <span key={c} className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#e6f4ea] text-[#188038]">
                      {c}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        ) : drawerView === 'history' ? (
          /* ===== CLEAN CHAT HEADING CARDS + DELETE OPTION ===== */
          <div className="space-y-2 pt-1 flow-card">
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold text-[#0f172a]">Conversations</div>
              <button
                onClick={handleStartFresh}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#0f172a] text-white text-[11px] font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> New
              </button>
            </div>

            {meaningfulSessions.length === 0 ? (
              <div className="bg-white/90 border border-[#e2e8f0] rounded-3xl p-6 text-center space-y-2 mt-4">
                <MessageSquare className="w-7 h-7 text-[#94a3b8] mx-auto" />
                <div className="text-xs font-bold text-[#0f172a]">No past conversations yet</div>
                <div className="text-[11px] text-[#64748b]">Start speaking or type below to begin.</div>
              </div>
            ) : (
              meaningfulSessions.map((sess) => {
                const meta = deriveSessionMeta(sess);
                const isActive = sess.session_id === activeSessionId && visibleMessages.length > 0;
                return (
                  <div
                    key={sess.session_id}
                    onClick={() => handleResumeSession(sess.session_id)}
                    className={`w-full rounded-2xl px-3.5 py-3 border flex items-center justify-between gap-2 transition cursor-pointer group ${
                      isActive
                        ? 'bg-[#f0f6ff] border-[#4285f4] shadow-2xs'
                        : 'bg-white/95 border-[#e2e8f0] hover:border-[#4285f4]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <MessageSquare className="w-4 h-4 text-[#4285f4] shrink-0" />
                      <div className="text-xs font-bold text-[#0f172a] truncate">{meta.title}</div>
                    </div>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteSession(sess.session_id);
                      }}
                      className="w-7 h-7 rounded-full flex items-center justify-center text-[#94a3b8] hover:text-[#ea4335] hover:bg-[#fce8e6] transition cursor-pointer shrink-0"
                      title="Delete conversation"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        ) : !inJourney ? (
          /* ===== EMPTY PURE VOICE-FIRST LANDING PAGE (GREETING TOP + CAMERA HERO BOTTOM; ORB FLOATS DEAD-CENTER) ===== */
          <div className="flex-1 flex flex-col items-center justify-between pt-4 pb-2 text-center">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/85 border border-[#e2e8f0] text-[10.5px] font-semibold text-[#475569] shadow-2xs">
                <MapPin className="w-3 h-3 text-[#34a853]" />
                {geoContext ? `${geoContext.state} • ${geoContext.weather.temp_c}°C` : 'Site Ready'}
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-[#0f172a] mt-3">
                {uiText.hi} {user.full_name.split(' ')[0]}
              </h1>
              <p className="text-xs text-[#64748b]">{uiText.sub}</p>
            </div>

            {/* Center Siri / Gemini Voice Orb with Expanding Voice Waves (Mic NEVER rotates!) */}
            <div className="relative flex flex-col items-center my-2">
              <div className="relative flex items-center justify-center w-36 h-36">
                {micActive && (
                  <>
                    <span className="voice-wave-ring" />
                    <span className="voice-wave-ring delay-1" />
                    <span className="voice-wave-ring delay-2" />
                  </>
                )}
                <button
                  onClick={onToggleMic}
                  className={`liquid-orb w-32 h-32 flex items-center justify-center text-white cursor-pointer z-10 ${
                    micActive ? 'listening' : 'hover:scale-105'
                  }`}
                  title={micActive ? 'Stop Listening' : 'Tap to Speak'}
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
              <div className="mt-4 text-xs font-bold text-[#0f172a]">
                {!micActive
                  ? uiText.tapOrb
                  : liveStatus === 'connecting'
                    ? 'Connecting Gemini Live...'
                    : liveVoiceState === 'speaking'
                      ? 'VI is Speaking — Interrupt Anytime'
                      : liveVoiceState === 'thinking'
                        ? 'Checking Vedanta SOPs...'
                        : 'Live • Speak Naturally (Hands-Free)'}
              </div>
              {micActive && liveCaption ? (
                <div className="mt-2 px-3.5 py-2 rounded-2xl bg-white/95 border border-[#bfdbfe] text-xs font-semibold text-[#003d73] shadow-xs max-w-[290px]">
                  “{liveCaption}”
                </div>
              ) : (
                <div className="text-[11px] text-[#64748b] mt-0.5">All Gemini Live languages • Instant auto-switch (Hinglish, Odia, Tamil…)</div>
              )}

              {/* Live Video Toggle Switch (Off by Default to Save Video Token Costs!) */}
              {onToggleLiveVideo && (
                <button
                  onClick={onToggleLiveVideo}
                  className={`mt-3 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-[11px] font-bold border transition cursor-pointer ${
                    liveVideoActive
                      ? 'bg-[#e6f4ea] border-[#00A651] text-[#006b34] shadow-xs'
                      : 'bg-white/90 border-[#e2e8f0] text-[#475569] hover:border-[#00529B]'
                  }`}
                  title="Toggle 1 FPS Live Camera Vision (Off by default to save video tokens)"
                >
                  <Video className={`w-3.5 h-3.5 ${liveVideoActive ? 'text-[#00A651]' : 'text-[#64748b]'}`} />
                  <span>{liveVideoActive ? 'Live Video: ON (1 FPS)' : 'Live Video: OFF (Saves Tokens)'}</span>
                  <span
                    className={`w-7 h-4 rounded-full p-0.5 flex items-center transition ${
                      liveVideoActive ? 'bg-[#00A651] justify-end' : 'bg-[#cbd5e1] justify-start'
                    }`}
                  >
                    <span className="w-3 h-3 rounded-full bg-white shadow-xs" />
                  </span>
                </button>
              )}

              {liveVideoActive && liveVideoStream && (
                <div className="mt-2.5 w-44 h-28 rounded-2xl overflow-hidden border-2 border-[#00A651] shadow-md bg-black relative">
                  <video ref={liveVideoElRef} autoPlay playsInline muted className="w-full h-full object-cover" />
                  <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-full bg-black/70 text-[9px] font-bold text-[#4ade80]">
                    ● LIVE VISION
                  </span>
                </div>
              )}
            </div>

            {/* BIG Prominent Camera / 10s Video Hero Action (sits cleanly above the bottom chat bar) */}
            <div className="w-full pb-2">
              <button
                onClick={() => setShowCaptureSheet(true)}
                className="w-full py-3.5 px-5 rounded-3xl bg-[#0f172a] text-white flex items-center justify-center gap-3 shadow-xl hover:bg-[#1e293b] active:scale-[0.98] transition cursor-pointer"
              >
                <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-[#4285f4] to-[#34a853] flex items-center justify-center">
                  <Camera className="w-5 h-5 text-white" />
                </div>
                <div className="text-left">
                  <div className="text-sm font-bold leading-tight">Open Camera / 10s Video</div>
                  <div className="text-[10.5px] text-[#cbd5e1]">Optional — snap a machine, panel, or hazard</div>
                </div>
              </button>
            </div>
          </div>
        ) : (
          /* ===== PROGRESSIVE CONVERSATION JOURNEY (TEXT & STEPS FIRST -> 3D / ANIMATION ON DEMAND) ===== */
          <div className="space-y-3 pt-1">
            {uploadedPreview && (
              <div className="bg-white/95 backdrop-blur border border-[#e2e8f0] rounded-2xl p-2.5 flex items-center gap-3 shadow-xs flow-card">
                {uploadedPreview.isVideo ? (
                  <video src={uploadedPreview.url} controls muted className="w-20 h-14 rounded-xl object-cover bg-black shrink-0" />
                ) : (
                  <img src={uploadedPreview.url} alt="Field capture" className="w-14 h-14 rounded-xl object-cover shrink-0" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-[#0f172a] truncate">{uploadedPreview.name}</div>
                  <div className="text-[10.5px] text-[#64748b]">{uploadedPreview.isVideo ? '10s video context attached' : 'Field photo attached'}</div>
                </div>
              </div>
            )}

            {visibleMessages.map((m, idx) => (
              <div
                key={idx}
                className={`flow-card rounded-3xl p-3.5 text-xs leading-relaxed ${
                  m.sender === 'user'
                    ? 'bg-[#0f172a] text-white ml-8 shadow-sm'
                    : 'bg-white/95 backdrop-blur border border-[#e2e8f0] text-[#0f172a] shadow-sm'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5 text-[10px] font-bold opacity-70">
                  <span>{m.sender === 'user' ? user.full_name.split(' ')[0] : 'Vedanta Intelligence (VI)'} • {m.language}</span>
                  {m.sender === 'assistant' && (
                    <button onClick={() => speakText(m.text)} className="hover:text-[#4285f4] cursor-pointer" title="Listen">
                      <Volume2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                  {/* Active Safety Gate Banner (Blocks Work Until All Containment Steps Checked — Inspired by Connected Worker Demo 1747) */}
                  {m.sender === 'assistant' && m.metadata?.safety_gate_blocked && (() => {
                    const steps: string[] = m.metadata?.sop?.steps || [];
                    const gateCleared = steps.length > 0 && steps.every((_, si) => checkedSteps[`${idx}-${si}`]);
                    return (
                      <div
                        className={`mb-2.5 px-3 py-2 rounded-2xl text-[10.5px] font-extrabold flex items-center justify-between gap-2 ${
                          gateCleared
                            ? 'bg-[#dcfce7] text-[#166534] border border-[#86efac]'
                            : 'bg-[#fef2f2] text-[#b91c1c] border border-[#fca5a5]'
                        }`}
                      >
                        <span>
                          {gateCleared ? '✓ SAFETY GATE CLEARED — Area Verified' : '⛔ SAFETY GATE: WORK BLOCKED — Hazard Active'}
                        </span>
                        <span className="text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-white/70">
                          {gateCleared ? 'PASS' : 'HOLD'}
                        </span>
                      </div>
                    );
                  })()}

                  <FormattedMessage text={m.text} isUser={m.sender === 'user'} />

                  {/* One-Tap Visual Verification CTA when VI asks for a photo / live camera to distinguish oil vs. acid vs. fire */}
                  {m.sender === 'assistant' && m.metadata?.needs_visual_verification && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      <button
                        onClick={() => setShowCaptureSheet(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#00529B] text-white text-[10.5px] font-bold hover:bg-[#003d73] cursor-pointer shadow-xs"
                      >
                        <Camera className="w-3.5 h-3.5" /> Upload Photo / 10s Video
                      </button>
                      {onToggleLiveVideo && (
                        <button
                          onClick={onToggleLiveVideo}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#e6f4ea] border border-[#00A651] text-[#006b34] text-[10.5px] font-bold hover:bg-[#d1fae5] cursor-pointer"
                        >
                          <Video className="w-3.5 h-3.5" /> {liveVideoActive ? 'Live Video ON' : 'Turn On Live Video'}
                        </button>
                      )}
                    </div>
                  )}

                  {/* Telemetry / Vision Proof / Modular Skill Badges */}
                  {m.sender === 'assistant' && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {(m.metadata?.identified_brand || m.metadata?.identified_model) && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#e8f0fe] text-[#1a73e8] text-[9.5px] font-bold">
                          🔍 {[m.metadata.identified_brand, m.metadata.identified_model].filter(Boolean).join(' ')}
                        </span>
                      )}
                      {m.metadata?.gauge_reading?.value && (
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[9.5px] font-bold ${
                            m.metadata.gauge_reading.status === 'NORMAL'
                              ? 'bg-[#e6f4ea] text-[#188038]'
                              : 'bg-[#fce8e6] text-[#d93025]'
                          }`}
                        >
                          📟 Gauge: {m.metadata.gauge_reading.value} {m.metadata.gauge_reading.unit} ({m.metadata.gauge_reading.status})
                        </span>
                      )}
                      {m.metadata?.evidence_sha256 && (
                        <span
                          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#f1f5f9] text-[#334155] text-[9.5px] font-mono font-semibold"
                          title={`Cryptographic Visual Proof SHA-256: ${m.metadata.evidence_sha256}`}
                        >
                          🔒 SHA-256: {String(m.metadata.evidence_sha256).slice(0, 10)}…
                        </span>
                      )}
                      {m.metadata?.active_skill && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#f3e8ff] text-[#7c3aed] text-[9.5px] font-bold">
                          ⚡ Skill: {m.metadata.active_skill}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Show Simulated or Captured Field Picture Inside User Chat Bubble */}
                  {m.sender === 'user' && m.metadata?.photo_url && (
                    <div className="mt-2.5 rounded-2xl overflow-hidden border border-white/15 bg-black/20">
                      <img
                        src={m.metadata.photo_url}
                        alt={m.metadata.photo_label || 'Field photo'}
                        className="w-full h-36 object-cover"
                      />
                      <div className="px-2.5 py-1 text-[10px] text-[#cbd5e1] flex items-center justify-between">
                        <span>📷 {m.metadata.photo_label || 'Field Capture'}</span>
                        <span className="text-[9px] uppercase tracking-wider text-[#93c5fd]">Simulated Photo</span>
                      </div>
                    </div>
                  )}

                {/* Grounded Steps (Tap OR Check Off by Voice -> Auto Next Course of Action when All Done!) */}
                {m.metadata?.sop?.steps && (
                  <div className="mt-3 pt-2.5 border-t border-[#f1f5f9] space-y-1.5">
                    <div className="flex items-center justify-between">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[#4285f4]">
                        {m.metadata.sop.sop_id} • Guided Steps
                      </div>
                      <span className="text-[9.5px] font-semibold text-[#64748b]">
                        {m.metadata.sop.steps.filter((_: string, si: number) => checkedSteps[`${idx}-${si}`]).length}/
                        {m.metadata.sop.steps.length} done
                      </span>
                    </div>
                    {m.metadata.sop.steps.map((st: string, si: number) => {
                      const key = `${idx}-${si}`;
                      return (
                        <label key={key} className="flex items-start gap-2 text-[11.5px] text-[#334155] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={!!checkedSteps[key]}
                            onChange={() => setCheckedSteps((p) => ({ ...p, [key]: !p[key] }))}
                            className="mt-0.5 accent-[#34a853]"
                          />
                          <span className={checkedSteps[key] ? 'line-through text-[#94a3b8]' : ''}>{st}</span>
                        </label>
                      );
                    })}
                    <div className="text-[9.5px] text-[#94a3b8] pt-0.5">
                      Tip: Say “I completed step 1” or “all steps done” by voice.
                    </div>

                    {/* Automatic Next Course of Action Card once ALL checkboxes are completed! */}
                    {m.metadata.sop.steps.length > 0 &&
                      m.metadata.sop.steps.every((_: string, si: number) => checkedSteps[`${idx}-${si}`]) && (
                        <div className="mt-2.5 p-3 rounded-2xl bg-[#ecfdf5] border border-[#a7f3d0] space-y-2 flow-card">
                          <div className="text-[10.5px] font-extrabold text-[#065f46] flex items-center gap-1.5">
                            <BadgeCheck className="w-4 h-4 text-[#059669]" /> All Steps Completed — Next Course of Action
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {m.metadata?.proposed_ticket && !confirmedTickets[idx] && (
                              <button
                                onClick={() => handleConfirmProposedTicket(idx, m.metadata!.proposed_ticket)}
                                className="px-3 py-1.5 rounded-full bg-[#059669] text-white text-[10.5px] font-bold hover:bg-[#047857] cursor-pointer"
                              >
                                Confirm & Log SAP EHS Ticket
                              </button>
                            )}
                            <button
                              onClick={() => setShowCaptureSheet(true)}
                              className="px-3 py-1.5 rounded-full bg-white border border-[#6ee7b7] text-[#065f46] text-[10.5px] font-bold hover:bg-[#d1fae5] cursor-pointer"
                            >
                              📷 Capture Clearance Photo
                            </button>
                            <button
                              onClick={() => handleSend('All containment steps are done. Please draft a shift supervisor clearance update.')}
                              className="px-3 py-1.5 rounded-full bg-white border border-[#6ee7b7] text-[#065f46] text-[10.5px] font-bold hover:bg-[#d1fae5] cursor-pointer"
                            >
                              Notify Shift Supervisor
                            </button>
                          </div>
                        </div>
                      )}
                  </div>
                )}

                {/* Human-in-the-Loop Repair / Incident Approval Card (Agent Auto-Populates Everything — Worker Only Approves!) */}
                {m.sender === 'assistant' && m.metadata?.proposed_ticket && !confirmedTickets[idx] && (
                  <div className="mt-3 p-3 rounded-2xl bg-[#fffbeb] border border-[#fde68a] space-y-2 flow-card">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#b45309]">
                        {m.metadata.proposed_ticket.ticket_type === 'SAP_PM_REPAIR'
                          ? 'Pre-Filled Workshop Repair Request'
                          : 'Confirm Before Logging Ticket'}
                      </span>
                      <span className="text-[9.5px] font-bold px-2 py-0.5 rounded-full bg-[#fef3c7] text-[#92400e]">
                        {m.metadata.proposed_ticket.severity}
                      </span>
                    </div>
                    <div className="text-[11.5px] font-bold text-[#0f172a]">{m.metadata.proposed_ticket.title}</div>
                    {m.metadata.proposed_ticket.queue_name && (
                      <div className="text-[10px] text-[#78350f] font-semibold">
                        Queue: {m.metadata.proposed_ticket.queue_name}
                      </div>
                    )}
                    <div className="text-[10px] text-[#92400e]">
                      Auto-includes: completed Level-1 checks, site GPS/weather, spare BOM{m.metadata.proposed_ticket.photo_url ? ' & attached photo' : ''}.
                    </div>
                    <div className="flex items-center gap-2 pt-0.5">
                      <button
                        disabled={confirmingTicketIdx === idx}
                        onClick={() => handleConfirmProposedTicket(idx, m.metadata!.proposed_ticket)}
                        className="px-3.5 py-1.5 rounded-full bg-[#0f172a] text-white text-[10.5px] font-bold hover:bg-[#1e293b] cursor-pointer disabled:opacity-50"
                      >
                        {confirmingTicketIdx === idx ? 'Routing...' : 'Approve & Send to Queue'}
                      </button>
                      <button
                        onClick={() => setConfirmedTickets((p) => ({ ...p, [idx]: 'dismissed' }))}
                        className="px-3 py-1.5 rounded-full bg-white border border-[#e2e8f0] text-[#64748b] text-[10.5px] font-semibold hover:text-[#0f172a] cursor-pointer"
                      >
                        Not Now
                      </button>
                    </div>
                  </div>
                )}

                {/* Inline 3-View Technical CAD Blueprint Preview (Shown Immediately Without Extra Clicks!) */}
                {m.sender === 'assistant' && m.metadata?.blueprint_preview?.image_url && (
                  <div className="mt-3 p-2.5 rounded-2xl bg-[#f8fafc] border border-[#cbd5e1] space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-[10.5px] font-extrabold text-[#003d73] truncate">
                        📐 {m.metadata.blueprint_preview.title || '3-View Technical CAD Blueprint'}
                      </div>
                      <a
                        href={m.metadata.blueprint_preview.image_url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[9.5px] font-bold text-[#00529B] hover:underline shrink-0"
                      >
                        Zoom ↗
                      </a>
                    </div>
                    <a href={m.metadata.blueprint_preview.image_url} target="_blank" rel="noreferrer" className="block rounded-xl overflow-hidden border border-[#e2e8f0] bg-white">
                      <img
                        src={m.metadata.blueprint_preview.image_url}
                        alt={m.metadata.blueprint_preview.title || 'Technical Blueprint'}
                        className="w-full h-auto object-contain block"
                      />
                    </a>
                    {m.metadata.blueprint_preview.caption && (
                      <div className="text-[9.5px] text-[#475569]">{m.metadata.blueprint_preview.caption}</div>
                    )}
                  </div>
                )}

                {/* Internal Vedanta HSE Training Library Video Player (Auto-Expanded & In-Place Switcher — Zero External Branding!) */}
                {m.sender === 'assistant' && m.metadata?.training_video && (() => {
                  const tv = m.metadata.training_video;
                  const isOpen = !collapsedVideoIdx[idx];
                  const curUrl = activeVideoUrlByIdx[idx] || tv.embed_url;
                  const allClips = [
                    { title: tv.title, embed_url: tv.embed_url },
                    ...(Array.isArray(tv.secondary_videos) ? tv.secondary_videos : []),
                  ].filter((c) => Boolean(c.embed_url));
                  return (
                    <div className="mt-3 p-3 rounded-2xl bg-[#f8fafc] border border-[#bfdbfe] space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-7 h-7 rounded-xl bg-[#00529B] text-white flex items-center justify-center shrink-0">
                            <Video className="w-3.5 h-3.5" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-[11px] font-bold text-[#003d73] truncate">{tv.title}</div>
                            <div className="text-[9.5px] text-[#00A651] font-semibold">
                              Vedanta HSE Training Library • {tv.video_id} • {tv.duration}
                            </div>
                          </div>
                        </div>
                        <button
                          onClick={() => setCollapsedVideoIdx((p) => ({ ...p, [idx]: isOpen }))}
                          className="px-2.5 py-1 rounded-full bg-[#e8f0fe] text-[#00529B] text-[10px] font-bold hover:bg-[#d2e3fc] cursor-pointer shrink-0"
                        >
                          {isOpen ? 'Hide' : '▶ Play'}
                        </button>
                      </div>
                      {isOpen && (
                        <div className="rounded-xl bg-[#0f172a] text-white p-2.5 space-y-2 flow-card">
                          {curUrl && (
                            <div className="w-full aspect-video rounded-lg overflow-hidden bg-black">
                              <iframe
                                src={curUrl}
                                title={tv.title}
                                className="w-full h-full border-0"
                                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                                allowFullScreen
                              />
                            </div>
                          )}
                          {allClips.length > 1 && (
                            <div className="space-y-1 pt-0.5">
                              <div className="text-[9px] font-bold uppercase tracking-wider text-[#93c5fd]">
                                Vedanta HSE Video Modules (Tap to Switch)
                              </div>
                              <div className="flex flex-wrap gap-1">
                                {allClips.map((clip, ci) => {
                                  const active = curUrl === clip.embed_url;
                                  return (
                                    <button
                                      key={ci}
                                      onClick={() => setActiveVideoUrlByIdx((p) => ({ ...p, [idx]: clip.embed_url }))}
                                      className={`px-2 py-1 rounded-lg text-[9.5px] font-bold cursor-pointer transition ${
                                        active
                                          ? 'bg-[#00A651] text-white'
                                          : 'bg-white/10 text-[#e2e8f0] hover:bg-white/20'
                                      }`}
                                    >
                                      ▶ {clip.title.slice(0, 38)}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                          <ul className="space-y-1 pt-0.5">
                            {(tv.chapters || []).map((ch: string, ci: number) => (
                              <li key={ci} className="text-[10px] text-[#cbd5e1]">• {ch}</li>
                            ))}
                          </ul>
                          {tv.pdf_url && (
                            <a
                              href={tv.pdf_url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#00529B] text-white text-[10px] font-bold hover:bg-[#003d73]"
                            >
                              <FileText className="w-3 h-3" /> Open Vedanta SOP Manual (PDF) ↗
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Grounded Enterprise & Live Web Source Citations */}
                {m.sender === 'assistant' && Array.isArray(m.metadata?.sources) && m.metadata.sources.length > 0 && (
                  <div className="mt-2.5 pt-2 border-t border-[#f1f5f9] flex flex-wrap gap-1">
                    {m.metadata.sources.slice(0, 4).map((src: string, si: number) => (
                      <span
                        key={si}
                        className="text-[9px] font-semibold px-2 py-0.5 rounded-full bg-[#f1f5f9] text-[#475569] truncate max-w-[210px]"
                        title={src}
                      >
                        {src.startsWith('Web:') ? `🌐 ${src.slice(5)}` : `📁 ${src}`}
                      </span>
                    ))}
                  </div>
                )}

                {/* Give BOTH Buttons (Blueprint Animation + Interactive 3D) ONLY when Physical Machine Controls Apply — User Can Tap OR Say by Voice! */}
                {m.sender === 'assistant' &&
                  idx === visibleMessages.length - 1 &&
                  (m.metadata?.show_visual_actions !== false || m.metadata?.ticket?.report_html_url) && (
                    <div className="mt-3 pt-2.5 border-t border-[#f1f5f9] flex flex-wrap items-center gap-1.5">
                      {m.metadata?.show_visual_actions !== false && (
                        <>
                          <button
                            onClick={() => handleRequestLiveBlueprint(m)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#e8f0fe] text-[#1a73e8] text-[10.5px] font-bold hover:bg-[#d2e3fc] cursor-pointer"
                          >
                            <Sparkles className="w-3 h-3" /> Blueprint Animation
                          </button>
                          <button
                            onClick={() => handleRequestLive3D(m)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#f3e8ff] text-[#7c3aed] text-[10.5px] font-bold hover:bg-[#e9d5ff] cursor-pointer"
                          >
                            <Box className="w-3 h-3" /> Interactive 3D
                          </button>
                        </>
                      )}
                      {m.metadata?.ticket?.report_html_url && (
                        <a
                          href={m.metadata.ticket.report_html_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#fce8e6] text-[#ea4335] text-[10.5px] font-bold"
                        >
                          <FileText className="w-3 h-3" /> {m.metadata.ticket.ticket_id} ↗
                        </a>
                      )}
                    </div>
                  )}
              </div>
            ))}

            {/* Optimistic User Bubble Shown IMMEDIATELY While VI Responds (Never a Blank Screen!) */}
            {pendingUserMsg && (
              <div className="flow-card rounded-3xl p-3.5 text-xs leading-relaxed bg-[#0f172a] text-white ml-8 shadow-sm">
                <div className="text-[10px] font-bold opacity-70 mb-1">
                  {user.full_name.split(' ')[0]} • Auto
                </div>
                <div className="font-medium">{pendingUserMsg}</div>
              </div>
            )}

            {/* Compact Live Voice & Video Bar During Active Conversation */}
            {micActive && (
              <div className="flow-card rounded-2xl px-3 py-2 bg-gradient-to-r from-[#eff6ff] to-[#ecfdf5] border border-[#bfdbfe] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#00A651] animate-pulse shrink-0" />
                  <span className="text-[11px] font-bold text-[#003d73] truncate">
                    {liveVoiceState === 'speaking'
                      ? 'VI Speaking (Live Audio)...'
                      : liveVoiceState === 'thinking'
                        ? 'Checking SOPs...'
                        : 'Gemini Live • Speak Naturally'}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {onToggleLiveVideo && (
                    <button
                      onClick={onToggleLiveVideo}
                      className={`px-2 py-1 rounded-full text-[10px] font-bold flex items-center gap-1 cursor-pointer ${
                        liveVideoActive ? 'bg-[#00A651] text-white' : 'bg-white border border-[#cbd5e1] text-[#475569]'
                      }`}
                    >
                      <Video className="w-3 h-3" /> {liveVideoActive ? 'Video ON' : 'Video OFF'}
                    </button>
                  )}
                  <button
                    onClick={onToggleMic}
                    className="px-2 py-1 rounded-full bg-[#fce8e6] text-[#d93025] text-[10px] font-bold cursor-pointer"
                  >
                    End Live
                  </button>
                </div>
              </div>
            )}

            {liveVideoActive && liveVideoStream && (
              <div className="flow-card rounded-2xl overflow-hidden border-2 border-[#00A651] bg-black relative h-32">
                <video ref={liveVideoElRef} autoPlay playsInline muted className="w-full h-full object-cover" />
                <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-black/70 text-[9.5px] font-bold text-[#4ade80]">
                  ● LIVE CAMERA STREAMING (1 FPS)
                </span>
              </div>
            )}

            {micActive && liveCaption && (
              <div className="flow-card rounded-3xl px-3.5 py-2.5 bg-[#0f172a] text-white ml-8 text-xs font-medium shadow-sm">
                <div className="text-[10px] font-bold opacity-70 mb-0.5">{user.full_name.split(' ')[0]} • Live</div>
                {liveCaption}
              </div>
            )}

            {liveAgentCaption && (
              <div className="flow-card rounded-3xl p-3.5 bg-white/95 border border-[#bfdbfe] text-xs text-[#0f172a] shadow-sm">
                <div className="text-[10px] font-bold text-[#00529B] mb-1">Vedanta Intelligence (VI) • Live Audio</div>
                <FormattedMessage text={liveAgentCaption} isUser={false} />
              </div>
            )}

            {sending && (
              <div className="flow-card bg-white/95 border border-[#e2e8f0] rounded-3xl px-4 py-3 text-xs text-[#475569] flex items-center justify-between gap-2 shadow-2xs">
                <span className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-[#00529B] animate-ping" />
                  Vedanta Intelligence (VI) is analyzing...
                </span>
                <button
                  onClick={handleStopGenerating}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#fce8e6] text-[#ea4335] text-[10.5px] font-bold hover:bg-[#fad2cf] cursor-pointer"
                >
                  <Square className="w-2.5 h-2.5 fill-current" /> Stop
                </button>
              </div>
            )}

            {voiceFeedback && !sending && (
              <div className="flow-card bg-[#e8f0fe] border border-[#bfdbfe] text-[#1a73e8] rounded-2xl px-3.5 py-2 text-[11px] font-semibold flex items-center justify-between">
                <span>✓ {voiceFeedback}</span>
                <button onClick={() => setVoiceFeedback(null)} className="text-[#64748b] cursor-pointer"><X className="w-3.5 h-3.5" /></button>
              </div>
            )}

            {stoppedNotice && !sending && (
              <div className="text-center text-[11px] text-[#94a3b8] font-medium py-1">
                Response stopped — ask again whenever you're ready.
              </div>
            )}

            {/* Real-Time On-Demand Visuals Anchor */}
            <div ref={visualAnchorRef} />
            {visualError && (
              <div className="flow-card bg-[#fce8e6] text-[#ea4335] rounded-2xl px-3.5 py-2 text-[11px] font-semibold">
                {visualError}
              </div>
            )}
            {generatingVisual !== 'none' && (
              <div className="flow-card bg-white border border-[#e2e8f0] rounded-3xl px-4 py-3.5 text-xs text-[#1a73e8] font-semibold flex items-center gap-2.5 shadow-sm">
                <span className="w-2.5 h-2.5 rounded-full bg-[#7c3aed] animate-ping" />
                {generatingVisual === '3d'
                  ? 'Building interactive 3D assembly from OEM blueprints...'
                  : 'Drawing animated technical blueprint from OEM design specs...'}
              </div>
            )}

            {requestedVisualMode === 'blueprint' && generatingVisual === 'none' && liveBlueprintResult && (
              <div className="flow-card bg-white border border-[#e2e8f0] rounded-3xl p-3 space-y-2.5 shadow-md">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold text-[#0f172a] truncate">{liveBlueprintResult.title}</div>
                    <div className="text-[9.5px] text-[#1a73e8] font-semibold">
                      {liveBlueprintResult.reused_from_cache ? 'Reused from Shared Cache ⚡' : 'Generated Live from OEM Blueprints'}
                    </div>
                  </div>
                  <button onClick={() => setRequestedVisualMode('none')} className="text-[#94a3b8] hover:text-[#0f172a] cursor-pointer shrink-0">
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="w-full rounded-2xl overflow-hidden border border-[#e2e8f0] bg-white relative">
                  {liveBlueprintResult.image_url ? (
                    <a href={liveBlueprintResult.image_url} target="_blank" rel="noreferrer" title="Open Full-Resolution OEM Blueprint">
                      <img
                        src={liveBlueprintResult.image_url}
                        alt={liveBlueprintResult.title}
                        className="w-full h-auto object-contain block"
                      />
                    </a>
                  ) : liveBlueprintResult.svg_markup ? (
                    <div dangerouslySetInnerHTML={{ __html: liveBlueprintResult.svg_markup }} />
                  ) : null}
                </div>
                <div className="flex items-center justify-between pt-0.5">
                  <span className="text-[10px] text-[#64748b] truncate">{liveBlueprintResult.caption}</span>
                  {liveBlueprintResult.sourceMsg && (
                    <button
                      onClick={() => handleRequestLive3D(liveBlueprintResult.sourceMsg!)}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#f3e8ff] text-[#7c3aed] text-[10px] font-bold hover:bg-[#e9d5ff] cursor-pointer shrink-0"
                    >
                      <Box className="w-3 h-3" /> Open in 3D →
                    </button>
                  )}
                </div>
              </div>
            )}

            {requestedVisualMode === '3d' && generatingVisual === 'none' && (live3DResult || defaultSchematic) && (
              <div className="flow-card space-y-1.5">
                <div className="flex items-center justify-between">
                  <button
                    onClick={() => liveBlueprintResult && setRequestedVisualMode('blueprint')}
                    className="text-[10.5px] font-semibold text-[#4285f4] cursor-pointer"
                  >
                    {liveBlueprintResult ? '← Back to Blueprint' : ''}
                  </button>
                  <button onClick={() => setRequestedVisualMode('none')} className="text-[11px] font-semibold text-[#64748b] cursor-pointer">
                    Close 3D ×
                  </button>
                </div>
                <MachineStudio3D
                  dynamicScene={live3DResult?.scene || null}
                  reusedFromCache={live3DResult?.reused_from_cache}
                  schematic={defaultSchematic}
                  highlightPartId={activeGuide?.micro_gif.payload.highlight_part}
                  compact
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* ===== NATIVE BOTTOM FLOATING GLASS CHAT BAR (VOICE ICON ALIGNED INSIDE RIGHT END OF PILL!) ===== */}
      {drawerView === 'none' && (
        <div className="absolute inset-x-0 bottom-0 px-3 py-2.5 bg-white/95 backdrop-blur-xl border-t border-[#e2e8f0] z-20">
          <div className="flex items-center gap-2 bg-[#f8fafc] border border-[#e2e8f0] focus-within:border-[#4285f4] focus-within:bg-white rounded-full px-1.5 py-1.5 shadow-2xs transition">
            <button
              onClick={() => setShowCaptureSheet(true)}
              className="w-9 h-9 rounded-full bg-white border border-[#e2e8f0] text-[#0f172a] flex items-center justify-center hover:border-[#4285f4] transition cursor-pointer shrink-0"
              title="Camera / 10s Video / Gallery"
            >
              <Camera className="w-4 h-4" />
            </button>
            <input
              ref={searchInputRef}
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSend()}
              placeholder={uiText.askPlaceholder}
              className="flex-1 min-w-0 bg-transparent text-xs text-[#0f172a] placeholder:text-[#94a3b8] focus:outline-none px-1"
            />
            {sending ? (
              <button
                onClick={handleStopGenerating}
                className="w-9 h-9 rounded-full bg-[#ea4335] text-white flex items-center justify-center hover:bg-[#c5221f] transition cursor-pointer shrink-0 shadow-sm"
                title="Stop generating"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
              </button>
            ) : inputText.trim() ? (
              <button
                onClick={() => handleSend()}
                className="w-9 h-9 rounded-full bg-[#0f172a] text-white flex items-center justify-center hover:bg-[#1e293b] transition cursor-pointer shrink-0"
                title="Send"
              >
                <Send className="w-4 h-4" />
              </button>
            ) : (
              <button
                onClick={onToggleMic}
                className={`w-9 h-9 rounded-full liquid-orb-inline text-white flex items-center justify-center cursor-pointer shrink-0 ${
                  micActive ? 'listening' : 'hover:scale-105'
                }`}
                title={micActive ? 'Stop Listening' : 'Tap to Speak'}
              >
                {micActive ? (
                  <div className="flex items-center gap-[2.5px] h-4">
                    <span className="voice-eq-bar !w-[2.5px] h-2" style={{ animationDelay: '0s' }} />
                    <span className="voice-eq-bar !w-[2.5px] h-4" style={{ animationDelay: '0.18s' }} />
                    <span className="voice-eq-bar !w-[2.5px] h-2.5" style={{ animationDelay: '0.36s' }} />
                  </div>
                ) : (
                  <Mic className="w-4 h-4" />
                )}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Left Slide-Over Frosted Glass Drawer (Opened via Top-Left ☰) */}
      {drawerOpen && (
        <div className="absolute inset-0 z-50 bg-black/35 backdrop-blur-[2px] flex" onClick={() => setDrawerOpen(false)}>
          <div className="w-[82%] h-full bg-white/95 backdrop-blur-xl p-4 flex flex-col justify-between shadow-2xl drawer-in overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="flex-1 flex flex-col min-h-0 space-y-4">
              {/* Clickable Profile Header -> Opens Active Directory / Employee Directory Card */}
              <div className="flex items-center justify-between gap-2 shrink-0">
                <button
                  onClick={() => {
                    setDrawerView('profile');
                    setDrawerOpen(false);
                  }}
                  className="flex-1 flex items-center gap-2.5 p-1.5 -m-1.5 rounded-2xl hover:bg-[#f1f5f9] transition text-left cursor-pointer min-w-0"
                  title="Open Employee Directory Profile"
                >
                  <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-[#4285f4] to-[#a142f4] text-white flex items-center justify-center font-bold text-xs shrink-0">
                    {user.full_name.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-[#0f172a] truncate">{user.full_name}</div>
                    <div className="text-[10px] text-[#1a73e8] font-semibold flex items-center gap-0.5">
                      <span>View Directory Profile</span>
                      <ChevronRight className="w-3 h-3" />
                    </div>
                  </div>
                </button>
                <button onClick={() => setDrawerOpen(false)} className="text-[#94a3b8] hover:text-[#0f172a] cursor-pointer shrink-0"><X className="w-4 h-4" /></button>
              </div>

              {/* Prominent + New Voice Chat CTA */}
              <button
                onClick={handleStartFresh}
                className="w-full py-2.5 px-3.5 rounded-2xl bg-[#0f172a] text-white text-xs font-bold flex items-center justify-center gap-2 shadow-sm hover:bg-[#1e293b] transition cursor-pointer shrink-0"
              >
                <Plus className="w-4 h-4" /> New Voice Chat
              </button>

              {geoContext && (
                <div className="bg-[#f0fdfa] border border-[#99f6e4] rounded-2xl p-2.5 space-y-0.5 text-[10.5px] shrink-0">
                  <div className="font-bold text-[#0f766e] flex items-center justify-between">
                    <span className="flex items-center gap-1"><MapPin className="w-3 h-3" /> {geoContext.state}</span>
                    <button onClick={() => { onUseRealGPS(); setDrawerOpen(false); }} className="text-[#1a73e8] font-bold cursor-pointer">
                      GPS ↻
                    </button>
                  </div>
                  <div className="text-[#334155]">{geoContext.weather.temp_c}°C • {geoContext.weather.advisory}</div>
                </div>
              )}

              {/* Quick Nav */}
              <nav className="space-y-1 shrink-0">
                <button
                  onClick={() => { setDrawerView('tickets'); setDrawerOpen(false); }}
                  className="w-full text-left px-3 py-2 rounded-2xl hover:bg-[#f1f5f9] text-xs font-semibold flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-2.5"><AlertTriangle className="w-4 h-4 text-[#ea4335]" /> My Tickets</span>
                  <span className="text-[10px] font-bold bg-[#fce8e6] text-[#ea4335] px-2 py-0.5 rounded-full">{tickets.length}</span>
                </button>
                <button
                  onClick={openHandoverView}
                  className="w-full text-left px-3 py-2 rounded-2xl hover:bg-[#f1f5f9] text-xs font-semibold flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-2.5"><Shield className="w-4 h-4 text-[#7c3aed]" /> Shift Handover</span>
                  <span className="text-[9.5px] font-bold bg-[#f3e8ff] text-[#7c3aed] px-2 py-0.5 rounded-full">Memory</span>
                </button>
                <button
                  onClick={() => { setDrawerView('history'); setDrawerOpen(false); }}
                  className="w-full text-left px-3 py-2 rounded-2xl hover:bg-[#f1f5f9] text-xs font-semibold flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-2.5"><History className="w-4 h-4 text-[#34a853]" /> All Conversations</span>
                  <span className="text-[10px] font-bold bg-[#e6f4ea] text-[#188038] px-2 py-0.5 rounded-full">{meaningfulSessions.length}</span>
                </button>
              </nav>

              {/* Recent Conversations — Clean Heading Only + Delete Button */}
              <div className="flex-1 min-h-0 flex flex-col">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#94a3b8] px-1 mb-2 shrink-0">
                  Recent Chats
                </div>
                <div className="flex-1 overflow-y-auto space-y-1.5 pr-0.5">
                  {meaningfulSessions.length === 0 ? (
                    <div className="text-[11px] text-[#94a3b8] px-2 py-2">No recent chats yet.</div>
                  ) : (
                    meaningfulSessions.map((sess) => {
                      const meta = deriveSessionMeta(sess);
                      const isActive = sess.session_id === activeSessionId && visibleMessages.length > 0;
                      return (
                        <div
                          key={sess.session_id}
                          onClick={() => handleResumeSession(sess.session_id)}
                          className={`w-full rounded-2xl px-3 py-2 border flex items-center justify-between gap-2 transition cursor-pointer ${
                            isActive
                              ? 'bg-[#e8f0fe] border-[#4285f4]'
                              : 'bg-[#f8fafc] border-[#e2e8f0] hover:border-[#4285f4] hover:bg-white'
                          }`}
                        >
                          <span className="text-[11.5px] font-semibold text-[#0f172a] truncate">{meta.title}</span>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteSession(sess.session_id);
                            }}
                            className="w-6 h-6 rounded-full flex items-center justify-center text-[#94a3b8] hover:text-[#ea4335] hover:bg-[#fce8e6] transition cursor-pointer shrink-0"
                            title="Delete chat"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>

            <button
              onClick={() => { setDrawerOpen(false); onLogout(); }}
              className="mt-3 w-full py-2.5 rounded-2xl bg-[#f1f5f9] text-xs font-bold text-[#475569] flex items-center justify-center gap-2 hover:bg-[#e2e8f0] cursor-pointer shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" /> Sign Out
            </button>
          </div>
        </div>
      )}

      {/* Fluid Capture Bottom Sheet (Photo / 10s Video / Upload / Quick Demo) */}
      {showCaptureSheet && (
        <div className="absolute inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-end" onClick={() => setShowCaptureSheet(false)}>
          <div className="w-full bg-white rounded-t-[28px] p-5 space-y-3.5 shadow-2xl flow-card" onClick={(e) => e.stopPropagation()}>
            <div className="w-10 h-1 rounded-full bg-[#cbd5e1] mx-auto" />
            <div className="text-sm font-bold text-[#0f172a] text-center">Capture or Upload Field Context</div>
            <div className="grid grid-cols-3 gap-2">
              <button onClick={() => cameraInputRef.current?.click()} className="py-3 rounded-2xl bg-[#e8f0fe] text-[#1a73e8] text-xs font-bold flex flex-col items-center gap-1 cursor-pointer">
                <Camera className="w-5 h-5" /> Photo
              </button>
              <button onClick={() => videoInputRef.current?.click()} className="py-3 rounded-2xl bg-[#fce8e6] text-[#ea4335] text-xs font-bold flex flex-col items-center gap-1 cursor-pointer">
                <Video className="w-5 h-5" /> 10s Video
              </button>
              <button onClick={() => galleryInputRef.current?.click()} className="py-3 rounded-2xl bg-[#e6f4ea] text-[#34a853] text-xs font-bold flex flex-col items-center gap-1 cursor-pointer">
                <ImageIcon className="w-5 h-5" /> Gallery
              </button>
            </div>
            <div className="pt-1 space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#94a3b8]">Quick Simulator Scenarios (With Simulated Photo)</div>
              {SAMPLE_PROMPTS.map((s) => (
                <button
                  key={s.label}
                  onClick={() => handleSend(s.prompt, s.label, s.photoUrl)}
                  className="w-full text-left p-2 rounded-2xl bg-[#f8fafc] border border-[#e2e8f0] hover:border-[#4285f4] flex items-center gap-2.5 cursor-pointer transition"
                >
                  <img src={s.photoUrl} alt={s.label} className="w-12 h-8 rounded-lg object-cover border border-[#cbd5e1] shrink-0" />
                  <span className="text-xs font-semibold text-[#0f172a] truncate">{s.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
