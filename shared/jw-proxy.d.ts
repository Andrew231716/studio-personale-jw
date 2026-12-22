/**
 * Tipi per shared/jw-proxy.js, usati da vite.config.ts.
 * Il modulo è JavaScript semplice perché deve girare uguale
 * nelle funzioni Vercel, in server.mjs e nel middleware Vite.
 */
export interface JwProxyRequest {
  method?: string
  query?: Record<string, unknown>
  headers?: Record<string, string | string[] | undefined>
}

export interface JwProxyResponse {
  status: (code: number) => JwProxyResponse
  setHeader: (name: string, value: string) => JwProxyResponse
  json: (payload: unknown) => void
  send: (payload: unknown) => void
}

export type JwProxyHandler = (
  req: JwProxyRequest,
  res: JwProxyResponse,
  fetchImpl?: typeof fetch,
) => Promise<void>

export declare const handleJwToken: JwProxyHandler
export declare const handleJwSearch: JwProxyHandler
export declare const handleJwMedia: JwProxyHandler
export declare const handleJwSubtitles: JwProxyHandler
export declare const handleJwBible: JwProxyHandler
export declare const handleJwResolve: JwProxyHandler
export declare const handleJwPageVideos: JwProxyHandler
export declare const JW_PROXY_ROUTES: Record<string, JwProxyHandler>
export declare function validateJwResolveUrl(
  raw: string,
  base?: string,
): { url: string; error?: undefined; code?: undefined } | { url?: undefined; error: string; code: string }
export declare function handleJwProxy(
  pathname: string,
  req: JwProxyRequest,
  res: JwProxyResponse,
  fetchImpl?: typeof fetch,
): Promise<boolean>
