import { afterEach, describe, expect, it } from "vitest"
import { en } from "@/shared/i18n/en"
import { detectLang, getLang, setLang, t } from "@/shared/i18n/index"
import { ja } from "@/shared/i18n/ja"
import { vi } from "@/shared/i18n/vi"

// setLang persists the choice: a stub storage is enough here.
Object.assign(globalThis, { chrome: { storage: { local: { set: async () => {} } } } })

describe("i18n", () => {
  afterEach(() => setLang("vi"))

  it("every language has every message, with the same placeholders", () => {
    const params = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join()
    for (const dict of [en, ja] as Record<string, string>[]) {
      for (const [key, text] of Object.entries(vi)) {
        expect(dict[key], key).toBeTruthy()
        expect(params(dict[key]), key).toBe(params(text))
      }
    }
  })

  it("fills parameters and uses the _one form for n = 1", async () => {
    expect(t("sessions.label", { n: 3 })).toBe("Session 3")
    await setLang("en")
    expect(getLang()).toBe("en")
    expect(t("activity.done", { n: 1 })).toBe("Performed 1 action")
    expect(t("activity.done", { n: 4 })).toBe("Performed 4 actions")
    await setLang("ja")
    expect(t("composer.step", { step: 2, max: 40 })).toBe("ステップ 2/40")
  })

  it("maps the browser language, English as fallback", () => {
    expect(detectLang("vi-VN")).toBe("vi")
    expect(detectLang("ja")).toBe("ja")
    expect(detectLang("fr-FR")).toBe("en")
  })
})
