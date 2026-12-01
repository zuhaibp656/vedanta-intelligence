import React, { useEffect, useRef, useState } from 'react';
import { Columns2, FileText, MapPin, Monitor, RotateCcw, Smartphone, Sparkles, X } from 'lucide-react';
import { vedantaLiveClient, type LiveConnStatus, type LiveVoiceState } from './live/liveClient';
import { MobileApp } from './mobile/MobileApp';
import { api, getStoredToken, requestBrowserGPS, setStoredToken } from './platform/api';
import { AndroidFrame } from './simulator/AndroidFrame';
import { LiveArchitectureTab } from './studio/LiveArchitectureTab';
import { MachineStudio3D } from './studio/MachineStudio3D';
import { DesktopWebApp } from './web/DesktopWebApp';
import type {
  AndroidNotification,
  ChatMessage,
  ChatSession,
  DirectoryProfile,
  GeoContext,
  McpCatalogItem,
  MineSite,
  Schematic3D,
  SopItem,
  TicketRecord,
  TraceEvent,
  UserProfile,
  VisualGuideBundle,
} from './types/saathi';

type TopTab = 'mobile' | 'voice360' | 'guides' | 'knowledge' | 'architecture';

export const App: React.FC = () => {
  const params = new URLSearchParams(window.location.search);
  const isDirectMobileMode = params.get('mode') === 'app' || window.innerWidth < 960;

  const [fullAppMode, setFullAppMode] = useState(isDirectMobileMode);
  const [activeTab, setActiveTab] = useState<TopTab>('mobile');
  const [simDevice, setSimDevice] = useState<'mobile' | 'desktop'>(params.get('view') === 'web' ? 'desktop' : 'mobile');
  const [splitView, setSplitView] = useState(false);
  const [uiTier, setUiTier] = useState<'full' | 'lite'>('full');

  const [user, setUser] = useState<UserProfile | null>(null);
  const [directoryProfile, setDirectoryProfile] = useState<DirectoryProfile | null>(null);
  const [personas, setPersonas] = useState<UserProfile[]>([]);
  const [sops, setSops] = useState<SopItem[]>([]);
  const [schematics, setSchematics] = useState<Record<string, Schematic3D>>({});
  const [mcpCatalog, setMcpCatalog] = useState<McpCatalogItem[]>([]);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatSessions, setChatSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>('');
  const [tickets, setTickets] = useState<TicketRecord[]>([]);
  const [rbacScope, setRbacScope] = useState('USER');
  const [cachedAssets, setCachedAssets] = useState<any[]>([]);
  const [traces, setTraces] = useState<TraceEvent[]>([]);
  const [callCounts, setCallCounts] = useState<Record<string, number>>({});
  const [lastLatencyMs, setLastLatencyMs] = useState<Record<string, number>>({});

  const [activeLanguage, setActiveLanguage] = useState('English');
  const [activeGuide, setActiveGuide] = useState<VisualGuideBundle | null>(null);
  const [notification, setNotification] = useState<AndroidNotification | null>(null);
  const [signalBanner, setSignalBanner] = useState<string | null>(null);
  const [micActive, setMicActive] = useState(false);
  const [liveStatus, setLiveStatus] = useState<LiveConnStatus>('disconnected');
  const [liveVoiceState, setLiveVoiceState] = useState<LiveVoiceState>('idle');
  const [liveCaption, setLiveCaption] = useState('');
  const [liveAgentCaption, setLiveAgentCaption] = useState('');
  const [liveVideoActive, setLiveVideoActive] = useState(false);
  const [liveVideoStream, setLiveVideoStream] = useState<MediaStream | null>(null);
  const activeSessionIdRef = useRef<string>('');
  const [mineSites, setMineSites] = useState<MineSite[]>([]);
  const [geoContext, setGeoContext] = useState<GeoContext | null>(null);
  const [activeAlerts, setActiveAlerts] = useState<TicketRecord[]>([]);
  const [emergencyAlert, setEmergencyAlert] = useState<TicketRecord | null>(null);
  const [actingAlert, setActingAlert] = useState(false);
  const userRoleRef = useRef<string>('');

  const playEmergencyBeep = () => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioCtx();
      [0, 0.22].forEach((offset) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(880, ctx.currentTime + offset);
        gain.gain.setValueAtTime(0.08, ctx.currentTime + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + offset + 0.18);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + offset);
        osc.stop(ctx.currentTime + offset + 0.19);
      });
    } catch {
      // ignore autoplay block
    }
  };

  const loadWorkspaceData = async () => {
    const [cfg, demo, sitesRes, geoRes] = await Promise.all([
      api.getConfig(),
      api.getDemoPersonas(),
      api.getGeoSites(),
      api.getGeoContext({ site_id: 'SITE-OD-01' }),
    ]);
    setSops(cfg.sops);
    setSchematics(cfg.schematics_3d);
    setMcpCatalog(cfg.mcp_catalog);
    setPersonas(demo.personas);
    setMineSites(sitesRes.sites);
    setGeoContext(geoRes);

    const [tr, cache] = await Promise.all([api.getTraces(), api.getAssetCache()]);
    setTraces(tr.traces);
    setCallCounts(tr.call_counts);
    setLastLatencyMs(tr.last_latency_ms);
    setCachedAssets(cache.assets);
  };

  const refreshUserScopedData = async (currentSessId?: string) => {
    const [tRes, cRes, dRes, tr, cache, alRes] = await Promise.all([
      api.getTickets(),
      api.getChats(),
      api.getDirectoryProfile(),
      api.getTraces(),
      api.getAssetCache(),
      api.getActiveAlerts().catch(() => ({ alerts: [] })),
    ]);
    setTickets(tRes.tickets);
    setRbacScope(tRes.rbac_scope);
    setDirectoryProfile(dRes.profile);
    if (alRes.alerts && alRes.alerts.length > 0) {
      setActiveAlerts(alRes.alerts);
      setEmergencyAlert(alRes.alerts[0]);
      playEmergencyBeep();
    } else {
      setActiveAlerts([]);
      setEmergencyAlert(null);
    }
    const sessions: ChatSession[] = cRes.sessions || [];
    setChatSessions(sessions);
    // Only populate active chat if a live session has started; NEVER auto-open old chats on login!
    const sid = currentSessId ?? activeSessionId;
    if (sid) {
      const activeSess = sessions.find((s) => s.session_id === sid);
      setMessages(activeSess ? activeSess.messages : []);
    } else {
      setMessages([]);
    }
    setTraces(tr.traces);
    setCallCounts(tr.call_counts);
    setLastLatencyMs(tr.last_latency_ms);
    setCachedAssets(cache.assets);
  };

  useEffect(() => {
    loadWorkspaceData().catch(console.error);
    if (getStoredToken()) {
      api
        .me()
        .then((res) => {
          setUser(res.user);
          return refreshUserScopedData();
        })
        .catch(() => setStoredToken(null));
    }

    // Connect Live Trace WebSocket
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws/trace`);
    ws.onmessage = (ev) => {
      try {
        const data = JSON.parse(ev.data);
        if (data.type === 'trace_event') {
          setTraces((prev) => [data.event, ...prev].slice(0, 50));
          setCallCounts(data.call_counts || {});
          setLastLatencyMs(data.last_latency_ms || {});
        } else if (data.type === 'trace_snapshot') {
          setCallCounts(data.call_counts || {});
          setLastLatencyMs(data.last_latency_ms || {});
        } else if (data.type === 'emergency_alert' && data.ticket) {
          if (userRoleRef.current === 'shift_supervisor' || userRoleRef.current === 'senior_manager') {
            setActiveAlerts((prev) => [data.ticket, ...prev.filter((a) => a.ticket_id !== data.ticket.ticket_id)]);
            setEmergencyAlert(data.ticket);
            playEmergencyBeep();
          }
        }
      } catch {
        // ignore parse errors
      }
    };
    return () => ws.close();
  }, []);

  const handleLogin = async (email: string, password: string) => {
    const res = await api.login(email, password);
    setUser(res.user);
    setActiveLanguage(res.user.primary_language || 'English');
    // Always open fresh empty voice-first home screen on login
    const freshSid = `SESS-${res.user.user_id}-${Date.now()}`;
    setActiveSessionId(freshSid);
    setMessages([]);
    setActiveGuide(null);
    await refreshUserScopedData(freshSid);
  };

  const handleNewSession = () => {
    if (!user) return;
    const freshSid = `SESS-${user.user_id}-${Date.now()}`;
    setActiveSessionId(freshSid);
    setMessages([]);
    setActiveGuide(null);
  };

  const handleOpenSession = (sid: string) => {
    setActiveSessionId(sid);
    const target = chatSessions.find((s) => s.session_id === sid);
    setMessages(target ? target.messages : []);
    setActiveGuide(null);
  };

  const handleDeleteSession = async (sid: string) => {
    await api.deleteChat(sid);
    if (sid === activeSessionId) {
      const freshSid = user ? `SESS-${user.user_id}-${Date.now()}` : '';
      setActiveSessionId(freshSid);
      setMessages([]);
      setActiveGuide(null);
      await refreshUserScopedData(freshSid);
    } else {
      await refreshUserScopedData(activeSessionId);
    }
  };

  const handleLogout = () => {
    setStoredToken(null);
    setUser(null);
    setDirectoryProfile(null);
    setActiveSessionId('');
    setMessages([]);
    setChatSessions([]);
    setTickets([]);
  };

  const handleSendMessage = async (text: string, photoLabel = '', photoUrl = '', signal?: AbortSignal) => {
    const activeUser = user;
    if (!activeUser) return;
    const sid = activeSessionId || `SESS-${activeUser.user_id}-${Date.now()}`;
    if (!activeSessionId) setActiveSessionId(sid);
    const res = await api.interact(sid, text, photoLabel, photoUrl, 'CRUSHER-PANEL-04', signal);
    setActiveLanguage(res.language || 'English');
    if (res.visual_guide) setActiveGuide(res.visual_guide);
    if (res.comms?.android_notification) {
      setNotification(res.comms.android_notification);
      setSignalBanner(`SAP EHS Ticket ${res.ticket?.ticket_id} Logged & Emailed to ${res.comms.recipient}`);
    }
    await refreshUserScopedData(sid);
  };

  const handleUploadMedia = async (file: File, prompt = '', signal?: AbortSignal) => {
    if (!user) return;
    const sid = activeSessionId || `SESS-${user.user_id}-${Date.now()}`;
    if (!activeSessionId) setActiveSessionId(sid);
    const res = await api.interactMedia(file, prompt, sid, geoContext, 'CRUSHER-PANEL-04', signal);
    setActiveLanguage(res.language || 'English');
    if (res.geo) setGeoContext(res.geo);
    if (res.visual_guide) setActiveGuide(res.visual_guide);
    if (res.comms?.android_notification) {
      setNotification(res.comms.android_notification);
      setSignalBanner(`Real-World Media Analyzed (${res.analysis_mode}) • Ticket ${res.ticket?.ticket_id} Logged`);
    }
    await refreshUserScopedData(sid);
  };

  const handleSelectSiteGeo = async (siteId: string) => {
    const g = await api.getGeoContext({ site_id: siteId, source: 'simulator_maps' });
    setGeoContext(g);
  };

  const handleUseRealGPS = async () => {
    try {
      const coords = await requestBrowserGPS();
      const g = await api.getGeoContext({ lat: coords.lat, lon: coords.lon, source: 'device_gps' });
      setGeoContext(g);
      setSignalBanner(`Live Device GPS locked: ${coords.lat.toFixed(4)}, ${coords.lon.toFixed(4)} (${g.weather.temp_c}°C)`);
    } catch {
      setSignalBanner('Browser GPS unavailable on non-HTTPS host — using accurate Google Maps Simulator telemetry.');
    }
  };

  const handleConfirmTicket = async (proposed: {
    title: string;
    summary: string;
    asset_id?: string;
    severity?: string;
    sop_reference?: string;
    photo_url?: string;
    ticket_type?: string;
    queue_name?: string;
    completed_steps?: string[];
  }) => {
    if (!user) return;
    const sid = activeSessionId || `SESS-${user.user_id}-${Date.now()}`;
    const res = await api.confirmTicket({ session_id: sid, ...proposed });
    if (res.comms?.android_notification) {
      setNotification(res.comms.android_notification);
      setSignalBanner(`Confirmed SAP EHS Ticket ${res.ticket?.ticket_id} Logged & Emailed to ${res.comms.recipient}`);
    }
    await refreshUserScopedData(sid);
  };

  const handleSendVoiceAudio = async (audioBlob: Blob, signal?: AbortSignal) => {
    if (!user) return;
    const sid = activeSessionId || `SESS-${user.user_id}-${Date.now()}`;
    if (!activeSessionId) setActiveSessionId(sid);
    const res = await api.interactVoiceAudio(audioBlob, sid, 'CRUSHER-PANEL-04', signal);
    if (res.language) setActiveLanguage(res.language);
    if (res.visual_guide) setActiveGuide(res.visual_guide);
    await refreshUserScopedData(sid);
    return res;
  };

  useEffect(() => {
    activeSessionIdRef.current = activeSessionId;
  }, [activeSessionId]);

  useEffect(() => {
    userRoleRef.current = user?.role || '';
  }, [user?.role]);

  const handleQuickAlertAction = async (ticketId: string, status: string, note: string) => {
    if (actingAlert) return;
    setActingAlert(true);
    try {
      await api.actOnTicket(ticketId, status, note);
      setSignalBanner(`${user?.full_name} updated ${ticketId} -> ${status}`);
      setActiveAlerts((prev) => prev.filter((a) => a.ticket_id !== ticketId));
      setEmergencyAlert((prev) => (prev?.ticket_id === ticketId ? null : prev));
      await refreshUserScopedData(activeSessionId);
    } finally {
      setActingAlert(false);
    }
  };

  const handleAlertAction = async (status: string, note: string) => {
    if (!emergencyAlert) return;
    await handleQuickAlertAction(emergencyAlert.ticket_id, status, note);
  };

  const renderEmergencyAlertModal = (variant: 'phone' | 'desktop' = 'phone') => {
    if (!emergencyAlert || !user || (user.role !== 'shift_supervisor' && user.role !== 'senior_manager')) {
      return null;
    }
    const isPhone = variant === 'phone';
    return (
      <div
        className={`absolute inset-0 z-[60] bg-red-950/75 backdrop-blur-[3px] flex items-center justify-center ${
          isPhone ? 'p-3' : 'p-6'
        }`}
      >
        <div
          className={`w-full ${
            isPhone ? 'max-w-[346px] max-h-full' : 'max-w-lg max-h-[90%]'
          } bg-white rounded-3xl overflow-hidden shadow-2xl border-[3px] border-[#dc2626] flex flex-col`}
        >
          <div
            className={`bg-gradient-to-r from-[#b91c1c] via-[#dc2626] to-[#ef4444] text-white ${
              isPhone ? 'px-4 py-3' : 'px-5 py-4'
            } flex items-center justify-between gap-2.5 shrink-0`}
          >
            <div className="min-w-0">
              <div className="text-[9.5px] font-extrabold uppercase tracking-widest text-red-100 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-white animate-ping shrink-0" />
                PRIORITY WAKE-UP ALERT • {emergencyAlert.severity}
              </div>
              <div className={`${isPhone ? 'text-sm' : 'text-base'} font-extrabold mt-0.5 leading-tight`}>
                {emergencyAlert.title}
              </div>
            </div>
            <button
              onClick={() => setEmergencyAlert(null)}
              className="w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer shrink-0"
              title="Minimize to Notification Panel"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className={`${isPhone ? 'p-3.5 space-y-2.5 text-[11px]' : 'p-5 space-y-3.5 text-xs'} overflow-y-auto`}>
            <div className="grid grid-cols-2 gap-2 bg-red-50 border border-red-200 rounded-2xl p-2.5">
              <div>
                <div className="text-[9.5px] font-bold text-red-700 uppercase">Ticket ID</div>
                <div className="font-extrabold text-[#0f172a]">{emergencyAlert.ticket_id}</div>
              </div>
              <div>
                <div className="text-[9.5px] font-bold text-red-700 uppercase">Raised By</div>
                <div className="font-extrabold text-[#0f172a]">{emergencyAlert.reporter_name}</div>
              </div>
              <div>
                <div className="text-[9.5px] font-bold text-red-700 uppercase">Site / Asset</div>
                <div className="font-bold text-[#0f172a] truncate">{emergencyAlert.site_id} • {emergencyAlert.asset_id}</div>
              </div>
              <div>
                <div className="text-[9.5px] font-bold text-red-700 uppercase">SOP Standard</div>
                <div className="font-bold text-[#0f172a]">{emergencyAlert.sop_reference}</div>
              </div>
            </div>

            {emergencyAlert.photo_url && (
              <div className="rounded-2xl overflow-hidden border border-red-200">
                <img
                  src={emergencyAlert.photo_url}
                  alt="Incident Evidence"
                  className={`w-full ${isPhone ? 'h-24' : 'h-36'} object-cover`}
                />
              </div>
            )}

            <div className="text-[#334155] leading-relaxed bg-[#f8fafc] border border-[#e2e8f0] rounded-2xl p-2.5">
              {emergencyAlert.summary}
            </div>

            <div className="space-y-1.5 pt-0.5">
              <button
                disabled={actingAlert}
                onClick={() => handleAlertAction('ACKNOWLEDGED_DISPATCHED', 'Emergency response crew & fire/HSE team dispatched immediately.')}
                className="w-full py-2 px-3 rounded-2xl bg-[#dc2626] hover:bg-[#b91c1c] text-white font-extrabold text-[11.5px] shadow-md cursor-pointer disabled:opacity-50"
              >
                {actingAlert ? 'Dispatching...' : '🚨 Acknowledge & Dispatch Emergency Crew'}
              </button>
              <button
                disabled={actingAlert}
                onClick={() => handleAlertAction('ISOLATION_APPROVED', 'Plant zone isolation & worker evacuation protocol formally approved.')}
                className="w-full py-2 px-3 rounded-2xl bg-[#00529B] hover:bg-[#003d73] text-white font-bold text-[11.5px] cursor-pointer disabled:opacity-50"
              >
                ✓ Approve Zone Isolation / Evacuation Order
              </button>
              <div className="flex items-center justify-between gap-2 pt-1">
                <a
                  href={emergencyAlert.report_html_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[10.5px] font-bold text-[#00529B] hover:underline"
                >
                  <FileText className="w-3 h-3" /> ISO-45001 Dossier ↗
                </a>
                <button
                  onClick={() => setEmergencyAlert(null)}
                  className="text-[10.5px] font-semibold text-[#64748b] hover:text-[#0f172a] cursor-pointer"
                >
                  Keep in Notification Panel
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  };

  useEffect(() => {
    vedantaLiveClient.setCallbacks({
      onStatus: (status, info) => {
        setLiveStatus(status);
        if (status === 'disconnected') {
          setMicActive(false);
          setLiveVoiceState('idle');
          setLiveCaption('');
          setLiveAgentCaption('');
        } else if (status === 'error' && info?.message) {
          setSignalBanner(info.message);
        }
      },
      onVoiceState: (v) => setLiveVoiceState(v),
      onInputTranscript: (delta) => setLiveCaption((prev) => (prev + delta).slice(-280)),
      onCaptionDelta: (delta) => setLiveAgentCaption((prev) => prev + delta),
      onTurnComplete: (ev) => {
        if (ev.language) setActiveLanguage(ev.language);
        setLiveCaption('');
        setLiveAgentCaption('');
        if (activeSessionIdRef.current) {
          refreshUserScopedData(activeSessionIdRef.current).catch(() => {});
        }
      },
      onLanguageUpdate: (lang) => {
        if (lang) setActiveLanguage(lang);
      },
      onProposedTicket: (proposed) => {
        setMessages((prev) => [
          ...prev,
          {
            sender: 'assistant',
            text: `I prepared a pre-filled **${proposed.title}** draft for **${proposed.queue_name}**. Please review and tap **Approve & Send to Queue** below.`,
            language: activeLanguage,
            intent: 'live_voice_ticket',
            metadata: { proposed_ticket: proposed, show_visual_actions: false },
          },
        ]);
      },
      onVisualBundle: (bundle) => {
        setMessages((prev) => {
          const last = prev[prev.length - 1];
          if (last && last.intent === 'live_visual_bundle' && last.metadata?.visual_context?.machine_name === bundle?.visual_context?.machine_name) {
            return prev;
          }
          return [
            ...prev,
            {
              sender: 'assistant',
              text: `Opened **${bundle?.blueprint?.title || bundle?.training_video?.title || 'Visual Safety Guide'}** from the Vedanta HSE Training Library.`,
              language: activeLanguage,
              intent: 'live_visual_bundle',
              metadata: {
                blueprint_preview: bundle?.blueprint || null,
                training_video: bundle?.training_video || null,
                visual_context: bundle?.visual_context || null,
                show_visual_actions: Boolean(bundle?.blueprint || bundle?.scene_3d),
              },
            },
          ];
        });
      },
      onInterrupted: () => {
        setLiveAgentCaption('');
      },
      onVideoStreamChange: (stream) => {
        setLiveVideoStream(stream);
        setLiveVideoActive(Boolean(stream));
      },
      onError: (msg) => setSignalBanner(msg),
    });
    return () => {
      vedantaLiveClient.stopLiveSession();
    };
  }, []);

  const handleToggleMic = async () => {
    if (micActive || vedantaLiveClient.isConnected()) {
      vedantaLiveClient.stopLiveSession();
      setMicActive(false);
      setLiveCaption('');
      setLiveAgentCaption('');
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setSignalBanner('Live microphone requires HTTPS or localhost:8125. You can type in any language below!');
      return;
    }

    const sid = activeSessionId || (user ? `SESS-${user.user_id}-${Date.now()}` : `SESS-LIVE-${Date.now()}`);
    if (!activeSessionId) setActiveSessionId(sid);
    activeSessionIdRef.current = sid;

    try {
      setLiveCaption('');
      setLiveAgentCaption('');
      setMicActive(true);
      await vedantaLiveClient.startLiveSession(sid, getStoredToken() || '');
    } catch {
      setMicActive(false);
      setSignalBanner('Microphone permission denied or requires localhost/HTTPS. Type in any language below!');
    }
  };

  const handleChangeLanguage = (lang: string) => {
    setActiveLanguage(lang);
    vedantaLiveClient.setLanguage(lang);
  };

  const handleToggleLiveVideo = async () => {
    if (!micActive && !vedantaLiveClient.isConnected()) {
      await handleToggleMic();
    }
    const next = !liveVideoActive;
    await vedantaLiveClient.toggleLiveVideo(next);
  };

  const handleSelectGuideAction = async (action: string) => {
    const guide = await api.getVisualGuide('CRUSHER-PANEL-04', action, activeLanguage);
    setActiveGuide(guide);
    const cache = await api.getAssetCache();
    setCachedAssets(cache.assets);
  };

  const handleSimulateFlow = async (kind: 'hazard' | 'equipment') => {
    if (!user) {
      await handleLogin('ramesh.worker@vedanta-demo.com', 'vedanta123');
    }
    const prompt =
      kind === 'hazard'
        ? 'Oil spill detected near Conveyor Belt 4 hydraulic unit! What should I do?'
        : 'How do I twist the yellow interlock lever on Crusher Panel 04 to unlock the guard door?';
    await handleSendMessage(prompt, kind === 'hazard' ? 'Simulated Oil Spill Photo' : 'Simulated Panel Photo');
  };

  const handleReset = async () => {
    await api.resetDemo();
    setNotification(null);
    setSignalBanner(null);
    if (user) {
      await handleLogin(user.email, 'vedanta123');
    } else {
      await loadWorkspaceData();
    }
  };

  const defaultSchematic = schematics['CRUSHER-PANEL-04'] || null;

  // Full-Screen Mobile / PWA View (for real Android phones or Full App toggle)
  if (fullAppMode) {
    return (
      <div className="h-[100dvh] w-full max-w-md mx-auto bg-white shadow-xl flex flex-col relative overflow-hidden">
        {window.innerWidth >= 960 && (
          <div className="px-3 py-1.5 bg-[#202124] text-white text-[11px] flex items-center justify-between">
            <span>Direct Mobile App Mode (PWA)</span>
            <button onClick={() => setFullAppMode(false)} className="underline text-[#8ab4f8] cursor-pointer">
              Back to Studio
            </button>
          </div>
        )}
        <div className="flex-1 overflow-hidden relative">
          <MobileApp
            user={user}
            directoryProfile={directoryProfile}
            personas={personas}
            messages={messages}
            chatSessions={chatSessions}
            activeSessionId={activeSessionId}
            onNewSession={handleNewSession}
            onOpenSession={handleOpenSession}
            onDeleteSession={handleDeleteSession}
            tickets={tickets}
            rbacScope={rbacScope}
            activeLanguage={activeLanguage}
            onChangeLanguage={handleChangeLanguage}
            activeGuide={activeGuide}
            defaultSchematic={defaultSchematic}
            geoContext={geoContext}
            uiTier={uiTier}
            micActive={micActive}
            liveStatus={liveStatus}
            liveVoiceState={liveVoiceState}
            liveCaption={liveCaption}
            liveAgentCaption={liveAgentCaption}
            liveVideoActive={liveVideoActive}
            liveVideoStream={liveVideoStream}
            onToggleMic={handleToggleMic}
            onToggleLiveVideo={handleToggleLiveVideo}
            onSendVoiceAudio={handleSendVoiceAudio}
            onUseRealGPS={handleUseRealGPS}
            onLogin={handleLogin}
            onLogout={handleLogout}
            onSendMessage={handleSendMessage}
            onConfirmTicket={handleConfirmTicket}
            onUploadMedia={handleUploadMedia}
            onSelectGuideAction={handleSelectGuideAction}
          />
          {renderEmergencyAlertModal('phone')}
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col bg-[#f8f9fa] overflow-hidden">
      {/* Vedanta Blue & Green + Google Spectrum Top Strip */}
      <div className="h-[3px] w-full bg-gradient-to-r from-[#00529B] via-[#00A651] via-[#4285f4] to-[#34a853] shrink-0" />

      {/* Unified 60px Top Navigation Bar */}
      <header className="h-[60px] bg-white border-b border-[#e8eaed] px-5 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 shrink-0">
          <img
            src="/vedanta-vi-logo.svg"
            alt="Vedanta Intelligence (VI)"
            className="w-9 h-9 rounded-xl shadow-sm border border-[#e2e8f0] bg-white p-0.5"
          />
          <div>
            <div className="text-sm font-extrabold text-[#003d73] leading-tight">Vedanta Intelligence <span className="text-[#00A651]">(VI)</span></div>
            <div className="text-[10px] text-[#5f6368] font-medium flex items-center gap-1">
              <MapPin className="w-2.5 h-2.5 text-[#00A651]" />
              {geoContext ? `${geoContext.state} • ${geoContext.weather.temp_c}°C` : 'Vedanta Mining AI'}
            </div>
          </div>
        </div>

        {/* Center 5-Tab Pill Stepper + Split Tab */}
        <nav className="flex items-center gap-1 bg-[#f1f3f4] p-1 rounded-full">
          {[
            { id: 'mobile', num: 1, label: 'App Simulator' },
            { id: 'voice360', num: 2, label: 'Voice & Worker 360' },
            { id: 'guides', num: 3, label: 'SOPs & 3D Guides' },
            { id: 'knowledge', num: 4, label: 'Tickets & Cache' },
            { id: 'architecture', num: 5, label: 'Architecture', badge: traces.length },
          ].map((t) => {
            const active = activeTab === t.id && !splitView;
            return (
              <button
                key={t.id}
                onClick={() => {
                  setSplitView(false);
                  setActiveTab(t.id as TopTab);
                }}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                  active ? 'bg-white text-[#1a73e8] shadow-xs' : 'text-[#5f6368] hover:text-[#202124]'
                }`}
              >
                <span className={`w-4 h-4 rounded-full text-[10px] flex items-center justify-center ${active ? 'bg-[#e8f0fe] text-[#1a73e8]' : 'bg-[#e8eaed] text-[#5f6368]'}`}>
                  {t.num}
                </span>
                {t.label}
                {t.badge ? (
                  <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-[#e8f0fe] text-[#1a73e8]">{t.badge}</span>
                ) : null}
              </button>
            );
          })}
          <button
            onClick={() => setSplitView((v) => !v)}
            className={`ml-1 px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1 transition cursor-pointer ${
              splitView ? 'bg-[#1a73e8] text-white' : 'text-[#5f6368] hover:text-[#202124]'
            }`}
          >
            <Columns2 className="w-3.5 h-3.5" /> Split Tab
          </button>
        </nav>

        {/* Right Controls: Site GPS, Persona Switcher, Tier, Reset */}
        <div className="flex items-center gap-1.5 shrink-0">
          <select
            value={geoContext?.site_id || 'SITE-OD-01'}
            onChange={(e) => handleSelectSiteGeo(e.target.value)}
            className="text-[11px] font-semibold bg-[#f0fdfa] border border-[#99f6e4] rounded-full px-2.5 py-1.5 text-[#0f766e] cursor-pointer max-w-[140px]"
            title="Simulated Google Maps Mine Telemetry"
          >
            {mineSites.map((s) => (
              <option key={s.site_id} value={s.site_id}>
                📍 {s.state} ({s.site_id})
              </option>
            ))}
          </select>

          <select
            value={user?.email || ''}
            onChange={(e) => e.target.value && handleLogin(e.target.value, 'vedanta123')}
            className="text-xs font-semibold bg-[#f8f9fa] border border-[#dadce0] rounded-full px-3 py-1.5 text-[#202124] cursor-pointer max-w-[165px]"
          >
            <option value="">Select Persona...</option>
            {personas.map((p) => (
              <option key={p.user_id} value={p.email}>
                {p.full_name} ({p.role})
              </option>
            ))}
          </select>

          <button
            onClick={() => setUiTier((t) => (t === 'full' ? 'lite' : 'full'))}
            className="text-[11px] font-semibold px-2.5 py-1.5 rounded-full border border-[#dadce0] bg-white text-[#5f6368] hover:text-[#202124] cursor-pointer"
            title="Toggle Full 3D vs Lite 2D Device Tier"
          >
            {uiTier === 'full' ? '3D Full' : '2D Lite'}
          </button>

          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#188038] bg-[#e6f4ea] px-2.5 py-1 rounded-full">
            <span className="w-2 h-2 rounded-full bg-[#188038]" /> Live
          </span>

          <button
            onClick={handleReset}
            className="inline-flex items-center gap-1 text-xs font-semibold px-3 py-1.5 rounded-full border border-[#dadce0] bg-white text-[#5f6368] hover:text-[#202124] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset
          </button>
        </div>
      </header>

      {/* Floating New Signal Banner */}
      {signalBanner && (
        <div className="bg-[#1a73e8] text-white px-6 py-2 text-xs font-medium flex items-center justify-between">
          <span className="flex items-center gap-2">
            <Sparkles className="w-3.5 h-3.5" /> <strong>NEW SIGNAL:</strong> {signalBanner}
          </span>
          <button onClick={() => setSignalBanner(null)} className="hover:opacity-80 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 overflow-hidden">
        {splitView ? (
          <div className="h-full grid grid-cols-12">
            <div className="col-span-5 border-r border-[#e8eaed] overflow-y-auto py-4 flex justify-center bg-[#f4f6f9]">
              <AndroidFrame
                micActive={micActive}
                notification={notification}
                onDismissNotification={() => setNotification(null)}
                activeAlerts={activeAlerts}
                inPhoneOverlay={renderEmergencyAlertModal('phone')}
                onOpenAlert={(al) => setEmergencyAlert(al)}
                onQuickAlertAction={handleQuickAlertAction}
                actingAlert={actingAlert}
                onOpenFullScreen={() => setFullAppMode(true)}
              >
                <MobileApp
                  user={user}
                  directoryProfile={directoryProfile}
                  personas={personas}
                  messages={messages}
                  chatSessions={chatSessions}
                  activeSessionId={activeSessionId}
                  onNewSession={handleNewSession}
                  onOpenSession={handleOpenSession}
                  onDeleteSession={handleDeleteSession}
                  tickets={tickets}
                  rbacScope={rbacScope}
                  activeLanguage={activeLanguage}
                  onChangeLanguage={handleChangeLanguage}
                  activeGuide={activeGuide}
                  defaultSchematic={defaultSchematic}
                  geoContext={geoContext}
                  uiTier={uiTier}
                  micActive={micActive}
                  liveStatus={liveStatus}
                  liveVoiceState={liveVoiceState}
                  liveCaption={liveCaption}
                  liveAgentCaption={liveAgentCaption}
                  liveVideoActive={liveVideoActive}
                  liveVideoStream={liveVideoStream}
                  onToggleMic={handleToggleMic}
                  onToggleLiveVideo={handleToggleLiveVideo}
                  onSendVoiceAudio={handleSendVoiceAudio}
                  onUseRealGPS={handleUseRealGPS}
                  onLogin={handleLogin}
                  onLogout={handleLogout}
                  onSendMessage={handleSendMessage}
                  onConfirmTicket={handleConfirmTicket}
                  onUploadMedia={handleUploadMedia}
                  onSelectGuideAction={handleSelectGuideAction}
                />
              </AndroidFrame>
            </div>
            <div className="col-span-7 overflow-hidden">
              <LiveArchitectureTab
                traces={traces}
                callCounts={callCounts}
                lastLatencyMs={lastLatencyMs}
                mcpCatalog={mcpCatalog}
                onSimulateFlow={handleSimulateFlow}
                onStartVoice={handleToggleMic}
              />
            </div>
          </div>
        ) : activeTab === 'mobile' ? (
          <div className="h-full flex flex-col bg-[#f4f6f9] overflow-hidden">
            {/* Clean Mobile Phone ↔ Desktop Web App Switcher Bar on Simulation Page */}
            <div className="px-5 py-2.5 bg-white/80 backdrop-blur border-b border-[#e2e8f0] flex items-center justify-center gap-3 shrink-0">
              <div className="inline-flex items-center gap-1 bg-[#eef2f6] p-1 rounded-full border border-[#dde4ee]">
                <button
                  onClick={() => setSimDevice('mobile')}
                  className={`px-4 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                    simDevice === 'mobile'
                      ? 'bg-[#00529B] text-white shadow-xs'
                      : 'text-[#475569] hover:text-[#0f172a]'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  Mobile Phone App
                </button>
                <button
                  onClick={() => setSimDevice('desktop')}
                  className={`px-4 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                    simDevice === 'desktop'
                      ? 'bg-[#00529B] text-white shadow-xs'
                      : 'text-[#475569] hover:text-[#0f172a]'
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5" />
                  Desktop Web App
                </button>
              </div>
              <span className="hidden md:inline text-[11px] text-[#64748b] font-medium">
                Same live AI, voice, 3D guides &amp; alerts — switch between Android Field Phone &amp; Computer Web Portal
              </span>
            </div>

            {simDevice === 'desktop' ? (
              <div className="flex-1 overflow-hidden p-4">
                <DesktopWebApp
                  user={user}
                  directoryProfile={directoryProfile}
                  personas={personas}
                  messages={messages}
                  chatSessions={chatSessions}
                  activeSessionId={activeSessionId}
                  tickets={tickets}
                  activeAlerts={activeAlerts}
                  rbacScope={rbacScope}
                  activeLanguage={activeLanguage}
                  onChangeLanguage={handleChangeLanguage}
                  geoContext={geoContext}
                  micActive={micActive}
                  liveStatus={liveStatus}
                  liveVoiceState={liveVoiceState}
                  liveCaption={liveCaption}
                  liveAgentCaption={liveAgentCaption}
                  liveVideoActive={liveVideoActive}
                  liveVideoStream={liveVideoStream}
                  onToggleMic={handleToggleMic}
                  onToggleLiveVideo={handleToggleLiveVideo}
                  onLogin={handleLogin}
                  onLogout={handleLogout}
                  onNewSession={handleNewSession}
                  onOpenSession={handleOpenSession}
                  onDeleteSession={handleDeleteSession}
                  onSendMessage={handleSendMessage}
                  onConfirmTicket={handleConfirmTicket}
                  onUploadMedia={handleUploadMedia}
                  onOpenAlert={(al) => setEmergencyAlert(al)}
                  onQuickAlertAction={handleQuickAlertAction}
                  actingAlert={actingAlert}
                  alertOverlay={renderEmergencyAlertModal('desktop')}
                />
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto py-4 flex justify-center">
                <AndroidFrame
                  micActive={micActive}
                  notification={notification}
                  onDismissNotification={() => setNotification(null)}
                  activeAlerts={activeAlerts}
                  inPhoneOverlay={renderEmergencyAlertModal('phone')}
                  onOpenAlert={(al) => setEmergencyAlert(al)}
                  onQuickAlertAction={handleQuickAlertAction}
                  actingAlert={actingAlert}
                  onOpenFullScreen={() => setFullAppMode(true)}
                >
                  <MobileApp
                    user={user}
                    directoryProfile={directoryProfile}
                    personas={personas}
                    messages={messages}
                    chatSessions={chatSessions}
                    activeSessionId={activeSessionId}
                    onNewSession={handleNewSession}
                    onOpenSession={handleOpenSession}
                    onDeleteSession={handleDeleteSession}
                    tickets={tickets}
                    rbacScope={rbacScope}
                    activeLanguage={activeLanguage}
                    onChangeLanguage={handleChangeLanguage}
                    activeGuide={activeGuide}
                    defaultSchematic={defaultSchematic}
                    geoContext={geoContext}
                    uiTier={uiTier}
                    micActive={micActive}
                    liveStatus={liveStatus}
                    liveVoiceState={liveVoiceState}
                    liveCaption={liveCaption}
                    liveAgentCaption={liveAgentCaption}
                    liveVideoActive={liveVideoActive}
                    liveVideoStream={liveVideoStream}
                    onToggleMic={handleToggleMic}
                    onToggleLiveVideo={handleToggleLiveVideo}
                    onSendVoiceAudio={handleSendVoiceAudio}
                    onUseRealGPS={handleUseRealGPS}
                    onLogin={handleLogin}
                    onLogout={handleLogout}
                    onSendMessage={handleSendMessage}
                    onConfirmTicket={handleConfirmTicket}
                    onUploadMedia={handleUploadMedia}
                    onSelectGuideAction={handleSelectGuideAction}
                  />
                </AndroidFrame>
              </div>
            )}
          </div>
        ) : activeTab === 'voice360' ? (
          <div className="h-full overflow-y-auto p-6 grid grid-cols-1 lg:grid-cols-3 gap-5 max-w-[1440px] mx-auto">
            {/* Column 1: Live Voice Transcript */}
            <div className="bg-white border border-[#e8eaed] rounded-2xl p-4 flex flex-col shadow-xs">
              <div className="flex items-center justify-between pb-3 border-b border-[#f1f3f4]">
                <div>
                  <div className="text-sm font-bold text-[#202124]">Live All-Language Voice</div>
                  <div className="text-xs text-[#5f6368]">Detected: {activeLanguage} (Auto-Switch)</div>
                </div>
                <button
                  onClick={handleToggleMic}
                  className={`px-3 py-1 rounded-full text-xs font-semibold text-white cursor-pointer ${
                    micActive ? 'bg-[#d93025]' : 'bg-[#1a73e8]'
                  }`}
                >
                  {micActive ? 'Stop Mic' : 'Start Mic'}
                </button>
              </div>
              <div className="flex-1 overflow-y-auto py-3 space-y-2.5">
                {messages.map((m, i) => (
                  <div key={i} className={`p-3 rounded-xl text-xs ${m.sender === 'user' ? 'bg-[#1a73e8] text-white ml-6' : 'bg-[#f8f9fa] border border-[#e8eaed] mr-4'}`}>
                    <div className="text-[10px] font-semibold opacity-75 mb-1">{m.sender.toUpperCase()} • {m.language}</div>
                    {m.text}
                  </div>
                ))}
              </div>
            </div>

            {/* Column 2: Worker 360 + Active SOP */}
            <div className="space-y-4">
              <div className="bg-white border border-[#e8eaed] border-t-[3px] border-t-[#1a73e8] rounded-2xl p-4 shadow-xs">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#1a73e8]">Worker Profile • Site 360</div>
                {user ? (
                  <div className="mt-2 space-y-2 text-xs">
                    <div className="text-base font-bold text-[#202124]">{user.full_name}</div>
                    <div className="text-[#5f6368]">{user.contractor_agency}</div>
                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#f1f3f4]">
                      <div><span className="text-[#5f6368]">Role:</span> <strong>{user.role}</strong></div>
                      <div><span className="text-[#5f6368]">Site:</span> <strong>{user.site_id}</strong></div>
                      <div><span className="text-[#5f6368]">Language:</span> <strong>{user.primary_language}</strong></div>
                      <div><span className="text-[#5f6368]">RBAC:</span> <strong>{rbacScope}</strong></div>
                    </div>
                    {user.skill_gaps.length > 0 && (
                      <div className="pt-2">
                        <div className="text-[10px] font-bold uppercase text-[#e37400] mb-1">Identified Skill Gaps</div>
                        <div className="flex flex-wrap gap-1">
                          {user.skill_gaps.map((g) => (
                            <span key={g} className="text-[11px] bg-[#fef7e0] text-[#b06000] px-2 py-0.5 rounded-full">{g}</span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="text-xs text-[#5f6368] mt-2">Select a persona in the top bar to load Worker 360.</div>
                )}
              </div>

              <div className="bg-white border border-[#e8eaed] border-t-[3px] border-t-[#188038] rounded-2xl p-4 shadow-xs">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#188038]">Guided SOPs &amp; Quick Triggers</div>
                <div className="mt-2.5 space-y-2">
                  <button onClick={() => handleSimulateFlow('hazard')} className="w-full text-left p-2.5 rounded-xl bg-[#fce8e6]/60 border border-[#fce8e6] text-xs font-semibold text-[#d93025] hover:bg-[#fce8e6] cursor-pointer">
                    ▶ Trigger Oil Spill Hazard + SCADA + SAP EHS Ticket
                  </button>
                  <button onClick={() => handleSimulateFlow('equipment')} className="w-full text-left p-2.5 rounded-xl bg-[#e8f0fe]/70 border border-[#d2e3fc] text-xs font-semibold text-[#1a73e8] hover:bg-[#e8f0fe] cursor-pointer">
                    ▶ Trigger Machine Interlock Lever SOP + 3D Highlight
                  </button>
                </div>
              </div>
            </div>

            {/* Column 3: Equipment Memory + Live Session Events */}
            <div className="space-y-4">
              <div className="bg-white border border-[#e8eaed] border-t-[3px] border-t-[#e37400] rounded-2xl p-4 shadow-xs">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#e37400]">Live Session Events &amp; Tool Hops</div>
                <div className="mt-2.5 space-y-2 max-h-[460px] overflow-y-auto">
                  {traces.slice(0, 12).map((tr) => (
                    <div key={tr.trace_id} className="p-2.5 rounded-xl bg-[#f8f9fa] border border-[#e8eaed] text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[#202124]">{tr.system_name}</span>
                        <span className="text-[10px] font-mono text-[#188038] bg-[#e6f4ea] px-1.5 py-0.5 rounded">
                          {tr.cached ? 'CACHED ' : ''}{tr.latency_ms}ms
                        </span>
                      </div>
                      <div className="text-[11px] text-[#5f6368] mt-0.5">{tr.summary}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        ) : activeTab === 'guides' ? (
          <div className="h-full overflow-y-auto p-6 grid grid-cols-1 lg:grid-cols-2 gap-6 max-w-[1360px] mx-auto">
            <div className="space-y-4">
              <div className="bg-white border border-[#e8eaed] rounded-2xl p-4 shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wider text-[#1a73e8]">2.4s Action Micro-GIF Player</div>
                    <div className="text-sm font-bold text-[#202124]">{activeGuide?.micro_gif.payload.title || 'Select an action'}</div>
                  </div>
                  <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#e6f4ea] text-[#188038]">
                    {activeGuide?.micro_gif.reused_from_cache ? 'Served from Asset Cache ⚡' : 'Freshly Generated'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {[
                    { id: 'press_start_button', label: 'Press Green START Button' },
                    { id: 'twist_interlock_lever', label: 'Twist Interlock Lever 90°' },
                    { id: 'deploy_spill_boom', label: 'Isolate Valve & Oil Boom' },
                  ].map((act) => (
                    <button
                      key={act.id}
                      onClick={() => handleSelectGuideAction(act.id)}
                      className="px-3 py-1.5 rounded-full text-xs font-semibold border border-[#dadce0] bg-[#f8f9fa] hover:border-[#1a73e8] hover:text-[#1a73e8] cursor-pointer"
                    >
                      {act.label}
                    </button>
                  ))}
                </div>
                {activeGuide && (
                  <img src={activeGuide.micro_gif.file_url} alt="Action sketch GIF" className="w-full rounded-xl border border-[#e8eaed]" />
                )}
              </div>

              <div className="bg-white border border-[#e8eaed] rounded-2xl p-4 shadow-xs space-y-2.5">
                <div className="text-xs font-bold uppercase tracking-wider text-[#5f6368]">Grounded SOP Library</div>
                {sops.map((s) => (
                  <div key={s.sop_id} className="p-3 rounded-xl bg-[#f8f9fa] border border-[#e8eaed]">
                    <div className="text-xs font-bold text-[#1a73e8]">{s.sop_id} — {s.title}</div>
                    <div className="text-[11px] text-[#5f6368] mb-1.5">{s.category}</div>
                    <ol className="list-decimal list-inside text-xs text-[#3c4043] space-y-0.5">
                      {s.steps.map((st, idx) => <li key={idx}>{st}</li>)}
                    </ol>
                  </div>
                ))}
              </div>
            </div>

            <div>
              {defaultSchematic && (
                <MachineStudio3D
                  schematic={defaultSchematic}
                  highlightPartId={activeGuide?.micro_gif.payload.highlight_part}
                  onSelectPart={(p) => handleSelectGuideAction(p.action)}
                />
              )}
            </div>
          </div>
        ) : activeTab === 'knowledge' ? (
          <div className="h-full overflow-y-auto p-6 grid grid-cols-1 lg:grid-cols-2 gap-6 max-w-[1360px] mx-auto">
            <div className="bg-white border border-[#e8eaed] border-t-[3px] border-t-[#1a73e8] rounded-2xl p-4 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-sm font-bold text-[#202124]">RBAC-Filtered Tickets ({rbacScope})</div>
                <span className="text-xs font-semibold text-[#1a73e8] bg-[#e8f0fe] px-2.5 py-0.5 rounded-full">{tickets.length} visible</span>
              </div>
              <div className="space-y-2">
                {tickets.map((t) => (
                  <div key={t.ticket_id} className="p-3 rounded-xl bg-[#f8f9fa] border border-[#e8eaed] text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <strong>{t.ticket_id} • {t.ticket_type}</strong>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#e8f0fe] text-[#1a73e8]">{t.severity} • {t.status}</span>
                    </div>
                    <div className="font-semibold text-[#202124]">{t.title}</div>
                    <div className="text-[#5f6368]">{t.reporter_name} • {t.site_id} • {t.sop_reference}</div>
                    <a href={t.report_html_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#1a73e8] font-semibold hover:underline">
                      <FileText className="w-3.5 h-3.5" /> Printable Compliance Report ↗
                    </a>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white border border-[#e8eaed] border-t-[3px] border-t-[#188038] rounded-2xl p-4 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-sm font-bold text-[#202124]">Reusable Generated Asset Cache</div>
                <span className="text-xs font-semibold text-[#188038] bg-[#e6f4ea] px-2.5 py-0.5 rounded-full">{cachedAssets.length} cached</span>
              </div>
              <div className="space-y-2">
                {cachedAssets.map((a) => (
                  <div key={a.cache_key} className="p-3 rounded-xl bg-[#f8f9fa] border border-[#e8eaed] text-xs flex items-center justify-between gap-3">
                    <div>
                      <div className="font-bold text-[#202124]">{a.action_intent} ({a.asset_id})</div>
                      <div className="text-[11px] text-[#5f6368] font-mono">{a.asset_type} • {a.language}</div>
                    </div>
                    <span className="text-[11px] font-bold bg-[#e6f4ea] text-[#188038] px-2.5 py-1 rounded-full shrink-0">
                      {a.hit_count} reuses
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <LiveArchitectureTab
            traces={traces}
            callCounts={callCounts}
            lastLatencyMs={lastLatencyMs}
            mcpCatalog={mcpCatalog}
            onSimulateFlow={handleSimulateFlow}
            onStartVoice={handleToggleMic}
          />
        )}
      </main>
    </div>
  );
};
