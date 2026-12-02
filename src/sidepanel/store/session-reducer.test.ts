import { describe, expect, it } from "vitest"
import { RunEmitter } from "@/agent/agui"
import { addUserMessage, emptySession, reduce, type SessionView } from "@/sidepanel/store/session-reducer"

describe("session reducer", () => {
  it("groups tool calls of a turn into one activity and closes it with the answer", () => {
    let s = addUserMessage(emptySession(1, "orange"), "hi")
    const run = new RunEmitter("thread", (ev) => (s = reduce(s, ev)))
    run.started()
    run.stepStarted({ step: 1, maxSteps: 5 })
    run.toolCall("t1", "click", { ref: 1 })
    run.toolResult("t1", false, "ERROR: x")
    run.text("thử lại", false)
    run.stepFinished(1, { inputTokens: 10, outputTokens: 2 })
    run.text("xong", true)
    run.finished({ reason: "answer" })
    expect(s.items.map((i) => i.kind)).toEqual(["user", "activity", "assistant"])
    const act = s.items[1]
    expect(act.kind === "activity" && act.done && act.steps.length).toBe(2)
    expect(s.running).toBe(false)
  })

  it("counts usage, shows a stop notice, an error ends the run", () => {
    let s = addUserMessage(emptySession(1, "blue"), "go")
    const run = new RunEmitter("thread", (ev) => (s = reduce(s, ev)))
    run.started()
    run.stepStarted({ step: 1, maxSteps: 5 })
    expect([s.running, s.step, s.maxSteps]).toEqual([true, 1, 5])
    run.stepFinished(1, { inputTokens: 100, outputTokens: 7 })
    run.toolCall("t1", "wait", { seconds: 9 })
    run.finished({ reason: "stopped" })
    expect(s.usage).toEqual({ prompt: 100, completion: 7 })
    const act = s.items[1]
    expect(act.kind === "activity" && act.steps[0].kind === "tool" && act.steps[0].status).toBe("fail")
    expect(s.items.at(-1)?.kind).toBe("notice")
    const e = new RunEmitter("thread", (ev) => (s = reduce(s, ev)))
    e.started()
    e.error("boom")
    expect([s.items.at(-1)?.kind, s.running]).toEqual(["error", false])
  })

  it("render_ui: an accepted call becomes a ui item after the answer, a rejected one a failed step", () => {
    let s: SessionView = addUserMessage(emptySession(1, "green"), "news")
    const run = new RunEmitter("thread", (ev) => (s = reduce(s, ev)))
    run.started()
    const blocks = [{ type: "links", items: [{ title: "A", url: "https://a.example/x" }, { title: "bad", url: "javascript:alert(1)" }] }]
    run.toolCall("u1", "render_ui", { blocks: [{ type: "nope" }] })
    run.toolResult("u1", false, "render_ui: blocks[0].type must be one of …")
    const id = run.text("Tin chính:", true)
    run.toolCall("u2", "render_ui", { title: "Nguồn", blocks }, id)
    run.toolResult("u2", true, "Shown to the user.")
    run.finished({ reason: "answer" })
    expect(s.items.map((i) => i.kind)).toEqual(["user", "activity", "assistant", "ui"])
    const ui = s.items[3]
    expect(ui.kind === "ui" && ui.spec).toEqual({ title: "Nguồn", blocks: [{ type: "links", items: [{ title: "A", url: "https://a.example/x" }] }] })
    const act = s.items[1]
    expect(act.kind === "activity" && act.steps[0].kind === "tool" && act.steps[0].status).toBe("fail")
  })
})
