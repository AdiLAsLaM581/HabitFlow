import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Info, AlertCircle, X } from 'lucide-react';
import { ToastMessage } from '../types';

interface ToastContainerProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

const ToastContainer: React.FC<ToastContainerProps> = ({ toasts, onDismiss }) => {
  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className="fixed bottom-6 right-6 z-[300] flex flex-col gap-2.5 max-w-sm w-[calc(100vw-3rem)] pointer-events-none"
    >
      <AnimatePresence>
        {toasts.map((toast) => {
          const icon =
            toast.variant === 'success' ? (
              <span className="w-5 h-5 rounded-full bg-[#A35139]/12 dark:bg-[#A35139]/25 text-[#A35139] dark:text-[#C26B4E] flex items-center justify-center shrink-0 mt-0.5">
                <Check size={12} strokeWidth={2.5} />
              </span>
            ) : toast.variant === 'error' ? (
              <AlertCircle size={16} className="text-rose-500 shrink-0 mt-0.5" />
            ) : (
              <Info size={16} className="text-[#2C3B4D] dark:text-[#556E8A] shrink-0 mt-0.5" />
            );

          return (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.98 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="pointer-events-auto flex items-start gap-3 px-4 py-3.5 rounded-xl bg-[#FFFFFF] dark:bg-[#182632] border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)]"
            >
              {icon}
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-[#182632] dark:text-[#F4F1EC] leading-snug">
                  {toast.title}
                </p>
                {toast.description && (
                  <p className="text-xs text-[#5A6673] dark:text-[#C9C1B1] mt-0.5 leading-relaxed font-mono tabular-nums">
                    {toast.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => onDismiss(toast.id)}
                aria-label="Dismiss notification"
                className="p-1 text-[#5A6673] dark:text-[#C9C1B1] hover:text-[#182632] dark:hover:text-[#F4F1EC] rounded-md transition-colors shrink-0"
              >
                <X size={14} />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
};

export default ToastContainer;
