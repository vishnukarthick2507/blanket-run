"use client";

import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { useAuth } from "@/lib/auth/AuthContext";
import { getDataProvider } from "@/lib/data";
import type { NotificationRecord } from "@/lib/types";
import { formatDateTime } from "@/lib/utils";

export function NotificationsPopover() {
  const { session, source } = useAuth();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationRecord[]>([]);

  useEffect(() => {
    if (source !== "api" || !session) return;
    let active = true;
    getDataProvider()
      .listNotifications()
      .then((data) => {
        if (active) setItems(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [session, source]);

  return (
    <div className="relative">
      <button
        type="button"
        aria-label="Notifications"
        onClick={() => setOpen((v) => !v)}
        className="relative inline-flex size-9 items-center justify-center rounded-full border border-cream-300 bg-white text-forest-800 hover:bg-cream-100"
      >
        <Bell aria-hidden className="size-4" />
        {items.length > 0 ? (
          <span className="absolute -right-1 -top-1 flex size-4 items-center justify-center rounded-full bg-amber-brand-500 text-[10px] font-bold text-forest-900">
            {items.length > 9 ? "9+" : items.length}
          </span>
        ) : null}
      </button>

      {open ? (
        <div className="absolute right-0 z-50 mt-2 w-80 max-w-[90vw] rounded-2xl border border-cream-200 bg-white p-4 shadow-xl">
          <div className="flex items-center justify-between border-b border-cream-200 pb-2">
            <h3 className="text-sm font-semibold text-forest-900">
              Notifications
            </h3>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-xs font-medium text-ink-500 hover:text-forest-900"
            >
              Close
            </button>
          </div>
          {items.length === 0 ? (
            <p className="py-4 text-xs text-ink-500">No notifications yet.</p>
          ) : (
            <ul className="mt-2 max-h-72 space-y-2 overflow-y-auto">
              {items.slice(0, 15).map((item) => (
                <li
                  key={item.notificationId}
                  className="rounded-xl border border-cream-200 bg-cream-50 p-2.5 text-xs"
                >
                  <p className="font-semibold text-forest-900">{item.title}</p>
                  <p className="mt-0.5 text-ink-600">{item.message}</p>
                  <p className="mt-1 text-[10px] text-ink-400">
                    {formatDateTime(item.createdAt)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
