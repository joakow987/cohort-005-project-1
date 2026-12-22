// Starter template for a deep module. Copy the folder or delete it.
// Entry point: the only file other code should import from this package.
import { greet as impl } from "./lib/impl";

export function greet(name: string): string {
  return impl(name);
}
