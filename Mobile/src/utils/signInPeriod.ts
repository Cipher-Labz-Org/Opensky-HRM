/** Local calendar month, YYYY-MM. A new month means the 1st has been reached. */
export function currentSignInPeriod(now = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  return `${now.getFullYear()}-${month}`;
}
