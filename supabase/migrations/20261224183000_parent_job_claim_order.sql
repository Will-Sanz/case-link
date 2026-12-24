-- Claim the next eligible job in run_at order across all three states. The
-- state-first index still serves per-state queries. The two branches below
-- mirror parent_claim_job so PostgreSQL can prove the partial index applies.
create index parent_jobs_claim_order on public.parent_jobs (run_at)
where attempts < 48 and (state in ('queued', 'waiting') or state = 'leased');
