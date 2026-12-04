import React from 'react';
import {
  Cookie,
  LogOut,
  Plus,
  Settings,
  Shield,
  Sparkles,
  X,
} from 'lucide-react';
import type { Campaign, PublicUser } from '../../shared/types';

interface SidebarProps {
  user: PublicUser;
  campaigns: Campaign[];
  activeCampaignId: string | null;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onSelectCampaign: (id: string) => void;
  onOpenNewCampaign: () => void;
  onOpenConnectCr: () => void;
  onOpenSettings: () => void;
  onOpenAdmin: () => void;
  onSignOut: () => void;
}

export function Sidebar({
  user,
  campaigns,
  activeCampaignId,
  mobileOpen,
  onCloseMobile,
  onSelectCampaign,
  onOpenNewCampaign,
  onOpenConnectCr,
  onOpenSettings,
  onOpenAdmin,
  onSignOut,
}: SidebarProps) {
  const crConnected = user.personalCrStatus === 'connected';
  const crExpired = user.personalCrStatus === 'expired';

  const content = (
    <div className="flex flex-col h-full bg-[#121216] border-r border-[#27272A] w-[260px] shrink-0">
      {/* Brand Header */}
      <div className="px-4 py-4 border-b border-[#27272A] flex items-center justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#06B6D4]/15 border border-[#06B6D4]/30 flex items-center justify-center text-[#06B6D4] font-display font-bold text-sm shrink-0">
            C
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold text-[#FAFAFA] tracking-tight truncate">
              Clipfy
            </div>
            <div className="text-[11px] text-[#71717A] truncate">
              Creator OS
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close sidebar"
          className="lg:hidden p-1.5 rounded-lg text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-[#18181B]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Primary Action */}
      <div className="p-4">
        <button
          type="button"
          onClick={() => {
            onOpenNewCampaign();
            onCloseMobile();
          }}
          className="w-full py-2.5 px-4 rounded-lg bg-[#06B6D4] hover:bg-[#0891B2] text-[#09090B] font-semibold text-sm transition-colors flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          New Campaign
        </button>
      </div>

      {/* Campaign History */}
      <div className="px-3 pb-2">
        <span className="px-2 text-xs font-medium text-[#71717A]">
          Audited Campaigns ({campaigns.length})
        </span>
      </div>
      <nav aria-label="Campaign history" className="flex-1 overflow-y-auto px-3 space-y-1">
        {campaigns.length === 0 ? (
          <div className="px-2 py-6 text-xs text-[#71717A]">
            No campaigns audited yet. Click New Campaign to begin.
          </div>
        ) : (
          campaigns.map((camp) => {
            const isActive = camp.id === activeCampaignId;
            const statusColor =
              camp.status === 'done'
                ? 'bg-[#10B981]'
                : camp.status === 'partial'
                ? 'bg-[#F59E0B]'
                : camp.status === 'error'
                ? 'bg-[#F43F5E]'
                : 'bg-[#06B6D4]';

            return (
              <button
                key={camp.id}
                type="button"
                onClick={() => {
                  onSelectCampaign(camp.id);
                  onCloseMobile();
                }}
                className={`w-full text-left px-3 py-2.5 rounded-lg transition-colors flex items-center gap-2.5 cursor-pointer ${
                  isActive
                    ? 'bg-[#18181B] text-[#FAFAFA] border border-[#27272A]'
                    : 'text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-[#18181B]/60 border border-transparent'
                }`}
              >
                <span
                  aria-label={`Status: ${camp.status}`}
                  className={`w-2 h-2 rounded-full shrink-0 ${statusColor}`}
                />
                <span className="text-sm font-medium truncate flex-1">
                  {camp.title}
                </span>
              </button>
            );
          })
        )}
      </nav>

      {/* Bottom Controls & Account */}
      <div className="p-3 border-t border-[#27272A] space-y-2">
        {/* Credits & Role Summary */}
        <div className="px-3 py-2.5 rounded-lg bg-[#09090B] border border-[#27272A] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-medium text-[#FAFAFA] truncate">
              {user.name}
            </div>
            <div className="text-[11px] text-[#71717A]">
              {user.is_admin ? 'Administrator' : 'Creator Account'}
            </div>
          </div>
          <div className="px-2 py-1 rounded-md bg-[#18181B] border border-[#27272A] text-xs font-mono-num font-semibold text-[#06B6D4] whitespace-nowrap shrink-0 flex items-center gap-1">
            <Sparkles className="w-3 h-3" />
            {user.credits} cr
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            onOpenConnectCr();
            onCloseMobile();
          }}
          className="w-full px-3 py-2 rounded-lg text-xs font-medium bg-[#18181B] hover:bg-[#27272A] border border-[#27272A] text-[#FAFAFA] transition-colors flex items-center justify-between gap-2 cursor-pointer"
        >
          <span className="flex items-center gap-2 truncate">
            <Cookie className="w-3.5 h-3.5 text-[#06B6D4] shrink-0" />
            <span className="truncate">Connect Content Rewards</span>
          </span>
          <span
            className={`text-[11px] font-medium shrink-0 ${
              crConnected
                ? 'text-[#10B981]'
                : crExpired
                ? 'text-[#F59E0B]'
                : 'text-[#71717A]'
            }`}
          >
            {crConnected ? 'Active' : crExpired ? 'Expired' : 'Off'}
          </span>
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              onOpenSettings();
              onCloseMobile();
            }}
            className="flex-1 px-3 py-2 rounded-lg text-xs font-medium text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-[#18181B] transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
            Settings
          </button>

          {user.is_admin && (
            <button
              type="button"
              onClick={() => {
                onOpenAdmin();
                onCloseMobile();
              }}
              className="flex-1 px-3 py-2 rounded-lg text-xs font-medium text-[#06B6D4] hover:bg-[#06B6D4]/10 transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Shield className="w-3.5 h-3.5" />
              Admin Panel
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onSignOut}
          className="w-full px-3 py-1.5 rounded-lg text-xs text-[#71717A] hover:text-[#F43F5E] hover:bg-[#18181B] transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:flex h-screen sticky top-0">{content}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full">{content}</aside>
        </div>
      )}
    </>
  );
}
