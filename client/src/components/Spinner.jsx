import { LoaderCircle } from 'lucide-react';

export default function Spinner({ label = 'Loading…', fullScreen = false }) {
  const content = (
    <div className="flex items-center gap-3 text-mist-300" role="status">
      <LoaderCircle className="h-5 w-5 animate-spin text-leaf-500" />
      <span className="text-sm">{label}</span>
    </div>
  );
  if (!fullScreen) return content;
  return <div className="flex min-h-screen items-center justify-center">{content}</div>;
}
