"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

const lifetime = 5000;
const ToastContext = createContext<
  { show: (message: string) => void } | undefined
>(undefined);

/**
 * Wrap the app once. `useToast().show(message)` announces a short message in a
 * polite status region (always in the page) and removes it after five seconds.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const show = useCallback((next: string) => {
    clearTimeout(timer.current);
    setMessage(next);
    timer.current = setTimeout(() => setMessage(""), lifetime);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  const value = useMemo(() => ({ show }), [show]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-4 bottom-[88px] z-60 flex justify-center desk:bottom-7"
      >
        {message && (
          <p className="pointer-events-auto max-w-full rounded-tile bg-ink px-5 py-3 font-semibold text-bg shadow-overlay">
            {message}
          </p>
        )}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast needs a ToastProvider above it.");
  return context;
}
