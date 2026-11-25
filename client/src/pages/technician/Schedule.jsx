// Technician interface schedule (/technician/schedule): all open jobs grouped by day
// (Pakistan time), overdue days first.
import { CalendarDays } from 'lucide-react';
import { useApiData } from '../../lib/api.js';
import { formatDate } from '../../lib/format.js';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '../../components/ui.jsx';
import JobCard from '../../components/JobCard.jsx';

// "YYYY-MM-DD" of a date in Pakistan time (used to group jobs by day).
const pkDay = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date(d));

// Open jobs grouped by their day.
export default function TechnicianSchedule() {
  const { data, error, loading, reload } = useApiData('/technician/jobs?view=active');
  const today = pkDay(new Date());

  const days = {};
  for (const job of data?.jobs || []) (days[pkDay(job.scheduledAt)] ||= []).push(job);

  return (
    <div>
      <PageHeader label="Schedule" title="Your upcoming jobs" subtitle="Installations (and service visits later), grouped by day." />
      {loading && <LoadingState />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {data && data.jobs.length === 0 && (
        <EmptyState icon={CalendarDays} title="Nothing scheduled" text="New jobs appear here as soon as the admin assigns them to you." />
      )}
      <div className="space-y-8">
        {Object.entries(days).map(([day, jobs]) => (
          <section key={day}>
            <h2 className="mb-3 text-lg font-semibold">
              {day === today ? 'Today' : formatDate(`${day}T12:00:00+05:00`)}
              {day < today && <span className="ml-2 text-sm font-medium text-danger-fg">Overdue</span>}
            </h2>
            <div className="space-y-3">
              {jobs.map((job) => (
                <JobCard key={job._id} job={job} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
