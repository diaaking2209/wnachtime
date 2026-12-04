"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React, { useState } from "react";
import { AuthProvider } from "@/hooks/use-auth";
import { CartProvider } from "@/context/cart-context";
import { useForceRefetchOnPageshow } from "@/hooks/use-force-refetch-on-pageshow";

function PageshowRefetcher() {
  useForceRefetchOnPageshow();
  return null;
}

export default function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 0,               // always refetch on mount/manual invalidation
            gcTime: Infinity,           // keep cache forever
            refetchOnWindowFocus: false,// we handle visibility manually
            retry: 1,
          },
        },
      })
  );

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <CartProvider>
          <PageshowRefetcher />
          {children}
        </CartProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}