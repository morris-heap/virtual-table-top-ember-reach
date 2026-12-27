// Which page of a PDF each heading landed on. CSS can print that itself (`target-counter`), but Chromium doesn't have it yet,
// so the build prints a book once to find out. It reads only what Chromium writes: plain objects, and a table of named places.

/** The page number, from 1, of every place in the PDF that something links to, by its id in the HTML. */
export function pagesOf(pdf) {
  const text = Buffer.from(pdf).toString('latin1')
  const objects = new Map([...text.matchAll(/(?:^|[\r\n])(\d+) 0 obj\b([\s\S]*?)\bendobj\b/g)].map((m) => [m[1], m[2]]))
  const inside = (id) => objects.get(id) ?? ''

  const order = []
  const walk = (id) => {
    const kids = /\/Kids\s*\[([^\]]*)\]/.exec(inside(id))
    if (kids) for (const [, kid] of kids[1].matchAll(/(\d+) 0 R/g)) walk(kid)
    else order.push(id)
  }
  const catalog = [...objects.values()].find((o) => /\/Type\s*\/Catalog\b/.test(o)) ?? ''
  const ref = (key) => new RegExp(`/${key}\\s+(\\d+) 0 R`).exec(catalog)?.[1]
  walk(ref('Pages'))

  const pages = new Map()
  for (const [, name, direct, id] of inside(ref('Dests')).matchAll(/\/([\w-]+)\s*(?:\[\s*(\d+) 0 R[^\]]*\]|(\d+) 0 R)/g)) {
    const page = direct ?? /\[\s*(\d+) 0 R/.exec(inside(id))?.[1]
    const at = order.indexOf(page)
    if (at >= 0) pages.set(name, at + 1)
  }
  if (!pages.size) throw new Error("Can't tell which page each heading is on: the browser writes its PDFs another way now (tools/print/pdf.mjs)")
  return pages
}
