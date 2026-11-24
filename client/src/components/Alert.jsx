import { AlertCircle, CheckCircle2, Info, TriangleAlert } from 'lucide-react';

const STYLES = {
  error: { box: 'border-red-400/30 bg-red-500/10 text-danger-fg-strong', Icon: AlertCircle },
  success: { box: 'border-leaf-500/30 bg-leaf-500/10 text-leaf-fg', Icon: CheckCircle2 },
  warning: { box: 'border-solar-500/30 bg-solar-500/10 text-solar-fg-soft', Icon: TriangleAlert },
  info: { box: 'border-sky-400/30 bg-sky-500/10 text-sky-fg', Icon: Info },
};

// Theme-aware message box used by forms and pages.
export default function Alert({ type = 'info', children, className = '' }) {
  const { box, Icon } = STYLES[type];
  return (
    <div className={`flex items-start gap-2 rounded-xl border px-4 py-3 text-sm ${box} ${className}`} role={type === 'error' ? 'alert' : 'status'}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div>{children}</div>
    </div>
  );
}
