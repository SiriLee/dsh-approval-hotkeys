/**
 * Host entry: a no-op stub. All behavior lives in the browser half shipped as
 * `exports["./client"]`; the stub keeps the package loadable as a profile row
 * so the client module system can find its `dsh.client` declaration.
 */
export function apply(): void {}
