// Only for the isolated Docker recovery runner. The injected psql function
// must be bound to the verified local container as supabase_admin.
const workerPredicate = `usename = 'supabase_admin'
  AND client_addr IS NULL AND backend_type <> 'client backend'
  AND ((application_name = 'pg_cron scheduler' AND (state IS NULL OR state = 'idle'))
    OR (application_name ~ '^pg_net [0-9]+([.][0-9]+)*$' AND state = 'idle'))`;
const activitySql = `SELECT count(*) FILTER (WHERE COALESCE((${workerPredicate}),false)),
  count(*) FILTER (WHERE NOT COALESCE((${workerPredicate}),false))
  FROM pg_stat_activity WHERE datname = 'postgres';`;

// CREATE DATABASE ... TEMPLATE requires exclusive access to the source.
// Suppress only known idle extension workers while copying, then restore the
// original database connection flag even when any step fails. No row changes.
export function cloneRecoveredDatabase(psql, clone, verifyIsolation, report = () => {}) {
  if (!/^kayard_auction_rehearsal_[0-9]{14}$/.test(clone)) throw Error('Invalid local rehearsal database name.');
  const query = (sql) => psql('template1','-qAt','-c',sql);
  const connectionFlag = () => query("SELECT datallowconn FROM pg_database WHERE datname='postgres';");
  const activities = () => {
    const counts=query(activitySql);
    if(!/^\d+\|\d+$/.test(counts)) throw Error('Unable to classify recovery database sessions.');
    return counts.split('|').map(Number);
  };
  verifyIsolation();
  if(connectionFlag() !== 't') throw Error('Restored postgres database connection flag is not enabled; stop and review.');
  const [known, other] = activities();
  if(other) throw Error('Unexpected or active recovery database sessions; close them normally and retry. No session was terminated.');
  if(known) report('Quiescing '+known+' known idle local extension worker(s) for the database copy.');
  let restoreRequired = false;
  try {
    // Close the connection race before terminating any background worker.
    // Mark before the call so that an uncertain command outcome also restores.
    restoreRequired = true;
    query('ALTER DATABASE postgres WITH ALLOW_CONNECTIONS false;');
    if(connectionFlag() !== 'f') throw Error('Could not temporarily prevent new source connections.');
    const [, concurrentOther] = activities();
    if(concurrentOther) throw Error('Unexpected recovery session appeared; no session terminated.');
    query(`SELECT pg_terminate_backend(pid,5000) FROM pg_stat_activity
      WHERE datname = 'postgres' AND COALESCE((${workerPredicate}),false);`);
    const [remainingKnown, remainingOther] = activities();
    if(remainingKnown || remainingOther) throw Error('Source database is not quiescent; refusing to copy.');
    verifyIsolation();
    query('CREATE DATABASE "'+clone+'" TEMPLATE postgres ALLOW_CONNECTIONS true;');
  } finally {
    if(restoreRequired) {
      verifyIsolation();
      try {
        query('ALTER DATABASE postgres WITH ALLOW_CONNECTIONS true;');
        if(connectionFlag() !== 't') throw Error('Connection flag verification failed.');
      } catch {
        throw Error('Could not restore local source connection flag. Keep container disconnected; run the README recovery command before retrying.');
      }
    }
  }
  report('Original recovery database connection access restored.');
}
