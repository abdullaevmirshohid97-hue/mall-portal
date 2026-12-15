// Role form input (Stage 4 E2, F48): pure, shared by the server action and tests.
import { z } from "zod";
import { TEXT_LOCALES, localized, zodErrors, type FieldErrors, type LocalizedText, type Parsed } from "./catalog";
import { LEVELS, SECTIONS, type Level, type Section } from "./permissions";

export const ROLE_NAME_MAX = 40;

export type RoleInput = { name: LocalizedText; sections: Record<Section, Level> };

const shape = z.object({
  name: localized(ROLE_NAME_MAX),
  sections: z.record(z.string(), z.unknown()).default({}),
});

/**
 * A role needs its name in all three languages (it is shown in the menu card).
 * Unlike parseSections (reading the database), a form with a bad level is an
 * error, not a silent "none": the superadmin must see what was not saved.
 */
export function parseRoleInput(raw: unknown): Parsed<RoleInput> {
  const result = shape.safeParse(raw);
  if (!result.success) return { ok: false, errors: zodErrors(result.error) };
  const v = result.data;
  const errors: FieldErrors = {};
  for (const l of TEXT_LOCALES) if (!v.name[l]) errors[`name.${l}`] = "required";
  const sections = {} as Record<Section, Level>;
  for (const s of SECTIONS) {
    const level = Object.hasOwn(v.sections, s) ? v.sections[s] : "none";
    if (typeof level === "string" && (LEVELS as readonly string[]).includes(level)) sections[s] = level as Level;
    else errors[`sections.${s}`] = "invalid";
  }
  for (const key of Object.keys(v.sections)) {
    if (!(SECTIONS as readonly string[]).includes(key)) errors[`sections.${key}`] = "invalid";
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { name: v.name, sections } };
}
