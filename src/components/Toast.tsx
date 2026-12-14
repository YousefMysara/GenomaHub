import { CheckCircle, AlertTriangle, XCircle, X } from 'lucide-react'

export type ToastType = 'success' | 'warning' | 'error'

export interface ToastItem {
  id: string
  message: string
  type: ToastType
}

interface ToastContainerProps {
  toasts: ToastItem[]
  onDismiss?: (id: string) => void
}

export default function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  return (
    <div className="toast-container" aria-live="polite" aria-atomic="true">
      {toasts.map((toast) => (
        <div key={toast.id} role="status" className={`toast toast-${toast.type}`}>
          {toast.type === 'success' && <CheckCircle size={18} aria-hidden="true" />}
          {toast.type === 'warning' && <AlertTriangle size={18} aria-hidden="true" />}
          {toast.type === 'error' && <XCircle size={18} aria-hidden="true" />}
          <span>{toast.message}</span>
          {onDismiss && (
            <button
              type="button"
              className="toast-close"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
            >
              <X size={14} />
            </button>
          )}
        </div>
      ))}
    </div>
  )
}
