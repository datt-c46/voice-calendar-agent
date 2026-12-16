/**
 * Whether the page that asks for a permission is the app's own one at `own`: the built file itself, or a page of the
 * development server. Electron may only know the origin that asks, which is "file:///" for every file.
 */
export function isOwnPage(asking: string, own: string): boolean {
  if (!URL.canParse(asking)) return false
  const page = new URL(asking)
  const app = new URL(own)
  if (page.protocol !== app.protocol || page.host !== app.host) return false
  return page.protocol !== 'file:' || page.pathname === '/' || page.pathname === app.pathname
}
