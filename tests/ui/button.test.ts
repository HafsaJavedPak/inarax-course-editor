import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { Button } from "@/components/tiptap-ui-primitive/button"

const html = (props: Parameters<typeof Button>[0]) => renderToStaticMarkup(createElement(Button, props))

// A <button> inside a <form> submits it unless it has type="button". The
// course form's list controls (add/remove/reorder) are Buttons, so the
// primitive must not submit by default.
describe("Button", () => {
  it("defaults to type=button so it never submits a surrounding form", () => {
    expect(html({ children: "Add" })).toContain('type="button"')
  })

  it("keeps type=button when disabled with a tooltip", () => {
    expect(html({ children: "Add", disabled: true, tooltip: "Max reached" })).toContain('type="button"')
  })

  it("lets a caller opt in to submitting", () => {
    const out = html({ children: "Go", type: "submit" })
    expect(out).toContain('type="submit"')
    expect(out).not.toContain('type="button"')
  })
})
