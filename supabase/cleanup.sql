-- Ludus: delete homework results older than a year.
-- Run once in the Supabase SQL editor. It sets up a nightly job (03:17 UK time in winter) that removes
-- every pupil attempt last updated more than a year ago. Live class games keep nothing online, so
-- homework attempts are the only pupil results stored.
-- Assignments and sets stay; only the pupils' plays on them go.

create extension if not exists pg_cron;

-- Remove an older copy of the job before adding it, so running this file twice is safe
select cron.unschedule(jobid) from cron.job where jobname = 'ludus-delete-old-results';

select cron.schedule(
  'ludus-delete-old-results',
  '17 3 * * *',
  $$ delete from public.attempts where updated_at < now() - interval '1 year' $$
);

-- Clear out anything already over a year old now, rather than waiting for tonight
delete from public.attempts where updated_at < now() - interval '1 year';

-- To check the job is there:      select jobname, schedule, active from cron.job;
-- To see it running each night:   select status, start_time, return_message from cron.job_run_details order by start_time desc limit 5;
-- To stop it:                     select cron.unschedule('ludus-delete-old-results');
