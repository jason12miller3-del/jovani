import { Bell, CheckCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatTimestamp } from '../lib/api';

interface NotificationsPanelProps {
  onSelectTab?: (tab: string) => void;
}

export function NotificationsPanel({ onSelectTab }: NotificationsPanelProps) {
  const {
    notifications,
    unreadNotificationCount,
    markNotificationRead,
    markAllNotificationsRead,
  } = useAuth();

  return (
    <div className="bg-white border border-[#E6E2DA] rounded-xl overflow-hidden">
      <div className="px-6 py-4 border-b border-[#E6E2DA] flex items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-[#17191C]">
            Notifications ({unreadNotificationCount} unread)
          </h2>
          <p className="text-xs text-[#5D6168]">
            Real-time brokerage alerts, submission updates, and message notices.
          </p>
        </div>
        {unreadNotificationCount > 0 && (
          <button
            type="button"
            onClick={() => void markAllNotificationsRead()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1B3B32] border border-[#E6E2DA] hover:bg-[#FAF9F7] rounded-lg cursor-pointer"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            Mark All Read
          </button>
        )}
      </div>

      {notifications.length === 0 ? (
        <div className="p-10 text-center space-y-2">
          <Bell className="w-6 h-6 text-[#5D6168] mx-auto opacity-60" />
          <p className="text-sm font-medium text-[#17191C]">All caught up</p>
          <p className="text-xs text-[#5D6168]">
            Updates on submissions, purchase requests, and messages will appear here.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[#E6E2DA]">
          {notifications.map((n) => (
            <div
              key={n.id}
              className={`px-6 py-4 flex items-start justify-between gap-4 ${
                n.is_read ? 'bg-white' : 'bg-[#FAF9F7]'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs text-[#5D6168]">
                  <span className="font-semibold text-[#17191C] text-sm">
                    {n.title}
                  </span>
                  {!n.is_read && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-[#1B3B32]">Unread</span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{formatTimestamp(n.created_at)}</span>
                </div>
                <p className="text-sm text-[#5D6168]">{n.body}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {n.link_tab && onSelectTab && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!n.is_read) void markNotificationRead(n.id);
                      onSelectTab(n.link_tab);
                    }}
                    className="px-3 py-1.5 text-xs font-medium text-[#1B3B32] border border-[#E6E2DA] rounded-lg hover:bg-[#FAF9F7] cursor-pointer"
                  >
                    Open
                  </button>
                )}
                {!n.is_read && (
                  <button
                    type="button"
                    onClick={() => void markNotificationRead(n.id)}
                    className="px-3 py-1.5 text-xs font-medium text-[#5D6168] hover:text-[#17191C] cursor-pointer"
                  >
                    Mark Read
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
