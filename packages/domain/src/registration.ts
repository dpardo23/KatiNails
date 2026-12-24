export const AGE_DECLARATIONS = ['adult', 'minor_14_18'] as const;
export type AgeDeclaration = (typeof AGE_DECLARATIONS)[number];

export const LOCALES = ['es', 'en', 'pt'] as const;
export type Locale = (typeof LOCALES)[number];
