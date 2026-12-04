import React from 'react';
import {
  Activity as ActivityIcon,
  Bot,
  FileText,
  RefreshCw,
  Search,
  Sparkles,
  Wallet,
} from 'lucide-react';
import type { ActivityItem } from '../../shared/types';

interface ActivityTabProps {
  activities: ActivityItem[];
  onRefresh: () => void;
}

export function ActivityTab({ activities, onRefresh }: ActivityTabProps) {
  return (
    <div className="bg-[#121216] border border-[#27272A] rounded-xl p-6 space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-[#FAFAFA]">
            Workspace Audit Feed
          </h3>
          <p className="text-xs text-[#A1A1AA]">
            Real-time log of Shared Bot auto-joins, Google Doc extractions, video scans, credit charges, and automatic refunds.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="px-3 py-1.5 rounded-lg bg-[#18181B] hover:bg-[#27272A] border border-[#27272A] text-xs font-medium text-[#FAFAFA] flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh
        </button>
      </div>

      {activities.length === 0 ? (
        <div className="py-10 text-center text-xs text-[#71717A]">
          No activity recorded yet.
        </div>
      ) : (
        <div className="divide-y divide-[#27272A]">
          {activities.map((item) => {
            const Icon =
              item.type === 'auto_join'
                ? Bot
                : item.type === 'doc_extraction'
                ? FileText
                : item.type === 'video_scan'
                ? Search
                : item.type === 'gemini_analysis'
                ? Sparkles
                : item.type === 'credit_charge' || item.type === 'credit_refund'
                ? Wallet
                : ActivityIcon;

            const deltaLabel =
              item.creditsDelta > 0
                ? `+${item.creditsDelta} cr`
                : item.creditsDelta < 0
                ? `${item.creditsDelta} cr`
                : null;

            return (
              <div
                key={item.id}
                className="py-3.5 first:pt-0 last:pb-0 flex items-start justify-between gap-4"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-[#09090B] border border-[#27272A] flex items-center justify-center text-[#06B6D4] shrink-0 mt-0.5">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-sm font-medium text-[#FAFAFA]">
                      {item.title}
                    </div>
                    <p className="text-xs text-[#A1A1AA] break-words">
                      {item.detail}
                    </p>
                  </div>
                </div>

                <div className="text-right shrink-0 space-y-0.5">
                  {deltaLabel && (
                    <div
                      className={`text-xs font-mono-num font-semibold ${
                        item.creditsDelta > 0
                          ? 'text-[#10B981]'
                          : 'text-[#F59E0B]'
                      }`}
                    >
                      {deltaLabel}
                    </div>
                  )}
                  <div className="text-[11px] font-mono-num text-[#71717A]">
                    {new Date(item.createdAt).toLocaleTimeString()}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
