import type { ServerNotifier } from "@modelcontextprotocol/server";

// The list-changed notification belongs to the handler: it owns the
// subscriptions/listen bus that open streams subscribe to, while the tools
// run inside per-request servers built by the factory. index.ts binds the
// two once at module init, before any request arrives — a fixed binding
// like the handler itself, never request state.
let notifier: ServerNotifier | undefined;

export function bindNotifier(next: ServerNotifier): void {
  notifier = next;
}

// Called after a note is created or deleted. Safe with no listener: the
// notify facade is a documented no-op when no client holds an open
// subscriptions/listen stream on this handler.
export function resourcesListChanged(): void {
  notifier?.resourcesChanged();
}
