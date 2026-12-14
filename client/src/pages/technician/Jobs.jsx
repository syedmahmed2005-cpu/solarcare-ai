// Technician interface "My Jobs" (/technician/jobs?view=active|completed): open jobs and the
// history of completed jobs.
import { useSearchParams } from 'react-router';
import { Briefcase } from 'lucide-react';
import { useApiData } from '../../lib/api.js';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '../../components/ui.jsx';
import JobCard from '../../components/JobCard.jsx';

const VIEWS = [
  { key: 'active', label: 'Open jobs' },
  { key: 'completed', label: 'Completed' },
];

// Tabs for open and completed jobs.
export default function TechnicianJobs() {
  const [params, setParams] = useSearchParams();
  const view = params.get('view') === 'completed' ? 'completed' : 'active';
  const { data, error, loading, reload } = useApiData(`/technician/jobs?view=${view}`);

  return (
    <div>
      <PageHeader label="My jobs" title="Your jobs" subtitle="Open a job to update its status, add notes and photos, or mark it complete." />
      <div className="mb-6 flex gap-2">
        {VIEWS.map((v) => (
          <button
            key={v.key}
            className={`rounded-lg px-4 py-2 text-sm font-semibold ring-1 transition ${view === v.key ? 'bg-solar-500/15 text-solar-fg ring-solar-500/50' : 'text-mist-400 ring-white/10 hover:text-white'}`}
            onClick={() => setParams(v.key === 'active' ? {} : { view: v.key })}
          >
            {v.label}
          </button>
        ))}
      </div>
      {loading && <LoadingState />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {data && data.jobs.length === 0 && (
        <EmptyState icon={Briefcase} title={view === 'completed' ? 'No completed jobs yet' : 'No open jobs'} text="Jobs assigned to you by the admin appear here." />
      )}
      <div className="space-y-3">
        {data?.jobs.map((job) => (
          <JobCard key={job._id} job={job} />
        ))}
      </div>
    </div>
  );
}
