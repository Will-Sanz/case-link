-- Claim the next eligible job in run_at order across all three states. The
-- state-first index still serves per-state queries. The two branches below
-- mirror parent_claim_job so PostgreSQL can prove the partial index applies.
create index parent_jobs_claim_order on public.parent_jobs (run_at)
where attempts < 48 and (state in ('queued', 'waiting') or state = 'leased');

-- Reject unexpired leases and future jobs before joining private request
-- rows. The full predicate also handles parked work using request data.
-- PostgreSQL cannot push that correlated OR down into the job index scan.
-- Preserve every eligibility test, lock order and post-lock recheck.
do $migration$
declare
  definition text := pg_get_functiondef('parent_private.parent_claim_job(integer,boolean,boolean,boolean)'::regprocedure);
  anchor constant text := '    where ((j.state';
  claim_lock constant text := 'order by j.run_at for update of r skip locked limit 1;';
  prefilter constant text := $predicate$    where ((j.state in ('queued','waiting') and j.run_at<=now())
        or (j.state='leased' and j.lease_until<now())
        or (j.state='waiting' and not isfinite(j.run_at)))
      and ((j.state$predicate$;
begin
  if length(definition)-length(replace(definition,anchor,'')) <> length(anchor)
    then raise exception 'unexpected parent job claim predicate'; end if;
  if length(definition)-length(replace(definition,claim_lock,'')) <> length(claim_lock)
    then raise exception 'unexpected parent job lock clause'; end if;
  -- Lock the request and its job together in that order. PostgreSQL then
  -- skips busy job rows and rechecks rows changed since the scan began.
  execute replace(replace(definition,anchor,prefilter),claim_lock,
    'order by j.run_at for update of r, j skip locked limit 1;');
end $migration$;
