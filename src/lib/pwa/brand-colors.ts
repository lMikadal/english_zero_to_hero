// The ONE place outside globals.css with colour literals: the manifest, the theme-color meta and the icons rendered by
// next/og cannot read CSS variables. Exempted in src/lib/theme/color-scan.test.ts; brand-colors.test.ts fails if a
// value here stops matching the token of the same name in src/app/globals.css (camelCase = --kebab-case).
export const LIGHT = { bg: "#f7f8fa", accent: "#3557d6", onAccent: "#ffffff" } as const;
export const DARK = { bg: "#0e1116" } as const;
