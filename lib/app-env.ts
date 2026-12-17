// Which deployment this is. Only "staging" changes anything: a banner and the installed app's name,
// so a test build is never mistaken for the real vault. Unset or anything else means production.
export function isStaging(): boolean {
  return process.env.APP_ENV?.trim().toLowerCase() === "staging";
}

// Host and database name only, never the user or password, so a script can say where it is about
// to write before it writes.
export function describeDatabaseTarget(connectionString: string | undefined): string {
  if (!connectionString) return "(DATABASE_URL not set)";
  try {
    const url = new URL(connectionString);
    return `${url.hostname}${url.port ? `:${url.port}` : ""}${url.pathname}`;
  } catch {
    return "(DATABASE_URL unreadable)";
  }
}
