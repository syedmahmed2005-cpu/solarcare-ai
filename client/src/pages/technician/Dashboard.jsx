// Technician interface dashboard (/technician): today's jobs count, upcoming jobs, jobs
// completed this month and average rating, with today's job list and the next upcoming jobs.
import { Link } from 'react-router';
import { CalendarCheck, CalendarDays, CheckCircle2, Star, Sun } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useApiData } from '../../lib/api.js';
import { Alert, EmptyState, ErrorState, LoadingState, StatCard } from '../../components/ui.jsx';
import JobCard from '../../components/JobCard.jsx';

// Stat tiles plus today's and upcoming jobs.
export default function TechnicianDashboard() {
  const { user } = useAuth();
  const { data, error, loading, reload } = useApiData('/technician/dashboard');
  const s = data?.stats;

  return (
    <div className="space-y-8">
      <div>
        <p className="label-caps">Technician dashboard</p>
        <h1 className="mt-2 text-3xl font-semibold">Assalam-o-Alaikum, {user?.name}</h1>
        <p className="mt-2 text-mist-400">Your jobs for today and the days ahead.</p>
      </div>

      {loading && <LoadingState />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {s && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard icon={Sun} label="Today's jobs" value={s.today} tone={s.today ? 'orange' : 'green'} />
            <StatCard icon={CalendarDays} label="Upcoming jobs" value={s.upcoming} to="/technician/schedule" tone="sky" />
            <StatCard icon={CheckCircle2} label="Completed this month" value={s.completedThisMonth} to="/technician/jobs?view=completed" />
            <StatCard
              icon={Star}
              label="Average rating"
              value={s.ratingCount ? `${s.ratingAvg.toFixed(1)} ★` : '—'}
              hint={s.ratingCount ? `${s.ratingCount} review${s.ratingCount > 1 ? 's' : ''}` : 'No reviews yet'}
              tone="orange"
            />
          </div>

          {s.overdue > 0 && (
            <Alert type="warning">
              {s.overdue} job{s.overdue > 1 ? 's are' : ' is'} still open from an earlier day.{' '}
              <Link to="/technician/jobs" className="font-semibold underline underline-offset-2">Open my jobs</Link>
            </Alert>
          )}

          <section>
            <h2 className="mb-4 text-lg font-semibold">Today</h2>
            {data.todayJobs.length === 0 ? (
              <EmptyState icon={CalendarCheck} title="No jobs today" text="Enjoy the quieter day. New jobs appear here as soon as the admin schedules them." />
            ) : (
              <div className="space-y-3">
                {data.todayJobs.map((job) => (
                  <JobCard key={job._id} job={job} />
                ))}
              </div>
            )}
          </section>

          <section>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold">Coming up</h2>
              <Link to="/technician/schedule" className="sc-tap text-sm font-semibold text-solar-fg hover:underline">Full schedule</Link>
            </div>
            {data.upcomingJobs.length === 0 ? (
              <p className="text-sm text-mist-400">No upcoming jobs yet.</p>
            ) : (
              <div className="space-y-3">
                {data.upcomingJobs.map((job) => (
                  <JobCard key={job._id} job={job} />
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
