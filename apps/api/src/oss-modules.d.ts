declare module "html-to-text" {
  export function convert(html: string, options?: Record<string, unknown>): string;
}
declare module "parsecurrency" {
  const parseCurrency: (raw: string) => { value?: number } | null;
  export default parseCurrency;
}
declare module "wink-eng-lite-web-model" {
  const model: unknown;
  export default model;
}
