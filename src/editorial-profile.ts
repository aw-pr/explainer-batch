import type { ProviderName } from './providers';
import type { SystemPromptStyle } from './prompt';
import type { FinalizeContext } from './finalize';

export const EDITORIAL_PROFILE_ENV = 'BATCH_EDITORIAL_PROFILE';

export type EditorialProfileName = 'first-draft-v1';

/**
 * A named, immutable set of first-draft controls. A batch stores only the
 * name, so collection resolves the same preset whatever the environment says
 * at poll time. Change a preset's behaviour under a new name, never in place.
 */
export interface EditorialProfile {
  readonly name: EditorialProfileName;
  readonly prompt: SystemPromptStyle;
  readonly models: Readonly<Record<ProviderName, string>>;
  readonly effort: 'high';
  readonly stylePolicy: NonNullable<FinalizeContext['stylePolicy']>;
  readonly repair: false;
  readonly figure: 'embedded-only';
}

const PROFILES: Readonly<Record<EditorialProfileName, EditorialProfile>> = Object.freeze({
  'first-draft-v1': Object.freeze({
    name: 'first-draft-v1',
    prompt: 'relaxed',
    models: Object.freeze({ claude: 'claude-opus-5-5', openai: 'gpt-6.3-astra' }),
    effort: 'high',
    stylePolicy: 'advisory',
    repair: false,
    figure: 'embedded-only',
  } as const),
});

function lookup(name: string): EditorialProfile | undefined {
  return Object.hasOwn(PROFILES, name) ? PROFILES[name as EditorialProfileName] : undefined;
}

/**
 * The profile an eligible single-stage API batch submission selects now.
 * Unset or empty selects none; any other unknown value throws before upload.
 */
export function selectedEditorialProfile(): EditorialProfile | undefined {
  const raw = process.env[EDITORIAL_PROFILE_ENV];
  if (raw === undefined || raw === '') return undefined;
  const profile = lookup(raw);
  if (!profile) {
    throw new Error(
      `${EDITORIAL_PROFILE_ENV}=${JSON.stringify(raw)} is not a known editorial profile; `
      + `use ${Object.keys(PROFILES).join(', ')} or leave it unset.`,
    );
  }
  return profile;
}

/** The profile a saved batch was submitted under; absent means legacy defaults. */
export function savedEditorialProfile(batch: { id: string; editorialProfile?: string }): EditorialProfile | undefined {
  if (batch.editorialProfile === undefined) return undefined;
  const profile = lookup(batch.editorialProfile);
  if (!profile) {
    throw new Error(`Batch ${batch.id} records unknown editorial profile ${JSON.stringify(batch.editorialProfile)}.`);
  }
  return profile;
}
