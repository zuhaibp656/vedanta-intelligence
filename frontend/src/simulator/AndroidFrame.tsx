import React, { useState } from 'react';
import {
  Battery,
  Bell,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Circle,
  MapPin,
  Mic,
  Radio,
  ShieldAlert,
  Signal,
  Square,
  Wifi,
  X,
} from 'lucide-react';
import type { AndroidNotification, TicketRecord } from '../types/saathi';

interface Props {
  children: React.ReactNode;
  micActive?: boolean;
  cameraActive?: boolean;
  notification?: AndroidNotification | null;
  onDismissNotification?: () => void;
  activeAlerts?: TicketRecord[];
  inPhoneOverlay?: React.ReactNode;
  onOpenAlert?: (alert: TicketRecord) => void;
  onQuickAlertAction?: (ticketId: string, status: string, note: string) => void;
  actingAlert?: boolean;
  onBack?: () => void;
  onOpenFullScreen?: () => void;
  appName?: string;
  hideTopPills?: boolean;
}

/** Matte-Graphite Flagship Android Device Frame with:
 *  - Pull-down Android Notification Panel (Shade) for supervisor/manager Red Alerts & standard notifications
 *  - Strictly contained in-phone Emergency Pop-Up overlay (never overflows to outer desktop screen)
 *  - Liquid Siri/Gemini Screen-Border Glow when listening
 */
export const AndroidFrame: React.FC<Props> = ({
  children,
  micActive = false,
  cameraActive = false,
  notification,
  onDismissNotification,
  activeAlerts = [],
  inPhoneOverlay,
  onOpenAlert,
  onQuickAlertAction,
  actingAlert = false,
  onBack,
  onOpenFullScreen,
  appName = 'Vedanta Intelligence (VI)',
  hideTopPills = false,
}) => {
  const [onHomeScreen, setOnHomeScreen] = useState(false);
  const [shadeOpen, setShadeOpen] = useState(false);

  const alertCount = activeAlerts.length;
  const totalNotifCount = alertCount + (notification ? 1 : 0);

  return (
    <div className="flex flex-col items-center">
      {!hideTopPills && (
        <div className="mb-3 inline-flex items-center gap-1 bg-white/90 backdrop-blur border border-[#e2e8f0] rounded-full p-1 shadow-xs">
          <button
            onClick={() => {
              setOnHomeScreen(false);
              setShadeOpen(false);
            }}
            className={`px-3.5 py-1 rounded-full text-xs font-semibold transition cursor-pointer ${
              !onHomeScreen && !shadeOpen ? 'bg-[#0f172a] text-white' : 'text-[#64748b] hover:text-[#0f172a]'
            }`}
          >
            {appName}
          </button>
          <button
            onClick={() => setShadeOpen((v) => !v)}
            className={`px-3 py-1 rounded-full text-xs font-semibold transition cursor-pointer inline-flex items-center gap-1.5 ${
              shadeOpen
                ? 'bg-[#dc2626] text-white'
                : alertCount > 0
                  ? 'bg-[#fef2f2] text-[#dc2626] border border-[#fecaca] hover:bg-[#fee2e2]'
                  : 'text-[#64748b] hover:text-[#0f172a]'
            }`}
            title="Pull down Android Notification Panel"
          >
            <Bell className={`w-3 h-3 ${alertCount > 0 && !shadeOpen ? 'animate-bounce' : ''}`} />
            Notifications
            {totalNotifCount > 0 && (
              <span
                className={`px-1.5 py-0.2 rounded-full text-[10px] font-extrabold ${
                  shadeOpen ? 'bg-white text-[#dc2626]' : 'bg-[#dc2626] text-white'
                }`}
              >
                {totalNotifCount}
              </span>
            )}
          </button>
          <button
            onClick={() => {
              setShadeOpen(false);
              setOnHomeScreen(true);
            }}
            className={`px-3 py-1 rounded-full text-xs font-semibold transition cursor-pointer ${
              onHomeScreen && !shadeOpen ? 'bg-[#0f172a] text-white' : 'text-[#64748b] hover:text-[#0f172a]'
            }`}
          >
            Android Home
          </button>
          {onOpenFullScreen && (
            <button
              onClick={onOpenFullScreen}
              className="px-3 py-1 rounded-full text-xs font-semibold text-[#1a73e8] hover:bg-[#e8f0fe] transition cursor-pointer"
            >
              Full App ↗
            </button>
          )}
        </div>
      )}

      {/* Flagship Matte-Graphite Titanium Bezel */}
      <div className="relative w-[392px] h-[786px] rounded-[46px] bg-[#16181d] p-[11px] shadow-[0_28px_70px_rgba(15,23,42,0.28)] ring-1 ring-white/15">
        <div className="relative w-full h-full rounded-[36px] bg-[#f8fafc] overflow-hidden flex flex-col">
          {/* Glowing Liquid Rainbow Screen Border while Mic is Active */}
          {micActive && <div className="liquid-screen-glow" />}

          {/* Clickable Android Status Bar (Tap anywhere to pull down Notification Shade!) */}
          <button
            type="button"
            onClick={() => setShadeOpen((v) => !v)}
            title="Tap to pull down Android Notification Panel"
            className={`h-9 px-5 backdrop-blur flex items-center justify-between text-[11px] font-semibold shrink-0 relative z-40 cursor-pointer transition ${
              shadeOpen
                ? 'bg-[#0f172a] text-white'
                : alertCount > 0
                  ? 'bg-[#fef2f2]/95 text-[#991b1b] border-b border-[#fecaca]'
                  : 'bg-white/90 text-[#0f172a]'
            }`}
          >
            <div className="flex items-center gap-1.5">
              <span>12:04</span>
              {alertCount > 0 && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[#dc2626] text-white text-[9px] font-extrabold shadow-xs animate-pulse">
                  <Bell className="w-2.5 h-2.5" />
                  {alertCount}
                </span>
              )}
            </div>
            <div className="w-3.5 h-3.5 rounded-full bg-[#16181d] absolute left-1/2 -translate-x-1/2 ring-1 ring-white/15" />
            <div className="flex items-center gap-1.5">
              {(micActive || cameraActive) && (
                <span className="inline-flex items-center gap-0.5 bg-[#34a853] text-white text-[9px] px-1.5 py-0.5 rounded-full shadow-xs">
                  <Mic className="w-2.5 h-2.5" />
                  LIVE
                </span>
              )}
              <Signal className="w-3 h-3" />
              <Wifi className="w-3 h-3" />
              <Battery className="w-3.5 h-3.5" />
              {shadeOpen ? <ChevronUp className="w-3 h-3 opacity-80" /> : <ChevronDown className="w-3 h-3 opacity-60" />}
            </div>
          </button>

          {/* Compact Persistent Heads-Up Alert Strip when Supervisor/Manager has active alert (if modal snoozed & shade closed) */}
          {!shadeOpen && !inPhoneOverlay && alertCount > 0 && (
            <button
              type="button"
              onClick={() => setShadeOpen(true)}
              className="w-full px-3.5 py-2 bg-gradient-to-r from-[#b91c1c] to-[#dc2626] text-white text-[10.5px] font-bold flex items-center justify-between gap-2 shrink-0 relative z-30 cursor-pointer shadow-sm hover:brightness-110 transition"
            >
              <span className="flex items-center gap-1.5 truncate">
                <span className="w-2 h-2 rounded-full bg-white animate-ping shrink-0" />
                <span className="truncate">ALERT: {activeAlerts[0].title}</span>
              </span>
              <span className="text-[9.5px] bg-white/20 px-2 py-0.5 rounded-full shrink-0">Open Panel ▾</span>
            </button>
          )}

          {/* Push Notification Heads-Up Banner (Standard notifications) */}
          {notification && !shadeOpen && (
            <div className="absolute top-11 left-3 right-3 z-40 bg-[#0f172a]/95 backdrop-blur-md text-white rounded-2xl p-3 shadow-2xl border border-white/10 flow-card">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <div className="w-7 h-7 rounded-xl bg-gradient-to-br from-[#fbbc04] to-[#ea4335] flex items-center justify-center shrink-0 mt-0.5">
                    <Bell className="w-3.5 h-3.5 text-white" />
                  </div>
                  <div>
                    <div className="text-[10px] font-bold tracking-wider uppercase text-[#fbbc04]">{notification.app}</div>
                    <div className="text-xs font-semibold leading-snug">{notification.title}</div>
                    <div className="text-[11px] text-[#cbd5e1] mt-0.5 leading-snug">{notification.body}</div>
                  </div>
                </div>
                <button onClick={onDismissNotification} className="text-[#94a3b8] hover:text-white cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Screen Viewport (strictly clips both app content, Notification Panel, AND Red Wake-Up Alert!) */}
          <div className="flex-1 overflow-hidden relative">
            {onHomeScreen ? (
              <div className="h-full bg-gradient-to-b from-[#e8f0fe] via-[#f8fafc] to-[#f3e8ff] p-5 flex flex-col justify-between">
                <div className="mt-6 space-y-3">
                  <div>
                    <div className="text-5xl font-light tracking-tight text-[#0f172a]">12:04</div>
                    <div className="text-xs font-medium text-[#475569] mt-1">Odisha Site • Zone A • 25.1°C</div>
                  </div>

                  {/* Lock-screen / Home-screen Priority Emergency Notification Card */}
                  {activeAlerts.length > 0 && (
                    <div className="rounded-2xl bg-[#7f1d1d]/95 text-white p-3.5 shadow-xl border border-red-400/40 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-[9.5px] font-extrabold uppercase tracking-wider text-red-200">
                          <span className="w-2 h-2 rounded-full bg-red-400 animate-ping" />
                          VEDANTA VI • PRIORITY WAKE-UP
                        </span>
                        <span className="text-[9.5px] text-red-200 font-semibold">Now</span>
                      </div>
                      <div className="text-xs font-extrabold leading-snug">{activeAlerts[0].title}</div>
                      <div className="text-[11px] text-red-100/90 leading-snug line-clamp-2">{activeAlerts[0].summary}</div>
                      <div className="flex items-center gap-1.5 pt-1">
                        <button
                          onClick={() => {
                            setOnHomeScreen(false);
                            onOpenAlert?.(activeAlerts[0]);
                          }}
                          className="flex-1 py-1.5 px-2.5 rounded-xl bg-white text-[#b91c1c] text-[10.5px] font-extrabold cursor-pointer"
                        >
                          Open Alert
                        </button>
                        <button
                          onClick={() => setShadeOpen(true)}
                          className="py-1.5 px-2.5 rounded-xl bg-white/15 text-white text-[10.5px] font-bold cursor-pointer"
                        >
                          All ({activeAlerts.length})
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-4 gap-4 mb-8">
                  <button
                    onClick={() => setOnHomeScreen(false)}
                    className="flex flex-col items-center gap-1.5 group cursor-pointer relative"
                  >
                    {alertCount > 0 && (
                      <span className="absolute -top-1 right-1 w-5 h-5 rounded-full bg-[#dc2626] text-white text-[10px] font-extrabold flex items-center justify-center shadow ring-2 ring-white z-10">
                        {alertCount}
                      </span>
                    )}
                    <div className="w-14 h-14 rounded-2xl bg-white border border-[#cbd5e1] flex items-center justify-center shadow-lg group-hover:scale-105 transition p-1.5">
                      <img src="/vedanta-vi-logo.svg" alt="Vedanta Intelligence (VI)" className="w-full h-full object-contain" />
                    </div>
                    <span className="text-[11px] font-semibold text-[#0f172a] text-center leading-tight">Vedanta VI</span>
                  </button>
                </div>
              </div>
            ) : (
              children
            )}

            {/* Strictly Contained In-Phone Red Priority Wake-Up Alert Overlay */}
            {inPhoneOverlay && !shadeOpen && inPhoneOverlay}

            {/* Pull-Down Android Notification Panel (Shade) */}
            {shadeOpen && (
              <div className="absolute inset-0 z-[70] bg-[#0f172a]/96 backdrop-blur-xl text-white flex flex-col">
                <div className="px-4 pt-3 pb-2.5 border-b border-white/10">
                  <div className="flex items-center justify-between mb-2.5">
                    <div>
                      <div className="text-xs font-extrabold tracking-tight">Notification Panel</div>
                      <div className="text-[10px] text-slate-400">Vedanta Field Device • Priority Pager Active</div>
                    </div>
                    <button
                      onClick={() => setShadeOpen(false)}
                      className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
                      title="Close Notification Panel"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Android Quick Settings Chips */}
                  <div className="grid grid-cols-4 gap-1.5 text-[9.5px] font-bold">
                    <div className="rounded-xl bg-[#00529B]/70 border border-blue-400/30 py-1.5 px-2 flex flex-col items-center gap-1">
                      <Wifi className="w-3.5 h-3.5 text-sky-300" />
                      <span>5G Plant</span>
                    </div>
                    <div className="rounded-xl bg-[#00A651]/40 border border-emerald-400/30 py-1.5 px-2 flex flex-col items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-emerald-300" />
                      <span>GPS Lock</span>
                    </div>
                    <div className="rounded-xl bg-red-600/50 border border-red-400/40 py-1.5 px-2 flex flex-col items-center gap-1">
                      <Radio className="w-3.5 h-3.5 text-red-200" />
                      <span>HSE Pager</span>
                    </div>
                    <div className="rounded-xl bg-white/10 border border-white/15 py-1.5 px-2 flex flex-col items-center gap-1">
                      <Mic className="w-3.5 h-3.5 text-indigo-300" />
                      <span>Live AI</span>
                    </div>
                  </div>
                </div>

                {/* Notifications List */}
                <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-red-300 flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5" />
                    Priority Safety &amp; Manager Alerts ({alertCount})
                  </div>

                  {activeAlerts.length === 0 ? (
                    <div className="rounded-2xl bg-white/5 border border-white/10 p-3.5 text-center text-[11px] text-slate-400">
                      No active critical alerts right now. Emergency escalations from workers appear here immediately.
                    </div>
                  ) : (
                    activeAlerts.map((al) => (
                      <div
                        key={al.ticket_id}
                        className="rounded-2xl bg-gradient-to-br from-[#7f1d1d] to-[#991b1b] border border-red-400/50 p-3 shadow-lg space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-[9.5px] font-extrabold uppercase tracking-wider text-red-200">
                            <span className="w-2 h-2 rounded-full bg-white animate-ping" />
                            <span>{al.severity} • {al.ticket_id}</span>
                          </div>
                          <span className="text-[9.5px] text-red-200 font-semibold">Live</span>
                        </div>
                        <div className="text-xs font-extrabold leading-snug text-white">{al.title}</div>
                        <div className="text-[10.5px] text-red-100/90 leading-snug">
                          <strong>{al.reporter_name}</strong> • {al.site_id} ({al.asset_id})
                        </div>
                        <div className="text-[10.5px] text-red-100/80 leading-snug">{al.summary}</div>
                        <div className="grid grid-cols-2 gap-1.5 pt-1">
                          <button
                            onClick={() => {
                              setShadeOpen(false);
                              setOnHomeScreen(false);
                              onOpenAlert?.(al);
                            }}
                            className="py-1.5 px-2 rounded-xl bg-white text-[#b91c1c] text-[10.5px] font-extrabold hover:bg-red-50 cursor-pointer"
                          >
                            Open Alert Pop-Up
                          </button>
                          <button
                            disabled={actingAlert}
                            onClick={() => {
                              onQuickAlertAction?.(
                                al.ticket_id,
                                'ACKNOWLEDGED_DISPATCHED',
                                'Emergency response crew dispatched directly from mobile Notification Panel.',
                              );
                              setShadeOpen(false);
                            }}
                            className="py-1.5 px-2 rounded-xl bg-[#00529B] hover:bg-[#003d73] text-white text-[10.5px] font-bold cursor-pointer disabled:opacity-50"
                          >
                            🚨 Dispatch Crew
                          </button>
                        </div>
                      </div>
                    ))
                  )}

                  {notification && (
                    <div className="pt-1 space-y-1.5">
                      <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                        Recent App Notifications
                      </div>
                      <div className="rounded-2xl bg-white/10 border border-white/15 p-3 space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold uppercase text-[#fbbc04]">{notification.app}</span>
                          <button onClick={onDismissNotification} className="text-slate-400 hover:text-white cursor-pointer">
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="text-xs font-bold">{notification.title}</div>
                        <div className="text-[11px] text-slate-300 leading-snug">{notification.body}</div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Bottom Shade Close Handle */}
                <button
                  onClick={() => setShadeOpen(false)}
                  className="py-2.5 bg-white/5 hover:bg-white/10 border-t border-white/10 text-[11px] font-semibold text-slate-300 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ChevronUp className="w-3.5 h-3.5" /> Close Notification Panel
                </button>
              </div>
            )}
          </div>

          {/* Functional Android System Navigation Bar (Back, Home, Recents) */}
          <div className="h-9 bg-white/95 backdrop-blur border-t border-[#f1f5f9] flex items-center justify-around text-[#64748b] shrink-0 z-20">
            <button
              onClick={() => {
                if (shadeOpen) {
                  setShadeOpen(false);
                } else if (onHomeScreen) {
                  setOnHomeScreen(false);
                } else {
                  onBack?.();
                  window.dispatchEvent(new CustomEvent('saathi-android-nav', { detail: 'back' }));
                }
              }}
              title="Back"
              className="px-6 py-2 rounded-full hover:bg-[#f1f5f9] hover:text-[#0f172a] active:scale-90 transition cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              onClick={() => {
                setShadeOpen(false);
                if (onHomeScreen) {
                  setOnHomeScreen(false);
                } else {
                  window.dispatchEvent(new CustomEvent('saathi-android-nav', { detail: 'home' }));
                }
              }}
              title="Voice Home"
              className="px-6 py-2 rounded-full hover:bg-[#f1f5f9] hover:text-[#0f172a] active:scale-90 transition cursor-pointer"
            >
              <Circle className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => {
                setShadeOpen(false);
                setOnHomeScreen(false);
                window.dispatchEvent(new CustomEvent('saathi-android-nav', { detail: 'recents' }));
              }}
              title="Recent Chats"
              className="px-6 py-2 rounded-full hover:bg-[#f1f5f9] hover:text-[#0f172a] active:scale-90 transition cursor-pointer"
            >
              <Square className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
