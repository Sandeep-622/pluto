// Returns the address without its trailing slash, or undefined when it is not set. The real app sends the person's token to
// these addresses, so plain HTTP is refused, also for this computer. The demo app has its own addresses.
export function httpsAddress(name: string, value: string | undefined): string | undefined {
  const address = value?.trim().replace(/\/$/, "");
  if (!address) return undefined;
  if (!/^https:\/\/[^/\s]/i.test(address)) throw new Error(`${name} must start with https:// in the real app. For a server on this computer, use the demo app (APP_VARIANT=demo).`);
  return address;
}
