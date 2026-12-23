const formatter = new Intl.DateTimeFormat('en-GB', { timeStyle: 'medium' });

export function formatTime(isoDate: string): string {
  return formatter.format(new Date(isoDate));
}
