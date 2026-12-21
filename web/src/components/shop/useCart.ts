"use client";
import { useSyncExternalStore } from "react";
import { readCart, serverCart, subscribeCart } from "@/lib/cart";

/** The cart from localStorage; empty on the server and in the first paint. */
export const useCart = () => useSyncExternalStore(subscribeCart, readCart, serverCart);
