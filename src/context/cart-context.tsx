"use client";

import React, {
  createContext,
  useState,
  useContext,
  ReactNode,
  useEffect,
} from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { Product } from "@/lib/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";

export interface CartItem {
  id: string;
  name: string;
  price: number;
  image_url: string;
  quantity: number;
  stock_type: "INFINITE" | "LIMITED";
  stock_quantity: number | null;
}

export interface AppliedCoupon {
  code: string;
  discount: number;
}

interface CartContextType {
  cart: CartItem[];
  addToCart: (
    item: Omit<CartItem, "quantity" | "image_url"> & {
      quantity?: number;
      image_url?: string;
    }
  ) => void;
  removeFromCart: (id: string) => void;
  updateQuantity: (id: string, quantity: number) => void;
  clearCart: () => void;
  appliedCoupon: AppliedCoupon | null;
  applyCoupon: (coupon: AppliedCoupon) => void;
  removeCoupon: () => void;
  loading: boolean;
  isAddingToCart: boolean;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

const fetchCartFromDB = async (userId: string): Promise<CartItem[]> => {
  const { data, error } = await supabase
    .from("cart_items")
    .select(
      `
      quantity,
      products (
        id,
        name,
        price,
        image_url,
        stock_status,
        stock_type,
        stock_quantity
      )
    `
    )
    .eq("user_id", userId);

  if (error) throw error;

  return data
    .filter(
      (item: any) =>
        item.products &&
        (item.products as Product).stock_status !== "Out of Stock"
    )
    .map((item: any) => ({
      id: (item.products as Product).id!,
      name: (item.products as Product).name,
      price: (item.products as Product).price,
      image_url: (item.products as Product).image_url,
      quantity: item.quantity,
      stock_type: (item.products as Product).stock_type,
      stock_quantity: (item.products as Product).stock_quantity,
    }));
};

export const CartProvider = ({ children }: { children: ReactNode }) => {
  const { user, session, isLoading: isAuthLoading } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [cart, setCart] = useState<CartItem[]>([]);
  const [appliedCoupon, setAppliedCoupon] = useState<AppliedCoupon | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [isAddingToCart, setIsAddingToCart] = useState(false);

  // React Query cache for cart
  const {
    data: cartData,
    isLoading: isCartQueryLoading,
  } = useQuery<CartItem[]>({
    queryKey: ["cart", user?.id],
    queryFn: () => fetchCartFromDB(user!.id),
    enabled: !!user && !isAuthLoading,
    staleTime: 0,
    gcTime: Infinity,
    refetchOnWindowFocus: false,
  });

  // Sync query data into local state
  useEffect(() => {
    if (cartData) {
      setCart(cartData);
    } else if (!user) {
      setCart([]);
    }
    setLoading(isCartQueryLoading || isAuthLoading);
  }, [cartData, user, isCartQueryLoading, isAuthLoading]);

  // Load coupon from localStorage on mount
  useEffect(() => {
    try {
      const localCoupon = localStorage.getItem("wnash-coupon");
      if (localCoupon) {
        setAppliedCoupon(JSON.parse(localCoupon));
      }
    } catch (error) {
      console.error("Failed to parse coupon from localStorage", error);
    }
  }, []);

  // Persist coupon
  useEffect(() => {
    if (appliedCoupon) {
      localStorage.setItem("wnash-coupon", JSON.stringify(appliedCoupon));
    } else {
      localStorage.removeItem("wnash-coupon");
    }
  }, [appliedCoupon]);

  const addToCart = async (
    item: Omit<CartItem, "quantity" | "image_url"> & {
      quantity?: number;
      image_url?: string;
    }
  ) => {
    if (!user || !session) return;

    setIsAddingToCart(true);
    const addQuantity = item.quantity || 1;
    const existingItem = cart.find((cartItem) => cartItem.id === item.id);
    const newQuantity = existingItem
      ? existingItem.quantity + addQuantity
      : addQuantity;

    if (
      item.stock_type === "LIMITED" &&
      item.stock_quantity !== null &&
      newQuantity > item.stock_quantity
    ) {
      toast({
        variant: "destructive",
        title: "Not Enough Stock",
        description: `Only ${item.stock_quantity} of ${item.name} available.`,
      });
      setIsAddingToCart(false);
      return;
    }

    // Optimistic UI update
    if (existingItem) {
      setCart((prev) =>
        prev.map((ci) =>
          ci.id === item.id ? { ...ci, quantity: newQuantity } : ci
        )
      );
    } else {
      setCart((prev) => [
        ...prev,
        {
          ...item,
          quantity: addQuantity,
          image_url: item.image_url || "",
        } as CartItem,
      ]);
    }

    try {
      const { error } = await supabase.from("cart_items").upsert(
        {
          user_id: user.id,
          product_id: item.id,
          quantity: newQuantity,
        },
        { onConflict: "user_id,product_id" }
      );

      if (error) throw error;

      // Invalidate to sync with DB
      queryClient.invalidateQueries({ queryKey: ["cart", user.id] });

      toast({
        title: "Added to Cart",
        description: `${addQuantity} x ${item.name} has been added to your cart.`,
      });
    } catch (error: any) {
      console.error("Error adding to cart:", error.message);
      toast({
        variant: "destructive",
        title: "Error",
        description: "Could not add item to cart.",
      });
      // Rollback optimistic update
      queryClient.invalidateQueries({ queryKey: ["cart", user.id] });
    } finally {
      setIsAddingToCart(false);
    }
  };

  const removeFromCart = async (productId: string) => {
    if (!user) return;

    const prevCart = cart;
    setCart((current) => current.filter((item) => item.id !== productId));

    const { error } = await supabase
      .from("cart_items")
      .delete()
      .match({ user_id: user.id, product_id: productId });

    if (error) {
      console.error("Error removing from cart:", error.message);
      toast({
        variant: "destructive",
        title: "Error",
        description: "Could not remove item from cart.",
      });
      setCart(prevCart);
    } else {
      queryClient.invalidateQueries({ queryKey: ["cart", user.id] });
    }
  };

  const updateQuantity = async (productId: string, newQuantity: number) => {
    if (!user) return;

    if (newQuantity <= 0) {
      removeFromCart(productId);
      return;
    }

    const itemToUpdate = cart.find((item) => item.id === productId);
    if (!itemToUpdate) return;

    const maxQuantity =
      itemToUpdate.stock_type === "LIMITED" &&
      itemToUpdate.stock_quantity !== null
        ? itemToUpdate.stock_quantity
        : Infinity;
    if (newQuantity > maxQuantity) {
      toast({
        variant: "destructive",
        title: "Not Enough Stock",
        description: `Only ${maxQuantity} of ${itemToUpdate.name} available.`,
      });
      newQuantity = maxQuantity;
    }

    const prevCart = cart;
    setCart((current) =>
      current.map((item) =>
        item.id === productId ? { ...item, quantity: newQuantity } : item
      )
    );

    const { error } = await supabase
      .from("cart_items")
      .update({ quantity: newQuantity })
      .match({ user_id: user.id, product_id: productId });

    if (error) {
      console.error("Error updating quantity:", error.message);
      toast({
        variant: "destructive",
        title: "Error",
        description: "Could not update item quantity.",
      });
      setCart(prevCart);
    } else {
      queryClient.invalidateQueries({ queryKey: ["cart", user.id] });
    }
  };

  const clearCart = async () => {
    if (!user) return;

    const prevCart = cart;
    setCart([]);

    const { error } = await supabase
      .from("cart_items")
      .delete()
      .eq("user_id", user.id);

    if (error) {
      console.error("Error clearing cart:", error.message);
      toast({
        variant: "destructive",
        title: "Error",
        description: "Could not clear your cart.",
      });
      setCart(prevCart);
    } else {
      queryClient.invalidateQueries({ queryKey: ["cart", user.id] });
      removeCoupon();
    }
  };

  const applyCoupon = (coupon: AppliedCoupon) => {
    setAppliedCoupon(coupon);
  };

  const removeCoupon = () => {
    setAppliedCoupon(null);
  };

  return (
    <CartContext.Provider
      value={{
        cart,
        addToCart,
        removeFromCart,
        updateQuantity,
        clearCart,
        appliedCoupon,
        applyCoupon,
        removeCoupon,
        loading,
        isAddingToCart,
      }}
    >
      {children}
    </CartContext.Provider>
  );
};

export const useCart = () => {
  const context = useContext(CartContext);
  if (context === undefined) {
    throw new Error("useCart must be used within a CartProvider");
  }
  return context;
};