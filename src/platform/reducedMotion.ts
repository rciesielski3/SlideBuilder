interface MediaHost {
  readonly matchMedia?: (query: string) => { readonly matches: boolean };
}

// Not verified that Android WebView maps the OS "Remove animations" setting onto this query
export const prefersReducedMotion = (host: MediaHost = globalThis): boolean =>
  host.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
