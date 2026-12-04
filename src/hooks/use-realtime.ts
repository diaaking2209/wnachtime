"use client";
import { useEffect, useRef, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";

interface UseRealtimeProps {
  channelName: string;
  tableName: string;
  queryKey: (string | undefined)[];
  filter?: string;
  enabled?: boolean;
}

export const useRealtime = ({
  channelName,
  tableName,
  queryKey,
  filter,
  enabled = true,
}: UseRealtimeProps) => {
  const queryClient = useQueryClient();
  const channelRef = useRef<RealtimeChannel | null>(null);

  // Setup channel (subscribe)
  const setupChannel = useCallback(() => {
    if (!enabled || !channelName) return;

    // Remove existing channel if any
    if (channelRef.current) {
      supabase.removeChannel(channelRef.current);
      channelRef.current = null;
    }

    const channel = supabase.channel(channelName);
    channelRef.current = channel;

    channel
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: tableName, filter },
        (payload) => {
          console.log(`[Realtime] Change received on ${tableName}:`, payload);
          queryClient.invalidateQueries({ queryKey });
        }
      )
      .subscribe((status, err) => {
        if (err) {
          console.error(
            `[Realtime] Subscription error on channel ${channelName}:`,
            err
          );
        } else {
          console.log(
            `[Realtime] Subscribed to ${channelName} with status: ${status}`
          );
        }
      });
  }, [
    enabled,
    channelName,
    tableName,
    filter,
    queryClient,
    JSON.stringify(queryKey),
  ]);

  // Initial subscribe and cleanup on unmount
  useEffect(() => {
    setupChannel();

    return () => {
      if (channelRef.current) {
        supabase.removeChannel(channelRef.current);
        channelRef.current = null;
      }
    };
  }, [setupChannel]);

  // Re‑subscribe when the tab becomes visible again
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible" && enabled && channelName) {
        setupChannel();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [enabled, channelName, setupChannel]);
};